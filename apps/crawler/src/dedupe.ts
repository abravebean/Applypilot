import { normalizeCompany } from '@applypilot/core/discovery/dedupe.ts';
import { normalizeTitle } from '@applypilot/core/discovery/normalize.ts';
import { cleanLocation } from './crawl.ts';
import type { IndexedJob } from './types.ts';

/** Same company, same title, same places: one job, whichever board (or boards) listed it. */
export function sameJobKey(j: Pick<IndexedJob, 'company' | 'title' | 'locations'>): string {
  const places = [...new Set(j.locations.map((l) => cleanLocation(l).toLowerCase()).filter(Boolean))].sort().join(';');
  return `${normalizeCompany(j.company)}|${normalizeTitle(j.title)}|${places}`;
}

/** The copy worth keeping: the one with the fuller description (a better match), then the one seen first. */
const better = (a: IndexedJob, b: IndexedJob) =>
  b.description.length !== a.description.length ? b.description.length > a.description.length : b.firstSeen < a.firstSeen;

/**
 * One listing per job across every board: a company that moved systems, or posts on two, or repeats a
 * requisition for each location, shows once. Keeps the order of first appearance.
 */
export function dedupeJobs(jobs: IndexedJob[]): IndexedJob[] {
  const keep = new Map<string, IndexedJob>();
  for (const j of jobs) {
    const k = sameJobKey(j);
    const cur = keep.get(k);
    if (!cur || better(cur, j)) keep.set(k, j);
  }
  const chosen = new Set(keep.values());
  return jobs.filter((j) => chosen.has(j));
}
