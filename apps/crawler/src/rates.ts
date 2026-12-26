import { EMPLOYER_SITES } from './employer-sites.ts';
import { DEFAULT_RATE_LIMIT_GROUPS, type RateLimitGroup } from '@applypilot/core/discovery/http.ts';

/**
 * The crawl's per-provider request lanes: the shared defaults (Workday, Recruitee, BambooHR, Breezy,
 * Personio, Teamtailor, JazzHR, Gem, Hireology, Paylocity, Oracle, iSolved, AppliTrack, all one second or slower) plus Workable, which answered 429 to the default pace on the last
 * crawl. Passing a list to PoliteHttp replaces the defaults, so this one must start from them.
 */
export const CRAWL_RATE_GROUPS: RateLimitGroup[] = [
  // Each of Oracle's 1,150 employers has a site of its own, read one page at a time: two a second over all of them
  // leaves each with far less than one.
  ...DEFAULT_RATE_LIMIT_GROUPS.map((g) => (g.hostSuffix === 'oraclecloud.com' ? { ...g, minIntervalMs: 500 } : g)),
  { hostSuffix: 'apply.workable.com', minIntervalMs: 1000 },
  { hostSuffix: 'data.usajobs.gov', minIntervalMs: 2000 },
  // Employers' own careers sites: one page a second each, or slower.
  ...Object.entries(EMPLOYER_SITES).map(([host, s]) => ({ hostSuffix: host, minIntervalMs: s.everyMs ?? 1000 })),
];

/**
 * Requests that may be waiting for an answer at once, by job system; one for the rest. The pace above still holds: these
 * systems take two to three seconds to answer, so one at a time left most of the pace unused (on Dec 24, 2026 Oracle got
 * 4,800 job pages in four hours with 80,000 waiting). The bot page says these numbers.
 */
export const WORKERS_PER_HOST: Record<string, number> = {
  'boards-api.greenhouse.io': 2,
  'api.lever.co': 2,
  'api.ashbyhq.com': 2,
  'breezy.hr': 2,
  'applytojob.com': 2,
  'isolvedhire.com': 2,
  'applicantpro.com': 2,
  'oraclecloud.com': 4,
};
