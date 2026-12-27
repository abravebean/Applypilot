import { describe, expect, it } from 'vitest';
import { landingQuery, landings, landingTitle, slug, THEME_SLUGS, themePages } from '../src/landing.ts';
import { FEDERAL, FEDERAL_EMPLOYERS, knowFederal, FLAG, filtersFromQuery, matches, type Job } from '../src/shared.ts';

let n = 0;
const job = (title: string, place: string, extra: Partial<Job> = {}): Job => ({
  id: String(n++), title, company: `Co ${n % 3}`, location: place, moreLocations: 0, states: [], country: 'us', workplace: 'onsite',
  field: 'other' as Job['field'], level: 'mid' as Job['level'], pay: null, posted: '2026-12-01', skills: [], yearsMin: null, place, otherPlaces: [], ...extra,
});

describe('landing pages', () => {
  const jobs = [
    ...Array.from({ length: 12 }, (_, i) => job(`Registered Nurse - ICU ${i}`, i < 6 ? 'Austin, TX' : 'Dallas, TX')),
    ...Array.from({ length: 5 }, () => job('Registered Nurse', '', { workplace: 'remote' })),
    ...Array.from({ length: 9 }, () => job('Night Baker', 'Austin, TX')),
    ...Array.from({ length: 20 }, () => job('Software Engineer', 'Berlin', { country: 'intl' })),
  ];

  it('makes a page for common US roles and their busy cities, and none for rare or foreign ones', () => {
    const paths = landings(jobs).map((l) => l.path);
    expect(paths).toContain('/jobs/registered-nurse/');
    expect(paths).toContain('/jobs/registered-nurse/austin-tx/');
    expect(paths).toContain('/jobs/registered-nurse/dallas-tx/');
    expect(paths).toContain('/jobs/registered-nurse/remote/');
    expect(paths.some((p) => p.includes('baker'))).toBe(false); // 9 jobs, under the minimum
    expect(paths.some((p) => p.includes('software'))).toBe(false); // abroad only
  });

  it('counts a job under every city it names and stops at the page cap', () => {
    const multi = Array.from({ length: 10 }, () => job('Pharmacist', 'Austin, TX', { otherPlaces: ['Dallas, TX'] }));
    const dallas = landings(multi).find((l) => l.path === '/jobs/pharmacist/dallas-tx/');
    expect(dallas?.jobs.length).toBe(10);
    expect(landings(jobs, { maxPages: 2 })).toHaveLength(2);
  });

  it('titles and filter links match the place', () => {
    expect(landingTitle({ role: 'Registered Nurse', place: 'Austin, TX' })).toBe('Registered Nurse jobs in Austin, TX');
    expect(landingTitle({ role: 'Registered Nurse', place: 'Remote' })).toBe('Remote Registered Nurse jobs');
    expect(landingQuery({ role: 'Registered Nurse', place: 'Remote' })).toBe('?role=Registered+Nurse&workplace=remote&sort=new');
    expect(slug('Café Barista, São Paulo')).toBe('cafe-barista-sao-paulo');
  });

  it('plain searches have a page: every job in a city, and part-time, remote and internships', () => {
    const some = [
      ...jobs,
      ...Array.from({ length: 11 }, () => job('Part-time Cashier', 'Austin, TX', { otherPlaces: ['Dallas, TX'] })),
      ...Array.from({ length: 4 }, () => job('Marketing Intern', 'Austin, TX')),
      ...Array.from({ length: 6 }, () => job('Baker', 'Austin, TX', { workplace: 'remote' })),
    ];
    const pages = themePages(some, '2026-12-23', { minCity: 15 });
    expect(pages.filter((l) => l.theme === 'all' || ['remote', 'part-time', 'internships'].includes(l.theme!)).map((l) => [l.path, landingTitle(l)])).toEqual([
      ['/jobs/in/austin-tx/', 'Jobs in Austin, TX'],
      ['/jobs/in/dallas-tx/', 'Jobs in Dallas, TX'],
      ['/jobs/remote/', 'Remote jobs'],
      ['/jobs/part-time/', 'Part-time jobs'],
      ['/jobs/part-time/austin-tx/', 'Part-time jobs in Austin, TX'],
      ['/jobs/part-time/dallas-tx/', 'Part-time jobs in Dallas, TX'],
    ]); // 4 internships are too few for a page
    // The page and the filter link on it hold the same jobs.
    for (const l of pages) {
      const f = filtersFromQuery(landingQuery(l));
      expect(some.filter((j) => matches(j, f, '2026-12-23')).length, l.path).toBe(l.jobs.length);
    }
  });

  it('a popular search gathers the titles employers use for it, with its cities and its remote jobs', () => {
    const some = [
      ...Array.from({ length: 6 }, () => job('Material Handler', 'Dallas, TX', { field: 'trades' })),
      ...Array.from({ length: 6 }, () => job('Warehouse Associate', 'Dallas, TX', { field: 'trades' })),
      ...Array.from({ length: 12 }, () => job('Customer Support Specialist', '', { workplace: 'remote', field: 'support' })),
      ...Array.from({ length: 12 }, () => job('HR Generalist', '', { workplace: 'remote', field: 'people' })),
    ];
    const pages = new Map(themePages(some, '2026-12-23').map((l) => [l.path, l]));
    expect(pages.get('/jobs/warehouse/dallas-tx/')!.jobs).toHaveLength(12);
    expect(landingTitle(pages.get('/jobs/warehouse/dallas-tx/')!)).toBe('Warehouse jobs in Dallas, TX');
    expect(landingTitle(pages.get('/jobs/customer-service/remote/')!)).toBe('Remote customer service jobs');
    expect(landingTitle(pages.get('/jobs/human-resources/remote/')!)).toBe('Remote HR jobs');
    expect(pages.has('/jobs/warehouse/remote/')).toBe(false);
    for (const l of pages.values()) {
      const f = filtersFromQuery(landingQuery(l));
      expect(some.filter((j) => matches(j, f, '2026-12-23')).length, l.path).toBe(l.jobs.length);
    }
  });

  it('a word in a title is not enough: the kind of work has to fit the page', () => {
    const some = [
      ...Array.from({ length: 12 }, () => job('Restaurant Server', 'Dallas, TX', { field: 'hospitality' })),
      ...Array.from({ length: 12 }, () => job('SQL Server Administrator', 'Dallas, TX', { field: 'it' })),
      ...Array.from({ length: 12 }, () => job('HR Generalist', 'Dallas, TX', { field: 'people' })),
      ...Array.from({ length: 12 }, () => job('Flatbed Driver, $26/hr', 'Dallas, TX', { field: 'trades' })),
      ...Array.from({ length: 12 }, () => job('Software Engineer, Driver Metrics', 'Dallas, TX', { field: 'software' })),
    ];
    const titles = (path: string) => [...new Set(themePages(some, '2026-12-23').find((l) => l.path === path)!.jobs.map((j) => j.title))];
    expect(titles('/jobs/restaurant/')).toEqual(['Restaurant Server']);
    expect(titles('/jobs/human-resources/dallas-tx/')).toEqual(['HR Generalist']);
    expect(titles('/jobs/driver/')).toEqual(['Flatbed Driver, $26/hr']);
  });

  it('a night shift page goes by the hours the posting states, like its filter', () => {
    const some = Array.from({ length: 12 }, () => job('Baker', 'Dallas, TX', { flags: FLAG.nights }));
    const page = themePages(some, '2026-12-23').find((l) => l.path === '/jobs/night-shift/')!;
    expect(page.jobs).toHaveLength(12);
    expect(landingQuery(page)).toContain('shift=night');
  });

  it('federal government jobs go by the employer, not by the word', () => {
    const some = [...Array.from({ length: 12 }, () => job('Park Ranger', 'Dallas, TX', { company: 'National Park Service', offers: FEDERAL })), ...Array.from({ length: 12 }, () => job('Federal Sales Director', 'Dallas, TX', { company: 'Acme' }))];
    knowFederal(some);
    const page = themePages(some, '2026-12-23').find((l) => l.path === '/jobs/federal-government/dallas-tx/')!;
    FEDERAL_EMPLOYERS.clear();
    expect(page.jobs.map((j) => j.company)).toEqual(Array(12).fill('National Park Service'));
    expect(landingTitle(page)).toBe('Federal government jobs in Dallas, TX');
  });

  it('every popular search keeps all its titles in its link', () => {
    for (const key of THEME_SLUGS.filter((k) => k !== 'in')) {
      const roles = new URLSearchParams(landingQuery({ role: '', place: '', theme: key })).get('role');
      if (roles) expect(filtersFromQuery(landingQuery({ role: '', place: '', theme: key })).roles.join('|'), key).toBe(roles);
    }
  });

  it('no page for a bare rank or for one chain’s own title, but one for store managers', () => {
    const many = (title: string, n: number, extra: Partial<Job> = {}) => Array.from({ length: n }, () => job(title, 'Austin, TX', extra));
    const paths = landings([...many('Director', 20), ...many('Senior Manager', 20), ...many('Store Manager', 20), ...many('T-Mobile', 120, { company: 'T-Mobile' })]).map((l) => l.path);
    expect(paths.filter((p) => p.split('/').length === 4)).toEqual(['/jobs/store-manager/']);
  });
});
