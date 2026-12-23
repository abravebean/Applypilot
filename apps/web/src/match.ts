/**
 * Resume matching, run only in the visitor's browser. The profile it uses is built from their resume on
 * their device and saved only in that browser's storage; the site never receives it.
 */
import type { MasterResume } from '@applypilot/core/config/schema.ts';
import type { ResumeDraft } from '@applypilot/core/onboard/parse-resume.ts';
import { askedSkills } from '@applypilot/core/ranking/score.ts';
import { currentSkillNames, findSkills, resumeSkillDefs, SKILL_KIND, withImplied } from '@applypilot/core/ranking/skills.ts';
import { fieldOf } from '@applypilot/crawler/src/classify.ts';
import type { Field } from '@applypilot/crawler/src/types.ts';
import { placesFor, type Job } from './shared.ts';
import { studyFields } from './study.ts';

export interface MatchProfile {
  v: 1;
  /** Job titles from the resume, newest first, plus any the person added. */
  titles: string[];
  /** Skill items exactly as the resume lists them (used to recognise skills the built-in list lacks). */
  skillItems: string[];
  /** Every skill found anywhere in the resume, canonical names. */
  skills: string[];
  years: number;
  /** Fields a student or new graduate studies for, when none of their jobs were in them. */
  study?: Field[];
  /** Where they want to work, as typed ("Phoenix, AZ"): the resume's own city until they change it. Empty means anywhere. */
  near?: string;
  /** US states the person wants to work in; empty means anywhere. */
  states: string[];
  remoteOk: boolean;
}

export const profileFromDraft = (d: ResumeDraft): MatchProfile => profileFromMaster(d.master, d.experienceYears);

/** The lines only a section of the resume's own holds. */
export const ownLines = (m: MasterResume): string[] => (m.sections ?? []).flatMap((s) => (s.kind === 'other' ? (s.lines ?? []).map((l) => l.text) : []));

/** The profile a resume gives by itself, before the person changes anything on the review screen. */
export function profileFromMaster(m: MasterResume, years: number, now = new Date()): MatchProfile {
  const skillItems = m.skills.flatMap((s) => s.items).filter(Boolean);
  const text = [
    ...m.summaries.map((s) => s.text),
    ...skillItems,
    ...m.experience.flatMap((e) => [e.title, ...e.bullets.map((b) => b.text)]),
    ...m.projects.flatMap((p) => [p.detail ?? '', ...p.bullets.map((b) => b.text)]),
    ...m.certifications,
    // A skills section written as sentences, volunteering, coursework: the resume names those skills too.
    ...ownLines(m),
  ].join('\n');
  // Only skills the resume itself names. Implied ones (PostgreSQL → SQL) are added at scoring time, never shown as "on your resume".
  const skills = findSkills(text, resumeSkillDefs(skillItems));
  const titles = [...new Set(m.experience.map((e) => e.title.trim()).filter(Boolean))].slice(0, 6);
  const study = studyFields(m.education, now);
  return {
    v: 1,
    titles,
    skillItems,
    skills: [...skills].sort(),
    years,
    ...(study.length ? { study } : {}),
    ...(m.contact.location ? { near: m.contact.location } : {}),
    states: [],
    remoteOk: true,
  };
}

export type SkillSource = 'skills' | 'experience' | 'projects';

/**
 * Where on the resume each skill shows up: its Skills list, the work experience, or the projects. A skill can
 * be in several. Same detection as `profileFromDraft`, just run on each section's own text.
 */
export function skillSources(m: MasterResume): Map<string, Set<SkillSource>> {
  const items = m.skills.flatMap((s) => s.items).filter(Boolean);
  const defs = resumeSkillDefs(items);
  const parts: Array<[SkillSource, string]> = [
    ['skills', items.join('\n')],
    ['experience', m.experience.flatMap((e) => [e.title, ...e.bullets.map((b) => b.text)]).join('\n')],
    ['projects', m.projects.flatMap((p) => [p.name, p.detail ?? '', ...p.bullets.map((b) => b.text)]).join('\n')],
  ];
  const out = new Map<string, Set<SkillSource>>();
  for (const [source, text] of parts) {
    for (const name of findSkills(text, defs)) out.set(name, (out.get(name) ?? new Set()).add(source));
  }
  return out;
}

