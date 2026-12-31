import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { crawl } from '../src/crawl.ts';
import type { Robots } from '../src/robots.ts';
import { READERS } from '../src/sources/index.ts';
import { FileStore } from '../src/store.ts';
import type { BoardState, Posting, Seed } from '../src/types.ts';

const dirs: string[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});
const newStore = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'crawl-'));
  dirs.push(dir);
  const store = new FileStore(dir);
  await store.init();
  return store;
};

const robots = { check: async () => 'allowed' } as unknown as Robots;
const http = new PoliteHttp({ userAgent: 'test', minIntervalMs: 0, groups: [], retries: 0, fetchImpl: (async () => Response.json({})) as unknown as typeof fetch });
const run = (store: FileStore, seeds: Seed[], log: string[] = []) =>
  crawl({ seeds, store, http, robots, now: new Date('2026-12-30T06:00:00Z'), budgetMs: 60_000, workersPerHost: { 'oraclecloud.com': 4 }, log: (l) => log.push(l) });
const nurse = (id: string, slug: string): Posting => ({
  sourceJobId: id, title: `Nurse ${id}`, locations: ['Tampa, FL, United States'], description: '', listOnly: true, postedAt: '2026-12-28',
  url: `https://${slug}.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1/job/${id}`,
});

it('saves one board twice at the same moment without losing a file', async () => {
  const store = await newStore();
  const state = (n: number) => ({ key: 'lever:acme', seed: { ats: 'lever', slug: 'acme' }, company: `Acme ${n}`, jobs: [] }) as unknown as BoardState;
  await Promise.all(Array.from({ length: 20 }, (_, n) => store.writeBoard(state(n))));
  expect(await store.readBoard('lever:acme')).toMatchObject({ key: 'lever:acme' });
  expect(await readdir(join(store.dir, 'boards'))).toEqual(['lever_acme.json']);
});

it('keeps the text of every page when job pages and closed jobs are read side by side, one save at a time', async () => {
  const store = await newStore();
  const slug = 'abcd.fa.us2';
  vi.spyOn(READERS, 'oracle').mockImplementation(async (_seed, { later }) => {
    const postings = [nurse('1', slug), nurse('2', slug)];
    const pages = postings.map((p) => async () => ((p.description = `Care for patient ${p.sourceJobId}.`), (p.listOnly = false), 1));
    const next = async () => (await pages.shift()?.()) ?? 0;
    let asked = 0;
    later?.(next);
    later?.(async () => (asked++ < 2 ? 1 : 0), 'closed');
    return { postings };
  });
  let writing = 0;
  let most = 0;
  const write = store.writeBoard.bind(store);
  vi.spyOn(store, 'writeBoard').mockImplementation(async (s) => {
    most = Math.max(most, ++writing);
    await new Promise((r) => setTimeout(r, 5));
    await write(s);
    writing--;
  });
  await run(store, [{ ats: 'oracle', slug, name: 'Acme' }]);
  expect(most).toBe(1);
  expect((await store.readBoard(`oracle:${slug}`))!.jobs.map((j) => j.description).sort()).toEqual(['Care for patient 1.', 'Care for patient 2.']);
});

it('goes on with the other boards when one breaks while its job pages are read', async () => {
  const store = await newStore();
  vi.spyOn(READERS, 'oracle').mockImplementation(async (seed, { later }) => {
    if (seed.slug.startsWith('bad')) later?.(async () => Promise.reject(new Error('disk trouble')));
    return { postings: [nurse('1', seed.slug)] };
  });
  const log: string[] = [];
  const seeds: Seed[] = ['bad.fa.us2', 'good.fa.us2', 'more.fa.us2'].map((slug) => ({ ats: 'oracle', slug, name: slug }));
  const report = await run(store, seeds, log);
  expect(report.boardsRead).toBe(3);
  expect(log.join('\n')).toContain('oracle:bad.fa.us2: stopped (disk trouble)');
});
