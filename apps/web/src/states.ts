/**
 * Pages for search engines and for people who think in states: one static page per US state that has jobs
 * ("Jobs in Texas"), built from the same public index every visitor downloads. The counts are what the
 * postings say, nothing more: a job is "in" a state when its posting names that state, a job that names
 * several states counts in each, and remote jobs that name no state are counted apart as "remote, US-wide".
 */
import { STATE_NAMES } from '@applypilot/core/config/states.ts';
import { slug } from './landing.ts';
import { daysAgo, type Job } from './shared.ts';

export interface StatePage {
  code: string;
  name: string;
  /** Site path, like "/jobs/texas/". */
  path: string;
  /** Jobs whose posting names the state (on-site, hybrid or remote-from-there). */
  jobs: Job[];
  /** Of those, the ones that are remote. */
  remote: number;
  companies: number;
  /** Jobs posted in the last 7 days (0 when no day is given). A job with no posting date is not counted. */
  newThisWeek: number;
  /** Cities (hubs) in the state with their job counts, biggest first. */
  cities: Array<[string, number]>;
}

export const statePath = (name: string) => `/jobs/${slug(name)}/`;
/** Slugs the state pages use, so a role page can never take one. */
export const STATE_SLUGS = Object.values(STATE_NAMES).map(slug);

/** Remote jobs in the US that name no state: open to people anywhere in the country, as far as the posting says. */
export const remoteUsWide = (all: Job[]): Job[] => all.filter((j) => j.workplace === 'remote' && j.country === 'us' && j.states.length === 0);

export function statePages(all: Job[], today = ''): StatePage[] {
  const out: StatePage[] = [];
  for (const [code, name] of Object.entries(STATE_NAMES)) {
    const jobs = all.filter((j) => j.country !== 'intl' && j.states.includes(code));
    if (!jobs.length) continue;
    const cities = new Map<string, number>();
    for (const j of jobs) for (const p of new Set([j.place, ...j.otherPlaces])) if (p && p.endsWith(`, ${code}`)) cities.set(p, (cities.get(p) ?? 0) + 1);
    out.push({
      code,
      name,
      path: statePath(name),
      jobs,
      remote: jobs.filter((j) => j.workplace === 'remote').length,
      companies: new Set(jobs.map((j) => j.company)).size,
      newThisWeek: today ? jobs.filter((j) => daysAgo(j.posted, today) <= 7).length : 0,
      cities: [...cities.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
    });
  }
  return out.sort((a, b) => b.jobs.length - a.jobs.length || a.name.localeCompare(b.name));
}
