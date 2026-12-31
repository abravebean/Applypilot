/**
 * The jobs index the site ships to browsers, and everything the jobs page does with it: decode, filter,
 * count, sort and match. Pure functions, shared by the build (server-rendered first page) and the browser.
 */
import { goesLast } from './insurance-sales.ts';
import { dataUrl, fetchAgain } from './data-file.ts';
import { kindAsked } from './broad.ts';
import { titlesFor, withNames } from './everyday.ts';
import { englishFor, SPANISH_SMALL } from './spanish.ts';
import { rowTitle } from './row-title.ts';
import { otherMeaning } from './twins.ts';
import { MILES, milesBetween, NEARBY, spotOf, type Spot } from './near.ts';
import { FIELD_LABELS } from '@applypilot/crawler/src/classify.ts';
import type { Field, Level, Workplace } from '@applypilot/crawler/src/types.ts';
import { MAX_MINUTES } from '@applypilot/core/apply/form-time.ts';
import { STATE_NAMES } from '@applypilot/core/config/states.ts';
import { isTemporary, typeFromTitle } from '@applypilot/core/discovery/job-type.ts';
import type { OtherPeriod } from '@applypilot/core/discovery/pay-other.ts';
import { asksCollegeCredits, requiredDegree, visaSponsorship } from '@applypilot/core/ranking/blockers.ts';
import { classifyLines } from '@applypilot/core/ranking/sections.ts';
import { currentSkillNames, IMPLIED_SKILLS, SKILL_KIND, skillMentions } from '@applypilot/core/ranking/skills.ts';

export { FIELD_LABELS };
export const FIELDS = Object.keys(FIELD_LABELS) as Field[];
export const LEVEL_LABELS: Record<Level, string> = { intern: 'Internship', entry: 'Entry level', mid: 'Mid level', senior: 'Senior', lead: 'Lead & manager' };
/** "unstated": the board gives a place but neither it nor the posting says on-site, remote or hybrid. */
export type WorkplaceShown = Workplace | 'unstated';
export const WORKPLACE_LABELS: Record<WorkplaceShown, string> = { remote: 'Remote', hybrid: 'Hybrid', onsite: 'On-site', unstated: 'Not stated' };
/** In the order the index numbers them, from 1. New ones go last. */
const PERIODS: ReadonlyArray<NonNullable<Job['pay']>['period']> = ['year', 'hour', 'week', 'month', 'day', 'visit', 'session', 'class'];
export const wpOf = (j: { workplace: Workplace; flags?: number }): WorkplaceShown => (j.workplace === 'onsite' && !((j.flags ?? 0) & FLAG.onsite) ? 'unstated' : j.workplace);

export interface Job {
  id: string;
  title: string;
  company: string;
  /** First location as the board wrote it, or '' when unknown. */
  location: string;
  /** Number of other locations. */
  moreLocations: number;
  /** The company's logo file under logos/, saved from its own job board, when there is one. */
  logo?: string;
  states: string[];
  country: 'us' | 'intl' | 'mixed' | 'unknown';
  workplace: Workplace;
  field: Field;
  level: Level;
  pay: { min: number; max: number; period: 'year' | 'hour' | OtherPeriod } | null;
  /** yyyy-mm-dd, or '' when the board gives no date and the index can't vouch for one. */
  posted: string;
  skills: string[];
  yearsMin: number | null;
  /** City hub ("Austin, TX") the first location names, or ''. */
  place: string;
  /** City hubs the job's other locations name (a job posted in Austin and Dallas is found under both). */
  otherPlaces: string[];
  /** yyyy-mm-dd this site first listed it ('' unknown). */
  firstSeen?: string;
  /** What the posting says (see postingFlags): 1 mentions sponsoring visas, 2 says no sponsorship, 4 no degree required; 32 means no posting text was read at all. */
  flags?: number;
  /** What the posting offers (see OFFER): 1 health insurance, 2 a retirement plan, 4 considers people with a record, 16 leaves the weekend free, 32 takes experience in place of the degree it names. */
  offers?: number;
  /** Which jobs share a row of the list (`sameAs`), noted on the job while the list page is open. */
  row?: number | undefined;
}

export const FLAG = { sponsors: 1, noSponsor: 2, noDegree: 4, contract: 8, onsite: 16, noText: 32, noExperience: 512, partTime: 1024, fullTime: 2048, quickApply: 4096, payMost: 8192, payLeast: 16384, ifWon: 32768, commission: 65536, unnamed: 131072, notAllBase: 262144, livesThere: 16777216, checkFirst: 33554432, willTrain: 1 << 26, nights: 1 << 27, weekends: 1 << 28, hiringNow: 1 << 29 } as const;
/** `flags` has one safe bit left, so what a posting offers has a column of its own (core `discovery/benefits.ts`), with room for more. */
export const OFFER = { health: 1, retirement: 2, record: 4, weekendsoff: 16, experience: 32 } as const; // 8 is FEDERAL
/** In the same column: a job with the federal government, whose agencies' names alone don't say so. */
export const FEDERAL = 8;
export type Offer = keyof typeof OFFER;
export const OFFER_LABELS: Record<Offer, string> = { health: 'Health insurance', retirement: '401(k) or pension', record: 'Considers people with a record', weekendsoff: 'Weekends off', experience: 'Experience instead of a degree' };
export const OFFERS = Object.keys(OFFER) as Offer[];
export const offersIn = (j: { offers?: number }): Offer[] => (j.offers ? OFFERS.filter((x) => j.offers! & OFFER[x]) : []);
/** Bits 9-11 (noExperience, partTime, fullTime) are set by the build, which knows the title, the years asked and the board's own fields. The degree a posting firmly requires lives in bits 6-8 of flags (1 associate .. 4 doctorate); 4 (noDegree) means none. */
const DEGREE_SHIFT = 6;
/** Bits 26-29: the employer trains (core `will-train.ts`), night and weekend shifts (`shifts.ts`), wants someone right away (`hiring-now.ts`). checkFirst, bit 25: the posting asks for something worth checking before sharing details or money (core `discovery/scam-signs.ts`). livesThere, bit 24: a remote job only for people living in its states (`live-in.ts`). Bits 19-23: about how many minutes the application form takes (core `apply/form-time.ts`); 0 when its length isn't known. */
const MINUTES_SHIFT = 19;
export const minutesFlag = (minutes: number): number => Math.min(MAX_MINUTES, minutes) << MINUTES_SHIFT;
export const minutesToApply = (j: { flags?: number }): number => ((j.flags ?? 0) >> MINUTES_SHIFT) & MAX_MINUTES;
export type DegreeKey = 'none' | 'associate' | 'bachelor' | 'master' | 'phd';
export const DEGREE_KEYS: readonly DegreeKey[] = ['none', 'associate', 'bachelor', 'master', 'phd'];
export const DEGREE_LABELS: Record<DegreeKey, string> = { none: 'No degree', associate: 'Associate', bachelor: 'Bachelor’s', master: 'Master’s', phd: 'PhD' };
/** 0 none .. 4 PhD, or null when the posting's degree requirement can't be read. */
export const degreeOf = (j: { flags?: number }): number | null => {
  const fl = j.flags ?? 0;
  const lv = (fl >> DEGREE_SHIFT) & 7;
  if (lv && fl & FLAG.noDegree) return null; // says both: don't guess
  return lv || (fl & FLAG.noDegree ? 0 : null);
};
/** True when the board's list gave no description (BambooHR, Breezy HR, Workday): matching can only use the title. */
export const lacksText = (j: { flags?: number }): boolean => ((j.flags ?? 0) & FLAG.noText) !== 0;
/** "High school diploma", "High School/GED", "High school degree", "Education: High School; able to read". A teacher's "high school education" is no such thing. */
const HIGH_SCHOOL_WILL_DO =
  /(?<!\bearn (?:a|an|their|your) )\bhigh[ -]?school (?:diploma|graduate|degree|\(?or (?:its |an? )?(?:ged|g\.e\.d|equivalent|equivalency)|education (?:or|(?:is )?(?:required|preferred))|graduation (?:or|required)|(?:& |and )?ged)\b|\bhigh school ?(?:\/|, ?|\() ?ged\b|\b(?:diploma or ged|ged required)\b|\bH\.?S\.? (?:diploma|graduate|or GED|\/ ?GED)\b|\beducation(?: level)?(?: required| requirements?)?: ?(?:minimum |a )?high school(?! \w+ (?:degree|teach\w*|instructor))\b/i;
/** "On-site" said of something other than the job: a perk ("On-Site Chair Massage"), an interview, or a consultant's wide choice ("onsite with clients or within Acme"). */
const NOT_WHERE_YOU_WORK = /\bon-?site (?:with (?:our |the )?clients? or (?:with)?in\b|(?:(?:employee|free|chair|health|wellness|medical|fitness) )*(?:massages?|coach(?:es|ing)?|clinics?|health (?:care|center|services)|wellness|fitness|gyms?|child ?care|day ?care|cafeterias?|caf[eé]s?|dining|parking|pharmac(?:y|ies)|laundry)\b)|\b(?:on-?site|in[- ]person) (?:final |panel |job )?interviews?\b/gi;
/** "Remote: No", "Work From Home 100%: No", "This is not a remote position", "Position is not eligible for telework". "Not fully remote" leaves some days at home. */
const NOT_FROM_HOME =
  /\b(?:remote(?: (?:job|positions?|worker|type|work|eligible|work eligible))?|work[- ]from[- ]home(?: 100%)?|telework(?: eligible)?)\s?[:?]\s?(?:no\b(?!\.? ?\d)|not (?:available|eligible)\b)|\bnot (?:an? |eligible for )?(?:virtual\/ ?)?(?:remote|telework|work[- ]from[- ]home)(?:(?: or |\/ ?)hybrid)?(?: (?:position|role|job|work)\b|(?= ?(?:[.,;*)]|$)))|\bno remote (?:or hybrid )?(?:options?|work)\b/i;
/** "This is a contract position", "Contract Duration: 6 months", "a 3-month contract". Not the "contract term" of a customer, nor "Contract Length: 260 days", a school's year. */
const JOB_ENDS =
  /\b(?:this is a|is a|this) (?:\d+[- ](?:month|week) )?(?:contract|temporary|temp|contract-to-hire|temp-to-hire|seasonal)(?: to hire)? (?:position|role|assignment|job|opportunity)\b|\b(?:w-?2|1099|corp-to-corp) contract\b|\bcontract (?:length|duration|term) ?(?:\([^)]{1,12}\) ?)?(?:[:–—-]|is\b|of\b|(?=base period|\d\d?\/\d))(?! ?(?:permanent|regular|indefinite|student|first|n\/a|[12]\d\d)\b)|(?:^|[^\d.])\d+[- ](?:month|week) contract\b(?! faculty)/i;
