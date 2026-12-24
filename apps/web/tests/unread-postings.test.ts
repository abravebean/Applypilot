/** A posting with no text is judged by its title: one that only shares the person's field doesn't beat a closer job that was read. */
import { describe, expect, it } from 'vitest';
import { fieldsOf, quickMatch, type MatchProfile } from '../src/match.ts';
import type { Job } from '../src/shared.ts';

let n = 0;
const job = (title: string, over: Partial<Job> = {}): Job => ({
  id: `job${n++}`, title, company: 'Example Health', location: 'Houston, TX', moreLocations: 0, states: ['TX'], country: 'us', workplace: 'onsite',
  field: 'healthcare', level: 'mid', pay: null, posted: '2026-12-09', skills: [], yearsMin: null, place: 'Houston, TX', otherPlaces: [], ...over,
});
const p: MatchProfile = { v: 1, titles: ['Medical Assistant'], skillItems: ['Phlebotomy', 'EKG', 'CPR'], skills: ['cpr', 'ekg', 'phlebotomy'], years: 5.5, near: 'Houston, TX', states: [], remoteOk: true };
const score = (j: Job) => quickMatch(j, p, fieldsOf(p)).score;

describe('postings nobody has read', () => {
  it('rank below a closer job that was read, when only the field is shared', () => {
    const unread = score(job('Senior Director, Field Medical', { level: 'lead', workplace: 'remote', states: [] }));
    const read = score(job('CNA - Certified Nursing Assistant', { skills: ['cpr', 'patient care', 'vital signs'] }));
    expect(unread).toBeLessThan(read);
  });
  it('lose nothing when the title is the person’s own job', () => {
    // 16 of 40 for what it doesn't say, 30 for the title, 16 of 20 for years it doesn't ask for, 10 for the place.
    expect(score(job('Medical Assistant'))).toBe(72);
    expect(score(job('Medical Assistant'))).toBeGreaterThan(score(job('Health Coach')) + 8);
  });
});
