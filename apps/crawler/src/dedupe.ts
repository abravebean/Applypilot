import { normalizeCompany } from '@applypilot/core/discovery/dedupe.ts';
import { normalizeTitle } from '@applypilot/core/discovery/normalize.ts';
import { cleanLocation } from './crawl.ts';
import { tidyTitle } from './title.ts';
import type { IndexedJob } from './types.ts';

/** A title as it is compared, kept because every job is asked for it several times. */
const titleKeys = new Map<string, string>();
function titleKey(title: string): string {
  let key = titleKeys.get(title);
  if (key === undefined) titleKeys.set(title, (key = normalizeTitle(tidyTitle(title))));
  return key;
}

/** Same company, same title (job numbers aside), same places: one job, whichever board (or boards) listed it. */
export function sameJobKey(j: Pick<IndexedJob, 'company' | 'title' | 'locations'>): string {
  const places = [...new Set(j.locations.map((l) => cleanLocation(l).toLowerCase()).filter(Boolean))].sort().join(';');
  return `${normalizeCompany(j.company)}|${titleKey(j.title)}|${places}`;
}

/** The copy worth keeping: the one with the fuller description (a better match), then the one seen first. */
const better = (a: IndexedJob, b: IndexedJob) =>
  b.description.length !== a.description.length ? b.description.length > a.description.length : b.firstSeen < a.firstSeen;

/** The number a job system gives a posting, in its address. */
const numberOf = (j: IndexedJob) => /(\d{5,})(?!.*\d{5})/.exec(j.url)?.[1] ?? /\/p\/([0-9a-f]{12})/.exec(j.url)?.[1] ?? '';
/** This many jobs with the same title, places and text on two boards is no coincidence. */
const GROUP = 5;
/** Text long enough that two employers would not have written it alike. */
const OWN_WORDS = 400;

/**
 * A group and its brands often post one job on both their boards ("Drayer Physical Therapy" and "Upstream
 * Rehabilitation"), so it showed twice under two names. It is one job when the title, places and whole text are the same
 * and so is the system's own number, or on Greenhouse, which numbers each copy, the day it was posted. Two hotels or
 * nursing homes that only share a template keep a job each. Greenhouse also numbers the opening itself, the same on every
 * board, and that settles it whatever the texts say. Two Greenhouse boards with this many jobs in common are a
 * group and its brand whatever the day. The name the text itself uses stays; else the smaller
 * board's, which is the brand a person would be working for.
 */
function oneJobTwoBoards(jobs: IndexedJob[]): IndexedJob[] {
  const size = new Map<string, number>();
  const alike = new Map<string, IndexedJob[]>();
  for (const j of jobs) {
    size.set(j.board, (size.get(j.board) ?? 0) + 1);
    if (j.description.length < OWN_WORDS) continue;
    const same = j.ats === 'greenhouse' ? 'any day' : numberOf(j);
    if (!same) continue;
    const k = `${j.ats}|${same}|${sameJobKey({ ...j, company: '' })}`;
    const l = alike.get(k);
    if (l) l.push(j);
    else alike.set(k, [j]);
  }
  const drop = new Set<IndexedJob>();
  for (const copies of [...oneOpening(jobs), ...postedForAnother(jobs)]) for (const j of spare(copies)) drop.add(j);
  const sameNumber: IndexedJob[][] = [];
  const onGreenhouse: IndexedJob[][] = [];
  for (const l of alike.values()) {
    if (l.length < 2) continue;
    const texts = new Map<string, IndexedJob[]>();
    for (const j of l) texts.set(j.description, [...(texts.get(j.description) ?? []), j]);
    for (const copies of texts.values()) if (copies.length > 1) (l[0]!.ats === 'greenhouse' ? onGreenhouse : sameNumber).push(copies);
  }
  for (const copies of sameNumber) for (const j of spare(copies)) drop.add(j);
  const shared = new Map<string, number>();
  const pairs = (copies: IndexedJob[]) => {
    const boards = [...new Set(copies.map((j) => j.board))].sort();
    return boards.flatMap((a, i) => boards.slice(i + 1).map((b) => `${a}|${b}`));
  };
  for (const copies of onGreenhouse) for (const p of pairs(copies)) shared.set(p, (shared.get(p) ?? 0) + 1);
  for (const copies of onGreenhouse) {
    if (pairs(copies).some((p) => shared.get(p)! >= GROUP)) {
      for (const j of spare(copies)) drop.add(j);
      continue;
    }
    const days = new Map<string, IndexedJob[]>();
    for (const j of copies) if (j.postedAt) days.set(j.postedAt.slice(0, 10), [...(days.get(j.postedAt.slice(0, 10)) ?? []), j]);
    for (const day of days.values()) for (const j of spare(day)) drop.add(j);
  }
  // Reworded copies count only between a group and its brand: a word more ("Nights") can be another opening.
  const near = nearCopies(jobs.filter((j) => !drop.has(j)));
  for (const copies of near) for (const p of pairs(copies)) shared.set(p, (shared.get(p) ?? 0) + 1);
  for (const copies of near) if (pairs(copies).every((p) => shared.get(p)! >= GROUP)) for (const j of spare(copies)) drop.add(j);
  return drop.size ? jobs.filter((j) => !drop.has(j)) : jobs;

  function spare(copies: IndexedJob[]): IndexedJob[] {
    if (copies.length < 2) return [];
    const rank = (j: IndexedJob) => (j.description.toLowerCase().includes(j.company.toLowerCase()) ? 0 : 1);
    const [keep] = [...copies].sort((a, b) => rank(a) - rank(b) || size.get(a.board)! - size.get(b.board)! || (a.id < b.id ? -1 : 1));
    return copies.filter((j) => j.board !== keep!.board);
  }
}

