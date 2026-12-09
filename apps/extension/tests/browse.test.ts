import { describe, expect, it } from 'vitest';
import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { CATALOG } from '@applypilot/core/discovery/catalog.ts';
import { browseJobs, DEFAULT_FILTERS, isFresh, refreshFeed, setJobStatus } from '../src/feed.ts';
import { addCatalogCompanies, getConfig, saveSetup } from '../src/profile.ts';
import { dailyCheck, nextMorning } from '../src/alerts.ts';
import { getJobs, memoryKV, setPrefs } from '../src/store.ts';
import { boardFetch, NURSE_JOBS, nurseSetup } from './helpers.ts';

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
    expect(jobs['greenhouse:101']!.pay).toEqual({ min: 38.5, max: 52, period: 'hour', currency: 'USD' });
    expect(jobs['greenhouse:102']!.pay).toBeNull();
    expect(jobs['greenhouse:101']!.workplace).toBe('onsite');
    expect(jobs['greenhouse:101']!.postedAt).toBe('2026-12-07T10:00:00Z');
    expect(isFresh(jobs['greenhouse:101']!, NOW)).toBe(false); // 26 hours old
    expect(isFresh(jobs['greenhouse:101']!, Date.parse('2026-12-08T09:00:00Z'))).toBe(true);
  });
});

describe('browsing: filters and sorting', () => {
  it('posted-within, workplace, minimum score, and three sorts', async () => {
    const jobs = await getJobs(await feed());
    const titles = (f = {}) => browseJobs(jobs, { ...DEFAULT_FILTERS, ...f }, NOW).map((j) => j.id);
    expect(titles()).toEqual(['greenhouse:101', 'greenhouse:102']);
    expect(titles({ postedWithinDays: 1 })).toEqual([]);
    expect(titles({ postedWithinDays: 7 })).toHaveLength(2);
    expect(titles({ workplace: 'remote' })).toEqual([]);
    expect(titles({ workplace: 'onsite' })).toHaveLength(2);
    expect(titles({ sort: 'newest' })).toEqual(['greenhouse:101', 'greenhouse:102']);
    expect(titles({ sort: 'pay' })[0]).toBe('greenhouse:101'); // stated pay first
    expect(titles({ minScore: 80 }).every((id) => jobs[id]!.ranking.score >= 80)).toBe(true);
  });

  it('hides dismissed jobs unless asked', async () => {
    const kv = await feed();
    await setJobStatus(kv, 'greenhouse:102', 'dismissed');
    const jobs = await getJobs(kv);
    expect(browseJobs(jobs, DEFAULT_FILTERS, NOW).map((j) => j.id)).toEqual(['greenhouse:101']);
    expect(browseJobs(jobs, { ...DEFAULT_FILTERS, openOnly: false }, NOW)).toHaveLength(2);
  });
});

describe('built-in companies', () => {
  it('re-checks each board live: adds the real one, skips one that now belongs to someone else', async () => {
    const kv = memoryKV();
    await saveSetup(kv, await nurseSetup());
    const picks = CATALOG.filter((c) => c.board === 'oscar' || c.board === 'spacex');
    const r = await addCatalogCompanies(kv, picks, http(boardFetch()));
    expect(r).toEqual({ added: ['Oscar Health'], skipped: ['SpaceX'], unsure: [] });
    expect((await getConfig(kv))!.targets.employers.map((e) => e.name)).toEqual(['Denver Health', 'Oscar Health']);
    // Adding again changes nothing.
    expect((await addCatalogCompanies(kv, picks.slice(0, 1), http(boardFetch()))).added).toEqual([]);
  });

  it('every entry is a board the feed can read, with a safe slug and at least one field', () => {
    for (const c of CATALOG) {
      expect(['greenhouse', 'lever', 'ashby']).toContain(c.ats);
      expect(c.board).toMatch(/^[a-z0-9][a-z0-9-]{1,80}$/);
      expect(c.industries.length).toBeGreaterThan(0);
      if (c.ats === 'greenhouse') expect(c.boardName).toBeTruthy();
    }
    expect(new Set(CATALOG.map((c) => `${c.ats}:${c.board}`)).size).toBe(CATALOG.length);
  });
});

describe('daily alert', () => {
  it('tells her about new strong matches, once', async () => {
    const kv = memoryKV();
    await saveSetup(kv, await nurseSetup());
    const a = await dailyCheck(kv, http(boardFetch()), new Date(NOW));
    expect(a).toEqual({ title: '2 new strong matches', message: 'Registered Nurse - Telemetry at Denver Health and 1 more. Apply early: open ApplyPilot.' });
    expect(await dailyCheck(kv, http(boardFetch()), new Date(NOW))).toBeNull(); // nothing new the next time
  });

  it('stays quiet when turned off, before setup, or when nothing new is strong', async () => {
    const off = memoryKV();
    await saveSetup(off, await nurseSetup());
    await setPrefs(off, { dailyAlert: false });
    expect(await dailyCheck(off, http(boardFetch()))).toBeNull();
    expect(off.data['jobs']).toBeUndefined(); // didn't even refresh
    expect(await dailyCheck(memoryKV(), http(boardFetch()))).toBeNull();
    const weak = memoryKV();
    await saveSetup(weak, await nurseSetup());
    // Only a job outside her area and a software job: nothing she'd want, so no alert.
    expect(await dailyCheck(weak, http(boardFetch(NURSE_JOBS.filter((j) => j.id === 103 || j.id === 104))))).toBeNull();
  });

  it('is scheduled for the next 8:00 local time', () => {
    const at7 = new Date(2026, 11, 9, 7, 0);
    const at9 = new Date(2026, 11, 9, 9, 0);
    expect(new Date(nextMorning(at7)).getDate()).toBe(9);
    expect(new Date(nextMorning(at9)).getDate()).toBe(10);
    expect(new Date(nextMorning(at9)).getHours()).toBe(8);
  });
});
