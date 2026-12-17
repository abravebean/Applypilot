import { describe, expect, it } from 'vitest';
import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { browseJobs, DEFAULT_FILTERS, isFresh, refreshFeed, setJobStatus } from '../src/feed.ts';
import { getConfig, saveSetup } from '../src/profile.ts';
import { getJobs, memoryKV } from '../src/store.ts';
import { boardFetch, nurseSetup } from './helpers.ts';

const http = (f: typeof fetch) => new PoliteHttp({ userAgent: 'test', minIntervalMs: 0, fetchImpl: f, sleep: async () => {} });
const NOW = Date.parse('2026-12-08T12:00:00Z');

async function feed() {
  const kv = memoryKV();
  await saveSetup(kv, await nurseSetup());
  await refreshFeed(kv, (await getConfig(kv))!, http(boardFetch()), new Date(NOW));
  return kv;
}

describe('pay, workplace and freshness on each job', () => {
  it('reads pay only from what the posting says', async () => {
    const jobs = await getJobs(await feed());
    expect(jobs['index:dh-101']!.pay).toEqual({ min: 38.5, max: 52, period: 'hour', currency: 'USD' });
    expect(jobs['index:dh-102']!.pay).toBeNull();
    expect(jobs['index:dh-101']!.workplace).toBe('onsite');
    expect(jobs['index:dh-101']!.postedAt).toBe('2026-12-07'); // the site lists the day, not the hour
    expect(isFresh(jobs['index:dh-101']!, NOW)).toBe(false); // 36 hours old
    expect(isFresh(jobs['index:dh-101']!, Date.parse('2026-12-07T20:00:00Z'))).toBe(true);
  });
});

describe('browsing: filters and sorting', () => {
  it('posted-within, workplace, minimum score, and three sorts', async () => {
    const jobs = await getJobs(await feed());
    const titles = (f = {}) => browseJobs(jobs, { ...DEFAULT_FILTERS, ...f }, NOW).map((j) => j.id);
    expect(titles()).toEqual(['index:dh-101', 'index:dh-102']);
    expect(titles({ postedWithinDays: 1 })).toEqual([]);
    expect(titles({ postedWithinDays: 7 })).toHaveLength(2);
    expect(titles({ workplace: 'remote' })).toEqual([]);
    expect(titles({ workplace: 'onsite' })).toHaveLength(2);
    expect(titles({ sort: 'newest' })).toEqual(['index:dh-101', 'index:dh-102']);
    expect(titles({ sort: 'pay' })[0]).toBe('index:dh-101'); // stated pay first
    expect(titles({ minScore: 80 }).every((id) => jobs[id]!.ranking.score >= 80)).toBe(true);
  });

  it('hides dismissed jobs unless asked', async () => {
    const kv = await feed();
    await setJobStatus(kv, 'index:dh-102', 'dismissed');
    const jobs = await getJobs(kv);
    expect(browseJobs(jobs, DEFAULT_FILTERS, NOW).map((j) => j.id)).toEqual(['index:dh-101']);
    expect(browseJobs(jobs, { ...DEFAULT_FILTERS, openOnly: false }, NOW)).toHaveLength(2);
  });
});
