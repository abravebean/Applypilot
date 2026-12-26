import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { IndexedJob } from '@applypilot/crawler/src/types.ts';
import { fieldBySeries } from '../src/federal.ts';
import { decodeIndex, DEFAULT_FILTERS, encodeIndex, FEDERAL, FEDERAL_EMPLOYERS, jobsMatching, offersIn, siteOf, sortJobs, type Job } from '../src/shared.ts';
import { toJob } from '../src/to-job.ts';

const TODAY = '2026-12-26';
const raw = (over: Partial<IndexedJob> = {}): IndexedJob => ({
  id: 'usajobs:871', ats: 'usajobs', board: 'federal', company: 'Transportation Security Administration', title: 'Transportation Security Officer', locations: ['Boise, ID, United States'],
  states: ['ID'], country: 'us', workplace: 'onsite', field: 'security', level: 'mid', pay: { min: 46_000, max: 57_000, period: 'year' }, description: 'Job series: 1802 Compliance Inspection And Support\nScreen bags.', url: 'https://www.usajobs.gov/job/871', postedAt: '2026-12-20', firstSeen: '2026-12-20', lastSeen: TODAY, skills: [], yearsMin: null, workType: 'Part-time',
  ...over,
} as IndexedJob);

describe('federal jobs', () => {
  const job = (title: string, company: string, ats: IndexedJob['ats'] = 'usajobs', n = title.length): Job => toJob(raw({ id: `${ats}:${company}-${n}`, title, company, ats }), TODAY);
  let jobs: Job[];
  beforeEach(() => {
    const made = [job('Transportation Security Officer', 'Transportation Security Administration'), job('Tax Examiner', 'Internal Revenue Service'), job('Federal Sales Director', 'Acme', 'lever'), job('Clerk', 'City of Boise', 'lever'), job('Cook', 'Acme', 'lever')];
    jobs = decodeIndex(JSON.parse(JSON.stringify(encodeIndex(made, TODAY))));
  });
  afterEach(() => FEDERAL_EMPLOYERS.clear());
  const found = (q: string) => { const f = { ...DEFAULT_FILTERS, q }; return sortJobs(jobsMatching(jobs, f, TODAY), f, TODAY).map((j) => j.title); };

  it('are marked, without a mark for what they offer', () => {
    expect(jobs.map((j) => ((j.offers ?? 0) & FEDERAL) !== 0)).toEqual([true, true, false, false, false]);
    expect(offersIn(jobs[0]!)).toEqual([]);
    expect(jobs[0]!.pay).toEqual({ min: 46_000, max: 57_000, period: 'year' });
  });

  it.each(['federal jobs', 'federal government jobs', 'US government jobs', 'usajobs'])('“%s” leads with them', (q) => {
    expect(found(q).slice(0, 2).sort()).toEqual(['Tax Examiner', 'Transportation Security Officer']);
    expect(found(q)).not.toContain('Cook');
    expect(found(q)).not.toContain('Clerk');
  });

  it('“government jobs” finds them beside a city’s, “state jobs” and “city jobs” don’t', () => {
    expect(found('government jobs').sort()).toEqual(['Clerk', 'Tax Examiner', 'Transportation Security Officer']);
    expect(found('city jobs')).toEqual(['Clerk']);
    expect(found('state government jobs')).not.toContain('Tax Examiner');
  });

  it('“tsa” and “irs jobs” find the agency', () => {
    expect(found('tsa')).toEqual(['Transportation Security Officer']);
    expect(found('irs jobs')).toEqual(['Tax Examiner']);
  });

  it('are filed by their job series where it says more than the title', () => {
    const of = (series: string, title: Job['field'], ats: IndexedJob['ats'] = 'usajobs') => fieldBySeries({ ats, description: `Office: X\nJob series: ${series}\nGrade: GS 5` }, title);
    expect(of('5716 Engineering Equipment Operating', 'engineering')).toBe('trades');
    expect(of('7401 Miscellaneous Food Preparation', 'trades')).toBe('hospitality');
    expect(of('1702 Education And Training Technician', 'admin')).toBe('education');
    expect(of('3566 Custodial Working', 'hospitality')).toBe('hospitality');
    expect(of('0303 Miscellaneous Clerk And Assistant', 'hospitality')).toBe('hospitality');
    expect(of('0303 Miscellaneous Clerk And Assistant', 'product')).toBe('admin');
    expect(of('6914 Store Working', 'hospitality')).toBe('hospitality');
    expect(of('1896 Border Patrol Enforcement', 'other')).toBe('security');
    expect(of('0301 Miscellaneous Administration', 'product')).toBe('product');
    expect(of('2210 Information Technology Management', 'software')).toBe('software');
    expect(of('2210 Information Technology Management', 'other')).toBe('it');
    expect(of('5716 Engineering Equipment Operating', 'engineering', 'lever')).toBe('engineering');
  });

  it('are applied for on USAJOBS', () => {
    expect(siteOf({ company: 'National Park Service', url: 'https://www.usajobs.gov/job/871' })).toBe('USAJOBS');
    expect(siteOf({ company: 'Acme', url: 'https://jobs.lever.co/acme/1' })).toBe('Acme’s site');
  });
});
