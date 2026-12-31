import { expect, it } from 'vitest';
import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { HIREOLOGY_FIRST_RECENT } from '../../src/seeds.ts';
import { READERS } from '../../src/sources/index.ts';

const board = (count: number) => {
  const job = (n: number) => ({ id: HIREOLOGY_FIRST_RECENT + n, name: `Technician ${n}`, status: 'Open', created_at: '2026-12-20T10:00:00Z', job_description: 'Fix cars.', locations: [{ city: 'Salem', state: 'VA' }], career_site_url: `https://careers.hireology.com/acme/${n}/description` });
  const fetchImpl = (async (url: string) => {
    const from = (Number(new URL(url).searchParams.get('page')) - 1) * 100;
    return Response.json({ count, data: Array.from({ length: Math.max(0, Math.min(100, count - from)) }, (_, i) => job(from + i)) });
  }) as unknown as typeof fetch;
  const http = new PoliteHttp({ userAgent: 'test', minIntervalMs: 0, retries: 0, fetchImpl, sleep: async () => {} });
  return READERS.hireology({ ats: 'hireology', slug: 'acme' }, { http, now: new Date('2026-12-28T12:00:00Z') });
};

it('BUG-24: a Hireology board with over 500 jobs is read on, and says so when it holds more than were read', async () => {
  const some = await board(730);
  expect([some.postings.length, some.truncated]).toEqual([730, undefined]);
  const many = await board(2_300);
  expect([many.postings.length, many.truncated]).toEqual([2_000, true]);
});
