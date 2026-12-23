import { normalizeCompany } from '@applypilot/core/discovery/dedupe.ts';
import { normalizeTitle } from '@applypilot/core/discovery/normalize.ts';
import { cleanLocation } from './crawl.ts';
import { tidyTitle } from './title.ts';
import type { IndexedJob } from './types.ts';

/** Same company, same title (job numbers aside), same places: one job, whichever board (or boards) listed it. */
export function sameJobKey(j: Pick<IndexedJob, 'company' | 'title' | 'locations'>): string {
  const places = [...new Set(j.locations.map((l) => cleanLocation(l).toLowerCase()).filter(Boolean))].sort().join(';');
  return `${normalizeCompany(j.company)}|${normalizeTitle(tidyTitle(j.title))}|${places}`;
}

/** The copy worth keeping: the one with the fuller description (a better match), then the one seen first. */
const better = (a: IndexedJob, b: IndexedJob) =>
  b.description.length !== a.description.length ? b.description.length > a.description.length : b.firstSeen < a.firstSeen;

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
  return oneOfManyNames(jobs.filter((j) => chosen.has(j)));
}
