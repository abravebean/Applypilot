import type { BotConfig } from '../config/types.ts';
import { extraSkillsFor } from '../ranking/score.ts';
import { canPrint, NAME_LETTERS } from './printable.ts';
import { bySubheading, coreRoleFor, leadWord, MAX_SAME_LEAD, selectResume, spreadLeads, trimOneBullet } from './select.ts';
import type { Bullet, TailoredResume } from './types.ts';
import { fromMaster, validateResume, type Violation } from './validator.ts';

/**
 * Builds the one-page resume for one job: pick the most relevant lines from the master resume (verbatim), then fill
 * the page or fit it. Room left over takes the next most relevant lines, so a page is never half empty while the
 * resume has more to say. A page too long is set a little tighter first; then a shorter approved summary is used and
 * the least relevant bullets go (down to 2 per role, then 1). A resume that can't fit one page even so (many jobs, a
 * list of publications) gets a second page instead of losing whole jobs. The validator runs before and after; nothing
 * is ever added or reworded.
 *
 * `render` turns a resume into a PDF and reports its page count. The extension and the website
 * render in the browser with pdf-lib. Same rules either way.
 */
export const MAX_BULLETS_PER_ROLE = 5; // same as the bot

/** A page with room to spare may show this many bullets under one job. */
const MAX_BULLETS_FILLED = 10;
/** Under a job that shows fewer lines than this, first words may repeat freely from the start: a thin job looks worse. */
const THIN_ROLE = 3;
/** What a line loses for each job newer than its own. */
const OLDER = 0.2;
/** Lines that don't fit before the page counts as full (a shorter one may still fit after a long one didn't). */
const MISSES = 3;

/** `tight`: smaller and closer, to fit a page. `roomy`: larger, when the whole resume leaves much of a page empty. */
export interface PageStyle {
  tight?: boolean;
  roomy?: boolean;
}
export type Render = (r: TailoredResume, opts?: PageStyle) => Promise<{ pdf: Uint8Array; pages: number }>;

export interface FitResult {
  ok: boolean;
  resume: TailoredResume;
  pdf: Uint8Array | null;
  pages: number | null;
  violations: Violation[];
}

/** Only what tailoring reads, so an app can tailor without the apply-time answers (the website never asks for them). */
export interface TailorConfig {
  master: BotConfig['master'];
  targets: Pick<BotConfig['targets'], 'role_family' | 'search_terms'>;
  rules: { resume_rules: BotConfig['rules']['resume_rules']; scoring: Pick<BotConfig['rules']['scoring'], 'domain_keywords'> };
}

