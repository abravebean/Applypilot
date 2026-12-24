import { describe, expect, it } from 'vitest';
import { DEFAULT_FILTERS, jobsMatching, matches, mayMatch, type Filters, type Job } from '../src/shared.ts';

const TITLES = ['Registered Nurse - ICU', 'RN II', 'Nursery Teacher', 'Warehouse Associate', 'Warehouse Worker (Night Shift)', 'Babysitter', 'Datadog Engineer', 'Software Engineer, Remote', 'Luxury Sales Associate', 'UX Designer', 'T-Mobile Expert', 'Territory Manager', 'Security Officer', 'Office Manager', 'Server', 'Line Cook', 'Truck Driver', 'Non-CDL Driver', 'C++ Developer', '.NET Developer', 'Cajero', 'Médico', 'HR Generalist $23/hr', 'Clerk'];
const COMPANIES = ['Target', 'T-Mobile', 'Johnson & Johnson', 'H&M', 'Lowe’s', 'Cedar Health Inc', 'Lakeside Data', '日本 Foods'];
const PLACES: Array<[string, string[]]> = [['Dallas, TX', ['TX']], ['New York, NY', ['NY']], ['Mobile, AL', ['AL']], ['', []]];
const SKILLS = [[], ['forklift'], ['cdl class a'], ['cdl', 'excel'], ['epic', 'rn'], ['react', 'typescript']];

/** More than a long list's worth, so the quick look is the one used. */
const jobs: Job[] = Array.from({ length: 6_500 }, (_, i) => {
  const [place, states] = PLACES[(i * 7) % PLACES.length]!;
  return {
    id: `job${i}`, title: TITLES[i % TITLES.length]!, company: COMPANIES[(i * 5) % COMPANIES.length]!, location: place, moreLocations: 0, states, country: 'us', workplace: i % 9 ? 'onsite' : 'remote',
    field: i % 3 ? 'hospitality' : 'other', level: 'mid', pay: null, posted: '2026-12-20', skills: SKILLS[(i * 11) % SKILLS.length]!, place, otherPlaces: i % 13 ? [] : ['Austin, TX'],
  } as unknown as Job;
});

describe('a search over a long list', () => {
  const searches = ['nurse', 'rn', 'nurse dallas', 'nurse dallas texas', 'warehouse worker', 'worker warehouse new york', 'sitter', 'dog', 'ux', 't-mobile', 't mobile', 'target', 'johnson & johnson', 'h&m', 'lowes', 'office', 'server', 'waiter', 'forklift', 'cdl', 'driver no cdl', 'class a cdl driver', 'c++', '.net', 'cajero', 'cocinero dallas', 'médico', 'hr', 'jobs near me', 'cedar health', '日本', 'zzzz', '🚀', 'a', 'excel new york', 'austin'];
  it.each(searches)('finds the same jobs, in the same order, as asking every job: %s', (q) => {
    const f: Filters = { ...DEFAULT_FILTERS, q };
    const slow = jobs.filter((j) => matches(j, f, '2026-12-24')).map((j) => j.id);
    expect(jobsMatching(jobs, f, '2026-12-24').map((j) => j.id)).toEqual(slow);
  });
  it('asks few of the jobs, and the other filters still count', () => {
    const f: Filters = { ...DEFAULT_FILTERS, q: 'babysitter', states: ['TX'] };
    expect(mayMatch(jobs, f).length).toBeLessThan(jobs.length / 10);
    expect(jobsMatching(jobs, f, '2026-12-24')).toEqual(jobs.filter((j) => matches(j, f, '2026-12-24')));
  });
  it('leaves an exact-title search and an empty one to the usual way', () => {
    expect(mayMatch(jobs, { ...DEFAULT_FILTERS, q: 'server', exact: true })).toBe(jobs);
    expect(mayMatch(jobs, DEFAULT_FILTERS)).toBe(jobs);
  });
});