const placeKeys = (j: IndexedJob) => j.locations.map((l) => cleanLocation(l).toLowerCase()).filter(Boolean);
const groupsOf = (jobs: readonly IndexedJob[], key: (j: IndexedJob) => string): IndexedJob[][] => {
  const groups = new Map<string, IndexedJob[]>();
  for (const j of jobs) {
    const k = key(j);
    if (!k) continue;
    const l = groups.get(k);
    if (l) l.push(j);
    else groups.set(k, [j]);
  }
  return [...groups.values()].filter((l) => new Set(l.map((j) => j.board)).size > 1);
};

/** One Greenhouse opening posted on two boards under one title, with an office or town in common. */
const oneOpening = (jobs: readonly IndexedJob[]): IndexedJob[][] =>
  groupsOf(jobs, (j) => (j.opening ? `${j.opening}|${titleKey(j.title)}` : '')).flatMap((l) => {
    const [first, ...rest] = l;
    const at = new Set(placeKeys(first!));
    const same = [first!, ...rest.filter((j) => (!at.size && !j.locations.length) || placeKeys(j).some((p) => at.has(p)))];
    return new Set(same.map((j) => j.board)).size > 1 ? [same] : [];
  });

/** Only the start of a place: one board writes "San Carlos, CA, USA" and the other "San Carlos, California". */
const townKey = (j: IndexedJob) => cleanLocation(j.locations[0] ?? '').split(',')[0]!.trim().toLowerCase();
/**
 * An investor or a recruiter that lists another employer's job word for word ("Embedding VC" and "OpenArt AI"): the same
 * whole text, title and town, and the text names only one of the two. `spare` keeps that one. Greenhouse has its numbers.
 */
const postedForAnother = (jobs: readonly IndexedJob[]): IndexedJob[][] =>
  groupsOf(jobs, (j) => (j.ats !== 'greenhouse' && j.description.length >= OWN_WORDS ? j.description : '')).flatMap((l) =>
    groupsOf(l, (j) => `${titleKey(j.title)}|${townKey(j)}`).filter((same) => {
      const text = same[0]!.description.toLowerCase();
      const names = [...new Set(same.map((j) => j.company.toLowerCase()))];
      return names.length > 1 && names.filter((n) => text.includes(n)).length === 1;
    }),
  );

/** Texts are compared by their longest sentences, which say what the job is; shorter than this, they say too little. */
const LONG = 90;
/** The two longest sentences that don't name the employer: a group and its brand each write the lines about themselves. */
function longest(j: IndexedJob): string {
  const own = j.company.toLowerCase().split(/\s+/).slice(0, 2).join(' ');
  const lines = j.description.split(/(?<=[.!?])\s+|\n+/).filter((s) => s.length >= LONG && !s.toLowerCase().includes(own));
  const [a, b] = lines.sort((x, y) => y.length - x.length || (x < y ? -1 : 1));
  return a && b ? `${a}|${b}`.replace(/[^\p{L}\d|]+/gu, '').toLowerCase() : '';
}
/** "Constellation Schools - 4th Grade Teacher" and "4th Grade Teacher", "PT Assistant - Float (Outpatient)" and "PT Assistant - Float". */
const sameTitle = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 8 && (a.endsWith(` ${b}`) || b.endsWith(` ${a}`)));

