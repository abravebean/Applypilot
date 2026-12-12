import { describe, expect, it } from 'vitest';
import { landingQuery, landings, landingTitle, slug } from '../src/landing.ts';
import type { Job } from '../src/shared.ts';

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
});
