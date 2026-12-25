import { expect, it } from 'vitest';
import { seedsFromText } from '../../src/seeds.ts';
import { trustedUrl } from '../../src/trust.ts';

it('BUG-14: one malformed board link is skipped and the others are kept', () => {
  const found = seedsFromText('https://jobs.ashbyhq.com/caf%E9 https://jobs.lever.co/acme https://jobs.ashbyhq.com/beta%20co');
  expect(found.map((s) => s.slug)).toEqual(['acme', 'beta co']);
});
it('BUG-14: a job with a malformed link is dropped, not the whole board', () => {
  const posting = { sourceJobId: '1', title: 'Cook', url: 'https://jobs.lever.co/%E0%A4%A/1' } as Parameters<typeof trustedUrl>[1];
  expect(trustedUrl({ ats: 'lever', slug: 'acme' }, posting)).toBeNull();
});
