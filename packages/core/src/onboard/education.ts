import type { MasterResume } from '../config/schema.ts';
import { stateCode } from '../config/states.ts';
import { findDates } from './dates.ts';

/**
 * School, degree and field of study for application forms, read from the resume's own education lines. Forms ask
 * for them one by one, while a resume writes them in a line or two. Anything unclear (a degree in progress, two
 * degrees at the same level, a campus of a university system) is left out, so the question goes to the person.
 */
export interface EducationAnswers {
  school?: string;
  degree?: string;
  discipline?: string;
}

/** Highest first. The words are the start of what forms offer ("Bachelor's Degree"). */
const LEVELS: Array<[string, RegExp]> = [
  ['Doctor', /\b(doctor(ate)?|ph\.?\s?d|ed\.?d|d\.?n\.?p|m\.?d|j\.?d|pharm\.?d)\b/i],
  ["Master's", /\bmaster(['’]?s)?\b|\bM\.?\s?(S|A|Ed|Eng|Sc|S\.?N|B\.?A|P\.?H|P\.?A|S\.?W|F\.?A|Tech|Com|C\.?A)\b\.?/],
  ["Bachelor's", /\bbachelor(['’]?s)?\b|\bB\.?\s?(S|A|Sc|Eng|S\.?N|B\.?A|F\.?A|S\.?W|S\.?E|A\.?Sc|Tech|Com|C\.?A)\b\.?|\bB\.E\b\.?/],
  ["Associate's", /\bassociate(['’]?s)?\b|\bA\.?\s?(A|S|A\.?S|D\.?N)\b\.?/],
];
/** Under the four: said only when the resume lists nothing after it. */
const HIGH_SCHOOL = LEVELS.length;
const GED = HIGH_SCHOOL + 1;
const nameOf = (level: number) => (level === GED ? 'GED' : level === HIGH_SCHOOL ? 'High School' : LEVELS[level]![0]);
const IS_GED = /\b(?:GED|G\.E\.D\.?|HSED|HiSET|high school equivalency)(?![\w.])/i;
/** "Reno High School", "Reno High", "Reno Senior High": a school's own name. "High School Diploma" is what it gave. */
const HIGH_SCHOOL_NAME = /^(?!(?:some|senior|general|my|local) )(?=\p{Lu})[\p{L}\d.'’&-]+(?: [\p{L}\d.'’&-]+){0,4}? (?:high|secondary)(?: school)?$/iu;
const DIPLOMA = /\bdiploma\b|\bgraduated?\b/i;

/** The full names need their own case-blind look: "BACHELOR OF SCIENCE". */
const levelOf = (s: string) => STATE_LIKE.test(s) ? -1 : LEVELS.findIndex(([name, re]) => re.test(s) || new RegExp(`\\b${name.replace("'s", '')}(['’]?s)?( degree| of\\b| in\\b)`, 'i').test(s));

/** Massachusetts, Mississippi and Maryland, or a degree: only "MS Statistics" and "M.S." are surely a degree. */
const STATE_LIKE = /(^|\s)(MA|MS|MD)$/;

const isState = (s: string) => stateCode(s) !== '';
const SCHOOL = /\b(university|college|institute|school|academy|polytechnic|universit\w+)\b/i;
/** "Some college coursework", "High School Diploma", "Attended", "School:": about a school, not its name. */
const NOT_A_NAME = /^(?:(?:some|high|senior high|secondary|trade|vocational|night|graduate) (?:school|college)\b|(?:some|no|partial) )/i;
const SAID_BEFORE = /^(?:(?:name of )?(?:school|college|university|institution)(?: name)?\s*:|attended|graduated? (?:of|from)|diploma from)\s+/i;
const UNFINISHED = /\b(expected|anticipated|pursuing|in progress|candidate|current(ly)?|present|incomplete|coursework|credits?|attended|studied|toward|did not|withdr\w+)\b/i;
/** "University of California, Berkeley": the part after the comma is the school, so half of it would be wrong. */
const SYSTEM = /^(university of [\w ]+|[\w ]+ state university|state university of new york|city university of new york|suny|cuny)$/i;
/** Its campuses are colleges of their own, so the campus goes with the name even with the state after it. */
const MANY_CAMPUSES = /^(?:university of (?:alabama|alaska|arkansas|california|colorado|hawai['’ʻ]?i|houston|illinois|maine|maryland|massachusetts|michigan|minnesota|missouri|nebraska|nevada|north carolina|south carolina|tennessee|texas|wisconsin)|california state university|state university of new york|city university of new york|suny|cuny)$/i;
const DATES = /\(?\b(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*\.?\s+)?(?:19|20)\d{2}\b.*$/i;

/** "Bachelor of Science in Biology", "B.S. Computer Science", "Bachelor's degree, Economics" → the field alone. */
function disciplineOf(s: string): string | undefined {
  const rest = s
    .replace(/^.*?\b(?:(?:bachelor|master|associate|doctor)(?:['’]?s)?(?:\s+degree)?(?:\s+of\s+(?:applied\s+)?(?:science|arts|fine arts|philosophy|(?:technology|engineering|commerce|education)(?= in\b)))?|[BMA]\.?\s?(?:S|A|Sc|Eng|Tech|Com|A\.?S|F\.?A)|ph\.?\s?d)\b\.?/i, '')
    .replace(/^\s*(?:degree)?\s*(?:,|:|-|–|\bin\b)?\s*/i, '')
    .trim();
  if (rest === s.trim()) return undefined; // no degree words to take off
  // Only a plain name of a field: letters, "&" and "and", a few words.
  return /^[A-Za-z][A-Za-z&/ ]{2,50}$/.test(rest) && rest.split(' ').length <= 6 && !/\b(of|with|from|at|gpa|honors?|degree|nursing degree)\b/i.test(rest) && !SCHOOL.test(rest) ? rest : undefined;
}

interface Entry {
  school?: string;
  level: number;
  discipline?: string;
  highSchool?: boolean;
  /** A course at a school that gives no degree: "General Assembly, Software Development Bootcamp". */
  bootcamp?: boolean;
  /** "State University, MS": the state or the degree? */
  unclear?: boolean;
}

const BOOTCAMP = /\bboot ?camp\b/i;
/** The course and who gave it, each a part of the line by itself. Anything else is not split by guessing. */
function readBootcamp(line: string): Entry | null {
  const pieces = line.replace(/\([^)]*\)/g, ' ').split(/\t|\s{2,}|\s*[|•·,]\s*|\s+[–—-]\s+/).map((p) => p.replace(DATES, '').trim()).filter((p) => p && !UNFINISHED.test(p) && !isState(p));
  const at = pieces.findIndex((p) => BOOTCAMP.test(p));
  if (at < 0 || pieces.filter((p) => BOOTCAMP.test(p)).length > 1 || pieces.some((p) => levelOf(p) >= 0)) return null;
  // First comes the school, then the course, or the other way round. A city after both is neither.
  const school = at === 0 ? pieces[1] : at === 1 ? pieces[0] : undefined;
  return school && /^\p{Lu}[\p{L}\d.'’& -]{1,50}$/u.test(school) && /^\p{Lu}/u.test(pieces[at]!) ? { level: -1, school, discipline: pieces[at]!, bootcamp: true } : null;
}

function readLine(line: string): Entry {
  const camp = BOOTCAMP.test(line) ? readBootcamp(line) : null;
  if (camp) return camp;
  const out: Entry = { level: -1 };
  // "Psychology, minor in Spanish": the major is the answer.
  line = line.replace(/[,;(]?\s*\b(?:with (?:an? )?)?minor(?:ed)?(?: in|:)\s+[^,;|()\t]+\)?/gi, '');
  // "|", "•", a tab or a spaced dash separate parts for sure; commas do too, except inside a school's name.
  for (const part of line.split(/\t|\s{2,}|\s*[|•·]\s*|\s+[–—-]\s+/)) {
    const pieces = part.split(/\s*,\s*/).map((p) => p.replace(DATES, '').replace(SAID_BEFORE, '').trim()).filter(Boolean);
    pieces.forEach((p, i) => {
      if (STATE_LIKE.test(p) && (i === 0 || SCHOOL.test(pieces[i - 1]!))) out.unclear = true;
      if (IS_GED.test(p)) out.level = out.level < 0 ? GED : out.level;
      else if (!out.school && HIGH_SCHOOL_NAME.test(p) && !DIPLOMA.test(p)) {
        out.school = p;
        out.highSchool = true;
      } else if (/\bhigh school\b/i.test(p) && DIPLOMA.test(p)) out.level = out.level < 0 ? HIGH_SCHOOL : out.level;
      else if (!out.school && SCHOOL.test(p) && !NOT_A_NAME.test(p) && !(levelOf(p) >= 0)) {
        const campus = pieces[i + 1];
        const state = !!pieces[i + 2] && (/^[A-Z]{2}(?: \d{5})?$/.test(pieces[i + 2]!) || isState(pieces[i + 2]!));
        // "University of the Pacific, Stockton, CA" is a city; "University of Nevada, Reno" is its name.
        if (!SYSTEM.test(p) || !campus || p.endsWith(` ${campus}`) || levelOf(campus) >= 0 || isState(campus) || /^[A-Z]{2}(?: \d{5})?$/.test(campus)) out.school = p;
        else out.school = !/^\p{Lu}[\p{L}.'’-]*(?: [\p{L}.'’-]+){0,2}$/u.test(campus) || (!state && !MANY_CAMPUSES.test(p)) ? '' : MANY_CAMPUSES.test(p) ? `${p}, ${campus}` : p;
      } else if (out.level < 0 && levelOf(p) >= 0) {
        out.level = levelOf(p);
        const next = pieces[i + 1];
        const field = disciplineOf(p) ?? (next && !SCHOOL.test(next) ? disciplineOf(`B.S. ${next}`) : undefined);
        if (field) out.discipline = field;
      }
    });
  }
  // "Reno High School | Diploma".
  if (out.level < 0 && out.highSchool && DIPLOMA.test(line)) out.level = HIGH_SCHOOL;
  return out;
}

/** A diploma on the line above or below its high school. */
const diplomaOver = (r: Entry & { line: string }) => (r.level < 0 && !r.school && /^\W*diploma\b/i.test(r.line) ? { ...r, level: HIGH_SCHOOL } : r);

const MONTH_NAMES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** A term by its last month: "Spring 2026" is over in June. A winter term can end on either side of New Year. */
const TERM_ENDS: Record<string, number> = { spring: 5, summer: 8, fall: 12, autumn: 12 };
const YEAR_WITH_MONTH = /\b(?:(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,? ?(?:\d{1,2}(?:st|nd|rd|th)?,? ?)?|(spring|summer|fall|autumn),? ?|(\d{1,2})\/(?:\d{1,2}\/)?)((?:19|20)\d{2})\b|\b((?:19|20)\d{2})-(\d{2})\b|\b((?:19|20)\d{2})\b/gi;

/** A date in the line may still be to come: a month not over yet, or this year with no month. "May 2026" is over in December 2026. */
function stillToCome(line: string, now: Date): boolean {
  return [...line.matchAll(YEAR_WITH_MONTH)].some((m) => {
    const year = Number(m[4] ?? m[5] ?? m[7]);
    if (year !== now.getFullYear()) return year > now.getFullYear();
    const month = m[1] ? MONTH_NAMES.indexOf(m[1].toLowerCase()) + 1 : m[2] ? TERM_ENDS[m[2].toLowerCase()]! : Number(m[3] ?? m[6] ?? 0);
    return month < 1 || month > now.getMonth();
  });
}

export function educationFrom(education: MasterResume['education'], now = new Date()): EducationAnswers {
  const lines = education.map((e) => `${e.line}${e.detail ? ` | ${e.detail}` : ''}`);
  const all = lines.join('\n');
  if (UNFINISHED.test(all) || stillToCome(all, now)) return {};
  const entries = lines.map(readLine);
  if (entries.some((e) => e.unclear)) return {};
  const degrees = entries.filter((e) => e.level >= 0);
  // High school is their highest only when nothing after it is listed: a certificate or a college with no degree named may be.
  const after = entries.some((e, i) => (e.school && !e.highSchool) || (e.level < 0 && /\b(?:certificat\w*|licens\w*|program|trade|apprentic\w*|bootcamp|training|college|degree)\b/i.test(lines[i]!)));
  if (!degrees.length || (degrees.every((e) => e.level >= HIGH_SCHOOL) && after)) return {};
  const top = Math.min(...degrees.map((e) => e.level));
  const best = degrees.filter((e) => e.level === top);
  // Forms list each doctorate by name (Ph.D., M.D., J.D.), so which one is the person's to pick.
  const degree = top === 0 ? {} : { degree: nameOf(top) };
  if (best.length > 1) return degree;
  const entry = best[0]!;
  // The school on its own line above or below its degree, only when there is just the one of each.
  const schools = entries.filter((e) => e.school !== undefined && !e.bootcamp);
  const school = entry.school ?? (degrees.length === 1 && schools.length === 1 ? schools[0]!.school : undefined);
  return { ...(school ? { school } : {}), ...degree, ...(entry.discipline ? { discipline: entry.discipline } : {}) };
}

/** One school of the resume, as a form with a box for each asks for it. Dates as "2018-05" or "2018". */
export interface SchoolEntry extends EducationAnswers {
  school: string;
  bootcamp?: boolean;
  start?: string;
  end?: string;
}

/**
 * Every school on the resume, in its order. A degree on the line above or below its school belongs to it. A degree not
 * finished yet is never given as earned, nor a date that is still to come. Null when a line can't be read for sure (a
 * school with no name, two degrees that could be either's): then the person adds their schools.
 */
export function schoolsFrom(education: MasterResume['education'], now = new Date()): SchoolEntry[] | null {
  const read = education.map((e) => {
    const line = `${e.line}${e.detail ? ` | ${e.detail}` : ''}`;
    return diplomaOver({ ...readLine(line), line });
  });
  if (read.some((r) => r.unclear || r.school === '')) return null;
  const rows: typeof read = [];
  for (const r of read) {
    const last = rows.at(-1);
    const fits = last && !last.bootcamp && !r.bootcamp && ((last.school && last.level < 0 && !r.school && r.level >= 0) || (!last.school && last.level >= 0 && r.school && r.level < 0));
    if (fits) rows[rows.length - 1] = { ...last, ...r, school: (last.school ?? r.school)!, level: Math.max(last.level, r.level), ...((last.discipline ?? r.discipline) ? { discipline: (last.discipline ?? r.discipline)! } : {}), line: `${last.line} | ${r.line}` };
    else rows.push(r);
  }
  // "Dean's list", "GPA 3.8": about the school above, nothing a box asks for.
  const schools = rows.filter((r) => r.school || r.level >= 0);
  if (!schools.length || schools.some((r) => !r.school)) return null;
  return schools.map((r) => {
    const done = !UNFINISHED.test(r.line) && !stillToCome(r.line, now);
    const found = findDates(r.line);
    const past = (d: string | undefined) => (d && /^\d{4}(-\d{2})?$/.test(d) && !stillToCome(d, now) ? d : undefined);
    // One date alone is when it ended.
    const start = found && found.start !== found.end ? past(found.start) : undefined;
    const end = done ? past(found?.end) : undefined;
    return {
      school: r.school!,
      ...(done && r.level > 0 ? { degree: nameOf(r.level) } : {}),
      ...(r.discipline ? { discipline: r.discipline } : {}),
      ...(r.bootcamp ? { bootcamp: true } : {}),
      ...(start ? { start } : {}),
      ...(end ? { end } : {}),
    };
  });
}

const NOT_DONE = /\b(?:some|less than|below|no|not|currently|attending|incomplete|did not|didn['’]t|without|partial|student)\b/i;
/** The one choice of a list that says high school (or a GED) is done, however it is worded; null when none or several do. */
export function diplomaOption(options: readonly string[], degree: string): string | null {
  const done = options.filter((o) => /\b(?:high school|secondary school|ged|hsed|g\.e\.d)\b/i.test(o) && !NOT_DONE.test(o) && !/\b(?:college|associate|bachelor|vocational)\b/i.test(o));
  const ged = (o: string) => /\bged\b|g\.e\.d|hsed|equivalen/i.test(o);
  if (degree === 'GED') {
    const fits = done.filter(ged);
    return fits.length === 1 ? fits[0]! : null;
  }
  const fits = done.filter((o) => /high|secondary/i.test(o));
  const own = fits.filter((o) => !ged(o));
  return own.length === 1 ? own[0]! : !own.length && fits.length === 1 ? fits[0]! : null;
}

/**
 * The one choice of a list that names this college degree: "Bachelors", "Bachelor’s Degree", "4-year degree" for "Bachelor's".
 * Null when none or several do ("Bachelor of Arts" beside "Bachelor of Science"), or when a choice says more than that degree.
 */
export function collegeOption(options: readonly string[], degree: string): string | null {
  const levels: ReadonlyArray<readonly [string, RegExp]> = [
    ['associate', /\bassociate/i],
    ['bachelor', /\bbachelor|\b(?:4|four)[- ]year (?:college |university )?degree\b/i],
    ['master', /\bmaster(?!ed)/i],
    ['doctor', /\bdoctor|\bph\.? ?d\b/i],
  ];
  const level = levels.find(([name]) => degree.toLowerCase().startsWith(name));
  if (!level) return null;
  const fits = options.filter((o) => !NOT_DONE.test(o) && level[1].test(o) && levels.every((l) => l === level || !l[1].test(o)) && !/\b(?:high school|ged)\b/i.test(o));
  return fits.length === 1 ? fits[0]! : null;
}

/**
 * How to find a degree in a type-to-search list: what to type, and which of the choices shown is it. Typed whole, "Bachelor's"
 * leaves nothing of a list that says "Bachelors" or "Bachelor’s".
 */
export function degreeSearch(degree: string): { type: string; choose: (options: string[]) => string | undefined } {
  const exact = degree.toLowerCase();
  return {
    type: /^(?:associate|bachelor|master|doctor)/i.exec(degree)?.[0] ?? degree,
    choose: (options) => {
      const starts = options.filter((o) => o.toLowerCase().startsWith(exact));
      return options.find((o) => o.toLowerCase() === exact) ?? (starts.length === 1 ? starts[0] : undefined) ?? collegeOption(options, degree) ?? undefined;
    },
  };
}
