/**
 * Does "Apply" open the job? Two systems hand out links that don't, for every job of an employer at once:
 *
 * - Ashby, when the employer shows its jobs only inside its own site: jobs.ashbyhq.com answers "not found" for each of them.
 * - Greenhouse, when the employer had links point at its own site and that page is gone.
 *
 * Both keep a page that always works: the one the employer's site shows in a frame. So one job per employer is opened about
 * once a week, and where it is not found but the other page is there, the site links to the other page (`workingUrl`).
 */
import { HttpError } from '@applypilot/core/discovery/http.ts';
import { workingUrl } from '@applypilot/core/discovery/working-url.ts';
import type { IndexedJob } from './types.ts';

/** What was found by board ("ashby:acme"): the day it was looked at, and whether the board's own links are dead. */
export type LinkStates = Record<string, { day: string; dead?: true }>;
export const LINK_DAYS = 7;
/** Jobs of a board tried before giving up: one may have closed since the board was read. */
const TRIES = 3;

/** The posting with a link that opens it. */
export const withWorkingLink = <T extends Pick<IndexedJob, 'board' | 'url'>>(j: T, links: LinkStates): T =>
  links[j.board]?.dead ? { ...j, url: workingUrl(j.board, j.url) ?? j.url } : j;

export interface LinkCheck {
  boards: Iterable<{ key: string; jobs: () => Promise<ReadonlyArray<Pick<IndexedJob, 'board' | 'url' | 'lastSeen'>>> }>;
  links: LinkStates;
  today: string;
  /** Throws an HttpError for any answer but a good one. */
  open: (url: string) => Promise<unknown>;
  allowed: (url: string) => Promise<boolean>;
  until: () => boolean;
}

const gone = (err: unknown) => err instanceof HttpError && (err.status === 404 || err.status === 410);

/** Opens one job of each board not looked at this week, `workers` boards at a time. Changes `links`; returns how many were looked at and found dead. */
export async function checkLinks(o: LinkCheck, workers = 4): Promise<{ checked: number; dead: number }> {
  const oldest = new Date(Date.parse(o.today) - LINK_DAYS * 86_400_000).toISOString().slice(0, 10);
  const queue = [...o.boards].filter((b) => !(o.links[b.key] && o.links[b.key]!.day > oldest));
  // Those looked at longest ago first, so a night that ends early is made up for by the next.
  queue.sort((a, b) => (o.links[a.key]?.day ?? '').localeCompare(o.links[b.key]?.day ?? ''));
  let [checked, dead] = [0, 0];
  /** True when the page is not there, false when it is, null when nobody can say (a robot check, a busy server). */
  const missing = async (url: string): Promise<boolean | null> => {
    if (!(await o.allowed(url))) return null;
    try {
      await o.open(url);
      return false;
    } catch (err) {
      return gone(err) ? true : null;
    }
  };
  await Promise.all(
    Array.from({ length: workers }, async () => {
      for (let b = queue.shift(); b && !o.until(); b = queue.shift()) {
        const jobs = (await b.jobs()).filter((j) => workingUrl(j.board, j.url));
        if (!jobs.length) {
          o.links[b.key] = { day: o.today }; // its links are the system's own
          continue;
        }
        const last = jobs.reduce((d, j) => (j.lastSeen > d ? j.lastSeen : d), '');
        let found: boolean | null = null;
        for (const j of jobs.filter((x) => x.lastSeen === last).slice(0, TRIES)) {
          found = await missing(j.url);
          if (found !== true) break;
          // Not there either: the job itself has closed, which says nothing about the others.
          if ((await missing(workingUrl(j.board, j.url)!)) === false) break;
          found = null;
        }
        const was = o.links[b.key]?.dead;
        o.links[b.key] = { day: o.today, ...((found ?? was) ? { dead: true } : {}) };
        checked++;
        if (found) dead++;
      }
    }),
  );
  return { checked, dead };
}