export async function tailorForJob(
  config: TailorConfig,
  job: { title: string; descriptionText: string; company?: string },
  render: Render,
): Promise<FitResult> {
  const { master, rules } = config;
  const resumeRules = rules.resume_rules;
  const masterIssues = validateResume(fromMaster(master), master, resumeRules);
  if (masterIssues.length) return { ok: false, resume: fromMaster(master), pdf: null, pages: null, violations: masterIssues };

  // Question marks for a name would be worse than no resume.
  if (!canPrint(master.contact.name)) return { ok: false, resume: fromMaster(master), pdf: null, pages: null, violations: [{ rule: 'name_letters', detail: NAME_LETTERS }] };

  const coreRole = coreRoleFor(config.targets, master.experience.map((e) => e.title));
  const { resume: selected, relevance: byLine, shorterSummaries } = selectResume(master, job, {
    maxBulletsPerRole: MAX_BULLETS_PER_ROLE,
    domainKeywords: rules.scoring.domain_keywords,
    extraSkills: extraSkillsFor(config),
    coreRole,
  });
  // Between two lines that say as little about this job, the one from the more recent job stays or is added.
  const relevance = new Map(byLine);
  master.experience.forEach((e, age) => e.bullets.forEach((b) => relevance.set(`${e.id}:${b.id}`, (byLine.get(`${e.id}:${b.id}`) ?? 0) - OLDER * age)));
  let resume = selected;
  let violations = validateResume(resume, master, resumeRules);
  if (violations.length) return { ok: false, resume, pdf: null, pages: null, violations };

  const fitTo = async (limit: number) => {
    let page = selected;
    let tight = false;
    const summaries = [...shorterSummaries];
    for (let minPerRole = 2; ; ) {
      const r = await render(page, { tight });
      if (r.pages <= limit) return { page, tight, ...r };
      if (!tight) {
        tight = true;
        continue;
      }
      const shorter = summaries.shift();
      if (shorter) {
        page = { ...page, summary: shorter };
        continue;
      }
      const next = trimOneBullet(page, relevance, minPerRole, coreRole);
      if (next) page = next;
      else if (minPerRole > 1) minPerRole = 1;
      else return { page, tight, ...r };
    }
  };
  let limit = resumeRules.max_pages;
  let best = await fitTo(limit);
  if (best.pages > limit && limit === 1) best = await fitTo((limit = 2));
  if (best.pages <= limit) {
    let misses = 0;
    // First the lines that open with a new word; then, with room still left, the others: four lines that start with
    // "Responsible for" read better than an empty half page and a missing duty.
    for (const anyLead of [false, true]) {
      const tried = new Set<string>();
      for (let next; misses < MISSES && (next = nextLine(master, best.page, relevance, tried, anyLead)); ) {
        const r = await render(next, { tight: best.tight });
        if (r.pages <= limit) best = { ...best, page: next, ...r };
        else misses++;
      }
    }
    // Everything is on it and it still fits when set larger: a short resume then fills its page better.
    if (!best.tight && !misses && best.pages === 1) {
      const r = await render(best.page, { roomy: true });
      if (r.pages === 1) best = { ...best, ...r };
    }
  }
  resume = best.page;
  const { pdf, pages } = best;
  violations = validateResume(resume, master, resumeRules);
  const fits = pages <= limit;
  if (!fits && !violations.length) {
    violations = [{ rule: 'page_limit', detail: `${pages} pages even with 1 bullet per role (limit ${limit})` }];
  }
  return { ok: fits && !violations.length, resume, pdf: fits ? pdf : null, pages, violations };
}

/**
 * The page with one more line on it: the most relevant one left out, in a job or project that still has a place for it.
 * `tried` remembers every line offered, so each is tried once; `anyLead` lets a first word open a third line. Null when none is left.
 */
function nextLine(master: TailorConfig['master'], page: TailoredResume, relevance: ReadonlyMap<string, number>, tried: Set<string>, anyLead: boolean): TailoredResume | null {
  let best: { key: string; owner: string; bullet: Bullet; worth: number } | null = null;
  const shown = new Map([...page.experience, ...page.projects].map((x) => [x.id, x.bullets]));
  for (const owner of [...master.experience, ...master.projects]) {
    const on = shown.get(owner.id);
    if (!on || on.length >= MAX_BULLETS_FILLED) continue;
    const opens = (word: string) => on.filter((b) => leadWord(b.text) === word).length;
    for (const bullet of owner.bullets) {
      const key = `${owner.id}:${bullet.id}`;
      if (tried.has(key) || on.some((b) => b.id === bullet.id) || (!anyLead && on.length >= THIN_ROLE && opens(leadWord(bullet.text)) >= MAX_SAME_LEAD)) continue;
      const worth = relevance.get(key) ?? 0;
      if (!best || worth > best.worth) best = { key, owner: owner.id, bullet, worth };
    }
  }
  if (!best) return null;
  const { key, owner, bullet } = best;
  tried.add(key);
  const put = <T extends { id: string; bullets: Bullet[] }>(x: T): T => (x.id === owner ? { ...x, bullets: bySubheading(spreadLeads([...x.bullets, { ...bullet }])) } : x);
  return { ...page, experience: page.experience.map(put), projects: page.projects.map(put) };
}
