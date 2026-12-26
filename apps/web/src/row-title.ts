/**
 * One row for one job, also where the employer writes the town or the store's number into its title: "Line Cook - Weslaco Chili's"
 * and "Line Cook - Lowell Chili's" took 295 rows of the list, one under the other.
 */
import { STATE_NAMES } from '@applypilot/core/config/states.ts';

/** "#33", "Store# 06491, DOUGLAS & SIERRA COLLEGE", "Department 301", and a leading "6016-08". */
const NUMBERED = /#|\b(?:store|dep(?:artmen)?t\.?) \d|^\d{4,}-\d/i;
const STORE_NUMBER = /[\s,|(–—-]*\bstore ?(?:# ?)?\d{3,}\b.*$/i;
const NUMBER = /[\s,|(–—-]*(?:# ?\d{1,6}\b|\bdep(?:artmen)?t\.? \d{2,}\b)\)?|^\d{4,}-\d+ (?=\p{L})/giu;

/** What may stand before the town ("- ", "(", "of ") and after it, when it is the place and not a word of the job ("Mobile Phlebotomist"). */
const BEFORE = /(?:^|[-–—|,(:/]\s*|\b(?:of|in|at|for|near)\s+)$/i;
const PLACE_ENDS = /^\s*(?:$|[-–—|,):/]|(?:area|store|branch|center|county)\b)/i;

const isLetter = (c: string | undefined): boolean => c !== undefined && /[\p{L}\d]/u.test(c);
/** Dashes, commas and brackets left with nothing between them. */
const tidy = (s: string): string =>
  s
    .replace(/\(\s*[,–—-]*\s*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/(?:\s*[-–—|,:/]\s*){2,}/g, ' - ')
    .replace(/^[\s\-–—|,:/]+|[\s\-–—|,:/(]+$/g, '');

function withoutTown(title: string, town: string, state: string): string {
  const at = title.indexOf(town);
  if (isLetter(title[at - 1]) || isLetter(title[at + town.length])) return title;
  const [before, after] = [title.slice(0, at), title.slice(at + town.length)];
  const placed = BEFORE.test(before);
  // "Mobile Phlebotomist" in Mobile, "Reading Teacher" in Reading: a town that opens the title must end there.
  if (before.trim() === '' ? !PLACE_ENDS.test(after) : !placed && !PLACE_ENDS.test(after)) return title;
  const code = STATE_NAMES[state] ? state : Object.keys(STATE_NAMES).find((k) => STATE_NAMES[k] === state);
  let rest = `${before.replace(/\s+(?:of|in|at|for|near)\s+$/i, ' ')}\u0000${after}`;
  if (code) rest = rest.replace(new RegExp(`\\b${code}\\b\\.?|\\b${STATE_NAMES[code]}\\b`), ' ');
  rest = tidy(rest.replace(/\s*\u0000\s*/, ' '));
  return /\p{L}{3}/u.test(rest) ? rest : title;
}

/** The title without the job's own town and without the store's number. What is left names the job: shifts, grades and levels stay. */
export function rowTitle(title: string, location: string | undefined): string {
  let t = title;
  if (location) {
    const comma = location.indexOf(',');
    const town = comma < 0 ? location : location.slice(0, comma);
    if (town.length > 2 && title.includes(town)) t = withoutTown(title, town, comma < 0 ? '' : location.slice(comma + 1).split(/[,;]/, 1)[0]!.trim());
  }
  // The first test is quick and turns most of 360,000 titles away.
  if (/\d/.test(t) && NUMBERED.test(t)) {
    const plain = tidy(t.replace(STORE_NUMBER, '').replace(NUMBER, ' '));
    if (/\p{L}{3}/u.test(plain)) t = plain;
  }
  return t;
}
