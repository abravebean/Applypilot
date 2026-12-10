import type { BotConfig } from '../config/types.ts';
import { extraSkillsFor } from '../ranking/score.ts';
import { coreRoleFor, selectResume, trimOneBullet } from './select.ts';
import type { TailoredResume } from './types.ts';
import { fromMaster, validateResume, type Violation } from './validator.ts';

/**
 * Builds the one-page resume for one job: pick the most relevant lines from the master resume (verbatim),
 * then fit the page limit by using a shorter approved summary and dropping the least relevant bullets
 * (down to 2 per role, then 1). The validator runs before and after; nothing is ever added or reworded.
 *
 * `render` turns a resume into a PDF and reports its page count. The desktop app renders with Chrome;
 * the extension renders in the browser with pdf-lib. Same rules either way.
 */
export const MAX_BULLETS_PER_ROLE = 5; // same as the bot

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
  job: { title: string; descriptionText: string },
  render: (r: TailoredResume) => Promise<{ pdf: Uint8Array; pages: number }>,
): Promise<FitResult> {
  const { master, rules } = config;
  const resumeRules = rules.resume_rules;
  const masterIssues = validateResume(fromMaster(master), master, resumeRules);
  if (masterIssues.length) return { ok: false, resume: fromMaster(master), pdf: null, pages: null, violations: masterIssues };

  const coreRole = coreRoleFor(config.targets, master.experience.map((e) => e.title));
  const { resume: selected, relevance, shorterSummaries } = selectResume(master, job, {
    maxBulletsPerRole: MAX_BULLETS_PER_ROLE,
    domainKeywords: rules.scoring.domain_keywords,
    extraSkills: extraSkillsFor(config),
    coreRole,
  });
  let resume = selected;
  let violations = validateResume(resume, master, resumeRules);
  if (violations.length) return { ok: false, resume, pdf: null, pages: null, violations };

  let pdf: Uint8Array | null = null;
  let pages: number | null = null;
  const summaries = [...shorterSummaries];
  for (let minPerRole = 2; ; ) {
    const r = await render(resume);
    pdf = r.pdf;
    pages = r.pages;
    if (pages <= resumeRules.max_pages) break;
    const shorter = summaries.shift();
    if (shorter) {
      resume = { ...resume, summary: shorter };
      continue;
    }
    const next = trimOneBullet(resume, relevance, minPerRole, coreRole);
    if (next) resume = next;
    else if (minPerRole > 1) minPerRole = 1;
    else break;
  }
  violations = validateResume(resume, master, resumeRules);
  const fits = pages !== null && pages <= resumeRules.max_pages;
  if (!fits && !violations.length) {
    violations = [{ rule: 'page_limit', detail: `${pages} pages even with 1 bullet per role (limit ${resumeRules.max_pages})` }];
  }
  return { ok: fits && !violations.length, resume, pdf: fits ? pdf : null, pages, violations };
}
