import { expect, it } from 'vitest';
import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { crawl } from '../src/crawl.ts';
import type { Robots } from '../src/robots.ts';
import type { BoardState, Seed } from '../src/types.ts';

const lever = (n: number) => ({
  id: `job-${n}`,
  text: `Account Manager ${n}`,
  hostedUrl: `https://jobs.lever.co/acme/job-${n}`,
  createdAt: Date.parse('2026-12-20T10:00:00Z'),
  categories: { location: 'Austin, TX', commitment: 'Full-time' },
  country: 'US',
  descriptionPlain: 'You look after the accounts of our customers in Texas and answer their questions.',
  lists: [],
});

/** One crawl at that hour of a board that lists `jobs`, going on from what the last one saved. */
async function at(when: string, seed: Seed, jobs: unknown, prev: BoardState | null) {
  let asked = 0;
  const fetchImpl = (async () => (asked++, Response.json(jobs))) as unknown as typeof fetch;
  const http = new PoliteHttp({ userAgent: 'test', minIntervalMs: 0, groups: [], retries: 0, fetchImpl, sleep: async () => {} });
  let state = prev;
  const store = { readBoard: async () => state, writeBoard: async (s: BoardState) => void (state = s) };
  const robots = { check: async () => 'allowed' } as unknown as Robots;
  const report = await crawl({ seeds: [seed], store, http, robots, now: new Date(when), budgetMs: 60_000 });
  return { state: state!, asked, planned: report.boardsPlanned };
}

const acme: Seed = { ats: 'lever', slug: 'acme', name: 'Acme' };

it('reads a one-request list again in the afternoon: the job posted since is there, the one closed since is gone', async () => {
  const morning = await at('2026-12-28T06:00:00Z', acme, [lever(1), lever(2)], null);
  expect(morning.state.jobs.map((j) => j.title).sort()).toEqual(['Account Manager 1', 'Account Manager 2']);
  const evening = await at('2026-12-28T19:00:00Z', acme, [lever(2), lever(3)], morning.state);
  expect(evening.state.jobs.map((j) => j.title).sort()).toEqual(['Account Manager 2', 'Account Manager 3']);
  expect(evening.state.jobs.find((j) => j.title === 'Account Manager 3')).toMatchObject({ firstSeen: '2026-12-28', firstSeenIsNew: true });
  expect(evening.state.closed?.length).toBe(1);
});

it('leaves it alone when it was read a few hours ago, or when nothing says at what hour', async () => {
  const morning = await at('2026-12-28T06:00:00Z', acme, [lever(1)], null);
  expect(await at('2026-12-28T11:00:00Z', acme, [lever(1)], morning.state)).toMatchObject({ asked: 0, planned: 0 });
  const { readAt: _hour, ...unknown } = morning.state;
  expect(await at('2026-12-28T19:00:00Z', acme, [lever(1)], unknown)).toMatchObject({ asked: 0, planned: 0 });
});

it('reads a slower system once a day', async () => {
  const seed: Seed = { ats: 'recruitee', slug: 'acme', name: 'Acme' };
  const morning = await at('2026-12-28T06:00:00Z', seed, { offers: [] }, null);
  expect(morning.state.lastRead).toBe('2026-12-28');
  expect(await at('2026-12-28T19:00:00Z', seed, { offers: [] }, morning.state)).toMatchObject({ asked: 0, planned: 0 });
});
