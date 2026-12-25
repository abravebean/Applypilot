/**
 * What the crawler saved → the jobs the site shows. The checks on every posting's words (closed, unpaid, a scam) and
 * the tidying of its text took the build three minutes on one processor, so the machine's processors share the boards.
 */
import { readFileSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { postingText } from '@applypilot/crawler/src/readable.ts';
import { dateByNumber, sortJob, type OldJob } from '@applypilot/crawler/src/store.ts';
import type { BoardState, IndexedJob } from '@applypilot/crawler/src/types.ts';
import { inWorkers } from './pool.ts';

export interface BoardsRead {
  live: IndexedJob[];
  old: OldJob[];
  /** Dated only once every board's are read (see dateByNumber). */
  numbered: IndexedJob[];
  /** The texts that tidying changes: as saved, and as shown. */
  tidied: Array<[string, string]>;
}

/** Runs in a worker. */
export function readBoards(dir: string, files: readonly string[], today: string): BoardsRead {
  const read: BoardsRead = { live: [], old: [], numbered: [], tidied: [] };
  const tidy = (j: IndexedJob) => {
    const text = postingText(j.description);
    if (text !== j.description) read.tidied.push([j.description, text]);
  };
  for (const f of files) {
    let board: BoardState;
    try {
      board = JSON.parse(readFileSync(join(dir, f), 'utf8')) as BoardState;
    } catch {
      continue; // half-written by a killed run: the board is read again next run
    }
    for (const j of board.jobs) {
      if (j.numbered) {
        read.numbered.push(j);
        tidy(j);
      } else if (sortJob(j, today, read)) tidy(j);
    }
  }
  return read;
}

/** Boards handed to a worker at a time. */
const BATCH = 400;

/** The same as the crawler's `readJobs`, and `tidy`: `postingText` of any of these jobs' texts, already worked out. */
export async function readCrawl(stateDir: string, today: string, threads = availableParallelism()): Promise<{ live: IndexedJob[]; old: OldJob[]; tidy: (text: string) => string }> {
  const dir = join(stateDir, 'boards');
  const files = (await readdir(dir).catch(() => [])).filter((f) => f.endsWith('.json')).sort();
  const parts = Math.ceil(files.length / BATCH);
  const part = (n: number) => files.slice(n * BATCH, (n + 1) * BATCH);
  const read =
    parts < 2 || threads < 2
      ? [readBoards(dir, files, today)]
      : await inWorkers<Parameters<typeof readBoards>, BoardsRead>(new URL('./read-crawl.worker.ts', import.meta.url), parts, threads, (n) => [dir, part(n), today]);
  const live = read.flatMap((r) => r.live);
  const old = read.flatMap((r) => r.old);
  for (const j of dateByNumber(read.flatMap((r) => r.numbered))) sortJob(j, today, { live, old });
  const tidied = new Map(read.flatMap((r) => r.tidied));
  return { live, old, tidy: (text) => tidied.get(text) ?? text };
}
