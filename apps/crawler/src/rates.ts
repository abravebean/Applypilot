import { DEFAULT_RATE_LIMIT_GROUPS, type RateLimitGroup } from '@applypilot/core/discovery/http.ts';

/**
 * The crawl's per-provider request lanes: the shared defaults (Workday, Recruitee, BambooHR, Breezy,
 * Personio, Teamtailor, JazzHR, Gem, Hireology, Paylocity, Oracle, iSolved, all one second or slower) plus Workable, which answered 429 to the default pace on the last
 * crawl. Passing a list to PoliteHttp replaces the defaults, so this one must start from them.
 */
export const CRAWL_RATE_GROUPS: RateLimitGroup[] = [
  ...DEFAULT_RATE_LIMIT_GROUPS,
  { hostSuffix: 'apply.workable.com', minIntervalMs: 1000 },
];
