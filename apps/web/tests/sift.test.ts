import { describe, expect, it } from 'vitest';
import { asSaid, DEFAULT_FILTERS, jobsMatching, matches, mayMatch, namesSearch, orderInSteps, searchInSteps, sortJobs, type Filters, type Job } from '../src/shared.ts';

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

describe('a long list in small steps, so a phone never freezes', () => {
  it('comes out in the order the usual sort gives', () => {
    const f = { ...DEFAULT_FILTERS };
    // Many jobs share a day, a company and the start of an id; some have no day.
    const many = jobs.map((j, i) => ({ ...j, id: `${i % 5 ? 'samestart' : i % 2 ? 'é' : 'ü'}${(i * 7919) % 6_500}`, posted: i % 17 ? `2026-12-${String(1 + (i % 24)).padStart(2, '0')}` : '', pay: i % 3 ? null : { min: 1, max: 2, period: 'hour' as const } }));
    const steps = orderInSteps(many, f, '2026-12-24');
    let pauses = 0;
    let step = steps.next();
    for (; !step.done; step = steps.next()) pauses++;
    expect(step.value.map((j) => j.id)).toEqual(sortJobs(jobsMatching(many, f, '2026-12-24'), f, '2026-12-24').map((j) => j.id));
    expect(pauses).toBeGreaterThan(5);
  });
  it('works out a search in steps, and what follows asks nothing twice', () => {
    const f: Filters = { ...DEFAULT_FILTERS, q: 'forklift' };
    let read = 0;
    // A search for a skill reads the skills once per job: a second reading means the answer was dropped.
    const counted = jobs.map((j) => {
      const { skills, ...rest } = j;
      return Object.defineProperty({ ...rest } as Job, 'skills', { enumerable: true, get: () => (read++, skills) });
    });
    const steps = searchInSteps(counted, f);
    let pauses = 0;
    while (!steps.next().done) pauses++;
    expect(pauses).toBeGreaterThan(3);
    const before = read;
    const found = jobsMatching(counted, f, '2026-12-24');
    // Two other searches asked about in between, as the page does for its suggestions.
    for (const q of ['epic', 'excel']) {
      for (const j of found.slice(0, 50)) namesSearch(j, q);
      namesSearch(found[0]!, f.q);
    }
    read = 0;
    const again = jobsMatching(counted, f, '2026-12-24').length;
    expect(again).toBe(found.length);
    expect(before).toBeGreaterThan(0);
    expect(read).toBe(0);
    expect(found.map((j) => j.id)).toEqual(jobsMatching(jobs, f, '2026-12-24').map((j) => j.id));
  });
  it('reads plain text the quick way as it reads any other', () => {
    // A dotless i-umlaut at the end is a letter to both and sends the text the long way; its word is taken off again.
    const long = (s: string) => asSaid(`${s} ï`).replace(/ ?ï$/, '');
    for (const s of ['', ' ', '-', 'Registered Nurse - ICU (Nights)', 'C++ / C# Developer', '#1 Sales!', 'A_b  c,d;e', 'IT/OT "Lead" [Remote] ~50%', 'Clerk @ $20 = good?']) expect(asSaid(s), s).toBe(long(s));
  });
});
