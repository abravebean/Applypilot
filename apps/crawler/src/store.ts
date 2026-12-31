import { deadlinePassed } from '@applypilot/core/discovery/deadline.ts';
import { postedInText } from '@applypilot/core/discovery/posted-on.ts';
import { eventOver, ownStudentsOnly, staffOnly, saysNotOpen, startedLongAgo, seasonOver } from './open.ts';
import { looksLikeScam, looksLikeSurveyAd, looksUnpaid } from './trust.ts';
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { LinkStates } from './links.ts';
import type { StateStore } from './crawl.ts';
import { withoutWrongType } from '@applypilot/core/discovery/job-type.ts';
import { postingText } from './readable.ts';
import { inThreads } from './threads.ts';
import type { RobotsCacheEntry } from './robots.ts';
import type { BoardState, Exclusions, IndexedJob, WasJob } from './types.ts';

const safe = (key: string) => key.replace(/[^a-z0-9._-]/gi, '_');

let writes = 0;
async function writeAtomic(path: string, data: string) {
  // A name of its own: two writes of one file at the same moment would rename each other's half away (Dec 30, 2026).
  const tmp = `${path}.${++writes}.tmp`;
  await writeFile(tmp, data);
  await rename(tmp, path);
}

/** One JSON file per board under <dir>/boards, so a run that stops halfway loses nothing it already read. */
export class FileStore implements StateStore {
  readonly dir: string;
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

  /** The file of every saved board, in the order they are read. */
  async boardFiles(): Promise<string[]> {
    try {
      return (await readdir(join(this.dir, 'boards'))).filter((n) => n.endsWith('.json')).sort();
    } catch {
      return [];
    }
  }

  async *boards(files?: readonly string[]): AsyncGenerator<BoardState> {
    for (const n of files ?? (await this.boardFiles())) {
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

  /** Which boards' own links are dead (links.ts). */
  async readLinks(): Promise<LinkStates> {
    try {
      return JSON.parse(await readFile(join(this.dir, 'links.json'), 'utf8')) as LinkStates;
    } catch {
      return {};
    }
  }

  /** Job systems that answered every board with an error just before this build (systems.ts). */
  async readDown(): Promise<string[]> {
    try {
      return JSON.parse(await readFile(join(this.dir, 'down.json'), 'utf8')) as string[];
    } catch {
      return [];
    }
  }

  async writeLinks(links: LinkStates) {
    await writeAtomic(join(this.dir, 'links.json'), JSON.stringify(links));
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
  if (seasonOver(job.title, today) || eventOver(job.title, today, job.description) || staffOnly(job.title, job.description) || ownStudentsOnly(job.title, job.description, job.company) || saysNotOpen(job.title, job.description) || startedLongAgo(job.description, today) || deadlinePassed(job.description, postedDay(job, today), today)) return false;
  // Scam, survey and unpaid rules added later still clear jobs saved before them.
  return !looksLikeScam(job.title, job.description) && !looksLikeSurveyAd(job.title, job.description) && !looksUnpaid(job.title, job.description);
}

/**
 * A posted date the site can trust, or null: the board's own date when it's sane (not in the future, not
 * before 2015), else the day the job appeared on a board we were already reading. Never "today" just
 * because this is the first time the index looked. A date after the day the job was first seen is a new date on an old
 * job (in December 2026 one employer renewed 748 jobs every few days), so the day it was first seen stands. So does an
 * earlier day the posting itself names ("Job Posting Date: October 20, 2026").
 */
export function postedDay(job: IndexedJob, today: string): string | null {
  const p = job.postedAt?.slice(0, 10);
  const byBoard = p && /^\d{4}-\d{2}-\d{2}$/.test(p) && p <= today && p >= '2015-01-01' ? (p > job.firstSeen ? job.firstSeen : p) : job.firstSeenIsNew ? job.firstSeen : null;
  const byText = postedInText(job.description, today);
  // A day or two apart is a time zone or a night's wait, not another day.
  return byText && (!byBoard || daysSince(byText, byBoard) > 2) ? byText : byBoard;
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

/** A job its company still lists that the site leaves out for its age: what is needed to count it, and to say so to someone with a link to it. */
export type OldJob = WasJob & Pick<IndexedJob, 'id' | 'board' | 'url'> & { /** The day it was posted. */ day: string };
/** A job that left its company's board, and the last day it was seen there. */
export type GoneJob = WasJob & Pick<IndexedJob, 'id' | 'board'> & { day: string };

/** The day a job still on its company's board was posted, when that is known to be more than MAX_AGE_DAYS days ago. */
function oldSince(job: IndexedJob, today: string): string | null {
  if (daysSince(job.lastSeen, today) > STALE_DAYS) return null;
  const posted = postedDay(job, today) ?? job.olderThan;
  return posted !== undefined && daysSince(posted, today) > MAX_AGE_DAYS ? posted : null;
}

interface Sorted { live: IndexedJob[]; old: OldJob[] }

function sorted(jobs: Iterable<IndexedJob>, today: string): Sorted {
  const live: IndexedJob[] = [];
  const old: OldJob[] = [];
  for (const j of jobs) {
    // Texts saved before a rule for them was written are cleaned here too.
    if (isLive(j, today)) {
      live.push({ ...j, description: withoutWrongType(j.title, j.workType, postingText(j.description)) });
      continue;
    }
    const day = oldSince(j, today);
    if (day) old.push({ id: j.id, board: j.board, company: j.company, title: j.title, locations: j.locations, country: j.country, field: j.field, workplace: j.workplace, url: j.url, day });
  }
  return { live, old };
}

/** The jobs of these boards, and apart from them the ones whose day is known only once every board is read (`dateByNumber`). */
export async function readBoards(store: FileStore, today: string, files: readonly string[]): Promise<Sorted & { numbered: IndexedJob[]; gone: GoneJob[] }> {
  const dated: IndexedJob[] = [];
  const numbered: IndexedJob[] = [];
  const gone: GoneJob[] = [];
  for await (const b of store.boards(files)) {
    for (const j of b.jobs) (j.numbered ? numbered : dated).push(j);
    for (const c of b.closed ?? []) if (c.was) gone.push({ ...c.was, id: c.id, board: b.key, day: c.lastSeen });
  }
  return { ...sorted(dated, today), numbered, gone };
}

/** Boards read by a thread at a time. */
const BOARDS = 100;

/** The jobs the site shows, and the old ones it leaves out. Reading every text takes minutes, so many boards are shared among threads. */
export async function readJobs(store: FileStore, today: string, threads?: number): Promise<Sorted & { gone: GoneJob[] }> {
  const files = await store.boardFiles();
  const pieces = Math.ceil(files.length / BOARDS);
  const names = (n: number) => files.slice(n * BOARDS, (n + 1) * BOARDS);
  const read =
    threads === 0 || (threads === undefined && pieces < 10)
      ? [await readBoards(store, today, files)]
      : await inThreads<{ dir: string; today: string; names: string[] }, Awaited<ReturnType<typeof readBoards>>>(new URL('./read-jobs.worker.ts', import.meta.url), pieces, (n) => ({ dir: store.dir, today, names: names(n) }), threads);
  const last = sorted(dateByNumber(read.flatMap((r) => r.numbered)), today);
  return { live: [...read.flatMap((r) => r.live), ...last.live], old: [...read.flatMap((r) => r.old), ...last.old], gone: read.flatMap((r) => r.gone) };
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
