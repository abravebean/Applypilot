import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cityKey, milesBetween, readCities, spotOf, type CityFile, cityOfZip, zipIn } from '../src/near.ts';
import { rowHtml } from '../src/render.ts';
import { readPlain } from '../src/plain-search.ts';
import { DEFAULT_FILTERS, facetCounts, filtersFromQuery, foundNear, filtersToQuery, matches, useCities, type Filters, type Job } from '../src/shared.ts';

const spots = readCities(JSON.parse(readFileSync(new URL('../data/us-cities.json', import.meta.url), 'utf8')) as CityFile);
const day = '2026-12-23';
const job = (place: string, over: Partial<Job> = {}): Job => ({ id: place, title: 'Cook', company: 'Acme', location: place, moreLocations: 0, states: place ? [place.slice(-2)] : [], country: 'us', workplace: 'onsite', field: 'other', level: 'mid', pay: null, posted: day, skills: [], yearsMin: null, place, otherPlaces: [], ...over });
const jobs = [job('Dallas, TX'), job('Plano, TX'), job('Fort Worth, TX'), job('Houston, TX'), job('Austin, TX', { otherPlaces: ['Irving, TX'] }), job('', { id: 'remote', workplace: 'remote' })];
it('finds a town whose name is spaced another way', () => {
  for (const [a, b] of [['LaVista, NE', 'La Vista, NE'], ['De Forest, WI', 'DeForest, WI'], ['SanJose, CA', 'San Jose, CA']] as const) expect(spotOf(spots, a)).toEqual(spotOf(spots, b));
  expect(spotOf(spots, 'LaVista, NE')).toBeDefined();
});
const found = (over: Partial<Filters>) => { const f = { ...DEFAULT_FILTERS, ...over }; return jobs.filter((j) => matches(j, f, day)).map((j) => j.id); };

describe('where cities are', () => {
  it('distances are right for city pairs people know', () => {
    const miles = (a: string, b: string) => Math.round(milesBetween(spotOf(spots, a)!, spotOf(spots, b)!));
    expect(miles('New York, NY', 'Los Angeles, CA')).toBeGreaterThan(2420);
    expect(miles('New York, NY', 'Los Angeles, CA')).toBeLessThan(2470);
    expect(miles('Dallas, TX', 'Plano, TX')).toBeLessThan(20);
    expect(miles('Dallas, TX', 'Fort Worth, TX')).toBeGreaterThan(28);
    expect(miles('New York, NY', 'Hoboken, NJ')).toBeLessThan(4);
    expect(miles('Dallas, TX', 'Dallas, TX')).toBe(0);
  });
  it('spellings of one city are one city, and a name in another state is another', () => {
    for (const [a, b] of [['St. Louis, MO', 'Saint Louis, MO'], ['Ft. Worth, TX', 'Fort Worth, TX'], ['New York City, NY', 'New York, NY'], ['Coeur d’Alene, ID', "Coeur d'Alene, ID"]] as const) expect(spotOf(spots, a), a).toEqual(spotOf(spots, b));
    expect(spotOf(spots, 'Portland, ME')).not.toEqual(spotOf(spots, 'Portland, OR'));
    expect(spotOf(spots, 'All of Texas')).toBeUndefined();
    expect(spotOf(spots, 'Atlantis, TX')).toBeUndefined();
    expect(cityKey('  Winston-Salem ')).toBe('winston salem');
  });
});

