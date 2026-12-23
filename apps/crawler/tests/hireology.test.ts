import { describe, expect, it } from 'vitest';
import { indexPostings, probeUrl } from '../src/crawl.ts';
import { HIREOLOGY_FIRST_RECENT, hireologySeeds } from '../src/seeds.ts';
import { hostOf, parseHireology } from '../src/sources/index.ts';
import { dateByNumber, isLive, postedDay } from '../src/store.ts';
import { trustedUrl } from '../src/trust.ts';
import type { IndexedJob } from '../src/types.ts';

const N = HIREOLOGY_FIRST_RECENT;
const seed = { ats: 'hireology' as const, slug: 'northwindautogroup' };
const job = (n: number, more: object = {}) => ({
  id: N + n,
  name: 'Service Technician',
  created_at: '2026-12-01T10:00:00Z',
  status: 'Open',
  employment_status: 'Full Time - hourly',
  job_description: '<p>Fix cars.</p>',
  locations: [{ city: 'Salem', state: 'VA', zip_code: '24153' }],
  career_site_url: `https://careers.hireology.com/northwindfordofsalem/${N + n}/description`,
  organization: { name: 'Northwind Ford of Salem' },
  compensation: { is_comp_range: true, comp_single_amount: '0.0', comp_range_min: '18.0', comp_range_max: '26.5', comp_period: 'hour' },
  ...more,
});
const read = (...jobs: object[]) => parseHireology({ data: jobs } as never);

describe('hireology', () => {
  it('takes boards with a recent job from its sitemap', () => {
    const loc = (p: string) => `<loc>https://careers.hireology.com/${p}</loc>`;
    expect(hireologySeeds([loc('nextpoint'), loc(`nextpoint/${N + 5}/description`), loc(`Old-Diner/${N - 1}/description`), loc(`theupsstore2903/${N}/description`), loc(`theupsstore2903/${N + 1}/description`)].join(''))).toEqual([
      { ats: 'hireology', slug: 'nextpoint' },
      { ats: 'hireology', slug: 'theupsstore2903' },
    ]);
  });

  it('reads the store, place, pay, type, text and link of each open job', () => {
    expect(read(job(1)).postings[0]).toMatchObject({
      sourceJobId: String(N + 1), title: 'Service Technician', company: 'Northwind Ford of Salem', locations: ['Salem, VA'], description: 'Fix cars.',
      pay: { min: 18, max: 26.5, period: 'hour' }, workType: 'Full Time - hourly', postedAt: null, numbered: { n: N + 1, written: '2026-12-01T10:00:00.000Z' },
    });
    expect(read(job(1)).company).toBe('Northwind Ford of Salem');
    expect(read(job(1), job(2, { organization: { name: 'Northwind Kia' } })).company).toBeUndefined();
  });

  it('gives pay only with its unit, one amount when the company gave one, and none for zeros', () => {
    const pay = (c: object) => read(job(1, { compensation: c })).postings[0]!.pay;
    expect(pay({ is_comp_range: false, comp_single_amount: '52000.0', comp_range_min: '0.0', comp_range_max: '0.0', comp_period: 'year' })).toMatchObject({ min: 52000, max: 52000, period: 'year' });
    expect(pay({ is_comp_range: true, comp_range_min: '17.0', comp_range_max: '18.0', comp_period: '' })).toBeNull();
    expect(pay({ is_comp_range: true, comp_range_min: '0.0', comp_range_max: '0.0', comp_period: 'hour' })).toBeNull();
    expect(pay({ is_comp_range: false, comp_single_amount: null, comp_period: null })).toBeNull();
  });

  it('leaves out old, closed and unnamed companies’ jobs; says commission only, remote, hybrid and Canada', () => {
    expect(read(job(-1), job(2, { status: 'Closed' }), job(3, { blind_posted: true })).postings).toEqual([]);
    expect(read(job(1, { employment_status: 'Full Time - commission only' })).postings[0]!.description).toBe('Job type: Full Time - commission only\n\nFix cars.');
    expect(read(job(1, { remote: true })).postings[0]).toMatchObject({ remote: true, locations: ['Salem, VA', 'Remote (United States)'] });
    expect(read(job(1, { hybrid: true })).postings[0]!.locations).toEqual(['Salem, VA (hybrid)']);
    expect(read(job(1, { locations: [{ city: 'Newmarket', state: 'ON', zip_code: 'L3Y 4X7' }] })).postings[0]!.locations).toEqual(['Newmarket, ON, Canada']);
  });

  it('trusts only that job’s own page, under the store’s or the group’s name', () => {
    const p = read(job(1)).postings[0]!;
    expect(trustedUrl(seed, p)).toBe(p.url);
    for (const url of [`https://careers.hireology.com/northwindfordofsalem/${N + 2}/description`, `https://example.com/x/${N + 1}/description`, '']) expect(trustedUrl(seed, { ...p, url })).toBeNull();
    expect(new URL(probeUrl(seed)).host).toBe(hostOf(seed));
  });

  it('lists a group’s jobs under each store', () => {
    const { jobs } = indexPostings({ ...seed, name: 'Northwind Auto Group' }, read(job(1), job(2, { organization: { name: 'Northwind Kia' } })), null, '2026-12-23');
    expect(jobs.map((j) => j.company)).toEqual(['Northwind Ford of Salem', 'Northwind Kia']);
  });

  it('dates a job by its number: written up then, it was posted then; written up earlier, the day is unknown but not the age', () => {
    const j = (n: number, written: string) => ({ title: 'Cook', description: '', lastSeen: '2026-12-23', firstSeen: '2026-12-23', firstSeenIsNew: false, postedAt: null, numbered: { n: N + n, written: `${written}T10:00:00Z` } }) as unknown as IndexedJob;
    const out = dateByNumber([j(4, '2021-05-13'), j(1, '2026-10-01'), j(2, '2022-01-01'), j(3, '2026-12-10'), j(5, '2026-12-09')]);
    expect(out.map((x) => [x.numbered!.n - N, postedDay(x, '2026-12-23'), isLive(x, '2026-12-23')])).toEqual([
      [1, '2026-10-01', false],
      [2, null, false],
      [3, '2026-12-10', true],
      [4, null, true],
      [5, '2026-12-09', true],
    ]);
  });
});
