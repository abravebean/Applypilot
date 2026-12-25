/**
 * Resume matching, run only in the visitor's browser. The profile it uses is built from their resume on
 * their device and saved only in that browser's storage; the site never receives it.
 */
import type { MasterResume } from '@applypilot/core/config/schema.ts';
import type { ResumeDraft } from '@applypilot/core/onboard/parse-resume.ts';
import { askedSkills } from '@applypilot/core/ranking/score.ts';
import { currentSkillNames, findSkills, resumeSkillDefs, SKILL_KIND, withImplied } from '@applypilot/core/ranking/skills.ts';
import { workGap } from './twins.ts';
import { fieldOf } from '@applypilot/crawler/src/classify.ts';
import type { Field } from '@applypilot/crawler/src/types.ts';
import { otherNames } from './everyday.ts';
import { FLAG, placesFor, type Job } from './shared.ts';
import { studyFields } from './study.ts';
import { englishSkills, englishTitle } from '@applypilot/core/onboard/spanish.ts';
import { NOT_WORK } from '@applypilot/core/onboard/years.ts';
import { wantedTitles, withoutWishes } from './wanted.ts';

export interface MatchProfile {
  v: 1;
  /** Job titles from the resume, newest first, plus any the person added. */
  titles: string[];
  /** Those of `titles` they want no more jobs like. Still held: years, skills and licenses count as before. */
  skip?: string[];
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

/** The job a license is for, when no title on the resume is that job: a nurse just out of school has worked as an aide, and wants nursing. */
const LICENSE_JOBS: ReadonlyArray<readonly [held: RegExp, job: string, titled: RegExp]> = [
  [/\bRN\b|\bregistered nurse\b/i, 'Registered Nurse', /\b(?:RN|nurse(?! aide| assistant| tech)|nursing (?:manager|director|supervisor))\b/i],
  [/\b(?:LPN|LVN)\b|\blicensed (?:practical|vocational) nurse\b/i, 'Licensed Practical Nurse', /\b(?:RN|LPN|LVN|nurse(?! aide| assistant| tech))\b/i],
];
function licensedTitles(m: MasterResume, held: string[]): string[] {
  const licenses = [m.contact.headline ?? '', ...m.certifications].filter((l) => !/\b(?:candidate|expected|student|pending|in progress)\b/i.test(l)).join('\n');
  const found = LICENSE_JOBS.find(([license]) => license.test(licenses));
  return found && !held.some((t) => found[2].test(t)) ? [found[1]] : [];
}

/** A title on the resume as jobs are searched for by it: in English, and empty for one that is no job to look for ("Homemaker", a plain "Volunteer"). */
export const searchTitle = (title: string): string => {
  const t = englishTitle(title) ?? title.trim();
  return NOT_WORK.test(t) || /^volunteer$/i.test(t) ? '' : t;
};

/** The profile a resume gives by itself, before the person changes anything on the review screen. */
export function profileFromMaster(m: MasterResume, years: number, now = new Date()): MatchProfile {
  const skillItems = m.skills.flatMap((s) => s.items).filter(Boolean);
  const text = [
    ...m.summaries.map((s) => withoutWishes(s.text)),
    ...skillItems,
    ...m.experience.flatMap((e) => [e.title, ...e.bullets.map((b) => b.text)]),
    ...m.projects.flatMap((p) => [p.detail ?? '', ...p.bullets.map((b) => b.text)]),
    ...m.certifications,
    // A skills section written as sentences, volunteering, coursework: the resume names those skills too.
    ...ownLines(m),
  ].join('\n');
  // Only skills the resume itself names. Implied ones (PostgreSQL → SQL) are added at scoring time, never shown as "on your resume".
  const skills = findSkills([text, ...englishSkills(text)].join('\n'), resumeSkillDefs(skillItems));
  // What the summary says they want next leads; the person sees both in one box and can change them.
  const wanted = wantedTitles(m.summaries.map((s) => s.text).join('\n'));
  // "Ayudante de cocina" is matched as "Kitchen Helper": the postings are in English. The resume keeps its own words.
  const held = m.experience.map((e) => searchTitle(e.title)).filter(Boolean);
  const titles = [...new Set([...wanted, ...licensedTitles(m, held), ...held])].slice(0, 6);
  // Someone leaving teaching for project coordination isn't asking for teaching jobs: those titles start turned off, one tap from back on.
  const next = new Set(wanted.map(fieldOf));
  const skip = wanted.length ? titles.filter((t) => !wanted.includes(t) && !next.has(fieldOf(t))) : [];
  const study = studyFields(m.education, now);
  return {
    v: 1,
    titles,
    ...(skip.length ? { skip } : {}),
    skillItems,
    skills: [...skills].sort(),
    years,
    ...(study.length ? { study } : {}),
    ...(m.contact.location ? { near: m.contact.location } : {}),
    states: [],
    remoteOk: true,
  };
}

/** How the resume itself writes the skills it lists: "cash register" for what matching calls "pos". */
export function asWritten(m: MasterResume): Map<string, string> {
  const out = new Map<string, string>();
  for (const item of m.skills.flatMap((s) => s.items)) {
    const names = [...findSkills(item, resumeSkillDefs([item]))];
    if (names.length === 1 && !out.has(names[0]!)) out.set(names[0]!, item.trim());
  }
  return out;
}

export type SkillSource = 'skills' | 'experience' | 'projects' | 'rest';

/**
 * Where on the resume each skill shows up: its Skills list, the work experience, the projects, or the rest of it. A skill can
 * be in several. Same detection as `profileFromDraft`, just run on each section's own text.
 */
export function skillSources(m: MasterResume): Map<string, Set<SkillSource>> {
  const items = m.skills.flatMap((s) => s.items).filter(Boolean);
  const defs = resumeSkillDefs(items);
  const parts: Array<[SkillSource, string]> = [
    ['skills', items.join('\n')],
    ['experience', m.experience.flatMap((e) => [e.title, ...e.bullets.map((b) => b.text)]).join('\n')],
    ['projects', m.projects.flatMap((p) => [p.name, p.detail ?? '', ...p.bullets.map((b) => b.text)]).join('\n')],
    ['rest', [...m.summaries.map((s) => withoutWishes(s.text)), ...m.certifications, ...ownLines(m)].join('\n')],
  ];
  const out = new Map<string, Set<SkillSource>>();
  for (const [source, text] of parts) {
    for (const name of findSkills(text, defs)) out.set(name, (out.get(name) ?? new Set()).add(source));
  }
  return out;
}

const LEVEL_WORDS = /\b(senior|sr|junior|jr|lead|principal|staff|intern|associate|assistant|i{1,3}|iv|\d)\b/gi;
const STOP = new Set(['and', 'of', 'the', 'for', 'to', 'in', 'a', 'an', '&', '-', 'with']);
/** Two ways to write one job title: "HR Generalist" and "Human Resources Generalist", "RN" and "Registered Nurse". */
const SAME_WORDS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bhuman resources?\b/g, 'hr'],
  [/\brn\b/g, 'registered nurse'],
  [/\bcna\b/g, 'certified nursing assistant'],
  [/\blpn\b/g, 'licensed practical nurse'],
  [/\bhha\b/g, 'home health aide'],
  [/\bsupply chain\b/g, 'supplychain'],
  [/\breal estate\b/g, 'realestate'],
  [/\bpersonal de\b/g, 'equipo de'], // Spanish for "staff", not a personal assistant's word
  [/\bqa\b/g, 'quality assurance'],
  [/\bauto\b/g, 'automotive'],
  [/\badmin\b/g, 'administrative'],
];
const contentWords = (t: string) =>
  new Set(SAME_WORDS.reduce((s, [from, to]) => s.replace(from, to), t.toLowerCase()).replace(LEVEL_WORDS, ' ').split(/[^a-z0-9+#]+/).filter((w) => w.length > 1 && !STOP.has(w)));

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
/**
 * Work only a license holder may do. Without the license on the resume (or a degree in the field under way), a job like
 * this isn't one the person can take, however much else fits: a home health aide's list led with registered nurse jobs.
 */
const LICENSED: ReadonlyArray<readonly [named: RegExp, held: RegExp]> = [
  [/\b(nurse|rn|lpn|lvn|crna|aprn)\b/i, /\b(nurse|rn|lpn|lvn|bsn|crna|aprn)\b/i],
  [/\b((physical|occupational|respiratory|radiation|speech) therapist|speech[- ]language pathologist|slp|pta|cota)\b/i, /\b(therap(ist|y)|pathologist|slp|pta|cota)\b/i],
  [/\b(physicians?|surgeon|psychiatrist|hospitalist|anesthesiologist|cardiologist|radiologist|pediatrician|physician assistant)\b/i, /\b(physicians?|surgeon|psychiatrist|hospitalist|resident|doctor|md|[a-z]+ologist|pediatrician|pa-c)\b/i],
  [/\bpharmacist\b/i, /\bpharmacist\b/i],
  [/\b(dentist|orthodontist|endodontist)\b/i, /\b(dentist|orthodontist|endodontist)\b/i],
  [/\bdental hygienist\b/i, /\bhygienist\b/i],
  [/\bveterinarian\b/i, /\bveterinarian\b/i],
  [/\b(dietitian|dietician)\b/i, /\b(dietitian|dietician|nutritionist)\b/i],
  // "Litigation Associate" is a lawyer: a paralegal shares the word, not the bar card.
  [/\b(attorney|lawyer|(litigation|trademark|patent|corporate law) associate)\b/i, /\b(attorney|lawyer|counsel|bar admission|(litigation|trademark|patent|corporate law) associate)\b/i],
  // A van needs no commercial license; a semi or a roll-off truck does.
  [/(?<!\b(?:non|no|without)[- ])\b(cdl(?! not)|class [ab] driver|class a|roll[- ]?off|tractor[- ]trailer|semi[- ]truck|over the road|otr)\b/i, /\b(cdl|class [ab]|truck driver|tractor[- ]trailer|otr|commercial driver)\b/i],
  [/\b(journeyman|master|licensed) electrician\b/i, /\b(electrician|journeyman)\b/i],
  [/\b(journeyman|master|licensed) plumber\b/i, /\b(plumber|journeyman)\b/i],
];
/** Titles that name a license next to a job that doesn't need it: "CNA / LPN", "Physician Office Receptionist". */
const NOT_THE_HOLDER = /\b(cna|hha|aide|caregiver|medical assistant|certified nursing|receptionist|scheduler|scribe|recruiter|liaison|clerk|coder|biller|billing|secretary|(?<!physician )assistant|coordinator|specialist|technician|tech|manager|representative|sales|support|intern)\b/i;
const LICENSE_CUT = 0.6;
/** Not for someone who studies the field (or just finished): a nursing assistant in nursing school is on the way to the license. */
export function lacksLicense(job: Pick<Job, 'title' | 'field'>, p: MatchProfile): boolean {
  if (NOT_THE_HOLDER.test(job.title) || p.study?.includes(job.field)) return false;
  return LICENSED.some(([named, held]) => named.test(job.title) && ![...p.titles, ...p.skills].some((x) => held.test(x)));
}

/** Fields that hold many kinds of work: a cook and a hotel cleaner, a mechanic and a driver, a claims adjuster and a controller. Being in the same one says little. */
const BROAD: ReadonlySet<Field> = new Set(['trades', 'hospitality', 'healthcare', 'operations', 'engineering', 'admin', 'finance', 'data']);
const SAME_FIELD = 0.6;
const SAME_BROAD_FIELD = 0.35;
const NURSE = /\b(nurses?|nursing|rn|lpn)\b/i;
const ADVANCED = /\b(crna|(nurse )?anesthetist|nurse practitioner|aprn|[a-z]*np|nurse midwife|physician assistant|pa-c)\b/i;
/** Words that name a rank or a role in any line of work: sharing only these, a pharmacy technician and a door technician share no work. */
const ANY_WORK = new Set('technician tech worker specialist supervisor manager director coordinator representative rep agent operator clerk officer consultant administrator executive advisor member team crew attendant aide helper handler trainee professional head vice president general shift part full time day night engineer analyst'.split(' '));
/** Engineers and analysts move between lines of work more than technicians do. */
const MOVES = new Set(['engineer', 'analyst']);
/** What a title says the person is: "assistant" in "Production Assistant", "designer" in "Senior Designer, Wovens"; '' when it only names the place of work ("Security"). */
const ROLES: ReadonlyArray<readonly [name: string, words: RegExp]> = [
  ['expert', /\b(engineer|analyst|scientist|architect|administrator|consultant|advisor|adjuster|examiner|underwriter)s?$/],
  ['boss', /\b(supervisor|manager|director|head|foreman|president|superintendent|executive)s?$/],
  ['helper', /\b(assistant|aide|helper|technician|tech|trainee)s?$/],
  ['staff', /\b(associate|clerk|attendant|officer|guard|worker|member|crew|handler|agent|representative|rep|cashier|operator)s?$/],
  ['desk', /\b(scheduler|receptionist|coder|biller|secretary)s?$/],
  ['teacher', /\b(instructor|trainer|teacher|educator)s?$/],
  ['specialist', /\b(specialist|coordinator|generalist|professional)s?$/],
];
const roleOfTitle = new Map<string, string>();
function roleIn(title: string): string {
  let role = roleOfTitle.get(title);
  if (role === undefined) {
    const name = (title.split(/\s*[,(|–—/]\s*|\s+-\s*|-\s+/)[0] ?? title).toLowerCase().replace(/-/g, ' ').replace(/\b(i{1,3}|iv|v|\d+|part|full|time|remote|senior|sr|junior|jr|lead)\b/g, ' ').trim();
    roleOfTitle.set(title, (role = (ROLES.find(([, words]) => words.test(name)) ?? ROLES.find(([, words]) => words.test(name.split(' ')[0]!)))?.[0] ?? ''));
  }
  return role;
}
/** Titles whose shared word is only the topic ("medical" in "Medical Billing Specialist" and "Medical Assistant", "sales" in "Sales Engineer" and "Sales Associate") name different jobs. */
const TOPIC_ONLY = 0.5;
/** Office help goes by any of these. */
const ANY_ROLE = /\b(administrative|office|clerical|data entry|front desk|customer service|customer support)\b/i;
function topicOnly(mine: string, job: string): boolean {
  const [a, b] = [roleIn(mine), roleIn(job)];
  if (a === b || !a || (a !== 'boss' && ANY_ROLE.test(mine))) return false;
  if (a !== 'expert' && a !== 'boss' && !b) return false;
  const [x, y] = [titleWords(mine).core, titleWords(job).core];
  return [...x].filter((w) => y.has(w) && !ANY_WORK.has(w)).length <= 1;
}
/**
 * "Medical Assistant" and "Medical Planner", "Dental Assistant" and "Dental Hygienist": the word that says what the
 * person does ("assistant") counts as a rank elsewhere, so only the topic was left to compare. Office help is one
 * job under many names and is left alone.
 */
const HELPER = /\b(?:assistant|asst|aide)\b/i;
const HELPS = /\b(?:assistant|asst|aide|helper|associate|attendant|staff|team member|crew|worker|secretary|ma|cma|rma|cna|sta)\b/i;
const helperOnly = (mine: string, job: string) => HELPER.test(mine) && !HELPS.test(job) && !ANY_ROLE.test(mine) && !/\bexecutive\b/i.test(mine);
/** "Designer" alone, or "Designer, Upholstery", for an interior designer: the same craft, maybe not the same kind of it. */
const CRAFT = new Set(['designer', 'architect', 'developer', 'writer', 'artist', 'teacher', 'instructor', 'coach']);
const CRAFT_ONLY = 0.75;
const craftOnly = (mine: Set<string>, job: Set<string>) => mine.size > 1 && ((s) => s.length === 1 && CRAFT.has(s[0]!))([...mine].filter((w) => job.has(w)));
/** "Project Manager" for a construction project manager, "Cook" for a line cook: likely theirs, after the jobs that say so. */
const KIND_UNSAID = 0.95;
const kindUnsaid = (mine: Set<string>, job: Set<string>) => [...mine].some((w) => !job.has(w) && !ANY_WORK.has(w));

function overlap(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  const shared = [...a].filter((w) => b.has(w));
  if (!shared.length) return 0;
  if (shared.every((w) => ANY_WORK.has(w)) && !(shared.length === a.size && a.size === b.size)) {
    const bare = [a, b].some((s) => [...s].every((w) => ANY_WORK.has(w)));
    return bare ? 0.4 : shared.some((w) => MOVES.has(w)) ? 0.3 : 0.2;
  }
  return shared.length / Math.min(a.size, b.size);
}
/** Each word a job's name adds to the person's title narrows it: "Recruiting Operations Manager" is not quite an Operations Manager. */
const NARROWER = 0.05;
/** Words for hours, not work. */
const HOURS = new Set(['part', 'full', 'time', 'day', 'night', 'shift', 'weekend', 'evening', 'overnight', 'prn', 'temporary', 'seasonal', 'remote', 'hybrid', 'contract', '1st', '2nd', '3rd']);
const narrowed = (mine: Set<string>, job: Set<string>, elsewhere: boolean) => {
  const more = [...job].filter((w) => !mine.has(w) && !HOURS.has(w)).length;
  return (1 - NARROWER * Math.min(3, more)) * (more && elsewhere ? OTHER_FIELD : 1);
};
/** The person's title is there only with the words after the job's name ("Benefits Manager | Trevor Project"): that names a team or a client. */
const AFTER_NAME = 0.75;
/** And more so when the added words put it in a line of work the person has not been in. */
const OTHER_FIELD = 0.85;
/** The first title is the one they hold now or want next; each one after it counts a little less. */
const byOrder = (i: number) => Math.max(0.8, 1 - 0.08 * i);
/** The other names of the jobs a person has held, worked out once per list of titles. */
const ALSO = new WeakMap<string[], string[]>();
function alsoCalled(titles: string[]): string[] {
  let names = ALSO.get(titles);
  if (!names) ALSO.set(titles, (names = titles.flatMap(otherNames)));
  return names;
}
/** Who runs or teaches the work, not who does it: a hotel's front office manager isn't a receptionist. */
const RUNS_IT = /\b(manager|director|supervisor|instructor)\b/i;
/** Who finds people for the work, and whose own work that may be. */
const HIRES = /\brecruiters?\b/i;
const HIRING = /\b(recruit\w*|sourcer|talent|staffing|human resources|hr|people)\b/i;
/** The same work under another name: "Custodian" and "Day Porter", "Help Desk Technician" and "Desktop Support". */
const OTHER_NAME = 0.9;
const WHOLE_WORD = 5;

/** 0..1: how close a posting's title is to a title the person has held. */
export function titleFit(jobTitle: string, titles: string[], myFields: Set<Field>, jobField: Field): number {
  const job = titleWords(jobTitle);
  let best = 0;
  const elsewhere = jobField !== 'other' && !myFields.has(jobField);
  for (const [i, t] of titles.entries()) {
    const mine = titleWords(t);
    const shared = Math.max(overlap(mine.all, job.core), overlap(mine.core, job.core));
    // A loose match is already low: only a real one is narrowed.
    const apart = topicOnly(t, jobTitle) || helperOnly(t, jobTitle) ? TOPIC_ONLY : craftOnly(mine.core, job.core) ? CRAFT_ONLY : kindUnsaid(mine.core, job.all) ? KIND_UNSAID : 1;
    const named = shared > 0.4 ? shared * apart * narrowed(mine.all, job.core, elsewhere) : shared;
    best = Math.max(best, Math.max(named, overlap(mine.all, job.all) * AFTER_NAME * apart * (elsewhere ? OTHER_FIELD : 1)) * byOrder(i));
  }
  // One shared word across lines of work is a coincidence: "Retail Associate" and "Solution Architect - Retail".
  if (best > 0.4 && jobField !== 'other' && !myFields.has(jobField) && !titles.some((t) => sharedWords(t, jobTitle) > 1 || titleWords(t).core.size === titleWords(jobTitle).core.size)) best = 0.4;
  if (best < OTHER_NAME) {
    const runs = RUNS_IT.test(jobTitle) && !titles.some((t) => RUNS_IT.test(t));
    const names = alsoCalled(titles).filter((n) => !runs || RUNS_IT.test(n));
    const said = names.length ? ` ${jobTitle.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} ` : '';
    // A short name is a whole word: a cop's jobs are not a copywriter's.
    if (names.some((n) => (n.length <= WHOLE_WORD ? said.includes(` ${n} `) || said.includes(` ${n}s `) : said.includes(` ${n}`)))) best = OTHER_NAME;
  }
  // A Certified Registered Nurse Anesthetist shares a registered nurse's words but needs another license.
  // And a nurse practitioner isn't looking for a staff nurse's or a nursing assistant's job, nor a physician assistant for a physician's.
  const advanced = titles.filter((t) => ADVANCED.test(t)).length;
  if (ADVANCED.test(jobTitle) ? !advanced : advanced > 0 && advanced === titles.length && (NURSE.test(jobTitle) || /\bphysician\b/i.test(jobTitle))) best = Math.min(best, 0.4);
  // Who hires drivers isn't one, unless hiring is their work.
  else if (HIRES.test(jobTitle) && !titles.some((t) => HIRING.test(t))) best = Math.min(best, 0.25);
  else if (myFields.has(jobField) && jobField !== 'other') best = Math.max(best, BROAD.has(jobField) ? SAME_BROAD_FIELD : SAME_FIELD);
  return Math.min(1, best);
}

/** Some titles name two lines of work (twins.ts): the other one shares the words, not the work. */
const OTHER_WORK = 0.25;
const UNSAID_WORK = 0.8;
/** `titleFit` for a listed job and the titles the person wants (or one of them). */
export function jobFit(job: Pick<Job, 'title' | 'field' | 'skills'>, p: MatchProfile, myFields: Set<Field>, titles = titlesWanted(p)): number {
  const fit = titleFit(job.title, titles, myFields, job.field);
  const gap = workGap(job, p, titlesWanted(p));
  return gap === 'other' ? Math.min(OTHER_WORK, fit) : gap === 'unsaid' ? fit * UNSAID_WORK : fit;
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

/** A remote job only for people living in other states than theirs. */
export function shutOut(job: Pick<Job, 'workplace' | 'states' | 'flags'>, p: MatchProfile): boolean {
  if (job.workplace !== 'remote' || !((job.flags ?? 0) & FLAG.livesThere)) return false;
  const mine = p.states.length ? p.states : [homeState(p)].filter(Boolean);
  return mine.length > 0 && !job.states.some((s) => mine.includes(s));
}

function locationFit(job: Pick<Job, 'workplace' | 'states' | 'country' | 'flags'>, p: MatchProfile): number {
  if (job.country === 'intl') return 0;
  if (job.workplace === 'remote') return shutOut(job, p) ? 0.1 : p.remoteOk ? 1 : 0.5;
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
/** Postings naming fewer skills than this are part guess (one tool is weak evidence): the rest counts as a posting that names none. */
const MIN_EVIDENCE = 3;
const UNKNOWN = 0.4;
/**
 * What a posting doesn't say is guessed from its title: the same job as theirs most likely asks for what they have, a
 * job that only shares their field less so. Otherwise a posting nobody has read ("Senior Director" for a medical
 * assistant) beats a closer one that was read and asks for a skill they lack. Only part of the guess goes by the title:
 * checked on the real list, a nearby grocery clerk job with no text is still a good find for a first-time cashier.
 */
const skillPartOf = (got: number, total: number, title: number) => {
  const known = Math.min(1, total / MIN_EVIDENCE);
  return (total ? (got / total) * known : 0) + UNKNOWN * (0.5 + 0.5 * Math.min(1, title / SAME_JOB)) * (1 - known);
};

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

function combine(got: number, total: number, job: Job, p: MatchProfile, myFields: Set<Field>): number {
  let title = jobFit(job, p, myFields);
  let seniority = seniorityFit(job, p.years);
  const studying = studiesFor(job, p, myFields);
  if (studying) {
    // Years behind a counter are not years in the field they study: they start there new, and first jobs are the fit.
    const first = job.level === 'intern' || job.level === 'entry';
    title = Math.max(title, first ? 0.9 : 0.6);
    seniority = first && !job.yearsMin ? 1 : seniorityFit(job, 0);
  }
  const sum = W.skills * skillPartOf(got, total, title) + W.title * title + W.seniority * seniority + W.location * locationFit(job, p);
  const offField = title < 0.3 && (!myFields.has(job.field) || workGap(job, p, titlesWanted(p)) === 'other') && !studying;
  return Math.round(offField ? sum * OFF_FIELD : lacksLicense(job, p) ? sum * LICENSE_CUT : sum);
}

/** The job titles to match: all of them, or the ones left after the person turned some off. Worked out once per profile. */
const WANTED = new WeakMap<MatchProfile, { skip: string[]; titles: string[] }>();
export function titlesWanted(p: MatchProfile): string[] {
  if (!p.skip?.length) return p.titles;
  let w = WANTED.get(p);
  if (w?.skip !== p.skip) {
    const left = p.titles.filter((t) => !p.skip!.includes(t));
    WANTED.set(p, (w = { skip: p.skip, titles: left.length ? left : p.titles }));
  }
  return w.titles;
}
export const fieldsOf = (p: MatchProfile) => new Set(titlesWanted(p).map(fieldOf));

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
/** Skills named in a row before it gets too long to read at a glance. */
const NAMED_SKILLS = 3;
/** Why a job is where it is in the list, in one short line: "Your kind of job · 4 of 6 skills: excel, sql, tableau · wants 8+ years". Only what the resume itself names counts. */
export function whyFits(job: Job, p: MatchProfile, myFields = fieldsOf(p)): string {
  const { have, of } = listedSkills(job, p);
  const own = OWN.get(p)!;
  const names = job.skills.filter((s) => own.has(s)).slice(0, NAMED_SKILLS);
  const parts = [
    jobFit(job, p, myFields) >= SAME_JOB && !lacksLicense(job, p) ? 'Your kind of job' : studiesFor(job, p, myFields) ? 'In what you study' : '',
    of ? `${have} of ${of} ${of === 1 ? 'skill' : 'skills'}${names.length ? `: ${names.join(', ')}` : ''}` : '',
    job.yearsMin !== null && job.yearsMin > p.years ? `wants ${job.yearsMin}+ years` : '',
  ];
  return parts.filter(Boolean).join(' · ');
}
/** The title is the person's own, or another name for it. */
const SAME_JOB = 0.85;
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
  return { score: combine(got, total, job, p, myFields), skillScore: skillScoreOf(part, missing.length), matched, missing, full: false };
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
  return { score: combine(got, total, job, p, myFields), skillScore: skillScoreOf(part, missing.length), matched: matched.sort(by).map((m) => m[0]), missing: missing.sort(by).map((m) => m[0]), full: true };
}
