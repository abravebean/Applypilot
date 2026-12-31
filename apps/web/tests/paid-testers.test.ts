/** What the first paid testers ran into (Dec 26, 2026): 9 results for finance jobs in Columbus, Ohio, most of them posted in 42 cities. */
import { describe, expect, it } from 'vitest';
import { readPlain } from '../src/plain-search.ts';
import { DEFAULT_FILTERS, FLAG, facetCounts, jobsMatching, postingFlags, relevance, sortJobs, wpOf, type Job } from '../src/shared.ts';

const today = '2026-12-26';
const job = (id: string, title: string, over: Partial<Job> = {}): Job => ({
  id, title, company: `Company ${id}`, location: 'Columbus, OH', moreLocations: 0, states: ['OH'], country: 'us', workplace: 'onsite',
  field: 'finance', level: 'mid', pay: null, posted: today, skills: [], yearsMin: null, place: 'Columbus, OH', otherPlaces: [], ...over,
});
const search = (q: string) => ({ ...DEFAULT_FILTERS, q });

describe('a search for a kind of work', () => {
  const jobs = [job('a', 'Staff Accountant'), job('b', 'Finance Clerk'), job('c', 'Truck Driver', { field: 'trades' })];
  it('finds its whole category, titles with the word first', () => {
    for (const q of ['finance', 'Finance jobs']) {
      expect(sortJobs(jobsMatching(jobs, search(q), today), search(q), today).map((j) => j.id)).toEqual(['b', 'a']);
      expect(facetCounts(jobs, search(q), today).fields.get('finance')).toBe(2);
    }
  });
  it('a job named with that word stays that job', () => {
    expect(jobsMatching(jobs, search('finance clerk'), today).map((j) => j.id)).toEqual(['b']);
  });
  it('works on a long list, which is sifted first', () => {
    const many = [...jobs, ...Array.from({ length: 6000 }, (_, i) => job(`x${i}`, 'Line Cook', { field: 'hospitality' }))];
    expect(jobsMatching(many, search('finance'), today).map((j) => j.id).sort()).toEqual(['a', 'b']);
  });
});

describe('a city with its state in full', () => {
  const places = ['Columbus, OH', 'Columbus, GA', 'New York, NY', 'Kansas City, MO'];
  it.each([
    ['Finance Jobs in Columbus, Ohio', { q: 'Finance', places: ['Columbus, OH'], within: 25 }],
    ['finance columbus ohio', { q: 'finance', places: ['Columbus, OH'], within: 25 }],
    ['New York, New York nurse', { q: 'nurse', places: ['New York, NY'], within: 25 }],
    ['jobs near Kansas City, Missouri', { q: '', places: ['Kansas City, MO'], within: 25 }],
    ['warehouse Ohio', { q: 'warehouse', states: ['OH'] }],
  ])('%s', (q, want) => expect(readPlain(q, places)).toEqual(want));
  it('a university is no city', () => expect(readPlain('Columbus Ohio State University', places)?.places).toBeUndefined());
});

describe('jobs in the town that was picked', () => {
  const f = { ...DEFAULT_FILTERS, places: ['Columbus, OH'] };
  it('come before a newer one posted in many cities, which stays on the list', () => {
    const wide = job('wide', 'Accountant', { otherPlaces: Array.from({ length: 41 }, (_, i) => `Town ${i}, TX`) });
    const here = job('here', 'Accountant', { posted: '2026-12-16' });
    expect(sortJobs([wide, here], f, today).map((j) => j.id)).toEqual(['here', 'wide']);
    expect(relevance(wide, DEFAULT_FILTERS, today)).toBe(relevance(job('x', 'Accountant'), DEFAULT_FILTERS, today)); // no town picked
  });
  it('also when the wide one is new, states pay and has the searched word in its title', () => {
    const wide = job('wide', 'Finance Consultant', { otherPlaces: Array.from({ length: 41 }, (_, i) => `Town ${i}, TX`), pay: { min: 90_000, max: 120_000, period: 'year' } });
    const here = job('here', 'Staff Accountant', { posted: '2026-11-10' });
    expect(sortJobs([wide, here], { ...f, q: 'finance' }, today).map((j) => j.id)).toEqual(['here', 'wide']);
  });
  it('a job title: the ones named so here, then the wide ones, then what only mentions a word of it', () => {
    const wide = job('wide', 'Nurse Practitioner', { otherPlaces: Array.from({ length: 41 }, (_, i) => `Town ${i}, TX`) });
    const jobs = [wide, job('part', 'Office Clerk', { company: 'Nurse Next Door' }), job('here', 'Nurse Practitioner', { posted: '2026-11-20' })];
    expect(sortJobs(jobs, { ...f, q: 'nurse' }, today).map((j) => j.id)).toEqual(['here', 'wide', 'part']);
    expect(sortJobs(jobs, { ...f, q: 'nurse', sort: 'new' }, today)[0]!.id).toBe('wide'); // newest first means newest first
  });
  it('and jobs that name no employer come after ones that do', () => {
    const jobs = [job('no', 'Accountant', { flags: FLAG.unnamed }), job('yes', 'Accountant', { posted: '2026-12-20' })];
    expect(sortJobs(jobs, DEFAULT_FILTERS, today).map((j) => j.id)).toEqual(['yes', 'no']);
  });
});

describe('"on-site" said of something else', () => {
  const shown = (text: string) => wpOf({ workplace: 'onsite', flags: postingFlags(text) });
  it.each(['Wellness: On-Site Chair Massage, On-Site Health Coach', 'You work onsite with clients or within Acme.', 'On-site daycare for employees', 'Two in-person interviews'])('%s', (text) => expect(shown(text)).toBe('unstated'));
  it.each(['This role is on-site in Dallas. On-site gym.', 'On-site medical assistant', 'Work onsite with clients in Ohio'])('%s', (text) => expect(shown(text)).toBe('onsite'));
});
