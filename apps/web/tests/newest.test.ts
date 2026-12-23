import { describe, expect, it } from 'vitest';
import { isNewest, newestDays, type Job } from '../src/shared.ts';

const today = '2026-12-20';
const daysBack = (n: number) => new Date(Date.parse(today) - n * 86_400_000).toISOString().slice(0, 10);
const posted = (perDay: number[]) => perDay.flatMap((n, d) => Array.from({ length: n }, () => ({ posted: daysBack(d) }) as Job));

describe('how far back the first list file goes', () => {
  it('two weeks when those jobs fit, however old the rest are', () => {
    const jobs = [...posted([2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 500]), { posted: '' } as Job];
    expect(newestDays(jobs, today, 30)).toBe(14);
  });

  it('fewer whole days when they are too many, so the file stays small', () => {
    const jobs = posted([10, 10, 10, 10, 10]);
    const days = newestDays(jobs, today, 35);
    expect(days).toBe(2);
    expect(jobs.filter((j) => isNewest(j, today, days))).toHaveLength(30);
  });

  it('never less than today and yesterday', () => {
    expect(newestDays(posted([50, 50, 50]), today, 10)).toBe(1);
  });

  it('a date after today counts as new', () => {
    const jobs = [{ posted: '2026-12-22' } as Job, ...posted([1, 1])];
    expect(newestDays(jobs, today, 3)).toBe(14);
    expect(jobs.every((j) => isNewest(j, today, 1))).toBe(true);
  });
});
