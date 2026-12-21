/** Jobs by US state: the filter (URL, matching, counts) and the state pages' honest counts. */
import { describe, expect, it } from 'vitest';
import { landings } from '../src/landing.ts';
import { DEFAULT_FILTERS, facetCounts, filtersFromQuery, filtersToQuery, matches, statesMatching, type Job } from '../src/shared.ts';
import { remoteUsWide, STATE_SLUGS, statePages } from '../src/states.ts';

const today = '2026-12-20';
let n = 0;
const job = (over: Partial<Job>): Job => ({
  id: `id${n++}`, title: 'QA Engineer', company: 'Acme', location: 'Dallas, TX', moreLocations: 0, states: ['TX'], country: 'us',
  workplace: 'onsite', field: 'engineering', level: 'mid', pay: null, posted: today, skills: [], yearsMin: null, place: 'Dallas, TX', otherPlaces: [], ...over,
});
const dallas = job({});
const austin = job({ company: 'Beta', location: 'Austin, TX', place: 'Austin, TX' });
const denver = job({ location: 'Denver, CO', states: ['CO'], place: 'Denver, CO' });
const two = job({ company: 'Gamma', location: 'Dallas, TX', states: ['CO', 'TX'], otherPlaces: ['Denver, CO'], moreLocations: 1 });
const remoteTx = job({ location: 'Remote - TX', states: ['TX'], workplace: 'remote', place: '' });
const remoteUs = job({ location: 'Remote - United States', states: [], workplace: 'remote', place: '' });
const remoteEu = job({ location: 'Remote - Germany', states: [], workplace: 'remote', place: '', country: 'intl' });
const london = job({ location: 'London', states: [], country: 'intl', place: '' });
const all = [dallas, austin, denver, two, remoteTx, remoteUs, remoteEu, london];

describe('state filter', () => {
  it('lives in the link as state=TX,CO; junk and unknown codes are dropped', () => {
    const f = filtersFromQuery('?state=tx,CO,ZZ,constructor,TX');
    expect(f.states).toEqual(['TX', 'CO']);
    expect(filtersToQuery(f)).toContain('state=TX%2CCO');
    expect(filtersFromQuery('').states).toEqual([]);
  });
  it('keeps a job when its posting names the state, in any of its places', () => {
    const f = { ...DEFAULT_FILTERS, states: ['CO'] };
    expect(all.filter((j) => matches(j, f, today)).map((j) => j.id)).toEqual([denver.id, two.id]);
  });
  it('remote jobs that name no state show only with "also show remote"; abroad never in the US view', () => {
    const f = { ...DEFAULT_FILTERS, states: ['CO'], orRemote: true };
    const ids = all.filter((j) => matches(j, f, today)).map((j) => j.id);
    expect(ids).toContain(remoteUs.id);
    expect(ids).not.toContain(dallas.id);
    expect(ids).not.toContain(london.id);
    expect(ids).not.toContain(remoteEu.id);
  });
  it('counts per state follow the other filters but not their own', () => {
    const c = facetCounts(all, { ...DEFAULT_FILTERS, states: ['CO'] }, today);
    expect(c.states.get('TX')).toBe(4); // dallas, austin, two, remoteTx
    expect(c.states.get('CO')).toBe(2);
    const rem = facetCounts(all, { ...DEFAULT_FILTERS, workplaces: ['remote'] }, today);
    expect(rem.states.get('TX')).toBe(1);
    expect(rem.states.get('CO')).toBeUndefined();
  });
});

describe('state pages', () => {
  const pages = statePages(all);
  const tx = pages.find((p) => p.code === 'TX')!;
  it('count what postings name: several states count in each, nothing abroad, remote counted apart', () => {
    expect(tx.jobs.map((j) => j.id).sort()).toEqual([dallas.id, austin.id, two.id, remoteTx.id].sort());
    expect(tx.remote).toBe(1);
    expect(tx.companies).toBe(3);
    expect(pages.find((p) => p.code === 'CO')!.jobs).toHaveLength(2);
    expect(pages.map((p) => p.code).sort()).toEqual(['CO', 'TX']); // no page for a state with no jobs
    expect(tx.path).toBe('/jobs/texas/');
  });
  it('lists cities biggest first', () => {
    expect(tx.cities).toEqual([['Dallas, TX', 2], ['Austin, TX', 1]]);
  });
  it('remote US-wide jobs are those that say US and name no state', () => {
    expect(remoteUsWide(all).map((j) => j.id)).toEqual([remoteUs.id]);
  });
  it('multi-word state names make clean paths, and a role can never take a state path', () => {
    expect(STATE_SLUGS).toContain('new-york');
    expect(STATE_SLUGS).toContain('district-of-columbia');
    const roles = Array.from({ length: 12 }, (_, i) => job({ title: 'Texas', id: `t${i}` }));
    expect(landings(roles).map((l) => l.path)).toContain('/jobs/texas/');
    expect(landings(roles, { reserved: STATE_SLUGS }).map((l) => l.path)).not.toContain('/jobs/texas/');
  });
});

describe('new this week', () => {
  const day = (back: number) => new Date(Date.parse(`${today}T00:00:00Z`) - back * 86_400_000).toISOString().slice(0, 10);
  const jobs = [
    job({ company: 'A', posted: day(0) }),
    job({ company: 'B', posted: day(7) }),
    job({ company: 'C', posted: day(8) }),
    job({ company: 'D', posted: '' }),
  ];
  it('counts jobs posted in the last 7 days; a job with no date is not counted', () => {
    expect(statePages(jobs, today).find((s) => s.code === 'TX')?.newThisWeek).toBe(2);
  });
  it('is 0 when no day is given', () => {
    expect(statePages(jobs).find((s) => s.code === 'TX')?.newThisWeek).toBe(0);
  });
});

describe('state search', () => {
  it('finds a state by part of its name or by its code, any case; empty text keeps all 51', () => {
    expect(statesMatching('tex')).toEqual(['TX']);
    expect(statesMatching('TX')).toEqual(['TX']);
    expect(statesMatching(' Tx ')).toEqual(['TX']);
    expect(statesMatching('virginia').sort()).toEqual(['VA', 'WV']);
    expect(statesMatching('')).toHaveLength(51);
    expect(statesMatching('zzz')).toEqual([]);
  });
});
