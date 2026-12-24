/** A posting with no text is judged by its title: one that only shares the person's field doesn't beat a closer job that was read. */
import { describe, expect, it } from 'vitest';
import { fieldsOf, quickMatch, titleFit, type MatchProfile } from '../src/match.ts';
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

describe('an assistant’s title names the work, not only the topic', () => {
  const fit = (mine: string, job: string, field = 'healthcare') => titleFit(job, [mine], new Set([field]) as never, field as never);
  it('is not the same job as another one in the same topic', () => {
    for (const [mine, job] of [['Medical Assistant', 'Medical Planner'], ['Medical Assistant', 'Medical Scribe'], ['Dental Assistant', 'Dental Hygienist'], ['Physician Assistant', 'Physician']] as const) expect(fit(mine, job), `${mine} / ${job}`).toBeLessThan(0.5);
  });
  it('still is under its other spellings, and office help keeps its many names', () => {
    for (const [mine, job] of [['Medical Assistant', 'Certified Medical Assistant'], ['Medical Assistant', 'Medical Assistant - Cardiology'], ['Dental Assistant', 'Dental Aide'], ['Nursing Assistant', 'CNA'], ['Kitchen Assistant', 'Kitchen Staff']] as const) expect(fit(mine, job, mine.startsWith('Kitchen') ? 'hospitality' : 'healthcare'), `${mine} / ${job}`).toBeGreaterThanOrEqual(0.9);
    expect(fit('Administrative Assistant', 'Administrative Coordinator', 'admin')).toBeGreaterThanOrEqual(0.9);
  });
});
