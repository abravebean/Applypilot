import { describe, expect, it } from 'vitest';
import { indexPostings, MAX_DESCRIPTION, storedDescription } from '../src/crawl.ts';
import type { Seed } from '../src/types.ts';

const seed: Seed = { ats: 'lever', slug: 'acme', name: 'Acme' } as Seed;
const filler = 'We build useful things with kind people every day.\n'.repeat(200);
const post = (id: number, description = '') => ({ sourceJobId: String(id), title: `Analyst ${id}`, locations: ['Austin, TX'], description, url: `https://jobs.lever.co/acme/${id}`, postedAt: null });

describe('long postings', () => {
  const end = 'Pay range:\n$95,000 - $120,000 per year\nWe are unable to sponsor visas for this role.\nOur office has a garden.';

  it('reads pay and years stated after the stored length', () => {
    const [job] = indexPostings(seed, { postings: [post(1, `${filler}5+ years of experience\n${end}`)] }, null, '2026-12-22').jobs;
    expect(job!.pay).toEqual({ min: 95000, max: 120000, period: 'year' });
    expect(job!.yearsMin).toBe(5);
  });

  it('keeps the deciding lines of the cut part word for word, and only those', () => {
    const text = storedDescription(filler + end);
    expect(text.length).toBeLessThan(MAX_DESCRIPTION + 1600);
    expect(text.endsWith('…\n$95,000 - $120,000 per year\nWe are unable to sponsor visas for this role.')).toBe(true);
    expect(text).not.toContain('garden');
  });

  it('never cuts a word or a number in half, and leaves a short posting alone', () => {
    expect(storedDescription(filler).split('…')[0]!.trimEnd()).toMatch(/(?:^|\s)(?:We|build|useful|things|with|kind|people|every|day\.)$/);
    expect(storedDescription(end)).toBe(end);
  });

  it('keeps the matching sentences of one long paragraph, not all of it', () => {
    const text = storedDescription(filler + `${'We care about lunch. '.repeat(30)}A high school diploma or GED is required. ${'We care about snacks. '.repeat(30)}`);
    expect(text.endsWith('…\nA high school diploma or GED is required.')).toBe(true);
  });
});

describe('a board that comes back after an outage', () => {
  const empty = { key: 'lever:acme', seed, company: 'Acme', lastRead: '2026-12-21', since: '2026-12-01', lastError: null, jobs: [] };
  it('does not call all its jobs new today', () => {
    const r = indexPostings(seed, { postings: [1, 2, 3, 4, 5, 6].map((i) => post(i)) }, empty, '2026-12-22');
    expect(r.newCount).toBe(0);
    expect(r.jobs.every((j) => !j.firstSeenIsNew)).toBe(true);
  });
  it('still counts a first opening at a company that had none', () => {
    expect(indexPostings(seed, { postings: [post(1)] }, empty, '2026-12-22').newCount).toBe(1);
  });
});

describe("a board's own pay field", () => {
  it('wins over an amount in the text, and the text is read when there is none', () => {
    const text = 'Pay: $80,000 - $95,000 per year';
    const pay = { min: 100000, max: 130000, period: 'year' as const, currency: 'USD' as const };
    const { jobs } = indexPostings(seed, { postings: [{ ...post(1, text), pay }, { ...post(2, text), pay: null }] }, null, '2026-12-22');
    expect(jobs.map((j) => j.pay)).toEqual([{ min: 100000, max: 130000, period: 'year' }, { min: 80000, max: 95000, period: 'year' }]);
  });
});
