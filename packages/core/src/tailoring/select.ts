import type { MasterResume } from '../config/schema.ts';
import { postingTerms } from '../ranking/keyword-scan.ts';
import { hasLiteral, normalizeText } from '../ranking/recruiter-scan.ts';
import { askedSkills } from '../ranking/score.ts';
import { askLines } from '../ranking/sections.ts';
import { findSkills as findSkillsBase, type SkillDef } from '../ranking/skills.ts';
import { pageSections } from './layout.ts';
import type { Bullet, TailoredResume } from './types.ts';

/**
 * Rules-only tailoring: picks and orders master content by relevance to the
 * posting. It never writes text; it only chooses among verbatim master lines.
 */
export interface SelectOptions {
  maxBulletsPerRole: number;
  /** Industry words (rules.scoring.domain_keywords); bullets sharing them with the posting rank higher. */
  domainKeywords?: string[];
  /** The person's own resume skills as extra dictionary entries (non-QA profiles). */
  extraSkills?: readonly SkillDef[];
  /** Which roles get full bullets; the rest get one. Default: the QA rule (isCoreRole). See coreRoleFor. */
  coreRole?: (title: string) => boolean;
}

export interface Selection {
  resume: TailoredResume;
  /** Relevance per bullet, keyed "<roleOrProjectId>:<bulletId>". */
  relevance: Map<string, number>;
  /** Approved summaries shorter than the chosen one, shortest last, for fitting the page. */
  shorterSummaries: Array<{ id: string; text: string }>;
}

/** Roles that show QA/engineering work. Others (e.g. support) contribute at most one bullet. */
const CORE_ROLE = /\b(qa|quality|test|tester|testing|sdet|engineer|developer|analyst|automation)\b/i;
export const isCoreRole = (title: string) => CORE_ROLE.test(title);

/** Title words that say nothing about the kind of work. */
const LEVEL_WORDS = new Set(['senior', 'sr', 'junior', 'jr', 'lead', 'staff', 'principal', 'i', 'ii', 'iii', 'iv', 'the', 'and', 'of', 'for']);

/**
 * Which of a person's roles are their main line of work, so those get full bullets on a tailored resume.
 * QA profiles keep the built-in QA rule. Everyone else: a role is main when its title shares a real word
 * with one of their target titles ("Registered Nurse, Telemetry" for a "Registered Nurse" search). When none
 * of their roles match (a career change), every role counts, so the resume is never cut to one line per job.
 */
export function coreRoleFor(
  targets: { role_family?: 'qa' | 'custom'; search_terms: string[] },
  roleTitles: string[],
): (title: string) => boolean {
  if ((targets.role_family ?? 'qa') === 'qa') return isCoreRole;
  const words = (t: string) => t.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 2 && !LEVEL_WORDS.has(w));
  const wanted = new Set(targets.search_terms.flatMap(words));
  const matches = (title: string) => words(title).some((w) => wanted.has(w));
  return roleTitles.some(matches) ? matches : () => true;
}
/** A line's first word, lowercased ("Ran 20 SQL checks" → "ran"): the action word a reader sees down the page. */
export const leadWord = (text: string) => (/^[^A-Za-z]*([A-Za-z][\w'-]*)/.exec(text)?.[1] ?? '').toLowerCase();
/** A change someone can picture: a percent, money, "from 10 days to 6". */
const RESULT = /\d\s?%|\$\s?\d|\bfrom \S*\d.*\bto \S*\d|\b(?:cut|reduc\w+|sav(?:ed|ing)|rais(?:ed|ing)|grew|increas\w+|halved|doubled)\b.*\d/i;
/** What a line earns for a number that shows its size or its result. "Supervise 1 clerk" earns nothing. */
export const measured = (text: string): number => (RESULT.test(text) ? 0.5 : /\d{2,}|[3-9]/.test(text) ? 0.3 : 0);
const DOMAIN_BONUS = 0.5;
/** What a skill is worth in a bullet once an earlier bullet has shown it. */
const REPEAT_WEIGHT = 0.5;
/** What the posting's own words are worth in a bullet, beside the skills they name: a keyword search looks for them. */
const TERM_WEIGHT = { hard: 0.4, soft: 0.1 };
/** What a line loses for opening with a word another job already opened a line with, and one of its own job. */
const LEAD_ELSEWHERE = 0.4;
const LEAD_HERE = 0.8;
/** No first word opens more lines than this under one job, or one more when that line alone shows something asked for. */
export const MAX_SAME_LEAD = 2;

const STOPWORDS = new Set(
  'with that this from they their have will your into each about using across before after while within team teams work working build building'.split(' '),
);

function tokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9+#.]+/)
      .map((t) => t.replace(/^\.+|\.+$/g, '')) // "playwright." → "playwright"; keeps "node.js"
      .filter((t) => t.length >= 4 && !STOPWORDS.has(t)),
  );
}

/** What a federal resume says of a job for the government alone: its pay, hours, grade and a supervisor's phone. */
const FORM_LINE = /^(?:salary|hours(?: worked)? per week|series|pay plan|supervisor(?: name| phone)?(?: \([^)]*\))?)\s*:\s*\S|^(?:ok|okay|may (?:we|i)) (?:to )?contact\b.*\b(?:supervisor|employer)\b/i;

