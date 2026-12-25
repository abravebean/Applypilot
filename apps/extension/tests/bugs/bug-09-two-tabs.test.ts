import { expect, it } from 'vitest';
import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { markApplied } from '../../src/applications.ts';
import { getConfig, saveSetup } from '../../src/profile.ts';
import { getApplications, getJobs, getPrefs, memoryKV, setAutoFill, type KV } from '../../src/store.ts';
import { boardFetch, nurseSetup } from '../helpers.ts';
import { refreshFeed } from '../seed-feed.ts';

/** Storage as Chrome's is: each read and write takes a moment, and hands out copies. */
const slow = (kv: KV): KV => {
  const wait = () => new Promise((r) => setTimeout(r, 5));
  return {
    get: async <T>(k: string) => (await wait(), structuredClone(await kv.get<T>(k))),
    set: async (k, v) => (await wait(), kv.set(k, structuredClone(v))),
    remove: async (k) => (await wait(), kv.remove(k)),
  };
};

it('BUG-9: two tabs recording "I applied" at once both count', async () => {
  const kv = slow(memoryKV());
  await saveSetup(kv, await nurseSetup());
  await refreshFeed(kv, (await getConfig(kv))!, new PoliteHttp({ userAgent: 'test', minIntervalMs: 0, fetchImpl: boardFetch(), sleep: async () => {} }));
  const ids = Object.keys(await getJobs(kv)).slice(0, 2);
  expect(ids).toHaveLength(2);
  await Promise.all(ids.map((id) => markApplied(kv, id)));
  expect(Object.keys(await getApplications(kv)).sort()).toEqual([...ids].sort());
  const jobs = await getJobs(kv);
  expect(ids.map((id) => jobs[id]!.status)).toEqual(['applied', 'applied']);
  // Pressed twice for the same job: still recorded once.
  const again = await Promise.allSettled([markApplied(kv, ids[0]!), markApplied(kv, ids[0]!)]);
  expect(again.map((r) => r.status)).toEqual(['rejected', 'rejected']);
});

it('BUG-9: two sites set to fill by themselves at once are both kept', async () => {
  const kv = slow(memoryKV());
  await Promise.all([setAutoFill(kv, 'a.example.com', true), setAutoFill(kv, 'b.example.com', true)]);
  expect((await getPrefs(kv)).autoFillSites.sort()).toEqual(['a.example.com', 'b.example.com']);
  await setAutoFill(kv, 'a.example.com', false);
  expect((await getPrefs(kv)).autoFillSites).toEqual(['b.example.com']);
});
