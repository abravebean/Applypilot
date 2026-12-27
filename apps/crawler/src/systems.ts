/**
 * Is a whole job system down? On Dec 24, 2026 Gem took itself offline after a security incident: every job of its 1,500
 * employers stayed on the site, and every Apply button opened an error page. So before each build, a few boards of each
 * system are asked for once. Where they all answer with a server error, the site leaves that system's jobs out of its
 * lists until they answer again. Their pages stay, and say why Apply doesn't work.
 *
 * node apps/crawler/src/systems.ts --state .crawl-state
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { probeUrl } from './crawl.ts';
import { BOT_TOKEN, Robots, type RobotsCacheEntry } from './robots.ts';
import { FileStore } from './store.ts';
import type { Ats, BoardState, Seed } from './types.ts';

/**
 * Systems whose employers all sit on one service. Workday and Oracle give each employer a server of its own. iSolved gives
 * each an address of its own, but on Dec 27, 2026 all 8,811 said "Unexpected Downtime" at once.
 */
export const SHARED: readonly Ats[] = ['greenhouse', 'lever', 'ashby', 'gem', 'workable', 'recruitee', 'bamboohr', 'breezy', 'personio', 'teamtailor', 'jazzhr', 'hireology', 'paylocity', 'applitrack', 'isolved'];
/** So many boards have to fail, one after the other, before a system counts as down. One good answer, and it is up. */
export const TRIES = 4;

/** An answer that only a broken or switched-off service gives. A 429 or a 403 is about us, and a 404 about one employer. */
const broken = (status: number) => status >= 500 && status <= 599;

/** `ask` gives the status of an answer, or null when nothing can be said (robots.txt says no, or the network failed here). */
export async function downSystems(boards: ReadonlyMap<Ats, readonly Seed[]>, ask: (url: string) => Promise<number | null>): Promise<Ats[]> {
  const down = await Promise.all(
    [...boards].map(async ([ats, seeds]) => {
      if (seeds.length < TRIES) return null;
      for (const seed of seeds.slice(0, TRIES)) {
        const status = await ask(probeUrl(seed));
        if (status === null || !broken(status)) return null;
      }
      return ats;
    }),
  );
  return down.filter((a) => a !== null);
}

/**
 * Asks for a board only where its robots.txt lets us, one at a time per system. A robots.txt that itself answers with a
 * server error is the answer: nothing else is asked for there.
 */
export function politely(rules: Record<string, RobotsCacheEntry>, today: string, get: (url: string) => Promise<Response>, pause = 1500): (url: string) => Promise<number | null> {
  const robotsSaid = new Map<string, number>();
  const robots = new Robots(rules, today, async (url) => {
    const res = await get(url);
    robotsSaid.set(new URL(url).host, res.status);
    return { status: res.status, text: await res.text() };
  });
  return async (url) => {
    try {
      const said = await robots.check(url);
      await new Promise((done) => setTimeout(done, pause));
      if (said !== 'allowed') return said === 'unreachable' ? (robotsSaid.get(new URL(url).host) ?? null) : null;
      const res = await get(url);
      await res.body?.cancel();
      return res.status;
    } catch {
      return null;
    }
  };
}

/** A few boards with jobs of each system, spread over the alphabet. */
async function sample(store: FileStore): Promise<Map<Ats, Seed[]>> {
  const files = await readdir(join(store.dir, 'boards'));
  const found = new Map<Ats, Seed[]>();
  for (const ats of SHARED) {
    const own = files.filter((f) => f.startsWith(`${ats}_`));
    const seeds: Seed[] = [];
    for (let i = 0; i < 40 && seeds.length < TRIES && i < own.length; i++) {
      const file = own[Math.floor((i * own.length) / Math.min(40, own.length))]!;
      const board = JSON.parse(await readFile(join(store.dir, 'boards', file), 'utf8').catch(() => 'null')) as BoardState | null;
      if (board?.jobs.length && board.seed) seeds.push(board.seed);
    }
    found.set(ats, seeds);
  }
  return found;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const at = process.argv.indexOf('--state');
  const store = new FileStore(at > 0 ? process.argv[at + 1]! : 'data/state');
  const site = (process.env.SITE_URL || 'https://applypilot.kevinvtran.dev').replace(/\/$/, '');
  const headers = { 'User-Agent': `Mozilla/5.0 (compatible; ApplyPilotBot/0.1; +${site}/bot/)`, Accept: '*/*' };
  const get = (url: string) => fetch(url, { headers, signal: AbortSignal.timeout(15_000) });
  const down = await downSystems(await sample(store), politely(await store.readRobots(), new Date().toISOString().slice(0, 10), get));
  await writeFile(join(store.dir, 'down.json'), JSON.stringify(down));
  console.log(`${BOT_TOKEN}: ${down.length ? `down right now: ${down.join(', ')}` : 'every job system answers'}`);
}
