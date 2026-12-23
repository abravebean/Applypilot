import type { MasterResume } from '../config/schema.ts';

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
  ["Master's", /\bmaster(['’]?s)?\b|\bM\.?\s?(S|A|Ed|Eng|Sc|S\.?N|B\.?A|P\.?H|P\.?A|S\.?W|F\.?A)\b\.?/],
  ["Bachelor's", /\bbachelor(['’]?s)?\b|\bB\.?\s?(S|A|Sc|Eng|S\.?N|B\.?A|F\.?A|S\.?W|S\.?E|A\.?Sc)\b\.?/],
  ["Associate's", /\bassociate(['’]?s)?\b|\bA\.?\s?(A|S|A\.?S|D\.?N)\b\.?/],
];
/** The full names need their own case-blind look: "BACHELOR OF SCIENCE". */
const levelOf = (s: string) => STATE_LIKE.test(s) ? -1 : LEVELS.findIndex(([name, re]) => re.test(s) || new RegExp(`\\b${name.replace("'s", '')}(['’]?s)?( degree| of\\b)`, 'i').test(s));

/** Massachusetts, Mississippi and Maryland, or a degree: only "MS Statistics" and "M.S." are surely a degree. */
const STATE_LIKE = /(^|\s)(MA|MS|MD)$/;

const SCHOOL = /\b(university|college|institute|school|academy|polytechnic|universit\w+)\b/i;
const UNFINISHED = /\b(expected|anticipated|pursuing|in progress|candidate|current(ly)?|present|incomplete|coursework|credits?|attended|studied|toward|did not|withdr\w+|minor)\b/i;
/** "University of California, Berkeley": the part after the comma is the school, so half of it would be wrong. */
const SYSTEM = /^(university of [\w ]+|[\w ]+ state university|state university of new york|city university of new york|suny|cuny)$/i;
const DATES = /\(?\b(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*\.?\s+)?(?:19|20)\d{2}\b.*$/i;

/** "Bachelor of Science in Biology", "B.S. Computer Science", "Bachelor's degree, Economics" → the field alone. */
function disciplineOf(s: string): string | undefined {
  const rest = s
    .replace(/^.*?\b(?:(?:bachelor|master|associate|doctor)(?:['’]?s)?(?:\s+degree)?(?:\s+of\s+(?:applied\s+)?(?:science|arts|fine arts|philosophy))?|[BMA]\.?\s?(?:S|A|Sc|Eng|A\.?S|F\.?A)|ph\.?\s?d)\b\.?/i, '')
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
  /** "State University, MS": the state or the degree? */
  unclear?: boolean;
}

function readLine(line: string): Entry {
  const out: Entry = { level: -1 };
  // "|", "•", a tab or a spaced dash separate parts for sure; commas do too, except inside a school's name.
  for (const part of line.split(/\t|\s{2,}|\s*[|•·]\s*|\s+[–—-]\s+/)) {
    const pieces = part.split(/\s*,\s*/).map((p) => p.replace(DATES, '').trim()).filter(Boolean);
    pieces.forEach((p, i) => {
      if (STATE_LIKE.test(p) && (i === 0 || SCHOOL.test(pieces[i - 1]!))) out.unclear = true;
      if (!out.school && SCHOOL.test(p) && !(levelOf(p) >= 0)) {
        out.school = SYSTEM.test(p) && pieces[i + 1] && levelOf(pieces[i + 1]!) < 0 ? '' : p;
      } else if (out.level < 0 && levelOf(p) >= 0) {
        out.level = levelOf(p);
        const next = pieces[i + 1];
        const field = disciplineOf(p) ?? (next && !SCHOOL.test(next) ? disciplineOf(`B.S. ${next}`) : undefined);
        if (field) out.discipline = field;
      }
    });
  }
  return out;
}

export function educationFrom(education: MasterResume['education'], now = new Date()): EducationAnswers {
  const lines = education.map((e) => `${e.line}${e.detail ? ` | ${e.detail}` : ''}`);
  const all = lines.join('\n');
  // A date this year or later may not have come yet.
  const years = [...all.matchAll(/\b(?:19|20)\d{2}\b/g)].map((m) => Number(m[0]));
  if (UNFINISHED.test(all) || years.some((y) => y >= now.getFullYear())) return {};
  const entries = lines.map(readLine);
  if (entries.some((e) => e.unclear)) return {};
  const degrees = entries.filter((e) => e.level >= 0);
  if (!degrees.length) return {};
  const top = Math.min(...degrees.map((e) => e.level));
  const best = degrees.filter((e) => e.level === top);
  // Forms list each doctorate by name (Ph.D., M.D., J.D.), so which one is the person's to pick.
  const degree = top === 0 ? {} : { degree: LEVELS[top]![0] };
  if (best.length > 1) return degree;
  const entry = best[0]!;
  // The school on its own line above or below its degree, only when there is just the one of each.
  const schools = entries.filter((e) => e.school !== undefined);
  const school = entry.school ?? (degrees.length === 1 && schools.length === 1 ? schools[0]!.school : undefined);
  return { ...(school ? { school } : {}), ...degree, ...(entry.discipline ? { discipline: entry.discipline } : {}) };
}