describe('jobs within a distance of a city', () => {
  beforeAll(() => useCities(spots));
  afterAll(() => useCities(new Map()));
  it('finds the towns around it, and any of a job’s places counts', () => {
    expect(found({ places: ['Dallas, TX'] })).toEqual(['Dallas, TX']);
    expect(found({ places: ['Dallas, TX'], within: 25 })).toEqual(['Dallas, TX', 'Plano, TX', 'Austin, TX']);
    expect(found({ places: ['Dallas, TX'], within: 50 })).toEqual(['Dallas, TX', 'Plano, TX', 'Fort Worth, TX', 'Austin, TX']);
    expect(found({ places: ['Dallas, TX'], within: 25, orRemote: true })).toContain('remote');
  });
  it('works from a town with no jobs of its own, and from a place it can’t find keeps to that place', () => {
    expect(found({ places: ['Allen, TX'], within: 10 })).toEqual(['Plano, TX']);
    expect(found({ places: ['Atlantis, TX'], within: 100 })).toEqual([]);
  });
  it('a row leads with the place that was found, and says how far it is', () => {
    const f = { ...DEFAULT_FILTERS, places: ['Dallas, TX'], within: 25 };
    const loc = (j: Job, g: Filters = f) => /<span class="c-loc">(.*)<\/span>\n/.exec(rowHtml(j, day, '/', undefined, undefined, [], 'on', foundNear(j, g)))![1]!.replace(/<[^>]+>/g, '');
    expect(loc(jobs[0]!)).toBe('Dallas, TX');
    expect(loc(jobs[1]!)).toMatch(/^Plano, TX 1\d mi away$/);
    expect(loc({ ...jobs[4]!, moreLocations: 1 })).toMatch(/^Irving, TX \+1 \d+ mi away$/); // listed first under Austin
    expect(loc({ ...jobs[4]!, moreLocations: 1 }, DEFAULT_FILTERS)).toBe('Austin, TX +1');
    expect(foundNear(jobs[5]!, { ...f, orRemote: true })).toBeNull();
  });
  it('a distance without a city changes nothing, and the counts agree with the list', () => {
    expect(found({ within: 25 })).toHaveLength(jobs.length);
    const f = { ...DEFAULT_FILTERS, places: ['Dallas, TX'], within: 25 };
    expect(facetCounts(jobs, f, day).workplaces.get('unstated')).toBe(3);
  });
  it('is in the link only with a city, and an odd distance is ignored', () => {
    const f = filtersFromQuery('?place=Dallas%2C+TX&within=25');
    expect([f.places, f.within]).toEqual([['Dallas, TX'], 25]);
    expect(filtersFromQuery(filtersToQuery(f))).toEqual(f);
    expect(filtersToQuery({ ...f, places: [] })).not.toContain('within');
    expect(filtersFromQuery('?place=Dallas%2C+TX&within=9999').within).toBe(0);
  });
  it('plain search: "near" and "within 30 miles of" set the distance, and "in" means the usual one', () => {
    const places = ['Dallas, TX', 'Austin, TX'];
    expect(readPlain('nurse near dallas', places)).toEqual({ q: 'nurse', places: ['Dallas, TX'], within: 25 });
    expect(readPlain('nurse in dallas', places)).toEqual({ q: 'nurse', places: ['Dallas, TX'], within: 25 });
    expect(readPlain('cook jobs within 30 miles of austin tx', places)).toEqual({ q: 'cook', places: ['Austin, TX'], within: 50 });
  });
});

describe('ZIP codes', () => {
  const zips = JSON.parse(readFileSync(new URL('../data/us-zips.json', import.meta.url), 'utf8')) as CityFile;
  it.each([['75201', 'dallas', 'TX'], ['10001', 'new york', 'NY'], ['90210', 'beverly hills', 'CA'], ['33602', 'tampa', 'FL'], ['63101', 'saint louis', 'MO'], ['02108', 'boston', 'MA'], ['99501', 'anchorage', 'AK']])('%s is %s, %s', (zip, city, state) => {
    expect(cityOfZip(zips, zip)).toEqual([city, state]);
    expect(spotOf(spots, `${city}, ${state}`)).toBeDefined();
  });
  it('a number that is no ZIP code is nowhere', () => {
    for (const n of ['50000', '00000', '99999', '100000']) expect([n, cityOfZip(zips, n)]).toEqual([n, null]);
  });
  it('is read from the end of a search, never from the middle or a longer number', () => {
    expect(zipIn('75201')).toEqual({ zip: '75201', rest: '' });
    expect(zipIn('warehouse jobs near 75201')).toEqual({ zip: '75201', rest: 'warehouse jobs' });
    expect(zipIn('nurse zip code 75201-1234')).toEqual({ zip: '75201', rest: 'nurse' });
    for (const t of ['over $75201', '75201 warehouse', 'warehouse 752011', 'job id a75201']) expect([t, zipIn(t)]).toEqual([t, null]);
  });
});
