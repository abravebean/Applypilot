/** Small things found going through the site on a phone as a new visitor (Dec 24 2026). */
import { describe, expect, it } from 'vitest';
import { DEFAULT_FILTERS, facetCounts, filtersFromQuery, filtersToQuery, matches, shortPlace, type Job } from '../src/shared.ts';

const TODAY = '2026-12-24';
const job = (id: string, pay: Job['pay']): Job => ({
  id, title: 'Cook', company: 'Acme', location: 'Dallas, TX', moreLocations: 0, states: ['TX'], country: 'us', workplace: 'onsite', field: 'hospitality', level: 'mid',
  pay, posted: TODAY, skills: [], yearsMin: null, place: 'Dallas, TX', otherPlaces: [],
});

describe('a place as people write it', () => {
  it.each([
    ['Charlotte, North Carolina, United States', 'Charlotte, NC'], ['Charlotte, North Carolina', 'Charlotte, NC'], ['Austin, TX, USA', 'Austin, TX'], ['New York, New York, US', 'New York, NY'],
    ['California, United States', 'California'], ['Dallas, TX', 'Dallas, TX'], ['Remote - US', 'Remote - US'], ['London, United Kingdom', 'London, United Kingdom'],
    ['Tbilisi, Georgia, Europe', 'Tbilisi, Georgia, Europe'], ['Austin, Texas; Reno, Nevada', 'Austin, Texas; Reno, Nevada'], ['Toronto, ON', 'Toronto, ON'], ['WILSONVILLE, OR', 'Wilsonville, OR'], ['NYC, NY', 'NYC, NY'], ['ST. LOUIS, MO', 'St. Louis, MO'], ['', ''],
  ])('%s', (from, to) => expect(shortPlace(from)).toBe(to));
});

describe('a minimum pay', () => {
  const jobs = [job('low', { min: 30_000, max: 35_000, period: 'year' } as Job['pay']), job('high', { min: 90_000, max: 95_000, period: 'year' } as Job['pay']), job('unsaid', null)];
  const ids = (f: typeof DEFAULT_FILTERS) => jobs.filter((j) => matches(j, f, TODAY)).map((j) => j.id);
  it('leaves out jobs that don’t say, until asked for them; never one that says less', () => {
    const f = { ...DEFAULT_FILTERS, payMin: 60_000 };
    expect(ids(f)).toEqual(['high']);
    expect(ids({ ...f, payUnknown: true })).toEqual(['high', 'unsaid']);
    expect(facetCounts(jobs, { ...f, payUnknown: true }, TODAY).fields.get('hospitality')).toBe(2);
  });
  it('“any pay, if it’s listed” keeps every job that says, by the day too, and no other', () => {
    const f = filtersFromQuery('?pay=1&payunk=1');
    const day = job('day', { min: 150, max: 200, period: 'day' } as Job['pay']);
    expect([...jobs, day].filter((j) => matches(j, f, TODAY)).map((j) => j.id)).toEqual(['low', 'high', 'day']);
    expect(filtersToQuery(f)).toMatch(/pay=1&(?!payunk)/);
  });
  it('is kept in the link, only with a minimum', () => {
    const q = filtersToQuery({ ...DEFAULT_FILTERS, payMin: 60_000, payUnknown: true });
    expect(q).toContain('payunk=1');
    expect(filtersFromQuery(q).payUnknown).toBe(true);
    expect(filtersToQuery({ ...DEFAULT_FILTERS, payUnknown: true })).not.toContain('payunk');
  });
});