/**
 * What may be the same job on two Greenhouse boards with its opening reworded ("About Results Physiotherapy" and "About Upstream
 * Rehabilitation"): same places, same title but for the brand's name, and the same two longest sentences.
 */
function nearCopies(jobs: readonly IndexedJob[]): IndexedJob[][] {
  const groups = new Map<string, IndexedJob[]>();
  for (const j of jobs) {
    if (j.ats !== 'greenhouse') continue;
    const body = longest(j);
    if (!body) continue;
    const k = `${sameJobKey({ company: '', title: '', locations: j.locations })}|${body}`;
    const l = groups.get(k);
    if (l) l.push(j);
    else groups.set(k, [j]);
  }
  const copies: IndexedJob[][] = [];
  for (const l of groups.values()) {
    if (new Set(l.map((j) => j.board)).size < 2) continue;
    const bare = new Map(l.map((j) => [j, normalizeTitle(tidyTitle(j.title).replace(/\([^)]*\)/g, ' '))]));
    const taken = new Set<IndexedJob>();
    for (const a of l) {
      if (taken.has(a)) continue;
      // One from each other board: a board that lists the job twice itself means two openings.
      const boards = new Set([a.board]);
      const same = [a, ...l.filter((b) => b !== a && !taken.has(b) && sameTitle(bare.get(a)!, bare.get(b)!) && !boards.has(b.board) && boards.add(b.board))];
      for (const j of same) taken.add(j);
      if (same.length > 1) copies.push(same);
    }
  }
  return copies;
}

/** One remote text posted under this many titles is one job wearing many names, not many jobs. */
export const MANY_TITLES = 10;
const REMOTE_PLACE = /\bremote\b/i;

/**
 * A few companies post one work-from-home job thousands of times, once for each made-up title and city, which buries
 * everyone else's remote jobs. Each such text is listed once, as the remote job it is. Jobs that repeat a text under
 * one title for each city or state stay: there the place matters (a license, a store).
 */
function oneOfManyNames(jobs: IndexedJob[]): IndexedJob[] {
  const byText = new Map<string, IndexedJob[]>();
  for (const j of jobs) {
    // A place that says remote itself, so what is left still says where the job can be done from.
    if (j.workplace !== 'remote' || j.description.length < 300 || !j.locations.some((l) => REMOTE_PLACE.test(l))) continue;
    const k = `${normalizeCompany(j.company)}|${j.locations.filter((l) => REMOTE_PLACE.test(l)).sort().join(';')}|${j.description}`;
    const same = byText.get(k);
    if (same) same.push(j);
    else byText.set(k, [j]);
  }
  const listed = new Map<IndexedJob, IndexedJob | null>();
  for (const same of byText.values()) {
    if (same.length < MANY_TITLES || new Set(same.map((j) => normalizeTitle(j.title))).size < MANY_TITLES) continue;
    // The one seen first, so the listing stays the same from day to day.
    const first = same.reduce((a, b) => (b.firstSeen < a.firstSeen || (b.firstSeen === a.firstSeen && b.id < a.id) ? b : a));
    for (const j of same) listed.set(j, null);
    listed.set(first, { ...first, locations: first.locations.filter((l) => REMOTE_PLACE.test(l)), states: [] });
  }
  return listed.size === 0 ? jobs : jobs.flatMap((j) => (listed.has(j) ? (listed.get(j) ?? []) : j));
}

/**
 * One listing per job across every board: a company that moved systems, or posts on two, or repeats a
 * requisition for each location, shows once, and so does one remote job under many names. Keeps the order of first appearance.
 */
export function dedupeJobs(jobs: IndexedJob[]): IndexedJob[] {
  const keep = new Map<string, IndexedJob>();
  for (const j of jobs) {
    const k = sameJobKey(j);
    const cur = keep.get(k);
    if (!cur || better(cur, j)) keep.set(k, j);
  }
  const chosen = new Set(keep.values());
  return oneOfManyNames(oneJobTwoBoards(jobs.filter((j) => chosen.has(j))));
}
