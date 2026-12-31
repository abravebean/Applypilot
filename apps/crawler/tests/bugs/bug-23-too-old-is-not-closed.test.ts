import { expect, it } from 'vitest';
import { indexPostings } from '../../src/crawl.ts';
import type { BoardState, Posting, Seed } from '../../src/types.ts';

const seed: Seed = { ats: 'paylocity', slug: 'acme', name: 'Acme' };
const post = (id: string): Posting => ({ sourceJobId: id, title: 'Cook', locations: ['Austin, TX'], description: '', url: `https://recruiting.paylocity.com/recruiting/jobs/Details/${id}`, postedAt: '2026-10-20' });
const other = { ...post('9'), title: 'Host' };

it('BUG-23: a second opening beside one that got too old to show is no repost; one put up after a real closing is', () => {
  const first = indexPostings(seed, { postings: [post('1'), other] }, null, '2026-12-01');
  const prev: BoardState = { key: 'paylocity:acme', seed, company: 'Acme', lastRead: '2026-12-01', since: '2026-12-01', lastError: null, jobs: first.jobs, closed: [] };
  const again = (tooOld?: string[]) => indexPostings(seed, { postings: [post('2'), other], ...(tooOld ? { tooOld } : {}) }, prev, '2026-12-20').jobs.map((j) => j.reposted ?? 0);
  expect(again(['1'])).toEqual([0, 0]);
  expect(again()).toEqual([1, 0]);
});