/** "This is not a 1099 contract position", "advantages you won't find with 1099 contract work". */
const NO_1099 = /\b(?:not|never|unlike|\w+n['’]t)\b[^.]{0,30}\b1099 contract\b/gi;
/** Read from the posting's own words; a flag means "the posting says so", never a guess. */
export function postingFlags(text: string): number {
  let f = 0;
  const t = text.replace(/\s+/g, ' ');
  const visa = visaSponsorship(text);
  if (visa) f |= visa === 'no' ? FLAG.noSponsor : FLAG.sponsors;
  if (/\bno (college |university |four-year |4-year |bachelor['’]?s? |formal |specific )?degree (is )?(required|needed|necessary)|(?<!(?:law|engineering|advanced|graduate|master['’]?s|medical|nursing|technical|specific) )\bdegree\)?([ ,(]*\b(is|a plus|preferred|desired|desirable|welcome|helpful|but)\b)*[ ,(]*not (required|mandatory|necessary|needed)|\bdon['’]t need a (college )?degree|\bwithout a (college )?degree/i.test(t)) f |= FLAG.noDegree;
  const lines = classifyLines(text);
  const lv = requiredDegree(lines);
  if (lv) f |= lv << DEGREE_SHIFT;
  // Asking for high school and no more firmly than that is asking for no degree.
  else if (HIGH_SCHOOL_WILL_DO.test(t) && !asksCollegeCredits(lines) && !/\b(advanced|law|medical|professional) degree\b|\bJ\.?D\.?\b|\bM\.?D\.?\b/.test(t)) f |= FLAG.noDegree;
  if (JOB_ENDS.test(t.replace(NO_1099, ' '))) f |= FLAG.contract;
  if (/\b(on-?site|in[- ]person|in[- ]office|in the office|on location|at our (office|clinic|hospital|store|facility|location))\b/i.test(t.replace(NOT_WHERE_YOU_WORK, ' ')) || NOT_FROM_HOME.test(t)) f |= FLAG.onsite;
  return f;
}

/** Column order of one job row in index.json; keep in step with encodeJob/decodeJob. */
type Row = [string, string, number, string, number, string, number, string, string, string, number, number, number, number, string, number, number, number[]?, number?, number?, number?];
const COUNTRIES = ['us', 'intl', 'mixed', 'unknown'] as const;
const WP: Record<Workplace, string> = { remote: 'r', hybrid: 'h', onsite: 'o' };
const WP_BACK: Record<string, Workplace> = { r: 'remote', h: 'hybrid', o: 'onsite' };

export interface IndexFile {
  v: 1;
  /** Day the index was built (yyyy-mm-dd). */
  day: string;
  companies: string[];
  /** Logo file per company, same order as companies ('' for none); absent in older indexes. */
  logos?: string[];
  places: string[];
  /** Skill names; a row's skills column is their numbers in base 36, space-separated. Absent in older indexes (names joined by '|'). */
  skills?: string[];
  jobs: Row[];
}

/**
 * The same index turned on its side for the site's own pages (data/list.js): all ids, then all titles, and so on.
 * Alike values sit together, so it downloads about a fifth smaller. Other programs read index.json, which keeps its rows.
 */
export interface PackedIndex extends Omit<IndexFile, 'v' | 'jobs'> {
  v: 2;
  /** One list per column, in Row order; every list is as long as the first. */
  cols: unknown[][];
}
const COLUMNS = 21;
/** What a row that ends early means by its missing columns: no other places, no first-seen day, no flags, nothing offered. */
const BLANK: Record<number, number> = { 17: 0, 18: -1, 19: 0, 20: 0 };

export function packIndex({ jobs, ...rest }: IndexFile): PackedIndex {
  return { ...rest, v: 2, cols: Array.from({ length: COLUMNS }, (_, c) => jobs.map((r) => r[c] ?? BLANK[c])) };
}

export const jobCount = (file: IndexFile | PackedIndex): number => ('cols' in file ? (file.cols[0]?.length ?? 0) : file.jobs.length);

/** The ids of a file's jobs, in order: all rows made for them held a phone for seconds. */
export const idsIn = (file: IndexFile | PackedIndex): readonly string[] => ('cols' in file ? (file.cols[0] as string[]) : file.jobs.map((r) => r[0]));
/** The jobs of a file with these ids; no other job is decoded. */
export const jobsIn = (file: IndexFile | PackedIndex, ids: ReadonlySet<string>): Job[] => idsIn(file).flatMap((id, i) => (ids.has(id) ? decodeIndex(file, i, i + 1) : []));

/** Kinds of work kept per job in the index (tools and licenses are all kept): keeps the list page small. */
export const INDEX_PRACTICES = 8;

const DAY = 86_400_000;
/** Remembers a pure function's answers: 120,000 jobs share a few dozen dates, and parsing each one again is slow on a phone. */
const memo = <K, V>(fn: (k: K) => V) => {
  const known = new Map<K, V>();
  return (k: K): V => {
    let v = known.get(k);
    if (v === undefined) known.set(k, (v = fn(k)));
    return v;
  };
};
const dayNum = memo((d: string) => (d ? Math.round(Date.parse(`${d}T00:00:00Z`) / DAY) : -1));
const numDay = memo((n: number) => (n < 0 ? '' : new Date(n * DAY).toISOString().slice(0, 10)));

export function encodeIndex(jobs: Job[], day: string): IndexFile {
  const companies: string[] = [];
  const companyIdx = new Map<string, number>();
  const places: string[] = [];
  const placeIdx = new Map<string, number>();
  const idx = (map: Map<string, number>, list: string[], v: string) => {
    let i = map.get(v);
    if (i === undefined) {
      i = list.length;
      list.push(v);
      map.set(v, i);
    }
    return i;
  };
  const skills: string[] = [];
  const skillIdx = new Map<string, number>();
  const skillCol = (list: readonly string[]) => {
    let practices = 0;
    const kept = list.filter((s) => SKILL_KIND.get(s) !== 'practice' || ++practices <= INDEX_PRACTICES);
    return kept.map((s) => idx(skillIdx, skills, s).toString(36)).join(' ');
  };
  const rows: Row[] = jobs.map((j) => [
    j.id,
    j.title,
    idx(companyIdx, companies, j.company),
    j.location,
    j.moreLocations,
    j.states.join(' '),
    COUNTRIES.indexOf(j.country),
    WP[j.workplace],
    j.field,
    j.level,
    j.pay?.min ?? 0,
    j.pay?.max ?? 0,
    j.pay ? PERIODS.indexOf(j.pay.period) + 1 : 0,
    dayNum(j.posted),
    skillCol(j.skills),
    j.yearsMin ?? -1,
    j.place ? idx(placeIdx, places, j.place) : -1,
    // Most jobs have one location: the column is left off rather than shipping 80k empty lists.
    ...(j.otherPlaces.length || j.firstSeen || j.flags || j.offers ? [j.otherPlaces.length ? j.otherPlaces.map((x) => idx(placeIdx, places, x)) : 0] : []),
    ...(j.firstSeen || j.flags || j.offers ? [dayNum(j.firstSeen ?? '')] : []),
    ...(j.flags || j.offers ? [j.flags ?? 0] : []),
    ...(j.offers ? [j.offers] : []),
  ] as Row);
  const logoOf = new Map(jobs.filter((j) => j.logo).map((j) => [j.company, j.logo!]));
  return { v: 1, day, companies, ...(logoOf.size ? { logos: companies.map((c) => logoOf.get(c) ?? '') } : {}), places, skills, jobs: rows };
}

/** Lists most jobs share: one empty list instead of a million. Nobody writes into a listed job's lists. */
const NONE = Object.freeze([]) as unknown as never[];
const statesOf = memo((s: string): string[] => (s ? s.split(' ') : NONE));
/** A file's skill names by their number as written in its rows. */
const SKILL_NAMES = new WeakMap<readonly string[], Map<string, string>>();
function namesOfSkills(skills: readonly string[]): Map<string, string> {
  let names = SKILL_NAMES.get(skills);
  if (!names) SKILL_NAMES.set(skills, (names = new Map(skills.map((s, i) => [i.toString(36), s]))));
  return names;
}
function skillsOf(col: string, names: Map<string, string> | null): string[] {
  if (!col) return NONE;
  if (!names) return col.split('|');
  const out: string[] = [];
  for (const n of col.split(' ')) {
    const name = names.get(n);
    if (name) out.push(name);
  }
  return out;
}

/**
 * The index's jobs; `from` and `to` read part of them, so a page can take a long list in steps. Every job has the same
 * fields in the same order, unknown ones as undefined, and is made in one go: over 300,000 jobs that is seconds on a phone.
 */
export function decodeIndex(file: IndexFile | PackedIndex, from = 0, to = jobCount(file)): Job[] {
  const { companies, logos, places } = file;
  const names = file.skills ? namesOfSkills(file.skills) : null;
  const end = Math.min(to, jobCount(file));
  // The older kind of file has rows: the part asked for, on its side.
  const [cols, first] = 'cols' in file ? [file.cols, from] : [Array.from({ length: COLUMNS }, (_, c) => file.jobs.slice(from, end).map((r) => r[c])), 0];
  const [id, title, company, location, moreLocations, states, country, workplace, field, level] = cols as [string[], string[], number[], string[], number[], string[], number[], string[], Field[], Level[]];
  const [min, max, period, posted, skills, years, place, others = [], seen = [], flags = [], offers = []] = cols.slice(10) as [number[], number[], number[], number[], string[], number[], number[], unknown[]?, number[]?, number[]?, number[]?];
  const out: Job[] = [];
  for (let i = first; i < first + end - from; i++) {
    if (offers[i]! & FEDERAL) FEDERAL_EMPLOYERS.add(companies[company[i]!] ?? '');
    const more = others[i];
    const since = seen[i];
    out.push({
      id: id[i]!,
      title: title[i]!,
      company: companies[company[i]!] ?? '',
      logo: logos?.[company[i]!] || undefined,
      location: location[i]!,
      moreLocations: moreLocations[i]!,
      states: statesOf(states[i]!),
      country: COUNTRIES[country[i]!] ?? 'unknown',
      workplace: WP_BACK[workplace[i]!] ?? 'onsite',
      field: field[i]!,
      level: level[i]!,
      pay: period[i] ? { min: min[i]!, max: max[i]!, period: PERIODS[period[i]! - 1] ?? 'hour' } : null,
      posted: numDay(posted[i]!),
      skills: skillsOf(skills[i]!, names),
      yearsMin: years[i]! < 0 ? null : years[i]!,
      place: places[place[i]!] ?? '',
      otherPlaces: Array.isArray(more) ? (more as number[]).map((n) => places[n] ?? '').filter(Boolean) : NONE,
      firstSeen: since !== undefined && since >= 0 ? numDay(since) : undefined,
      flags: flags[i] || undefined,
      offers: offers[i] || undefined,
      row: undefined,
    } as Job);
  }
  return out;
}

// ------------------------------------------------------------------ filters

/** 'match' ranks by the resume match alone (only offered once a resume is saved; without one it acts like 'rel'). */
export type Sort = 'rel' | 'new' | 'pay' | 'match' | 'fast';
export type Posted = '' | '1' | '3' | '7' | '30';
export type Kind = 'full' | 'part' | 'contract' | 'intern';
export const KIND_LABELS: Record<Kind, string> = { full: 'Full-time', part: 'Part-time', contract: 'Contract / temp', intern: 'Internship' };
export type Term = 'summer' | 'fall' | 'winter' | 'spring';
export const TERM_LABELS: Record<Term, string> = { summer: 'Summer', fall: 'Fall', winter: 'Winter', spring: 'Spring' };
const KINDS = Object.keys(KIND_LABELS) as Kind[];
const TERMS = Object.keys(TERM_LABELS) as Term[];

export interface Filters {
  q: string;
  /** Exact title: only jobs whose title holds the search as a whole phrase, closest titles first. */
  exact: boolean;
  fields: Field[];
  workplaces: WorkplaceShown[];
  levels: Level[];
  places: string[];
  /** Miles around the picked cities that count too; 0 or absent for the cities alone. */
  within?: number;
  /** US states picked, as two-letter codes: a job matches when a place in its posting is in one of them. */
  states: string[];
  /** Roles typed or picked ("Registered Nurse"); a job matches when its title names one, as whole words. */
  roles: string[];
  /** With a city or state picked, remote jobs count too. */
  orRemote: boolean;
  kinds: Kind[];
  /** Internship terms named in the title ("Summer 2027 Intern"). */
  terms: Term[];
  posted: Posted;
  /** Minimum yearly pay (hourly × 2080); 0 for any, including jobs that state none; PAY_LISTED for any pay a posting states. */
  payMin: number;
  company: string;
  /** 'us' hides jobs only outside the US. */
  region: 'us' | 'any';
  sort: Sort;
  /** Visa sponsorship: 'ok' hides postings that say they won't sponsor; 'yes' keeps only those that mention sponsoring. */
  visa?: '' | 'ok' | 'yes';
  /** Only postings that say no degree is required. */
  noDegree?: boolean;
  /** Only postings that say no experience is needed, or ask for "0-2 years". */
  noExperience?: boolean;
  /** Only jobs on systems whose form opens without making an account (to-job.ts). */
  quickApply?: boolean;
  /** Only jobs whose employer says it teaches the work. */
  willTrain?: boolean;
  /** Night shifts, weekend shifts, or either when both are picked. */
  shifts?: Shift[];
  /** Only postings that say they want someone right away. */
  hiringNow?: boolean;
  /** Only postings that say all of these. */
  offers?: Offer[];
  /** Only jobs whose application form is known to take SHORT_FORM minutes or less. */
  shortForm?: boolean;
  /** The state the person lives in: only remote jobs open to people there. '' = off. */
  liveIn?: string;
  /** "I have this degree": jobs asking for this or less. '' = off. */
  degree?: '' | DegreeKey;
  /** With a degree chosen, keep jobs whose requirement can't be read (on by default; never hidden silently). */
  degreeUnknown?: boolean;
  /** With a minimum pay chosen, keep jobs that state no pay too (off by default; the list says how many it leaves out). */
  payUnknown?: boolean;
}

/** Hours in a full-time year: how hourly pay is compared with yearly pay. */
export const YEAR_HOURS = 2080;
/** "$25/hr" for a minimum chosen or typed by the hour, "$60k" for one by the year. */
export function payLabel(yearly: number): string {
  const hour = Math.round((yearly / YEAR_HOURS) * 100) / 100;
  const byHour = yearly % 5000 !== 0 && hour < 100 && Math.abs(hour * YEAR_HOURS - yearly) < 0.5 && Number.isInteger(hour * 4);
  return byHour ? `$${Number.isInteger(hour) ? hour : hour.toFixed(2)}/hr` : `$${Math.round(yearly / 100) / 10}k`;
}
/** The choices of the minimum pay filter, in dollars an hour and a year. Any other amount typed in a search works too. */
export const HOUR_STEPS = [15, 18, 20, 22, 25, 30, 40] as const;
export const PAY_STEPS = [40_000, 60_000, 80_000, 100_000, 150_000, 200_000, 300_000] as const;

export type Shift = 'night' | 'weekend';
export const SHIFT_LABELS: Record<Shift, string> = { night: 'Nights', weekend: 'Weekends' };
/** "Quick" for an application: at most this many minutes, by the form's own questions. */
export const SHORT_FORM = 5;

export const DEFAULT_FILTERS: Filters = { q: '', exact: false, fields: [], workplaces: [], levels: [], places: [], states: [], roles: [], orRemote: false, kinds: [], terms: [], posted: '', payMin: 0, company: '', region: 'us', sort: 'rel' };

const list = <T extends string>(v: string | null, allowed?: readonly T[], sep = ',') =>
  (v ? v.split(sep).map((x) => x.trim()).filter(Boolean) : []).filter((x) => !allowed || allowed.includes(x as T)) as T[];

export function filtersFromQuery(search: string): Filters {
  const p = new URLSearchParams(search);
  const sort = p.get('sort');
  const posted = p.get('posted');
  return {
    q: (p.get('q') ?? '').slice(0, 200),
    exact: p.get('exact') === '1',
    fields: list(p.get('field'), FIELDS),
    workplaces: list(p.get('workplace'), ['remote', 'hybrid', 'onsite', 'unstated'] as const),
    levels: list(p.get('level'), Object.keys(LEVEL_LABELS) as Level[]),
    places: list(p.get('place'), undefined, '|'),
    within: MILES.find((m) => String(m) === p.get('within')) ?? 0,
    states: [...new Set(list(p.get('state')).map((x) => x.toUpperCase()).filter((x) => x in STATE_NAMES))],
    roles: list(p.get('role'), undefined, '|').map((r) => r.slice(0, 60)).slice(0, 10),
    orRemote: p.get('remote') === '1',
    kinds: list(p.get('type'), KINDS),
    terms: list(p.get('term'), TERMS),
    posted: posted === '1' || posted === '3' || posted === '7' || posted === '30' ? posted : '',
    payMin: Math.max(0, Number(p.get('pay')) || 0),
    company: p.get('company') ?? '',
    region: p.get('region') === 'any' ? 'any' : 'us',
    sort: sort === 'new' || sort === 'pay' || sort === 'match' || sort === 'fast' ? sort : 'rel',
    visa: p.get('visa') === 'ok' || p.get('visa') === 'yes' ? (p.get('visa') as 'ok' | 'yes') : '',
    noDegree: p.get('nodegree') === '1',
    noExperience: p.get('noexp') === '1',
    quickApply: p.get('quick') === '1',
    ...(p.get('train') === '1' ? { willTrain: true } : {}),
    ...(p.get('shift') ? { shifts: list(p.get('shift'), Object.keys(SHIFT_LABELS) as Shift[]) } : {}),
    ...(p.get('now') === '1' ? { hiringNow: true } : {}),
    ...(p.get('offers') ? { offers: list(p.get('offers'), OFFERS) } : {}),
    ...(p.get('short') === '1' ? { shortForm: true } : {}),
    ...((p.get('livein') ?? '').toUpperCase() in STATE_NAMES ? { liveIn: p.get('livein')!.toUpperCase() } : {}),
    degree: DEGREE_KEYS.includes(p.get('degree') as DegreeKey) ? (p.get('degree') as DegreeKey) : '',
    degreeUnknown: p.get('degreeunk') !== '0',
    ...(p.get('payunk') === '1' ? { payUnknown: true } : {}),
  };
}

export function filtersToQuery(f: Filters): string {
  const p = new URLSearchParams();
  if (f.q) p.set('q', f.q);
  if (f.exact) p.set('exact', '1');
  if (f.fields.length) p.set('field', f.fields.join(','));
  if (f.workplaces.length) p.set('workplace', f.workplaces.join(','));
  if (f.levels.length) p.set('level', f.levels.join(','));
  if (f.places.length) p.set('place', f.places.join('|'));
  if (f.places.length && f.within) p.set('within', String(f.within));
  if (f.states.length) p.set('state', f.states.join(','));
  if (f.roles.length) p.set('role', f.roles.join('|'));
  if (f.orRemote) p.set('remote', '1');
  if (f.kinds.length) p.set('type', f.kinds.join(','));
  if (f.terms.length) p.set('term', f.terms.join(','));
  if (f.posted) p.set('posted', f.posted);
  if (f.payMin) p.set('pay', String(f.payMin));
  if (f.payMin > PAY_LISTED && f.payUnknown) p.set('payunk', '1');
  if (f.company) p.set('company', f.company);
  if (f.region !== 'us') p.set('region', f.region);
  if (f.visa) p.set('visa', f.visa);
  if (f.noDegree) p.set('nodegree', '1');
  if (f.noExperience) p.set('noexp', '1');
  if (f.quickApply) p.set('quick', '1');
  if (f.willTrain) p.set('train', '1');
  if (f.shifts?.length) p.set('shift', f.shifts.join(','));
  if (f.hiringNow) p.set('now', '1');
  if (f.offers?.length) p.set('offers', f.offers.join(','));
  if (f.shortForm) p.set('short', '1');
  if (f.liveIn) p.set('livein', f.liveIn);
  if (f.degree) {
    p.set('degree', f.degree);
    if (f.degreeUnknown === false) p.set('degreeunk', '0');
  }
  p.set('sort', f.sort);
  return `?${p.toString()}`;
}

/** By the year, for sorting and the pay filter; 0 when it can't be known: a day's or a visit's pay doesn't say how many there are. */
export const yearlyPay = (p: Job['pay']) => (p ? p.max * (PER_YEAR[p.period] ?? 0) : 0);
const PER_YEAR: Partial<Record<NonNullable<Job['pay']>['period'], number>> = { year: 1, hour: YEAR_HOURS, week: 52, month: 12 };
/** Pay by the year or the hour; the odds report and older readers know no other. */
export const byYearOrHour = (p: Job['pay']): { min: number; max: number; period: 'year' | 'hour' } | null => (p && (p.period === 'year' || p.period === 'hour') ? { ...p, period: p.period } : null);
/** A job as readers from before weekly and daily pay know it. */
export const plainPay = (j: Job): Job => (j.pay && !byYearOrHour(j.pay) ? { ...j, pay: null } : j);
/** Days since posted; Infinity when the date is unknown (so it never passes a "posted within" filter). */
export const daysAgo = (posted: string, today: string) => (posted ? Math.max(0, dayNum(today) - dayNum(posted)) : Infinity);

/** Lower-case words of a query; a job matches when every word is in its title, company, location or the skills it asks for. */
// Letters and digits in any script, so "日本語" or "café" is searched for, not dropped.
// An apostrophe joins ("Macy's" is "macys", as people type it), and so does "&" between a letter or two: apart, the "h" and
// the "m" of "H&M" begin a word in most listings.
const joined = (q: string) => (/['’‘&]/.test(q) ? q.replace(/(?<=\p{L})['’‘](?=\p{L})/gu, '').replace(/(?<![\p{L}\p{N}])(\p{L}{1,2})&(?=\p{L}{1,2}(?![\p{L}\p{N}]))/gu, '$1and') : q);
const words = (q: string) => joined(q.toLowerCase()).split(/[^\p{L}\p{N}+#.]+/u).map((w) => w.replace(/^\.+(?!net$)|\.+$/g, '')).filter((w) => w.length > 0);
/** Plain English text with no dot, apostrophe or "&", which `words` treats specially. */
const PLAIN_TEXT = /^[ -%(-\-/-~]*$/;
/** `words(s).join(' ')`. Most titles are plain text, where one replace does: 300,000 titles took a phone seconds. */
export const asSaid = (s: string): string => (PLAIN_TEXT.test(s) ? s.toLowerCase().replace(/[^a-z0-9+#]+/g, ' ').trim() : words(s).join(' '));
/** "$23/hr" is pay, not the HR department. */
const HOURLY = /(?:\/|\bper )\s?hrs?\b|\d\s?hrs?\b/gi;
/**
 * Search text, made once per job and remembered (filtering runs on every keystroke): its words with one space before
 * and after each, the title's first. `title` is where the title ends, `role` where the job's name in it ends.
 */
const HAY = new WeakMap<Job, Hay>();
interface Hay { text: string; title: number; role: number; /** The company, by its number in COMPANIES. */ who: number; /** The last few search words asked about, and how well the title has each (see `inTitle`). */ asked: string[] | null; hits: number[] }
/** Where a title stops naming the job and starts on its team, place or shift: "Medical Assistant - Medina Office". */
const AFTER_ROLE = /\s[-–—|]\s|[,(|:;]/;
/** The words of a company or place, each with a space after it: many jobs share one. */
const spaced = memo((s: string): string => `${asSaid(s)} `.trimStart());
/** Every company of the lists, numbered as met: a search asks each one once whether it is the employer named, not each job. */
const COMPANIES: string[] = [];
const companyNo = memo((name: string): number => COMPANIES.push(name) - 1);
/** The words of each company, by its number. */
const COMPANY_WORDS: string[] = [];
const haystack = (j: Job): Hay => {
  let h = HAY.get(j);
  if (h === undefined) {
    // State names too, so "nurse dallas texas" finds "Dallas, TX".
    const read = (s: string) => asSaid(/hr/i.test(s) ? s.replace(HOURLY, ' ') : s);
    const title = ` ${read(j.title)} `;
    const cut = j.title.search(AFTER_ROLE);
    const role = cut < 0 ? title.length - 1 : read(j.title.slice(0, cut)).length + 1;
    const who = companyNo(j.company);
    const about = `${(COMPANY_WORDS[who] ??= spaced(j.company))}${spaced(j.location.replace(/^(Remote), not in .*/, '$1'))}${j.otherPlaces.map(spaced).join('')}${j.states.map((s) => spaced(`${s} ${STATE_NAMES[s] ?? ''}`)).join('')}`;
    h = { title: title.length - 1, role: role > 1 ? role : title.length - 1, text: `${title}${about || ' '}`, who, asked: null, hits: NONE };
    HAY.set(j, h);
  }
  return h;
};

/**
 * The search text of a stretch of a list as one string, each job's on a line of its own. One look through a long string
 * is many times faster than one through each of 250,000 short ones, which froze a phone for seconds on every search.
 */
interface Stretch { text: string; starts: Uint32Array; /** Each job's company, by number. */ who: Uint32Array }
const STRETCH = 2_000;
/** Shorter lists are quick to ask job by job. */
const LONG_LIST = 5_000;
const STRETCHES = new WeakMap<readonly Job[], Stretch[]>();
/** Gets the search text of a list ready, from job `from` on, a stretch at a time. Returns where to go on; the list's length when done. */
export function readyToSearch(jobs: readonly Job[], from = 0): number {
  let all = STRETCHES.get(jobs);
  if (!all) STRETCHES.set(jobs, (all = []));
  const n = Math.floor(from / STRETCH);
  const part = jobs.slice(n * STRETCH, (n + 1) * STRETCH);
  if (!all[n] && part.length) {
    const starts = new Uint32Array(part.length + 1);
    const hays = part.map(haystack);
    for (const [i, h] of hays.entries()) starts[i + 1] = starts[i]! + h.text.length + 1;
    const text = `${hays.map((h) => h.text).join('\n')}\n`;
    // Each job's own text becomes a piece of the long one, so it isn't kept twice.
    for (const [i, h] of hays.entries()) h.text = text.slice(starts[i], starts[i + 1]! - 1);
    all[n] = { text, starts, who: Uint32Array.from(hays, (h) => h.who) };
  }
  return Math.min(jobs.length, (n + 1) * STRETCH);
}
/** What the first list and the filter counts ask of every job, worked out while the list is read, in steps. */
export const readyToList = (j: Job): void => {
  const t = titleFacts(j.title);
  t.role ??= readRole(j.title);
  t.type ??= readTitleType(j.title);
  sameAs(j);
};

/**
 * What is worked out from a title alone, once for every title: 330,000 jobs share 190,000 of them. A note kept for each
 * job instead (in WeakMaps) took 80 MB more and twice as long.
 */
interface TitleFacts {
  /** The first company met with this title, its row's number, and the numbers of other companies' rows. */
  company: number;
  row: number;
  others: Map<number, number> | null;
  role: string | null; type: { full: boolean; part: boolean; temporary: boolean } | null;
}
const TITLES = new Map<string, TitleFacts>();
function titleFacts(title: string): TitleFacts {
  let t = TITLES.get(title);
  if (!t) TITLES.set(title, (t = { company: -1, row: 0, others: null, role: null, type: null }));
  return t;
}
const readTitleType = (title: string) => {
  const said = typeFromTitle(title);
  return { full: said?.full ?? false, part: said?.part ?? false, temporary: isTemporary(title) };
};
/** One number for each company and title: comparing the words again on every filter is slow on a phone. */
function sameAs(j: Job): number {
  if (j.row !== undefined) return j.row;
  const n = rowOf(j);
  if ('row' in j) j.row = n;
  return n;
}
function rowOf(j: Job): number {
  const t = titleFacts(rowTitle(j.title, j.location));
  const company = companyNo(j.company);
  if (t.company === company) return t.row;
  if (t.company < 0) {
    t.company = company;
    return (t.row = kinds++);
  }
  t.others ??= new Map();
  let n = t.others.get(company);
  if (n === undefined) t.others.set(company, (n = kinds++));
  return n;
}
let kinds = 0;

type Facet = 'fields' | 'workplaces' | 'levels' | 'places' | 'states' | 'roles' | 'posted' | 'kinds' | 'terms';

const SENIORITY = /^(?:(?:senior|sr\.?|staff|principal|lead|junior|jr\.?|associate|entry[- ]level|mid[- ]level|experienced|new grad(?:uate)?)\s+)+/i;
/**
 * The role a title names, without seniority, level numbers or specialty: "Senior Software Engineer II, Backend
 * (Remote)" → "Software Engineer", "Registered Nurse - ICU" → "Registered Nurse". '' when nothing is left.
 */
export function roleOf(title: string): string {
  const t = titleFacts(title);
  return (t.role ??= readRole(title));
}
function readRole(title: string): string {
  const head = withoutHours(title.split(/\s[-–—|/]\s|[,(|;]|:(?!\d\d ?[ap]\.?m)/i)[0]!.replace(/\s+/g, ' ').trim()).replace(/\s+(?:level )?(?:[ivx]{1,4}|\d)(?: ?(?:or|and|to|&|\/|-) ?(?:[ivx]{1,4}|\d))*$/i, '');
  const bare = head.replace(SENIORITY, '').replace(/ entry[- ]level$/i, '');
  // "Staff Engineer" stays whole: one word left is the seniority's own role.
  let r = bare.includes(' ') ? bare : head;
  if (r.length < 3 || r.length > 48 || !/[a-z]/i.test(r)) r = '';
  else r = smallWords(r.replace(/(^|\s)([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase()));
  return r;
}
/** "Director Of Nursing" is "Director of Nursing". */
export const smallWords = (role: string): string => role.replace(/(?<=\S )(?:Of|And|The|For|In|To|With|At|Or|An|On|By)(?= \S)/g, (w) => w.toLowerCase());
const HOURS = String.raw`(?:from )?\d{1,2}(?::\d\d)? ?[ap]\.?m?\.?(?: ?(?:-|–|to|&) ?\d{1,2}(?::\d\d)? ?[ap]\.?m?\.?)*(?: shifts?)?`;
const WHEN = String.raw`(?:${HOURS}|(?:full|part)[- ]time(?: ?[/&] ?(?:full|part)[- ]time)?|(?:day|night|evening|weekend|overnight|1st|2nd|3rd|first|second|third) shifts?|prn|per diem|(?:spring|summer|fall|winter) 20\d\d|20\d\d(?:-\d\d)?|1099)`;
const WHEN_FIRST = new RegExp(String.raw`^(?:${WHEN}(?:\s*[-–/&,]\s*|\s+)|(?:ft|pt)\s+(?![&/]))+(?=\S)`, 'i');
const WHEN_LAST = new RegExp(String.raw`(?:(?:\s*[-–/&,]\s*|\s+)(?:${WHEN}|ft|pt)(?: (?:to|or|and|at|from))?)+$`, 'i');
/** An employer's code for one of its buildings: "Warehouse Janitorial Cleaner BNI1". */
const BUILDING_CODE = / (?!(?:LVL|LEV|TOP|MOS|NAS|SAP|ERP|COL)\d)[A-Z]{3}\d$/;
/** The hours a title names are no part of the role: "Medication Technician 2pm-10pm", "Part Time Caregiver", "RN-PRN". */
const withoutHours = (head: string): string => (new RegExp(`^${WHEN}$`, 'i').test(head) ? '' : head.replace(BUILDING_CODE, '').replace(WHEN_LAST, '').replace(WHEN_FIRST, ''));
/**
 * A rank without the work: "Director, Cyber Defense" and "Director, Events" are both the role "Director", and have
 * nothing else in common.
 */
const RANK_ONLY = /^(?:(?:senior|sr\.?|junior|associate|assistant|executive|managing|regional|area|general|deputy|group|global|district|branch|division|department|shift|team|store|staff|principal|lead|vice|field|technical|corporate)\s+)*(?:director|manager|president|vp|svp|evp|avp|head|chief|associate|assistant|analyst|specialist|coordinator|consultant|advisor|administrator|supervisor|lead(?:er)?|partner|intern(?:ship)?|trainee|engineer|technician|representative|officer|scientist|fellow|staff|member|professional|expert)$/i;
export const isRankOnly = (role: string): boolean => RANK_ONLY.test(role);

/** One search to offer beside a job, when not simply its own title around its town: what to look for, and `wide` for the whole state. */
export interface More {
  role?: string;
  /** The kind of work instead of a title. */
  field?: true;
  wide?: true;
}

/**
 * Onward from one job: the list of others like it, by title (or by category when the title is only a rank), around the
 * same city. `more-like.ts` says at build time when another search finds more.
 */
export function moreLike(j: Pick<Job, 'title' | 'field' | 'place' | 'states' | 'workplace' | 'country'>, more: More = {}): { label: string; query: string } {
  const role = more.field ? '' : (more.role ?? roleOf(j.title));
  const byRole = role && !isRankOnly(role);
  const p = new URLSearchParams(byRole ? { role } : j.field === 'other' ? {} : { field: j.field });
  const jobs = byRole ? `${role} jobs` : j.field === 'other' ? 'jobs' : `${FIELD_LABELS[j.field]} jobs`;
  const state = more.wide && j.place ? j.place.slice(-2) : j.states.length === 1 ? j.states[0]! : '';
  p.set('sort', 'new');
  if (j.country === 'intl') p.set('region', 'any');
  if (j.workplace === 'remote') p.set('workplace', 'remote');
  else if (j.place && !more.wide) {
    p.set('place', j.place);
    p.set('within', String(NEARBY));
  } else if (state) p.set('state', state);
  const where = j.workplace === 'remote' ? '' : j.place && !more.wide ? ` near ${j.place}` : state ? ` in ${STATE_NAMES[state] ?? state}` : '';
  return { label: `More ${j.workplace === 'remote' ? 'remote ' : ''}${jobs}${where}`, query: `?${p.toString()}` };
}
/** The links under a posting. */
export const moreLinks = (j: Parameters<typeof moreLike>[0] & { more?: More[] }): Array<{ label: string; query: string }> => (j.more ?? [{}]).map((m) => moreLike(j, m));
const ROLE_RE = new Map<string, RegExp>();
const roleRe = (r: string) => {
  let re = ROLE_RE.get(r);
  if (!re) ROLE_RE.set(r, (re = new RegExp(`(^|[^a-z0-9])${r.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`, 'i')));
  return re;
};
const norm = (s: string) => ` ${s.toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu, ' ').trim()} `;
const normQuery = memo(norm);
/** How closely a title matches the search as a phrase: 0 same title, 1 starts with it, 2 holds it, -1 not at all. */
export function titleRank(title: string, q: string): number {
  const t = norm(title);
  const n = normQuery(q);
  if (n === '  ') return -1;
  if (t === n) return 0;
  if (t.startsWith(n)) return 1;
  return t.includes(n) ? 2 : -1;
}
/** Other words for a search word: what a short form stands for, the English for a Spanish one ("cajero": cashier), or what titles call the job. */
const alsoCalled = memo((w: string): string[] | undefined => SYNONYMS[w] ?? englishFor(w) ?? titlesFor(w));
/** Where a listing says one of those; "@server" counts among restaurant and hotel jobs only. */
const named = (j: Job, text: string, s: string): number => (s[0] !== '@' ? text.indexOf(` ${s}`) : j.field === 'hospitality' ? text.indexOf(` ${s.slice(1)}`) : -1);
/** The words of a job name read as one ("warehouse worker"); null for a single word. */
const partsOf = memo((w: string): string[] | null => (w.includes(' ') ? w.split(' ') : null));
/**
 * Longer words that begin with (or hold) a search word and are other work: "office" is not a security officer, "writer"
 * not an underwriter, "intern" not internal audit. Read from the searches people make and the titles they found.
 */
const OTHER_WORDS: Record<string, RegExp> = {
  account: /^accountab/, animal: /^animat/, art: /^(?!arts?$|artist)/, baker: /^bakersfield/, bar: /^(?!bars?$|barback|bartend|barista)/, barber: /^barberton/, camp: /^campbell/, car: /^(?!cars?$|carwash)/, care: /^career/, cat: /^(?!cats?$)/, chat: /^chat(?!s?$|bot|ting$|gpt)/, coach: /^coachell/, cook: /^cook(?:e|s)ville/, data: /^datadog/, editor: /creditor|expeditor/, excel: /^excellen/, farm: /^farming(?:ton|dale|ham)|^farmville/, fire: /^firewall|^firebase|^firework/,
  hospital: /^hospitalit/, host: /^hosting/, intern: /^intern(?:al|ation|et)/, lab: /^labor(?!at)|^label/, law: /^lawn/, mechanic: /mechanical/, music: /^musical/, nurse: /^nurser/, office: /officer/, plan: /^plant|^plane/, plant: /^plantation/, pool: /^pooler/, porter: /^porter(?:ville|field)/, product: /producti/,
  sale: /^salesforce/, sales: /^salesforce/, sap: /^(?!sap$)/, server: /^serverless/, spa: /^(?!spas?$)/, test: /^testament/, tester: /protester/, truck: /^truckee/, typing: /[a-z]typing/, cop: /^cop(?!s?$)/, vet: /^veteran|^vetted|^vetting/, wash: /^washington/, writer: /underwriter/, zoo: /^zoom|^zoox/,
};
const wordRound = (text: string, at: number) => text.slice(text.lastIndexOf(' ', at) + 1, (text.indexOf(' ', at) + 1 || text.length + 1) - 1);
/** Where the text has the word, passing over longer words that are other work; -1 when nowhere. */
function placeOf(text: string, w: string, needle: string): number {
  const not = OTHER_WORDS[w];
  let i = text.indexOf(needle);
  // The needle may start with the space before its word.
  if (not) while (i >= 0 && not.test(wordRound(text, i + (needle[0] === ' ' ? 1 : 0)))) i = text.indexOf(needle, i + needle.length);
  return i;
}
/** "Nurses", "drivers", "internships": people name the work in the plural, titles hardly ever do. Not "sales" or "operations", which are words of their own. */
const PEOPLE = /^(?=.{5})(?:.*(?:er|or|ist|ian|ant|ent|ship)|nurse|aide|clerk|cook|chef|maid|guard|tutor|coach|tech|intern|pilot|barista|mechanic)s$/;
const singular = memo((w: string): string | null => (PEOPLE.test(w) ? w.slice(0, -1) : null));
/** The word is in the job's title, company or place (or is a short form of words there). */
const inListing = (j: Job, w: string): boolean => {
  const { text } = haystack(j);
  // A short form is that word only ("ux" is not in "Luxury", "it" not in "Item"). Other words match from their start,
  // as they are typed; a long one also inside another ("sitter" in "Babysitter", but not "dog" in "Datadog").
  const own = w.length <= 3 && SYNONYMS[w] ? text.includes(` ${w} `) : placeOf(text, w, ` ${w}`) >= 0 || (w.length >= 5 && placeOf(text, w, w) >= 0);
  const one = singular(w);
  return own || (one !== null && text.includes(` ${one} `)) || (alsoCalled(w)?.some((s) => named(j, text, s) >= 0) ?? false) || (partsOf(w)?.every((p) => inListing(j, p)) ?? false);
};
/** A job's name with its words apart ("Nurse Practitioner or Physician Assistant" for "nurse assistant") is likely another job. */
const APART = 0.5;
/** A title that has another name for the word, or what it is short for. */
const SAID_OTHERWISE = 0.6;
/** How well a word matches the job's title: 1 as a word of its own in the job's name, 0.8 after it (its team, place or shift), less for what it is short for ("qa": "quality") or a part of one ("mechanic" in "Mechanical"). */
const inTitle = (j: Job, w: string): number => {
  // One change to the list asks this of a job up to five times, for its score, its company and its place in the order.
  const hay = haystack(j);
  const asked = (hay.asked ??= ((hay.hits = []), []));
  const { hits } = hay;
  const known = asked.indexOf(w);
  if (known >= 0) return hits[known]!;
  if (asked.length >= 4) asked.length = hits.length = 0;
  const hit = readTitle(j, w);
  asked.push(w);
  hits.push(hit);
  return hit;
};
const readTitle = (j: Job, w: string): number => {
  const { text, title, role } = haystack(j);
  const from = (s: string) => {
    const i = placeOf(text, w, s);
    return i >= 0 && i < title ? i : Infinity;
  };
  const at = (s: string) => from(s) < Infinity;
  const own = Math.min(from(` ${w} `), from(` ${w}s `), w.endsWith('s') ? from(` ${w.slice(0, -1)} `) : Infinity);
  if (own < Infinity) return own < role ? 1 : 0.8;
  if (alsoCalled(w)?.some((s) => { const i = named(j, text, s); return i >= 0 && i < title; })) return SAID_OTHERWISE;
  if (at(` ${w}`)) return 0.4;
  const parts = partsOf(w);
  return parts ? Math.min(APART, ...parts.map((p) => inTitle(j, p))) : at(w) ? 0.25 : 0;
};

/** For each skill, the skills that count as having it: a posting asking for a Class A CDL asks for a CDL. */
const IMPLIED_BY = new Map<string, string[]>();
for (const [skill, implied] of Object.entries(IMPLIED_SKILLS)) for (const name of implied) IMPLIED_BY.set(name, [...(IMPLIED_BY.get(name) ?? []), skill]);

/**
 * The skills a search names, by search word: "forklift", "class a cdl", "basic life support" (the dictionary's
 * spellings), or a skill's own name typed plainly ("excel", "epic"). A word maps to the skills it names and to
 * the ones that include them (a Class A CDL for "cdl"). Words that name no skill ("manager", "dallas") are not
 * in the map.
 */
/** "Near me": no listing says it, and "me" is not the start of "Medical" there. The list asks which place. */
export const NEAR_ME = /(?<![\p{L}\p{N}])(?:near(?: by| to)?|around|close to|by) (?:me|my (?:home|house|area))(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])(?:in my area|nearby|near by|close to home|cerca de m[ií])(?![\p{L}\p{N}])/iu;
/** A skill the search says no to ("driver no cdl"): its names, the ones that include it, and the words typed. */
interface Without { said: string; skills: Set<string> }
/** "No CDL", "non-CDL", "without cold calling": the skill named right after goes to `without`; any other "no …" stays in the search. */
function takeWithout(q: string): { rest: string; without: Without[] } {
  const without: Without[] = [];
  let rest = q.toLowerCase().trim();
  for (const m of [...rest.matchAll(/(?<![a-z0-9])(?:no|non|without)[ -]+(?:an? )?(?=([a-z0-9][^,;]*))/g)].reverse()) {
    const start = m.index + m[0].length;
    const hits = skillMentions(m[1]!).filter((x) => m[1]!.toLowerCase().startsWith(x.text.toLowerCase()));
    const hit = hits.sort((a, b) => b.text.length - a.text.length)[0];
    if (!hit) continue;
    without.push({ said: words(hit.text).join(' '), skills: new Set([hit.name, ...(IMPLIED_BY.get(hit.name) ?? [])]) });
    rest = `${rest.slice(0, m.index)} ${rest.slice(start + hit.text.length)}`.trim();
  }
  return { rest, without };
}
/** The job asks for something the search said no to. A listing that says "Non-CDL" or "no cold calling" itself is what was asked for. */
const ruledOut = (j: Job, without: Without[]): boolean =>
  without.some(({ said, skills }) => {
    const { text } = haystack(j);
    if (text.includes(` no ${said}`) || text.includes(` non ${said}`)) return false;
    return text.includes(` ${said} `) || j.skills.some((s) => skills.has(s));
  });
type NamedSkills = { named: Set<string>; including: Set<string> };
/** Words around an employer's name in a search ("jobs at Target", "Hilton careers"), and what its full name adds to it. */
const AROUND_NAME = new Set(['career', 'careers', 'employment', 'hiring', 'work', 'working']);
const COMPANY_ENDING = /(?:[\s,]+(?:inc|llc|llp|ltd|corp|corporation|co|company|companies|plc|pllc|lp|p\.?a|p\.?c)\.?)+$/i;
/** An employer's name as one word: "Sherwin-Williams", "sherwin williams" and "The Home Depot, Inc." read the way each is typed. */
const asOne = (ws: readonly string[]) => ws.filter((w) => !SMALL_WORDS.has(w)).join('');
export const employerKey = memo((company: string): string => asOne(words(company.replace(COMPANY_ENDING, ''))));
/** A search or a big employer's name, as one word, without "jobs at" and the like. */
export const nameKey = (text: string): string => asOne(words(text.replace(COMPANY_ENDING, '')).filter((w) => !AROUND_NAME.has(w)));
/** What people call federal agencies. */
const AGENCIES: Record<string, string> = {
  tsa: 'Transportation Security Administration', irs: 'Internal Revenue Service', cbp: 'U.S. Customs and Border Protection', borderpatrol: 'U.S. Customs and Border Protection', ice: 'U.S. Immigration and Customs Enforcement',
  uscis: 'U.S. Citizenship and Immigration Services', fema: 'Federal Emergency Management Agency', fbi: 'Federal Bureau of Investigation', dea: 'Drug Enforcement Administration', atf: 'Bureau of Alcohol, Tobacco, Firearms and Explosives',
  secretservice: 'U.S. Secret Service', bop: 'Federal Bureau of Prisons', faa: 'Federal Aviation Administration', fda: 'Food and Drug Administration', cdc: 'Centers for Disease Control and Prevention', nih: 'National Institutes of Health',
  nps: 'National Park Service', nationalparks: 'National Park Service', epa: 'Environmental Protection Agency', ssa: 'Social Security Administration', socialsecurity: 'Social Security Administration', sec: 'Securities and Exchange Commission',
  noaa: 'National Oceanic and Atmospheric Administration', usgs: 'U.S. Geological Survey', census: 'U.S. Census Bureau', veteransaffairs: 'Department of Veterans Affairs', vahospital: 'Department of Veterans Affairs', commissary: 'Defense Commissary Agency',
  usarmy: 'Department of the Army', usnavy: 'Department of the Navy', usairforce: 'Department of the Air Force', marinecorps: 'U.S. Marine Corps', coastguard: 'U.S. Coast Guard', smithsonian: 'Smithsonian Institution',
};
/** The search is this job's employer's name, however either is written. */
const isEmployer = (j: Pick<Job, 'company'>, query: Query): boolean => (query.employer !== '' && (employerKey(j.company) === query.employer || AGENCIES[query.employer] === j.company)) || (query.public?.(j.company) ?? false);
/** Employers of the listed jobs marked FEDERAL. */
export const FEDERAL_EMPLOYERS = new Set<string>();
/** For jobs that didn't come through `decodeIndex`. */
export const knowFederal = (jobs: readonly Job[]): void => jobs.forEach((j) => void ((j.offers ?? 0) & FEDERAL && FEDERAL_EMPLOYERS.add(j.company)));
/** "Government jobs", "federal jobs", "city jobs", "county jobs": the employer is meant, not a word in the title. */
const PUBLIC_SEARCH = /^(?:(?:local|state|public)[ -]+)?(usajobs|federal(?: (?:government|govt?))?|u\.?s\.? (?:government|govt?)|government|govt?|public sector|municipal|city|county)(?:[ -]+(?:government[ -]+)?(?:jobs?|work|careers?|employment|positions?))?$/i;
const CITY = /^(?:the )?(?:city|town|township|village|borough) of (?!.*\b(?:foundation|ymca|church|hope)\b)/i;
/** "Wayne County", "Davis County Government", "Arlington County VA", "Cache County Corp." and a county's own departments; not a county's YMCA, hospital or charity. */
const COUNTY = /^(?:(?:the )?county of [\w. ]+|(?:(?:st\.?|ste\.?|san|santa|los|las|la|el|le|de|del|du|new|fort|palm|prince|king|queen|contra|salt|rio|van|green|white|black|red|big|little|grand|great|cape|box|deer|elk|east|west|north|south|jo|anne|charles) )?[\w.']+ county(?: (?:government|corp\.?|[a-z]{2}|public health|sheriff.*|(?:health )?department.*))?)$/i;
const STATE = /^(?:the )?(?:state|commonwealth) of (?!the art)|^[\w ]+ department of (?:health|transportation|corrections|human services|education|labor|revenue|public safety)\b/i;
const publicEmployer = (q: string): Query['public'] => {
  const kind = PUBLIC_SEARCH.exec(q.trim())?.[1]?.toLowerCase();
  if (!kind || (/^(?:city|county)$/.test(kind) && !/\s/.test(q.trim()))) return null;
  if (/^(?:federal|u)/.test(kind)) return (company) => FEDERAL_EMPLOYERS.has(company);
  const local = memo((company: string) => (kind !== 'county' && CITY.test(company)) || (kind !== 'city' && kind !== 'municipal' && COUNTY.test(company)) || (kind !== 'city' && kind !== 'county' && kind !== 'municipal' && STATE.test(company)));
  return /^(?:city|county|municipal)$/.test(kind) || /^(?:local|state)\b/i.test(q.trim()) ? local : (company) => FEDERAL_EMPLOYERS.has(company) || local(company);
};
interface Query { /** For a search for a whole kind of work: whether a job is that work. */ kind: ((job: Job) => boolean) | null; q: string; /** The search as one word, when it could be an employer's name. */ employer: string; /** For a search for government work: whether an employer is one. */ public: ((company: string) => boolean) | null; /** For a search for software testing: whether a job is another kind of quality work. */ other: ((job: Job) => boolean) | null; words: string[]; skills: Map<string, NamedSkills>; without: Without[]; found: WeakMap<Job, string[] | typeof NOT_FOUND> }
const NOT_FOUND = 0;
/** The last searches asked about (the one typed, the sentence offered for it, a kind of it), newest first, with each job's answer: one change to the list asks about every job several times. */
let queries: Query[] = [];
const KEPT_QUERIES = 3;
const SMALL_WORDS = new Set(['a', 'an', 'and', 'at', 'for', 'in', 'job', 'jobs', 'near', 'of', 'or', 'position', 'positions', 'the', 'to', 'with']);
function readQuery(q: string): Query {
  const known = queries.find((x) => x.q === q);
  if (known) {
    // The search on screen is asked about between the others, so it is never the one dropped.
    if (known !== queries[0]) queries = [known, ...queries.filter((x) => x !== known)];
    return known;
  }
  // "Nurse jobs in Dallas" asks for a nurse and Dallas: the small words are in no listing's way.
  const { rest, without } = takeWithout(q.replace(NEAR_ME, ' '));
  const all = words(rest);
  const spanish = all.some((w) => englishFor(w));
  const said = all.filter((w) => !SMALL_WORDS.has(w) && !(spanish && SPANISH_SMALL.has(w)));
  const qw = withNames(said.length ? said : all);
  const skills = new Map<string, NamedSkills>();
  const add = (name: string, covered: string[]) => {
    for (const w of new Set([...covered, ...qw.filter((x) => x.includes(' ') && x.split(' ').every((p) => covered.includes(p)))])) {
      let hit = skills.get(w);
      if (!hit) skills.set(w, (hit = { named: new Set(), including: new Set() }));
      hit.named.add(name);
      for (const more of IMPLIED_BY.get(name) ?? []) hit.including.add(more);
    }
  };
  const asName = (text: string, covered: string[]) => {
    for (const name of currentSkillNames([text])) if (SKILL_KIND.has(name)) add(name, covered);
  };
  if (qw.length) {
    const typed = rest;
    for (const m of skillMentions(typed)) add(m.name, words(m.text));
    asName(typed, qw);
    if (qw.length > 1) for (const w of qw) asName(w, [w]);
  }
  const read: Query = { kind: kindAsked((said.length ? said : all).join(' ')), q, employer: asOne(all.filter((w) => !AROUND_NAME.has(w))), public: publicEmployer(q), other: otherMeaning(q), words: qw, skills, without, found: new WeakMap() };
  queries = [read, ...queries.slice(0, KEPT_QUERIES - 1)];
  return read;
}

/**
 * The skills a search found this job by, when its title, company and place alone don't hold every search word
 * ("forklift" finds a Warehouse Associate job whose posting asks for one). Empty when the listing matches by
 * itself, or when the job doesn't match at all.
 */
export function skillsFoundBy(j: Job, q: string): string[] {
  return foundBy(j, readQuery(q)) || [];
}
/** How a search finds a job: [] by its listing alone, else the skills it took; NOT_FOUND when it doesn't match. */
function foundBy(j: Job, query: Query): string[] | typeof NOT_FOUND {
  let hit = query.found.get(j);
  if (hit === undefined) query.found.set(j, (hit = findIn(j, query)));
  return hit;
}
const BY_LISTING: string[] = [];
function findIn(j: Job, query: Query): string[] | typeof NOT_FOUND {
  const { words: qw, skills, without } = query;
  if (without.length && ruledOut(j, without)) return NOT_FOUND;
  // A letter on its own, once more is typed after it, is a whole word: "t-mobile" is not "Territory Manager, Mobile, AL".
  const has = (w: string, i: number) => (w.length === 1 && i < qw.length - 1 && /\p{L}/u.test(w) ? haystack(j).text.includes(` ${w} `) : inListing(j, w));
  if (isEmployer(j, query) || query.kind?.(j) || qw.every(has)) return BY_LISTING;
  const found = new Set<string>();
  for (const [i, w] of qw.entries()) {
    if (has(w, i)) continue;
    const hit = skills.get(w);
    if (!hit) return NOT_FOUND;
    // The skill the search names when the posting asks for it; otherwise one that includes it.
    const named = j.skills.filter((s) => hit.named.has(s));
    const asked = named.length ? named : j.skills.filter((s) => hit.including.has(s));
    if (!asked.length) return NOT_FOUND;
    for (const s of asked) found.add(s);
  }
  return [...found];
}

/** What a listing has to hold for `inListing` to say yes to a word: one of these, or every one of `parts`. */
interface Needles { any: string[]; parts: string[] | null }
const needlesOf = memo((w: string): Needles => ({
  any: [w.length <= 3 && SYNONYMS[w] ? ` ${w} ` : w.length >= 5 ? w : ` ${w}`, ...(singular(w) ? [` ${singular(w)} `] : []), ...(alsoCalled(w) ?? []).map((s) => ` ${s.replace('@', '')}`)],
  parts: partsOf(w),
}));
/** Marks (1) each job of a stretch that may have the word; jobs it leaves out can't. */
function markWord({ text, starts }: Pick<Stretch, 'text' | 'starts'>, w: string, marks: Uint8Array): Uint8Array {
  const { any, parts } = needlesOf(w);
  for (const needle of any) {
    let job = 0;
    for (let at = text.indexOf(needle); at >= 0; at = text.indexOf(needle, starts[job + 1])) {
      while (starts[job + 1]! <= at) job++;
      marks[job] = 1;
    }
  }
  if (parts) {
    const has = parts.map((p) => markWord({ text, starts }, p, new Uint8Array(marks.length)));
    for (let i = 0; i < marks.length; i++) if (has.every((m) => m[i])) marks[i] = 1;
  }
  return marks;
}
/** The last searches' answers for a list: the counts and the list ask the same one after the other. */
const SIFTED = new WeakMap<readonly Job[], Array<{ q: string; jobs: readonly Job[] }>>();
/**
 * The jobs of a long list that a search could find, in the same order: everything `matches` finds is among them, and
 * most of what it wouldn't is gone. Ask `matches` about these instead of about every job.
 */
export function mayMatch(jobs: readonly Job[], f: Filters): readonly Job[] {
  return atOnce(siftInSteps(jobs, f));
}
/** Works out how a search finds each job, in steps, so that listing its jobs is quick after. */
export function* searchInSteps(jobs: readonly Job[], f: Filters): Generator<undefined, void, undefined> {
  if (!f.q || f.exact) return;
  const left = yield* siftInSteps(jobs, f);
  const query = readQuery(f.q);
  if (!query.words.length) return;
  for (const [i, j] of left.entries()) {
    if (i % STRETCH === 0) yield;
    foundBy(j, query);
  }
}
const atOnce = <T>(steps: Generator<undefined, T, undefined>): T => {
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
};
function* siftInSteps(jobs: readonly Job[], f: Filters): Generator<undefined, readonly Job[], undefined> {
  if (!f.q || f.exact || jobs.length < LONG_LIST) return jobs;
  const before = SIFTED.get(jobs) ?? [];
  const known = before.find((x) => x.q === f.q);
  if (known) return known.jobs;
  const query = readQuery(f.q);
  if (!query.words.length) return jobs;
  for (let from = 0; from < jobs.length; ) {
    from = readyToSearch(jobs, from);
    yield;
  }
  const employers = Uint8Array.from(COMPANIES, (company) => (isEmployer({ company }, query) ? 1 : 0));
  const left: Job[] = [];
  for (const [n, stretch] of STRETCHES.get(jobs)!.entries()) {
    yield;
    const size = stretch.starts.length - 1;
    const keep = new Uint8Array(size).fill(1);
    for (const w of query.words) {
      const has = markWord(stretch, w, new Uint8Array(size));
      const skill = query.skills.get(w);
      for (let i = 0; i < size; i++) {
        if (keep[i] && !has[i] && !(skill && jobs[n * STRETCH + i]!.skills.some((s) => skill.named.has(s) || skill.including.has(s)))) keep[i] = 0;
      }
    }
    for (let i = 0; i < size; i++) {
      if (keep[i] || employers[stretch.who[i]!] || query.kind?.(jobs[n * STRETCH + i]!)) left.push(jobs[n * STRETCH + i]!);
    }
  }
  SIFTED.set(jobs, [{ q: f.q, jobs: left }, ...before.slice(0, 2)]);
  return left;
}
/** Every job of a list that passes the filters. */
export const jobsMatching = (jobs: readonly Job[], f: Filters, today: string): Job[] => mayMatch(jobs, f).filter((j) => matches(j, f, today));

const queryOk = (j: Job, f: Filters, qw: string[]) => {
  if (!f.q) return true;
  // A query with no letters or digits ("🚀", "!!!") matches nothing, rather than everything.
  if (!qw.length && !readQuery(f.q).without.length) return false;
  if (f.exact) return titleRank(j.title, f.q) >= 0;
  // Every word is in the listing, or names a skill the posting asks for.
  const query = readQuery(f.q);
  return foundBy(j, query) !== NOT_FOUND && !query.other?.(j);
};
/** Short forms people search by, and what titles write out ("rn" finds "Registered Nurse"). */
export const SYNONYMS: Record<string, string[]> = {
  rn: ['registered nurse'], lpn: ['licensed practical nurse'], lvn: ['licensed vocational nurse'], cna: ['nursing assistant', 'nurse aide'],
  np: ['nurse practitioner'], pa: ['physician assistant'], ma: ['medical assistant'], cnc: ['machinist'],
  swe: ['software engineer', 'software developer'], sde: ['software development engineer', 'software engineer'], dev: ['developer', 'devops', 'software development'],
  pm: ['product manager', 'project manager', 'program manager'], qa: ['quality assurance', 'quality analyst', 'quality engineer', 'quality manager', 'quality specialist', 'software quality', 'software test', 'test engineer', 'test analyst', 'test automation', 'tester'], sdet: ['engineer in test', 'developer in test', 'test automation', 'automation test', 'automated test', 'qa automation', 'automation qa', 'software test', 'qa engineer', 'quality assurance engineer'],
  ux: ['user experience', 'product design'], ui: ['user interface'], hr: ['human resources', 'people operations', 'people partner', 'people team', 'people business partner', 'head of people', 'people generalist', 'people manager'], it: ['information technology'],
  ml: ['machine learning'], ai: ['artificial intelligence', 'machine learning'], sre: ['site reliability'], devops: ['site reliability', 'platform engineer'],
  dba: ['database administrator'], bi: ['business intelligence'], cpa: ['accountant'], csr: ['customer service'], cdl: ['truck driver', 'cdl'],
  sales: ['account executive', 'business development'], ae: ['account executive'], bdr: ['business development'], sdr: ['sales development'],
};
export const isShortForm = (j: { flags?: number }): boolean => minutesToApply(j) > 0 && minutesToApply(j) <= SHORT_FORM;
/** A remote job open to someone in this state: it names that state, or no state at all. */
export const canWorkFrom = (j: Pick<Job, 'workplace' | 'states' | 'country'>, state: string): boolean => j.workplace === 'remote' && j.country !== 'intl' && (!j.states.length || j.states.includes(state));
export const shiftsIn = (j: { flags?: number }): Shift[] => [...((j.flags ?? 0) & FLAG.nights ? ['night' as const] : []), ...((j.flags ?? 0) & FLAG.weekends ? ['weekend' as const] : [])];
const shiftOk = (j: Job, f: Filters) => !f.shifts?.length || shiftsIn(j).some((s) => f.shifts!.includes(s));
/** The smallest minimum: every job that states its pay, also by the day or visit, which no yearly minimum can judge. */
export const PAY_LISTED = 1;
const payOk = (j: Job, f: Filters) => !f.payMin || (f.payMin === PAY_LISTED ? !!j.pay : yearlyPay(j.pay) ? yearlyPay(j.pay) >= f.payMin : !!f.payUnknown);
const postingOk = (j: Job, f: Filters) => {
  const fl = j.flags ?? 0;
  if (f.visa === 'ok' && fl & FLAG.noSponsor) return false;
  if (f.visa === 'yes' && !(fl & FLAG.sponsors)) return false;
  // One that says both ("no degree, with 8 more years") asks for one of most people.
  if (f.noDegree && degreeOf(j) !== 0) return false;
  if (f.noExperience && !(fl & FLAG.noExperience)) return false;
  if (f.quickApply && !(fl & FLAG.quickApply)) return false;
  if (f.willTrain && !(fl & FLAG.willTrain)) return false;
  if (f.hiringNow && !(fl & FLAG.hiringNow)) return false;
  if (f.offers?.some((x) => !((j.offers ?? 0) & OFFER[x]))) return false;
  if (f.shortForm && !isShortForm(j)) return false;
  if (f.liveIn && !canWorkFrom(j, f.liveIn)) return false;
  if (f.degree) {
    const need = degreeOf(j);
    if (need === null ? f.degreeUnknown === false : need > DEGREE_KEYS.indexOf(f.degree)) return false;
  }
  return true;
};
const roleOk = (j: Job, f: Filters) => !f.roles.length || f.roles.some((r) => roleRe(r).test(j.title));

/** Internship terms a title names: "Summer 2027", "Fall/Winter co-op", "Autumn". */
export function termsOf(title: string): Term[] {
  const t = title.toLowerCase();
  return TERMS.filter((x) => new RegExp(`\\b${x === 'fall' ? '(fall|autumn)' : x}\\b`).test(t));
}
const TERMS_OF = new WeakMap<Job, Term[]>();
const jobTerms = (j: Job) => {
  if (j.level !== 'intern') return NONE;
  let t = TERMS_OF.get(j);
  if (!t) TERMS_OF.set(j, (t = termsOf(j.title)));
  return t;
};
type KindFacts = Pick<Job, 'title' | 'level'> & { flags?: number };
const INTERN: Kind[] = ['intern'];
/** The kinds for contract (1), part-time (2) and full-time (4) work, one list for all jobs alike. A job open to both hours is under both. */
const KINDS_FOR = Array.from({ length: 8 }, (_, n): Kind[] => {
  const [contract, part, full] = [(n & 1) !== 0, (n & 2) !== 0, (n & 4) !== 0];
  // Ongoing full-time work is what "Full-time" is picked for, so a contract is not under it. Most postings say
  // nothing and are full-time: those are, and the job says its type isn't stated.
  const kinds: Kind[] = [...(part ? ['part' as const] : []), ...(contract ? ['contract' as const] : [])];
  return (full && !contract) || !kinds.length ? ['full', ...kinds] : kinds;
});
export const kindsOf = (j: KindFacts): Kind[] => {
  if (j.level === 'intern') return INTERN;
  const { full, part, contract } = typeOf(j);
  return KINDS_FOR[(contract ? 1 : 0) | (part ? 2 : 0) | (full ? 4 : 0)]!;
};
/** What the title says, with what the posting says (flags). A title's "Part-time" outranks a text that names both. */
const typeOf = (j: KindFacts) => {
  const fl = j.flags ?? 0;
  const facts = titleFacts(j.title);
  const said = (facts.type ??= readTitleType(j.title));
  return {
    part: said.part || (!said.full && (fl & FLAG.partTime) !== 0),
    full: said.full || (!said.part && (fl & FLAG.fullTime) !== 0),
    contract: said.temporary || (fl & FLAG.contract) !== 0,
  };
};
type Spots = ReadonlyMap<string, Spot>;
let citySpots: Spots | null = null;
/** Where US cities are (data/cities.js). Until a page gives it, a distance filter finds only the picked cities themselves. */
export const useCities = (spots: Spots): void => void (citySpots = spots);
/** The last picked cities, with each place's distance: 120,000 jobs share a few thousand places. */
interface Around { spots: Spots; places: string[]; miles: (place: string) => number }
let around: Around | undefined;
/** Miles from the nearest picked city; Infinity when either can't be placed. */
function milesTo(place: string, f: Filters): number {
  if (!place || !citySpots) return Infinity;
  if (around?.places !== f.places || around.spots !== citySpots) {
    const spots = citySpots;
    const from = f.places.map((p) => spotOf(spots, p)).filter((s) => s !== undefined);
    const miles = memo((p: string) => {
      const at = spotOf(spots, p);
      return at ? Math.min(Infinity, ...from.map((s) => milesBetween(s, at))) : Infinity;
    });
    around = { spots, places: f.places, miles };
  }
  return around!.miles(place);
}
const inPlace = (place: string, f: Filters) => f.places.includes(place) || (!!f.within && milesTo(place, f) <= f.within);
/** Which of a job's places is in or nearest the picked cities, and how far; null when the city filter didn't find it by one. */
export function foundNear(j: Job, f: Filters): { place: string; miles: number } | null {
  if (!f.places.length) return null;
  const near = [j.place, ...j.otherPlaces].filter((p) => p && inPlace(p, f)).map((place) => ({ place, miles: f.places.includes(place) ? 0 : milesTo(place, f) }));
  return near.sort((a, b) => a.miles - b.miles)[0] ?? null;
}
/** Can someone in one of these states take the remote job? Some are only for people living in a few of them. */
const remoteFrom = (j: Job, states: readonly string[]) => j.workplace === 'remote' && (!((j.flags ?? 0) & FLAG.livesThere) || j.states.some((s) => states.includes(s)));
const placeOk = (j: Job, f: Filters) =>
  !f.places.length || inPlace(j.place, f) || j.otherPlaces.some((x) => inPlace(x, f)) || f.places.some((p) => stateWide(p, j)) || (f.orRemote && remoteFrom(j, f.places.map((p) => (p.startsWith('All of ') ? (STATE_BY_NAME.get(p.slice(7).toLowerCase()) ?? '') : p.slice(-2)))));
/** Is the job in one of the picked states? Remote jobs that name no state pass only with "also show remote". */
const stateOk = (j: Job, f: Filters) => !f.states.length || j.states.some((s) => f.states.includes(s)) || (f.orRemote && remoteFrom(j, f.states));
/** "All of Texas": every job in that state, not only the cities with their own hub. */
export const STATEWIDE = (name: string) => `All of ${name}`;
const stateWide = (p: string, j: Job) => p.startsWith('All of ') && j.states.includes(STATE_BY_NAME.get(p.slice(7).toLowerCase()) ?? '');
/** The state a text names on its own ("texas", "TX"), as its full name; '' when it names something else. */
export function stateNamed(text: string): string {
  const t = text.trim().replace(/[.,]+$/, '');
  const code = /^[A-Za-z]{2}$/.test(t) ? t.toUpperCase() : STATE_BY_NAME.get(t.toLowerCase());
  return code && STATE_NAMES[code] ? STATE_NAMES[code]! : '';
}
/** State codes a typed search narrows to: the code itself ("tx") or any part of the name ("tex"). Empty text matches all. */
export function statesMatching(text: string): string[] {
  const t = text.trim().toLowerCase();
  return Object.entries(STATE_NAMES)
    .filter(([code, name]) => !t || code.toLowerCase() === t || name.toLowerCase().includes(t))
    .map(([code]) => code);
}
const kindOk = (j: Job, f: Filters) => !f.kinds.length || kindsOf(j).some((k) => f.kinds.includes(k));
const termOk = (j: Job, f: Filters) => !f.terms.length || jobTerms(j).some((x) => f.terms.includes(x));

// Longest names first, so "West Virginia" isn't read as "West" + Virginia.
const STATE_BY_NAME = new Map(Object.entries(STATE_NAMES).map(([k, v]) => [v.toLowerCase(), k] as const).sort((x, y) => y[0].length - x[0].length));
const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s.'-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());

/**
 * What a visitor typed as a place, as city hubs: "Dallas, Texas", "dallas tx" and "Dallas, TX" all give
 * "Dallas, TX". A city without a state gives every listed city of that name ("Springfield" → IL, MO, …).
 * US only: a place without a US state that isn't a listed city gives nothing.
 */
export function placesFor(text: string, known: Iterable<string>): string[] {
  // A resume's own line often ends in the ZIP code: "Dallas, TX 75201".
  const t = text.replace(/(?<=[a-z][\s,]+)\d{5}(?:-\d{4})?\s*$/i, '').replace(/\b(united states( of america)?|usa|u\.s\.a?\.?|us)\s*$/i, '').replace(/[\s,]+$/, '').trim();
  if (!t) return [];
  const all = [...known];
  // State at the end: a full name ("New York") or a two-letter code.
  let city = t;
  let state = '';
  const lower = t.toLowerCase();
  for (const [name, code] of STATE_BY_NAME) {
    if (lower.endsWith(name) && (lower.length === name.length || /[\s,]/.test(lower[lower.length - name.length - 1]!))) {
      city = t.slice(0, t.length - name.length);
      state = code;
      break;
    }
  }
  if (!state) {
    const m = /^(.*?)[\s,]+([A-Za-z]{2})$/.exec(t);
    if (m && STATE_NAMES[m[2]!.toUpperCase()]) {
      city = m[1]!;
      state = m[2]!.toUpperCase();
    }
  }
  city = city.replace(/[\s,]+$/, '').trim();
  // "New York" or "Washington" alone is a city, not a state.
  if (!city) [city, state] = [t, ''];
  if (state) {
    const label = `${titleCase(city)}, ${state}`;
    return [all.find((p) => p.toLowerCase() === label.toLowerCase()) ?? label];
  }
  return all.filter((p) => p.slice(0, p.lastIndexOf(',')).toLowerCase() === city.toLowerCase()).sort();
}

/** Every filter except `skip`, so a facet's counts show what picking another option would give. */
export function matches(j: Job, f: Filters, today: string, skip?: Facet): boolean {
  if (f.region === 'us' && j.country === 'intl') return false;
  if (f.company && j.company !== f.company) return false;
  if (skip !== 'fields' && f.fields.length && !f.fields.includes(j.field)) return false;
  if (skip !== 'workplaces' && f.workplaces.length && !f.workplaces.includes(wpOf(j))) return false;
  if (skip !== 'levels' && f.levels.length && !f.levels.includes(j.level)) return false;
  if (skip !== 'places' && !placeOk(j, f)) return false;
  if (skip !== 'states' && !stateOk(j, f)) return false;
  if (skip !== 'roles' && !roleOk(j, f)) return false;
  if (skip !== 'kinds' && !kindOk(j, f)) return false;
  if (!shiftOk(j, f)) return false;
  if (skip !== 'terms' && !termOk(j, f)) return false;
  // "Past 24h" means posted today or yesterday by date; "past 3 days" within 3; "past week" within 7 days; "past month" within 30.
  if (skip !== 'posted' && f.posted && daysAgo(j.posted, today) > Number(f.posted)) return false;
  if (!payOk(j, f)) return false;
  if (!postingOk(j, f)) return false;
  return queryOk(j, f, f.q ? readQuery(f.q).words : []);
}

export interface Counts {
  fields: Map<string, number>;
  workplaces: Map<string, number>;
  levels: Map<string, number>;
  places: Map<string, number>;
  /** Jobs per US state code, among the jobs that pass every other filter. */
  states: Map<string, number>;
  /** Roles (roleOf) of the jobs that pass every other filter. */
  roles: Map<string, number>;
  posted: Map<string, number>;
  kinds: Map<string, number>;
  terms: Map<string, number>;
  shifts: Map<string, number>;
  /** Jobs that pass every filter and also say this, by the filter's name in the address (see SAYS). */
  says: Map<string, number>;
}

/**
 * Facet counts in one pass: a job counts toward a facet's options when it passes every other filter.
 * (A job failing two facets counts nowhere; failing one, only in that one.)
 */
/** Filters that are one box to tick: their name in the address, and the jobs they keep. */
const SAYS: Array<[name: string, on: (j: Job) => boolean]> = [
  ['noexp', (j) => ((j.flags ?? 0) & FLAG.noExperience) !== 0],
  ['train', (j) => ((j.flags ?? 0) & FLAG.willTrain) !== 0],
  ['nodegree', (j) => degreeOf(j) === 0],
  ['now', (j) => ((j.flags ?? 0) & FLAG.hiringNow) !== 0],
  ['quick', (j) => ((j.flags ?? 0) & FLAG.quickApply) !== 0],
  ['short', isShortForm],
  ...OFFERS.map((x): [string, (j: Job) => boolean] => [x, (j) => ((j.offers ?? 0) & OFFER[x]) !== 0]),
];
export const noCounts = (): Counts => ({ fields: new Map(), workplaces: new Map(), levels: new Map(), places: new Map(), states: new Map(), roles: new Map(), posted: new Map(), kinds: new Map(), terms: new Map(), shifts: new Map(), says: new Map() });
/** Counts for every filter. A long list can be counted in parts: pass the counts so far as `c`. */
export function facetCounts(jobs: readonly Job[], f: Filters, today: string, c: Counts = noCounts()): Counts {
  const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
  const qWords = f.q ? words(f.q) : [];
  const company = f.company;
  for (const j of jobs) {
    if (f.region === 'us' && j.country === 'intl') continue;
    if (company && j.company !== company) continue;
    if (!payOk(j, f)) continue;
    if (!postingOk(j, f)) continue;
    if (!queryOk(j, f, qWords)) continue;
    const age = daysAgo(j.posted, today);
    const failField = f.fields.length > 0 && !f.fields.includes(j.field);
    const failWp = f.workplaces.length > 0 && !f.workplaces.includes(wpOf(j));
    const failLevel = f.levels.length > 0 && !f.levels.includes(j.level);
    const failPlace = !placeOk(j, f);
    const failState = !stateOk(j, f);
    const failPosted = f.posted !== '' && age > Number(f.posted);
    const failKind = !kindOk(j, f);
    const failShift = !shiftOk(j, f);
    const failTerm = !termOk(j, f);
    const failRole = !roleOk(j, f);
    const fails = +failField + +failWp + +failLevel + +failPlace + +failState + +failPosted + +failKind + +failShift + +failTerm + +failRole;
    if (fails > 1) continue;
    if (!fails || failField) bump(c.fields, j.field);
    if (!fails || failWp) bump(c.workplaces, wpOf(j));
    if (!fails || failLevel) bump(c.levels, j.level);
    if (!fails || failPlace) {
      if (j.place) bump(c.places, j.place);
      for (const x of j.otherPlaces) if (x !== j.place) bump(c.places, x);
    }
    if (!fails || failState) for (const x of j.states) bump(c.states, x);
    if (!fails || failKind) for (const k of kindsOf(j)) bump(c.kinds, k);
    if (!fails || failShift) for (const s of shiftsIn(j)) bump(c.shifts, s);
    if (!fails && (j.flags || j.offers)) for (const [name, on] of SAYS) if (on(j)) bump(c.says, name);
    if (!fails || failRole) {
      const r = roleOf(j.title);
      if (r) bump(c.roles, r);
    }
    if (!fails || failTerm) for (const x of jobTerms(j)) bump(c.terms, x);
    if (!fails || failPosted) {
      if (age <= 1) bump(c.posted, '1');
      if (age <= 3) bump(c.posted, '3');
      if (age <= 7) bump(c.posted, '7');
      if (age <= 30) bump(c.posted, '30');
    }
  }
  return c;
}

/** "Cashier" and "warehouse" ask for the work, not for running the place. In an office a manager may run only a product. */
const HANDS_ON: ReadonlySet<Field> = new Set(['trades', 'hospitality', 'healthcare', 'support', 'admin', 'security', 'education', 'operations', 'sales']);
const RUNS_IT = /\b(?:managers?|management|mgr|supervisors?|directors?|superintendents?|foreman|chief|vice president|vp|gm|(?:shift|team) lead(?:er)?s?)\b/i;

/**
 * "Relevant" with no resume: fresh postings first, a little credit for stating pay and for
 * matching the search in the title. With a resume, the match score leads and freshness breaks ties.
 */
export function relevance(j: Job, f: Filters, today: string, match?: number): number {
  const age = daysAgo(j.posted, today);
  // No date, no freshness credit: an undated posting may be months old.
  const fresh = Number.isFinite(age) ? Math.max(0, 30 - age) / 30 : 0;
  const titleHit = f.q ? 0.4 * Math.min(...readQuery(f.q).words.map((w) => inTitle(j, w)), 1) : 0;
  // A job found only by a skill it asks for sits below every job whose title, company or place matched.
  const bySkill = f.q && !f.exact && skillsFoundBy(j, f.q).length > 0 ? -1.2 : 0;
  // Someone who picked a town wants jobs there: one posted in 42 cities at once comes after
  // those however new it is and whatever its title (they earn up to 1.55), and so does one that names no employer.
  const everywhere = notOnlyHere(j, f) ? (match === undefined ? -1.6 : -0.6) : 0;
  const nobody = (j.flags ?? 0) & FLAG.unnamed ? -0.4 : 0;
  // Two weeks newer is worth as much as 15 miles: near ones first, among jobs about as new.
  const far = f.within && f.places.length ? -0.8 * Math.min(1, (foundNear(j, f)?.miles ?? 0) / 25) : 0;
  const boss = f.q && HANDS_ON.has(j.field) && RUNS_IT.test(j.title) && !RUNS_IT.test(f.q) && !f.levels.length ? -0.8 : 0;
  // Below everything else that fits (jobs earn up to 1.55), unless the search asks for such work.
  const selling = !f.company && goesLast(j, f.q) ? -4 : 0;
  const base = fresh + (j.pay ? 0.15 : 0) + titleHit + bySkill + everywhere + nobody + far + boss;
  return (match === undefined ? base : match / 100 * 3 + base * 0.5) + selling;
}

const MANY_PLACES = 9;
/** Found for a town or state that is one of many the job is posted in. */
const notOnlyHere = (j: Job, f: Filters): boolean => (f.places.length > 0 || f.states.length > 0) && j.otherPlaces.length >= MANY_PLACES;
/** Relevance a company's 2nd, 3rd … job gives up, so results mix companies. */
export const COMPANY_REPEAT_PENALTY = 0.12;
/** What a search for an employer by name gives its own jobs: more than all their repeats take away. */
const EMPLOYER_FIRST = 10_000;

interface Ranked { j: Job; s: number; day: number; /** The start of the id as a number that sorts the same way. */ tie: number }
/**
 * Equal jobs in no company's favor: ids are hashes, so this is a fixed shuffle. The boards are read from A to Z, and
 * without it the first page was one kind of company, all starting with "A".
 */
const shuffled = (a: Job, b: Job) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
/** Comparing long texts hundreds of thousands of times is most of the wait on a phone: seven letters as one number decide nearly every tie. */
const idStart = (id: string): number => {
  let n = 0;
  let plain = true; // past a letter that doesn't fit, the ids themselves are compared
  for (let i = 0; i < 7; i++) {
    const c = plain && i < id.length ? id.charCodeAt(i) : 0;
    if (c > 126) plain = false;
    n = n * 128 + Math.min(127, c);
  }
  return n;
};
/** Highest score first, newest among equals. */
const highest = (a: Ranked, b: Ranked) => b.s - a.s || b.day - a.day || a.tie - b.tie || shuffled(a.j, b.j);
const scored = (j: Job, s: number): Ranked => ({ j, s, day: dayNum(j.posted), tie: idStart(j.id) }); // the day as a number: undated is -1, so last
/** Each score is worked out once and carried with its job. */
const byScore = (list: readonly Job[], score: (j: Job) => number): Ranked[] =>
  list
    .map((j) => scored(j, score(j)))
    .sort(highest);
/** The usual order: rank, then spread. */
function rank(jobs: readonly Job[], f: Filters, today: string, matchOf?: (j: Job) => number | undefined): Ranked[] {
  const first = employerFirst(jobs, f);
  return byScore(jobs, (j) => relevance(j, f, today, matchOf?.(j)) + (first?.(j) ? EMPLOYER_FIRST : 0));
}
/**
 * "Target" asks for jobs at Target, not for a "Target Marketing Manager": whether a job is the named employer's own. Null when
 * no employer listed has the name, or it is also a word many more titles use ("Clerk" and "Engine" are companies too).
 */
function employerFirst(jobs: readonly Job[], f: Filters): ((j: Job) => boolean) | null {
  const query = f.q && !f.exact ? readQuery(f.q) : null;
  if (!query?.employer) return null;
  if (query.public) return (j) => isEmployer(j, query);
  let own = 0;
  let titles = 0;
  for (const j of jobs) if (isEmployer(j, query)) own++; else if (query.words.every((w) => inTitle(j, w) === 1)) titles++;
  return own > 0 && own >= titles ? (j) => isEmployer(j, query) : null;
}
/**
 * Spreads companies out: each further job from the same company drops a little, so one company with forty fresh
 * postings doesn't fill the first page. Filtering to one company is unaffected (same drop for all).
 */
function spread(ranked: Ranked[]): Job[] {
  const seen = new Map<string, number>();
  for (const x of ranked) dropRepeat(x, seen);
  return ranked.sort(highest).map((x) => x.j);
}
function dropRepeat(x: Ranked, seen: Map<string, number>) {
  const n = seen.get(x.j.company) ?? 0;
  seen.set(x.j.company, n + 1);
  x.s -= COMPANY_REPEAT_PENALTY * n;
}

/**
 * `spread(rank(…))` of a whole list with nothing searched, a few thousand jobs between pauses: sorting 300,000 at once
 * freezes a phone for a second. Jobs with the same score and day are piled first, and each small pile put in order.
 */
export function* orderInSteps(jobs: readonly Job[], f: Filters, today: string): Generator<undefined, Job[], undefined> {
  let ranked: Ranked[] = [];
  for (let from = 0; from < jobs.length; from += STRETCH) {
    for (const j of jobs.slice(from, from + STRETCH)) if (matches(j, f, today)) ranked.push(scored(j, relevance(j, f, today)));
    yield;
  }
  ranked = yield* inPiles(ranked);
  const seen = new Map<string, number>();
  for (const [i, x] of ranked.entries()) {
    dropRepeat(x, seen);
    if (i % STRETCH === 0) yield;
  }
  return (yield* inPiles(ranked)).map((x) => x.j);
}
/** The same order as sorting by `highest`. */
function* inPiles(list: Ranked[]): Generator<undefined, Ranked[], undefined> {
  const piles = new Map<number, Map<number, Ranked[]>>();
  for (const [i, x] of list.entries()) {
    let days = piles.get(x.s);
    if (!days) piles.set(x.s, (days = new Map()));
    const pile = days.get(x.day);
    if (pile) pile.push(x);
    else days.set(x.day, [x]);
    if (i % STRETCH === 0) yield;
  }
  const out: Ranked[] = [];
  let paused = 0;
  for (const [, days] of [...piles].sort((a, b) => b[0] - a[0])) {
    for (const [, pile] of [...days].sort((a, b) => b[0] - a[0])) {
      for (const x of pile.sort(highest)) out.push(x);
      if (out.length - paused < STRETCH) continue;
      paused = out.length;
      yield;
    }
  }
  return out;
}

/** 0: the title names the search. 1: its words are in the title in part, the company or the place. 2: only a skill the posting asks for. */
function searchStep(j: Job, q: string): 0 | 1 | 2 {
  if (skillsFoundBy(j, q).length) return 2;
  const read = readQuery(q).words;
  return read.length && read.some((w) => inTitle(j, w) >= NAMED) && read.every((w) => inTitle(j, w) >= NAMED || !inTitle(j, w)) ? 0 : 1;
}
/** The title names the job searched for. */
export const namesSearch = (j: Job, q: string): boolean => searchStep(j, q) === 0;
/** The word itself or another name for the job, not a part of a longer word. */
const NAMED = 0.6;

export function sortJobs(jobs: Job[], f: Filters, today: string, matchOf?: (j: Job) => number | undefined): Job[] {
  let out = [...jobs];
  // A search asks for that job first: under every order, jobs named so come before jobs that only mention it.
  const lead = (list: Job[]): Job[] => {
    if (!f.q || f.exact) return list;
    const own = employerFirst(list, f);
    // An everyday name also finds what employers call the job ("handyman": Maintenance Technician). By relevance, titles that say the name itself lead.
    const typed = f.sort === 'rel' ? readQuery(f.q).words.filter((w) => titlesFor(w)) : [];
    const steps: Job[][] = [[], [], [], [], []];
    // By relevance, a job posted in 42 cities waits for the ones only here: those with the name, or the whole kind of work when that was the search.
    const wide: Job[] = [];
    const after = readQuery(f.q).kind ? 4 : 3;
    for (const j of list) {
      const step = own?.(j) ? 0 : 1 + searchStep(j, f.q);
      if (step && step < after - 1 && f.sort === 'rel' && notOnlyHere(j, f)) wide.push(j);
      else steps[step === 0 || (step === 1 && typed.every((w) => inTitle(j, w) > SAID_OTHERWISE)) ? step : step + 1]!.push(j);
    }
    steps.splice(after, 0, wide);
    const led = steps.flat();
    if (f.sort !== 'rel' || f.company) return led;
    return [...led.filter((j) => !goesLast(j, f.q)), ...led.filter((j) => goesLast(j, f.q))];
  };
  if (f.sort === 'new') out = byScore(out, () => 0).map((x) => x.j);
  else if (f.sort === 'pay') out = byScore(out, (j) => yearlyPay(j.pay)).map((x) => x.j);
  else if (f.sort === 'match' && matchOf) {
    // Best match: the resume match score alone, newest first among equals.
    out = byScore(out, (j) => matchOf(j) ?? -1).map((x) => x.j);
  } else {
    out = spread(rank(out, f, today, matchOf));
    // The shortest forms first, in the usual order among equals; a form of unknown length goes last.
    if (f.sort === 'fast') out.sort((a, b) => (minutesToApply(a) || Infinity) - (minutesToApply(b) || Infinity) || 0);
  }
  out = lead(out);
  // Exact title: the closest titles lead (same title, then starts with it, then holds it, shorter first);
  // the chosen sort orders jobs within each step. Stable sort keeps that order.
  // Not for Best match: there the resume score alone decides, highest first (the exact filter already narrowed the list).
  if (f.exact && f.q && f.sort !== 'new' && f.sort !== 'pay' && f.sort !== 'match' && f.sort !== 'fast') {
    const key = new Map(out.map((j) => [j.id, titleRank(j.title, f.q) * 1000 + Math.min(999, norm(j.title).length - norm(f.q).length)]));
    out.sort((a, b) => key.get(a.id)! - key.get(b.id)!);
  }
  return out;
}

/** A sorted list with each job that a company posts in many places taking one row: `more` holds the rest, by the first one's id. */
export function foldRepeats(sorted: readonly Job[]): Folded {
  return atOnce(foldInSteps(sorted));
}
export interface Folded { rows: Job[]; more: Map<string, Job[]> }
/** The same, a stretch of jobs at a time. */
export function* foldInSteps(sorted: readonly Job[]): Generator<undefined, Folded, undefined> {
  const rows: Job[] = [];
  const more = new Map<string, Job[]>();
  const firsts: Array<Job | undefined> = []; // by `sameAs`: a map took five times as long
  for (const [i, j] of sorted.entries()) {
    if (i % STRETCH === STRETCH - 1) yield;
    const n = sameAs(j);
    const first = firsts[n];
    if (!first) {
      firsts[n] = j;
      rows.push(j);
    } else {
      const rest = more.get(first.id);
      if (rest) rest.push(j);
      else more.set(first.id, [j]);
    }
  }
  return { rows, more };
}

// ------------------------------------------------------------------ display

const SHORT_PERIOD: Partial<Record<string, string>> = { hour: 'hr', week: 'wk', month: 'mo' };
/** "$22/hr" for someone who thinks in years, "$60k" for someone who thinks in hours; '' where the job isn't full time. */
export function payTheOtherWay(j: Pick<Job, 'pay' | 'title'> & { flags?: number }): string {
  const { pay } = j;
  if (!pay || (pay.period !== 'hour' && pay.period !== 'year') || pay.max <= 0) return '';
  if ((j.flags ?? 0) & FLAG.partTime || /\b(?:part[- ]time|per diem|prn|on[- ]call|seasonal)\b/i.test(j.title)) return '';
  const hourly = pay.period === 'hour';
  const f = (n: number) => (hourly ? `$${(Math.round((n * 2080) / 100) * 100).toLocaleString('en-US')}` : `$${Math.round(n / 2080)}`);
  const [low, high] = [f(pay.min), f(pay.max)];
  return `About ${low === high ? low : `${low} to ${high}`} ${hourly ? 'a year' : 'an hour'} at 40 hours a week.`;
}

/** `flags` tells a lone amount that is the most ("Up to $100/hr") or the least ("From $22/hr") a posting offers. */
export function formatPay(p: Job['pay'], flags = 0): string {
  if (!p) return '';
  const f = (n: number) => (p.period === 'year' ? (n >= 999_500 ? `$${+(n / 1e6).toFixed(2)}M` : `$${Math.round(n / 1000)}k`) : `$${n >= 1000 ? Math.round(n).toLocaleString('en-US') : Number.isInteger(n) ? n : n.toFixed(2)}`);
  const edge = flags & FLAG.payMost ? 'Up to ' : flags & FLAG.payLeast ? 'From ' : '';
  const r = f(p.min) === f(p.max) ? edge + f(p.min) : `${f(p.min)} - ${f(p.max)}`;
  return p.period === 'year' ? r : `${r}/${SHORT_PERIOD[p.period] ?? p.period}`;
}

export function postedLabel(posted: string, today: string): string {
  if (!posted) return 'date not listed';
  const d = daysAgo(posted, today);
  if (d === 0) return 'today';
  if (d === 1) return 'yesterday';
  if (d < 7) return `${d}d ago`;
  if (d < 30) return `${Math.floor(d / 7)}w ago`;
  if (d < 365) return `${Math.floor(d / 30)}mo ago`;
  return 'over a year ago';
}

/** The job's type in words, or '' when neither its title, its posting nor its board says. */
export function jobType(j: KindFacts): string {
  if (j.level === 'intern') return 'Internship';
  const { full, part, contract } = typeOf(j);
  const hours = full && part ? 'Full-time or part-time' : part ? 'Part-time' : full ? 'Full-time' : '';
  return contract ? (hours && !(full && part) ? `${hours} contract` : 'Contract') : hours;
}

/** "Acme’s", "Road & Rail Services’", "Macy’s": what stands before "site". */
export const whose = (name: string): string => (/['’]s$/i.test(name) ? name : `${name}${/s$/i.test(name) ? '’' : '’s'}`);
/** The posting is an announcement on the federal government's own job site, not on the agency's. */
export const onUsajobs = (url: string): boolean => /^https:\/\/www\.usajobs\.gov\//.test(url);
/** Where a job is applied for: "Acme’s site", "USAJOBS". */
export const siteOf = (j: { company: string; url: string }): string => (onUsajobs(j.url) ? 'USAJOBS' : `${whose(j.company)} site`);

/** The level in words, or '' for a job that is under Mid level only because neither its title nor its posting says anything ("Pharmacist"). */
export const levelSaid = (j: Pick<Job, 'title' | 'level' | 'yearsMin'>): string =>
  j.level !== 'mid' || j.yearsMin || /\bmid\b|\bjourney|\bintermediate\b|\bii\b/i.test(j.title) || rankTwo(j.title) ? LEVEL_LABELS[j.level] : '';
/** "Technician 2", "Level 2": a rank. Not the number in "Pre-K Teacher (1/2 day PM)", "Shift 2", "Grade 2 Teacher" or "2 positions". */
const rankTwo = (title: string): boolean => {
  const before = /([\p{L})]+)[ -]+2(?=\s*(?:$|[,:;(|/–—-]))/u.exec(title)?.[1];
  return !!before && !/^(?:shift|grade|team|crew|unit|site|store|building|plant|floor|ward|zone|district|region|route|week|year|phase|group|section|room|school|station|days?|of|to|and|or|\)?no)$/i.test(before);
};

/** "Ohio, Indiana or Michigan". */
/** A remote job open to all but one to three states: those. */
export function closedStates(states: readonly string[]): string[] {
  const left = states.length ? Object.keys(STATE_NAMES).filter((s) => !states.includes(s)) : [];
  return left.length <= 3 ? left.sort() : [];
}
export const inWords = (states: readonly string[]): string => new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(states.map((s) => (s === 'DC' ? 'Washington, DC' : (STATE_NAMES[s] ?? s))));

const STATE_CODE = new Map(Object.entries(STATE_NAMES).map(([code, name]) => [name.toLowerCase(), code]));
const COUNTRY = /,\s*(united states( of america)?|usa?|u\.s\.a?\.?)$/i;
/** "Charlotte, North Carolina, United States" as people write it: "Charlotte, NC". Anything else stays as the board wrote it. */
export function shortPlace(text: string): string {
  if (/[;|•]/.test(text)) return text;
  const own = text.trim().replace(COUNTRY, '');
  const [, city, state] = /^([^,]+),\s*([A-Za-z. ]+)$/.exec(own) ?? [];
  const code = state && (STATE_CODE.get(state.toLowerCase()) ?? (state in STATE_NAMES ? state : undefined));
  // "WILSONVILLE, OR" is a job system shouting; "NYC" and "DC" are names.
  if (code) return `${/^[A-Z][A-Z .'-]{4,}$/.test(city!) ? titleCase(city!) : city}, ${code}`;
  return STATE_CODE.has(own.toLowerCase()) ? own : text;
}

export function locationLabel(j: Job, here = ''): string {
  // Found by another of its places: lead with that one, or "Austin, TX +1" looks wrong in a search near Dallas.
  // "665 Clyde Avenue, Mountain View, CA" is for the job's own page; a row says the town.
  const where = (here !== j.place && here) || (/\d/.test(j.location) && j.place) || shortPlace(j.location) || (j.workplace === 'remote' ? 'Remote' : 'Location not listed');
  return j.moreLocations ? `${where} +${j.moreLocations}` : where;
}

/**
 * The site's list is two files: the newest jobs, small enough that a phone can filter those at once, and every other
 * job, read right after. Together they are the whole list, in its order.
 */
export const LIST_FILES = ['data/list.js', 'data/list-older.js'] as const;
/**
 * The older jobs once more, in two parts, for phones: those from the last three weeks are a third of the download, and
 * answer most searches. The rest come when a search finds few, or when asked for.
 */
export const OLDER_PARTS = ['data/list-weeks.js', 'data/list-months.js'] as const;
export const PART_DAYS = 21;
/** The first file goes back two weeks, or fewer whole days when that is more jobs than a phone reads quickly. */
export const NEWEST_DAYS = 14;
export const NEWEST_MOST = 40_000;
export function newestDays(jobs: readonly Job[], today: string, most = NEWEST_MOST): number {
  const within = (days: number) => jobs.filter((j) => isNewest(j, today, days)).length;
  let days = NEWEST_DAYS;
  while (days > 1 && within(days) > most) days--; // today and yesterday always, however many there are
  return days;
}
export const isNewest = (j: Job, today: string, days = NEWEST_DAYS): boolean => daysAgo(j.posted, today) <= days;

export { dataUrl, fetchAgain };

const COLS = ',"cols":[';
/** A list's file as text: plain JSON, with each column on a line of its own so that it can be read piece by piece. */
export const packedText = ({ cols, ...rest }: PackedIndex): string => `${JSON.stringify(rest).slice(0, -1)}${COLS}\n${cols.map((c) => JSON.stringify(c)).join(',\n')}\n]}`;

/** Lets the page answer a tap before the next piece. */
const pause = () =>
  new Promise<void>((done) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => (port1.close(), done());
    port2.postMessage(0);
  });

/**
 * Reads `packedText` as it arrives, a column at a time. The older jobs are 40 MB of text: decoding and parsing them in one
 * go stopped a slow phone for two seconds, twice.
 */
export async function readColumns(res: Response): Promise<PackedIndex> {
  if (!res.body) return (await res.json()) as PackedIndex;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let file: PackedIndex | undefined;
  let rest = '';
  let lastPause = performance.now();
  for (let done = false; !done; ) {
    const part = await reader.read();
    done = part.done;
    const text = part.done ? decoder.decode() : decoder.decode(part.value, { stream: true });
    let from = 0;
    for (let end: number; (end = text.indexOf('\n', from)) >= 0; from = end + 1) {
      const line = rest + text.slice(from, end);
      rest = '';
      if (file) file.cols.push(JSON.parse(line.endsWith(',') ? line.slice(0, -1) : line) as unknown[]);
      else file = { ...(JSON.parse(`${line.slice(0, -COLS.length)}}`) as Omit<PackedIndex, 'cols'>), cols: [] };
      await pause();
      lastPause = performance.now();
    }
    rest += text.slice(from);
    if (performance.now() - lastPause > 30) {
      await pause();
      lastPause = performance.now();
    }
  }
  // Written on one line, as before Dec 26, 2026; or cut off on the way, which JSON.parse refuses.
  if (!file) return JSON.parse(rest) as PackedIndex;
  if (rest !== ']}') throw new Error('the list ended early');
  return file;
}

/** One of the list's files; throws when it can't be read. */
export async function readList(base: string, file: (typeof LIST_FILES | typeof OLDER_PARTS)[number], init: RequestInit = {}, ask?: (url: string) => Promise<Response>): Promise<PackedIndex> {
  const res = await fetchAgain(dataUrl(base, file), init, ask);
  if (!res.ok) throw new Error(`${file} ${res.status}`);
  return readColumns(res);
}

export { companyPackOf, packOf, SITE_JOB_ID } from './packs.ts';

/** A company's page on the site, by the name its jobs show. */
export const companyUrl = (base: string, name: string) => `${base}company/?name=${encodeURIComponent(name)}`;

/** Can this browser unzip a job's file? (Safari from 16.4, Firefox from 113, Chrome from 80.) */
export const canUnpack = () => typeof DecompressionStream === 'function';

/** The job `id` from a downloaded pack, or null when it isn't in it (the job has closed). */
export async function fromPack<T>(file: Response, id: string): Promise<T | null> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  // A server between here and the site may have unzipped it already.
  const zipped = bytes[0] === 0x1f && bytes[1] === 0x8b;
  const text = zipped ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text() : new TextDecoder().decode(bytes);
  const pack = JSON.parse(text) as Record<string, T>;
  return Object.hasOwn(pack, id) ? pack[id]! : null;
}

/** Application-form hosts the ApplyPilot extension fills (its manifest's content script matches; a test keeps them in step). */
export const FILLABLE_HOSTS: readonly string[] = ['job-boards.greenhouse.io', 'boards.greenhouse.io', 'jobs.lever.co', 'jobs.ashbyhq.com'];
/** Systems whose forms it reads too (DECISIONS 118), but from "Fill this form" in its popup, unless the person let its button show on job sites. */
const POPUP_HOSTS = /\.(bamboohr\.com|applytojob\.com|breezy\.hr|recruitee\.com|teamtailor\.com|personio\.(com|de))$|^(careers\.hireology\.com|recruiting\.paylocity\.com|jobs\.gem\.com|(job-)?boards\.eu\.greenhouse\.io|jobs\.eu\.lever\.co)$/;
/** Where the extension fills this job's form from: a button on the form itself, its popup, or not known to work (null). */
export function extensionFills(url: string): 'page' | 'popup' | null {
  try {
    const u = new URL(url);
    return u.protocol !== 'https:' ? null : FILLABLE_HOSTS.includes(u.hostname) ? 'page' : POPUP_HOSTS.test(u.hostname) ? 'popup' : null;
  } catch {
    return null;
  }
}

/** Links to postings come from job boards: only https is ever followed. */
export const safeUrl = (u: string) => (/^https:\/\//i.test(u) ? u : '#');

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export interface Ats {
  title: { text: string; found: 'exact' | 'role' | 'no'; role: string };
  company: { text: string; found: boolean };
}
const hasPhrase = (hay: string, phrase: string) => {
  const p = phrase.trim().toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  return !!p && new RegExp(`(^|[^a-z0-9])${p}($|[^a-z0-9])`, 'i').test(hay);
};
/** Like an applicant tracking system's keyword scan: the exact job title, the core role, and the company name, as written. */
export function atsScan(resumeText: string, title: string, company: string): Ats {
  const role = roleOf(title);
  return {
    title: { text: title, role, found: hasPhrase(resumeText, title) ? 'exact' : role && hasPhrase(resumeText, role) ? 'role' : 'no' },
    company: { text: company, found: hasPhrase(resumeText, company) },
  };
}
