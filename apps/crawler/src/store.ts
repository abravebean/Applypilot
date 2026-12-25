import { deadlinePassed, eventOver, staffOnly, saysNotOpen, startedLongAgo, seasonOver } from './open.ts';
import { looksLikeScam, looksLikeSurveyAd, looksUnpaid } from './trust.ts';
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { StateStore } from './crawl.ts';
import type { RobotsCacheEntry } from './robots.ts';
import type { BoardState, Exclusions, IndexedJob } from './types.ts';

const safe = (key: string) => key.replace(/[^a-z0-9._-]/gi, '_');

async function writeAtomic(path: string, data: string) {
  const tmp = `${path}.tmp`;
  await writeFile(tmp, data);
  await rename(tmp, path);
}

/** One JSON file per board under <dir>/boards, so a run that stops halfway loses nothing it already read. */
export class FileStore implements StateStore {
  private readonly dir: string;
  constructor(dir: string) {
    this.dir = dir;
  }

  async init() {
    await mkdir(join(this.dir, 'boards'), { recursive: true });
  }

  async readBoard(key: string): Promise<BoardState | null> {
    try {
      return JSON.parse(await readFile(join(this.dir, 'boards', `${safe(key)}.json`), 'utf8')) as BoardState;
    } catch {
      return null;
    }
  }

  async writeBoard(state: BoardState): Promise<void> {
    await writeAtomic(join(this.dir, 'boards', `${safe(state.key)}.json`), JSON.stringify(state));
  }

  async *boards(): AsyncGenerator<BoardState> {
    let names: string[] = [];
    try {
      names = await readdir(join(this.dir, 'boards'));
    } catch {
      return;
    }
    for (const n of names.sort()) {
      if (!n.endsWith('.json')) continue;
      try {
        yield JSON.parse(await readFile(join(this.dir, 'boards', n), 'utf8')) as BoardState;
      } catch {
        // A half-written file from a killed run: skip it; the board is read again next run.
      }
    }
  }

  async readRobots(): Promise<Record<string, RobotsCacheEntry>> {
    try {
      return JSON.parse(await readFile(join(this.dir, 'robots.json'), 'utf8'));
    } catch {
      return {};
    }
  }

  async writeRobots(cache: Record<string, RobotsCacheEntry>) {
    await writeAtomic(join(this.dir, 'robots.json'), JSON.stringify(cache));
  }
}

/** Jobs shown on the site: still listed by a board read in the last STALE_DAYS days. */
export const STALE_DAYS = 10;
/** And not old: posted (or, with no posted date, seen listed) within the last MAX_AGE_DAYS days. */
export const MAX_AGE_DAYS = 60;

const daysSince = (day: string, today: string) => (Date.parse(today) - Date.parse(day)) / 86_400_000;

export function isLive(job: IndexedJob, today: string): boolean {
  if (daysSince(job.lastSeen, today) > STALE_DAYS) return false;
  // Evergreen postings a company leaves open for months are old listings: hide them.
  const posted = postedDay(job, today) ?? job.olderThan ?? job.firstSeen;
  if (daysSince(posted, today) > MAX_AGE_DAYS) return false;
  if (seasonOver(job.title, today) || eventOver(job.title, today) || staffOnly(job.title, job.description) || saysNotOpen(job.title, job.description) || startedLongAgo(job.description, today) || deadlinePassed(job.description, postedDay(job, today), today)) return false;
  // Scam, survey and unpaid rules added later still clear jobs saved before them.
  return !looksLikeScam(job.title, job.description) && !looksLikeSurveyAd(job.title, job.description) && !looksUnpaid(job.title, job.description);
}

/**
 * A posted date the site can trust, or null: the board's own date when it's sane (not in the future, not
 * before 2015), else the day the job appeared on a board we were already reading. Never "today" just
 * because this is the first time the index looked.
 */
export function postedDay(job: IndexedJob, today: string): string | null {
  const p = job.postedAt?.slice(0, 10);
  if (p && /^\d{4}-\d{2}-\d{2}$/.test(p) && p <= today && p >= '2015-01-01') return p;
  return job.firstSeenIsNew ? job.firstSeen : null;
}

/** Previously saved exclusions; a missing file means none. */
export async function readExclusions(path: string): Promise<Exclusions> {
  try {
    const e = JSON.parse(await readFile(path, 'utf8')) as Partial<Exclusions & { recruitingAds: string[] }>;
    return { boards: e.boards ?? [], companies: [...(e.companies ?? []), ...(e.recruitingAds ?? [])], jobs: e.jobs ?? [] };
  } catch {
    return { boards: [], companies: [], jobs: [] };
  }
}

/** A job its company still lists that the site leaves out for its age. Only what is needed to count it. */
export type OldJob = Pick<IndexedJob, 'id' | 'board' | 'company' | 'title' | 'locations' | 'country'>;

/** Still on its company's board, and known to have been posted more than MAX_AGE_DAYS days ago. */
function isOld(job: IndexedJob, today: string): boolean {
  if (daysSince(job.lastSeen, today) > STALE_DAYS) return false;
  const posted = postedDay(job, today) ?? job.olderThan;
  return posted !== undefined && daysSince(posted, today) > MAX_AGE_DAYS;
}

/** Puts a job with the ones the site shows (and says so), or with the old ones it leaves out, or nowhere. */
export function sortJob(j: IndexedJob, today: string, to: { live: IndexedJob[]; old: OldJob[] }): boolean {
  if (isLive(j, today)) {
    to.live.push(j);
    return true;
  }
  if (isOld(j, today)) to.old.push({ id: j.id, board: j.board, company: j.company, title: j.title, locations: j.locations, country: j.country });
  return false;
}

/** The jobs the site shows, and the old ones it leaves out. */
export async function readJobs(store: FileStore, today: string): Promise<{ live: IndexedJob[]; old: OldJob[] }> {
  const live: IndexedJob[] = [];
  const old: OldJob[] = [];
  const numbered: IndexedJob[] = [];
  for await (const b of store.boards()) for (const j of b.jobs) if (j.numbered) numbered.push(j); else sortJob(j, today, { live, old });
  for (const j of dateByNumber(numbered)) sortJob(j, today, { live, old });
  return { live, old };
}

export const liveJobs = async (store: FileStore, today: string): Promise<IndexedJob[]> => (await readJobs(store, today)).live;

/**
 * Posting days on a system (Hireology) that numbers every company's jobs in one order as they are posted, but only
 * says when each was first written up, which can be years before. A job can't be posted before it was written up, so
 * the latest write-up day among the jobs numbered up to it is the earliest it can have been posted, and with
 * thousands of jobs that is within a day of the real one. A job written up in those same days was posted then and
 * keeps that date. For the others the date isn't known: they show none, and are hidden once they must be too old.
 */
export function dateByNumber(jobs: readonly IndexedJob[]): IndexedJob[] {
  let latest = '';
  return [...jobs]
    .sort((a, b) => a.numbered!.n - b.numbered!.n)
    .map((j) => {
      const day = j.numbered!.written.slice(0, 10);
      if (day > latest) latest = day;
      return daysSince(day, latest) <= 3 ? { ...j, postedAt: j.numbered!.written } : { ...j, postedAt: null, olderThan: latest };
    });
}