/** The same lines with none right after another that opens with the same word, where another line can go between. */
export function spreadLeads(bullets: Bullet[]): Bullet[] {
  const left = [...bullets];
  const out: Bullet[] = [];
  while (left.length) {
    const last = out.length ? leadWord(out.at(-1)!.text) : '';
    const at = last ? left.findIndex((b) => leadWord(b.text) !== last) : 0;
    out.push(...left.splice(Math.max(0, at), 1));
  }
  return out;
}

/** Lines under one subheading stay together: first those under none, then each subheading, its best line deciding the order. */
export function bySubheading(bullets: Bullet[]): Bullet[] {
  if (!bullets.some((b) => b.under)) return bullets;
  const order = [undefined, ...new Set(bullets.flatMap((b) => (b.under ? [b.under] : [])))];
  return order.flatMap((under) => bullets.filter((b) => (b.under || undefined) === under));
}

/** An objective: what the person wants, not what they bring. */
const OBJECTIVE = /^(?:objective:?\s*)?(?:to (?:obtain|secure|find|get|gain|land|work|pursue)\b|(?:i am |i'm |currently )?(?:seeking|looking for)\b)/i;
/** The job an objective names: "a position as a nursing assistant where", "a cashier position". */
const NAMED_JOB = /\b(?:position|job|role|work|career|employment) as (?:an? )?([a-z][a-z /-]+?)(?= where| with| at| in| that| to|[.,;]|$)|\b(?:an?|the) ([a-z][a-z /-]*?) (?:position|job|role)\b/i;
/** Words beside "position" that name no job. */
const ANY_JOB = /^(?:full|part|time|entry|level|new|stable|steady|challenging|rewarding|long|term|permanent|temporary|growth|oriented|professional|responsible|and|or|the|good|great|suitable|career|company|summer|remote|in|at|with|my|next|an?|position|job|role|team|member|based|related)$/;
const SHORT_TITLES: Record<string, string> = { cna: 'certified nursing assistant', stna: 'nursing assistant', hha: 'home health aide', rn: 'registered nurse', lpn: 'practical nurse', cdl: 'truck driver', csr: 'customer service representative', qa: 'quality assurance', hr: 'human resources', swe: 'software engineer' };
/**
 * An objective written for another job ("a position as a nursing assistant", sent to a hotel) or another employer says the
 * resume was meant for someone else. It is left off that page; any other summary stays.
 */
export function forAnotherJob(summary: string, job: Pick<JobText, 'title' | 'company'>): boolean {
  const text = summary.trim();
  if (!OBJECTIVE.test(text)) return false;
  const words = (t: string) => t.toLowerCase().split(/[^a-z]+/).flatMap((w) => [w, ...(SHORT_TITLES[w]?.split(' ') ?? [])]).filter((w) => w.length > 1).map((w) => w.replace(/s$/, ''));
  const employer = /\b(?:position|job|role|career|work|employment)\b[^.]*?\b(?:at|with) ((?:[A-Z][\w&'’.-]*\s?)+)/.exec(text)?.[1];
  if (employer && job.company && !words(employer).some((w) => words(job.company!).includes(w))) return true;
  const named = NAMED_JOB.exec(text);
  const wanted = words(named?.[1] ?? named?.[2] ?? '').filter((w) => !ANY_JOB.test(w));
  return wanted.length > 0 && !wanted.some((w) => words(job.title).includes(w));
}

export interface JobText {
  title: string;
  descriptionText: string;
  /** The employer, whose own name and story are not asks. */
  company?: string;
}

export function selectResume(master: MasterResume, job: JobText, opts: SelectOptions): Selection {
  const extra = opts.extraSkills ?? [];
  const findSkills = (text: string) => findSkillsBase(text, extra);
  const asked = askedSkills(job.title, job.descriptionText, extra, job.company);
  const terms = postingTerms(job.title, job.descriptionText, job.company).filter((t) => t.kind !== 'title');
  // Only the job's own lines: words of the company's story, the perks or a legal notice say nothing about fit.
  const asks = [job.title, ...askLines(job.descriptionText, job.company).map((l) => l.text)].join('\n');
  const jobTokens = tokens(asks);
  const relevance = new Map<string, number>();

  const domainRe = (opts.domainKeywords ?? []).map((k) => new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?\\b`, 'i'));
  const postingDomain = domainRe.some((re) => re.test(asks));

  /** What a bullet earns apart from skills: words shared with the posting, a measurable result, same-industry work. */
  const rest = (text: string): number => {
    let shared = 0;
    for (const t of tokens(text)) if (jobTokens.has(t)) shared++;
    let s = 0.1 * shared;
    // When the posting gives little signal, measurable results and same-industry work still stand out.
    s += measured(text);
    if (postingDomain && domainRe.some((re) => re.test(text))) s += DOMAIN_BONUS;
    return s;
  };

  // A skill the posting asks for counts in full the first time a bullet shows it and for less after that, so
  // the one line that names a required skill is kept ahead of another line about a skill already shown.
  const shown = new Set<string>();
  // First words already shown in an earlier role or project.
  const leadsShown = new Set<string>();
  const pick = (ownerId: string, bullets: Bullet[], max: number): Bullet[] => {
    const pool = bullets.map((b) => {
      const norm = normalizeText(b.text);
      return {
        b,
        skills: [...findSkills(b.text)].filter((skill) => asked.has(skill)),
        terms: terms.filter((t) => [t.term, ...(t.variants ?? [])].some((x) => hasLiteral(norm, x))),
        rest: rest(b.text),
        lead: leadWord(b.text),
      };
    });
    type Row = (typeof pool)[number];
    const leads = new Map<string, number>();
    const seen = (key: string) => (shown.has(key) ? REPEAT_WEIGHT : 1);
    /** Shows something the posting asks for that no line picked so far does. */
    const isNew = (row: Row) => row.skills.some((x) => !shown.has(x)) || row.terms.some((t) => t.kind === 'hard' && !shown.has(`"${t.term}`));
    const worth = (row: Row) =>
      row.rest +
      row.skills.reduce((n, skill) => n + asked.get(skill)! * seen(skill), 0) +
      row.terms.reduce((n, t) => n + (t.kind === 'soft' ? TERM_WEIGHT.soft : TERM_WEIGHT.hard) * seen(`"${t.term}`), 0) -
      (row.lead && leads.has(row.lead) ? LEAD_HERE : row.lead && leadsShown.has(row.lead) ? LEAD_ELSEWHERE : 0);
    const out: Bullet[] = [];
    while (pool.length > 0 && out.length < max) {
      // Two bullets in one job open with the same word only when the second shows something asked for that nothing
      // else on the page does: a repeated "Built" costs less than a missing required skill.
      const open = pool.filter((row) => !row.lead || !leads.has(row.lead) || (leads.get(row.lead)! <= MAX_SAME_LEAD && isNew(row)));
      if (open.length === 0) break;
      // The most relevant bullet left; the earlier one on a tie (resume order).
      let row = open[0]!;
      let bestWorth = worth(row);
      for (const r of open) {
        const w = worth(r);
        if (w > bestWorth) {
          row = r;
          bestWorth = w;
        }
      }
      pool.splice(pool.indexOf(row), 1);
      relevance.set(`${ownerId}:${row.b.id}`, bestWorth);
      for (const skill of row.skills) shown.add(skill);
      for (const t of row.terms) shown.add(`"${t.term}`);
      if (row.lead) leads.set(row.lead, (leads.get(row.lead) ?? 0) + 1);
      out.push({ ...row.b });
    }
    for (const lead of leads.keys()) leadsShown.add(lead);
    for (const row of pool) relevance.set(`${ownerId}:${row.b.id}`, worth(row));
    return bySubheading(spreadLeads(out));
  };

  // Summary: the approved one naming the most of what the posting asks for, but
  // judged on skills only (a long summary should not win on word overlap), shorter on ties.
  const skillScore = (text: string) => [...findSkills(text)].reduce((n, s) => n + (asked.get(s) ?? 0), 0);
  const approved = master.summaries.filter((s) => s.approved);
  const ranked = approved
    .map((s, i) => ({ s, r: skillScore(s.text), i }))
    .sort((a, b) => b.r - a.r || a.s.text.length - b.s.text.length || a.i - b.i);
  const summary = ranked[0]!.s;
  const shorterSummaries = approved
    .filter((s) => s.text.length < summary.text.length && !forAnotherJob(s.text, job))
    .sort((a, b) => b.text.length - a.text.length)
    .map((s) => ({ id: s.id, text: s.text }));

  // Skills: categories stay in master order; within each, what the posting asks for comes first.
  const itemWeight = (item: string) => Math.max(0, ...[...findSkills(item)].map((s) => asked.get(s) ?? 0));
  const skills = master.skills.map((group) => ({
    category: group.category,
    items: group.items
      .map((item, i) => ({ item, w: itemWeight(item), i }))
      .sort((a, b) => b.w - a.w || a.i - b.i)
      .map((x) => x.item),
  }));

  const roles = master.experience.map((e) => ({
    id: e.id,
    title: e.title,
    company: e.company,
    location: e.location,
    start: e.start,
    end: e.end,
    ...(e.dates ? { dates: e.dates } : {}),
    ...(e.detail ? { detail: e.detail } : {}),
    bullets: pick(e.id, e.bullets.filter((b) => !FORM_LINE.test(b.text)), (opts.coreRole ?? isCoreRole)(e.title) ? opts.maxBulletsPerRole : 1),
  }));
  // Jobs held at the same time have no newer or older one: the one that shows more of what the posting asks for leads
  // (research before the coffee shop, for a data internship). Every other job keeps the resume's order.
  const current = roles.findIndex((e) => e.end !== 'present');
  const now = current < 0 ? roles.length : current;
  const shows = (e: (typeof roles)[number]) => [...findSkills(e.bullets.map((b) => b.text).join('\n'))].reduce((n, skill) => n + (asked.get(skill) ?? 0), 0);
  const experience = [...roles.slice(0, now).sort((a, b) => shows(b) - shows(a)), ...roles.slice(now)];

  return {
    resume: {
      contact: { ...master.contact },
      summary: { id: summary.id, text: forAnotherJob(summary.text, job) ? '' : summary.text },
      skills,
      experience,
      projects: master.projects.map((p) => ({ id: p.id, name: p.name, url: p.url, ...(p.detail ? { detail: p.detail } : {}), bullets: pick(p.id, p.bullets, 2) })),
      certifications: [...master.certifications],
      education: master.education.map((e) => e.line),
      sections: pageSections(master),
    },
    relevance,
    shorterSummaries,
  };
}

/**
 * Removes the single least relevant bullet to help the page fit. Ties go to the
 * role with the most bullets, so no one job is gutted. Roles keep at least
 * `minPerRole` bullets (non-QA roles 1); one project bullet is kept until
 * every role is at its minimum. Returns null when nothing more can be removed.
 */
export function trimOneBullet(
  resume: TailoredResume,
  relevance: Map<string, number>,
  minPerRole: number,
  coreRole: (title: string) => boolean = isCoreRole,
): TailoredResume | null {
  type Candidate = { kind: 'project' | 'role'; owner: number; idx: number; r: number; size: number };
  const roleCandidates: Candidate[] = [];
  resume.experience.forEach((e, owner) => {
    const min = coreRole(e.title) ? minPerRole : Math.min(1, minPerRole);
    if (e.bullets.length <= min) return;
    e.bullets.forEach((b, idx) =>
      roleCandidates.push({ kind: 'role', owner, idx, r: relevance.get(`${e.id}:${b.id}`) ?? 0, size: e.bullets.length }),
    );
  });
  const projectBullets = resume.projects.reduce((n, p) => n + p.bullets.length, 0);
  const projectCandidates: Candidate[] = [];
  resume.projects.forEach((p, owner) =>
    p.bullets.forEach((b, idx) =>
      projectCandidates.push({ kind: 'project', owner, idx, r: relevance.get(`${p.id}:${b.id}`) ?? 0, size: p.bullets.length }),
    ),
  );
  // Protect the best project bullet while roles can still give something up.
  const keepOneProject = roleCandidates.length > 0 && projectBullets > 0;
  const projectPool = keepOneProject
    ? projectCandidates.sort((a, b) => b.r - a.r || a.owner - b.owner || a.idx - b.idx).slice(1)
    : projectCandidates;
  const candidates = [...roleCandidates, ...projectPool];
  if (candidates.length === 0) return trimOneSectionLine(resume);
  candidates.sort((a, b) => a.r - b.r || b.size - a.size || b.owner - a.owner || b.idx - a.idx);
  const drop = candidates[0]!;
  const next: TailoredResume = structuredClone(resume);
  const list = drop.kind === 'project' ? next.projects[drop.owner]!.bullets : next.experience[drop.owner]!.bullets;
  list.splice(drop.idx, 1);
  // A project none of whose lines are left goes with them; one the resume only names has none to lose.
  if (drop.kind === 'project' && !list.length) next.projects.splice(drop.owner, 1);
  return next;
}

/**
 * When no job or project line is left to give up, the last bullet of the last section of the resume's own kind
 * (Clubs, Volunteering, Activities) goes, so those sections shrink before the page gives up. Their other lines and
 * headings stay. Null when there is none.
 */
function trimOneSectionLine(resume: TailoredResume): TailoredResume | null {
  const sections = resume.sections ?? [];
  for (let s = sections.length - 1; s >= 0; s--) {
    const lines = sections[s]!.kind === 'other' ? (sections[s]!.lines ?? []) : [];
    const at = lines.findLastIndex((l) => l.bullet);
    if (at < 0) continue;
    const next: TailoredResume = structuredClone(resume);
    next.sections![s]!.lines!.splice(at, 1);
    return next;
  }
  return null;
}