const LEVEL_WORDS = /\b(senior|sr|junior|jr|lead|principal|staff|intern|associate|assistant|i{1,3}|iv|\d)\b/gi;
const STOP = new Set(['and', 'of', 'the', 'for', 'to', 'in', 'a', 'an', '&', '-', 'with']);
const contentWords = (t: string) =>
  new Set(t.toLowerCase().replace(LEVEL_WORDS, ' ').split(/[^a-z0-9+#]+/).filter((w) => w.length > 1 && !STOP.has(w)));

/** A title's words, whole and for its core role ("Registered Nurse" in "Registered Nurse, Telemetry"). */
interface TitleWords {
  all: Set<string>;
  core: Set<string>;
}
/** Remembered per title: the list scores every job, and thousands of them share a title. */
const TITLE_WORDS = new Map<string, TitleWords>();
function titleWords(title: string): TitleWords {
  let w = TITLE_WORDS.get(title);
  if (!w) TITLE_WORDS.set(title, (w = { all: contentWords(title), core: contentWords(title.split(/\s*[,(|–—-]\s+|\s*[,(|]\s*/)[0] ?? title) }));
  return w;
}

const sharedWords = (a: string, b: string) => [...titleWords(a).all].filter((w) => titleWords(b).all.has(w)).length;
const ADVANCED = /\b(crna|(nurse )?anesthetist|nurse practitioner|aprn|[a-z]*np|nurse midwife|physician assistant|pa-c)\b/i;
/** 0..1: how close a posting's title is to a title the person has held. */
export function titleFit(jobTitle: string, titles: string[], myFields: Set<Field>, jobField: Field): number {
  const overlap = (a: Set<string>, b: Set<string>) => {
    if (!a.size || !b.size) return 0;
    let shared = 0;
    for (const w of a) if (b.has(w)) shared++;
    return shared / Math.min(a.size, b.size);
  };
  const job = titleWords(jobTitle);
  let best = 0;
  for (const t of titles) {
    const mine = titleWords(t);
    best = Math.max(best, overlap(mine.all, job.all), overlap(mine.core, job.core));
  }
  // One shared word across lines of work is a coincidence: "Retail Associate" and "Solution Architect - Retail".
  if (best > 0.4 && jobField !== 'other' && !myFields.has(jobField) && !titles.some((t) => sharedWords(t, jobTitle) > 1 || titleWords(t).core.size === titleWords(jobTitle).core.size)) best = 0.4;
  // A Certified Registered Nurse Anesthetist shares a registered nurse's words but needs another license.
  if (ADVANCED.test(jobTitle) && !titles.some((t) => ADVANCED.test(t))) best = Math.min(best, 0.4);
  else if (best < 0.6 && myFields.has(jobField) && jobField !== 'other') best = Math.max(best, 0.6);
  return Math.min(1, best);
}

function seniorityFit(job: Pick<Job, 'yearsMin' | 'level'>, years: number): number {
  let s = job.yearsMin === null ? 0.8 : job.yearsMin <= years ? 1 : Math.max(0, 1 - 0.3 * (job.yearsMin - years));
  if (job.level === 'lead' && years < 5) s -= 0.4;
  else if (job.level === 'senior' && years < 3) s -= 0.3;
  else if (job.level === 'intern' && years >= 2) s -= 0.5;
  return Math.max(0, s);
}

/** The state of the place they typed, worked out once per profile. */
const HOME = new WeakMap<MatchProfile, string>();
export function homeState(p: MatchProfile): string {
  let home = HOME.get(p);
  if (home === undefined) HOME.set(p, (home = p.near ? (placesFor(p.near, [])[0]?.slice(-2) ?? '') : ''));
  return home;
}

function locationFit(job: Pick<Job, 'workplace' | 'states' | 'country'>, p: MatchProfile): number {
  if (job.country === 'intl') return 0;
  if (job.workplace === 'remote') return p.remoteOk ? 1 : 0.5;
  if (!p.states.length) {
    const home = homeState(p);
    return !home ? 0.8 : job.states.includes(home) ? 1 : 0.5;
  }
  return job.states.some((s) => p.states.includes(s)) ? 1 : 0.1;
}

export interface Match {
  score: number;
  /** The skill-keyword match on its own, 0..100 (the weighted share of asked skills the resume has),
   *  before title, seniority and location fold into `score`. Shown in the lab's "Skill keywords" panel. */
  skillScore: number;
  matched: string[];
  missing: string[];
  /** True once the full posting text was used; false for the quick, title-and-tags estimate. */
  full: boolean;
}

const W = { skills: 40, title: 30, seniority: 20, location: 10 };
/** Postings naming fewer skills than this give proportionally less skill credit (one tool is weak evidence). */
const MIN_EVIDENCE = 3;

/**
 * A job in another line of work isn't a fit however senior or nearby it is: when neither the title nor
 * the field matches anything the person has done, the score is cut to 40% of the sum.
 */
export const OFF_FIELD = 0.4;

/** The skill-keyword match alone, 0..100. Never a perfect 100 while an asked skill is unmatched, so it
 *  can't read "100" next to, say, "11 of 13 skills". */
const skillScoreOf = (part: number, missingCount: number) => {
  const s = Math.round(part * 100);
  return missingCount > 0 ? Math.min(99, s) : s;
};

function combine(skillPart: number, job: Job, p: MatchProfile, myFields: Set<Field>): number {
  let title = titleFit(job.title, p.titles, myFields, job.field);
  let seniority = seniorityFit(job, p.years);
  const studying = studiesFor(job, p, myFields);
  if (studying) {
    // Years behind a counter are not years in the field they study: they start there new, and first jobs are the fit.
    const first = job.level === 'intern' || job.level === 'entry';
    title = Math.max(title, first ? 0.9 : 0.6);
    seniority = first && !job.yearsMin ? 1 : seniorityFit(job, 0);
  }
  const sum = W.skills * skillPart + W.title * title + W.seniority * seniority + W.location * locationFit(job, p);
  const offField = title < 0.3 && !myFields.has(job.field) && !studying;
  return Math.round(offField ? sum * OFF_FIELD : sum);
}

export const fieldsOf = (p: MatchProfile) => new Set(p.titles.map(fieldOf));

/** Whether a job is in what the person studies (or just finished) and they have not worked in that field yet. */
export const studiesFor = (job: Pick<Job, 'field'>, p: MatchProfile, myFields: Set<Field>): boolean => !!p.study?.includes(job.field) && !myFields.has(job.field);

/** The person's skills with the ones they imply, worked out once per profile (the list scores every job). */
const MINE = new WeakMap<MatchProfile, Set<string>>();
const scoringSkills = (p: MatchProfile) => {
  let mine = MINE.get(p);
  if (!mine) MINE.set(p, (mine = withImplied(currentSkillNames(p.skills))));
  return mine;
};
/** The skills on the resume itself, without implied ones: what a page may say the person has. */
const OWN = new WeakMap<MatchProfile, Set<string>>();
export function listedSkills(job: Pick<Job, 'skills'>, p: MatchProfile): { have: number; of: number } {
  let own = OWN.get(p);
  if (!own) OWN.set(p, (own = currentSkillNames(p.skills)));
  return { have: job.skills.filter((s) => own.has(s)).length, of: job.skills.length };
}
/** A tool, license or certification counts fully; a general kind of work ("customer service") counts half. */
const kindWeight = (skill: string) => (SKILL_KIND.get(skill) === 'practice' ? 0.5 : 1);

/** Fast estimate for every job, from the title and the skills the index lists. */
export function quickMatch(job: Job, p: MatchProfile, myFields = fieldsOf(p)): Match {
  const mine = scoringSkills(p);
  const matched: string[] = [];
  const missing: string[] = [];
  let total = 0;
  let got = 0;
  for (const skill of job.skills) {
    const w = kindWeight(skill);
    total += w;
    if (mine.has(skill)) {
      got += w;
      matched.push(skill);
    } else missing.push(skill);
  }
  const part = total === 0 ? 0.4 : (got / total) * Math.min(1, total / MIN_EVIDENCE);
  return { score: combine(part, job, p, myFields), skillScore: skillScoreOf(part, missing.length), matched, missing, full: false };
}

/**
 * The real score once a posting's full text is loaded: skills weighted by where they appear
 * (requirements count more than nice-to-haves), including skills from the person's own resume
 * that the built-in list doesn't know ("Epic EHR", "QuickBooks").
 */
export function fullMatch(job: Job, description: string, p: MatchProfile, myFields = fieldsOf(p)): Match {
  const extra = resumeSkillDefs(p.skillItems);
  const asked = askedSkills(job.title, description, extra, job.company);
  const mine = scoringSkills(p);
  let total = 0;
  let got = 0;
  const matched: Array<[string, number]> = [];
  const missing: Array<[string, number]> = [];
  for (const [skill, ctx] of asked) {
    const w = ctx * kindWeight(skill);
    total += w;
    if (mine.has(skill)) {
      got += w;
      matched.push([skill, w]);
    } else missing.push([skill, w]);
  }
  const part = total === 0 ? 0.4 : (got / total) * Math.min(1, total / MIN_EVIDENCE);
  const by = (a: [string, number], b: [string, number]) => b[1] - a[1] || a[0].localeCompare(b[0]);
  return { score: combine(part, job, p, myFields), skillScore: skillScoreOf(part, missing.length), matched: matched.sort(by).map((m) => m[0]), missing: missing.sort(by).map((m) => m[0]), full: true };
}
