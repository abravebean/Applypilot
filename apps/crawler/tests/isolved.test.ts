import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { typeFromField } from '@applypilot/core/discovery/job-type.ts';
import { describe, expect, it } from 'vitest';
import { seedsFromCdx } from '../src/commoncrawl.ts';
import { indexPostings, probeUrl } from '../src/crawl.ts';
import { seedsFromText } from '../src/seeds.ts';
import { hostOf, isolvedPay, parseIsolved, READERS } from '../src/sources/index.ts';
import { trustedUrl } from '../src/trust.ts';

const HOST = 'northwindcare.isolvedhire.com';
const seed = { ats: 'isolved' as const, slug: 'northwindcare', host: HOST };
const NOW = new Date('2026-12-23T12:00:00Z');
const job = (id: number, more: object = {}) => ({
  id,
  title: 'Caregiver',
  city: 'Eugene',
  abbreviation: 'OR',
  stateName: 'Oregon',
  iso3: 'USA',
  jobLocation: '2387 W 11th Ave, Eugene, OR 97402, USA',
  startDateRef: 'Dec 15, 2026',
  workplaceType: 'Onsite',
  employmentType: 'Full Time',
  payType: 'Hourly',
  payTypeFrame: 'per hour',
  minSalary: '19.75',
  maxSalary: '23',
  payRate: null,
  payDetails: '',
  ...more,
});
type Job = ReturnType<typeof job>;
const JOB_PAGE = `<script type="application/ld+json">${JSON.stringify({ '@type': 'JobPosting', description: '<p>Help people at home.</p>', datePosted: '2026-12-15 00:00:00', employmentType: 'FULL_TIME', baseSalary: { currency: 'USD', value: { unitText: 'YEAR', minValue: '75,000.00', maxValue: '82,500.00' } } })}</script>`;

/** A careers site; `asked` records every request. */
function site(jobs: Job[], o: { closed?: boolean; id?: string; count?: number } = {}) {
  const asked: string[] = [];
  const id = o.id ?? '4429';
  const fetchImpl = (async (input: string | URL | Request) => {
    const url = String(input).replace(`https://${HOST}`, '');
    asked.push(url);
    if (o.closed) return new Response('This career site has been disabled. Contact the Sales Representative.');
    if (url === '/jobs/') return new Response(`<meta property="og:title" content="Current Career Opportunities at Northwind &amp; Sons Care" /><script>({"domain_id":"${id}","root_domain_id":"32"})</script>`);
    if (url.startsWith('/core/jobs/')) return url === `/core/jobs/${id}?getParams=%7B%7D` ? Response.json({ success: true, data: { jobs, jobCount: o.count ?? jobs.length } }) : new Response('<!doctype html>');
    return new Response(JOB_PAGE);
  }) as typeof fetch;
  const http = new PoliteHttp({ userAgent: 'ApplyPilotBot-test', minIntervalMs: 0, groups: [], retries: 0, fetchImpl });
  return { asked, read: (more: object = {}) => READERS.isolved(seed, { http, now: NOW, ...more }) };
}

describe('iSolved careers sites', () => {
  it('finds employers on both addresses, not the company’s own pages', () => {
    const found = seedsFromText('<loc>https://NorthwindCare.isolvedhire.com/job_site_map.xml</loc> https://cityofx.applicantpro.com/jobs/12 https://feeds.isolvedhire.com/x https://www.applicantpro.com/');
    expect(found).toEqual([seed, { ats: 'isolved', slug: 'cityofx', host: 'cityofx.applicantpro.com' }]);
    expect(seedsFromCdx('com,applicantpro,cityofx)/jobs/4310586 20261201 {}')).toEqual([found[1]]);
    expect(found.map(hostOf)).toEqual(['isolvedhire.com', 'applicantpro.com']);
    expect(probeUrl(seed)).toBe(`https://${HOST}/jobs/`);
  });

  it('reads the list, then each job’s own page once', async () => {
    const s = site([job(1922911), job(1800000, { startDateRef: 'Sep 01, 2026' }), job(1922950, { title: 'Nurse &amp; Lead', workplaceType: 'Work from home flexibility' })]);
    const read = await s.read();
    expect(s.asked).toEqual(['/jobs/', '/core/jobs/4429?getParams=%7B%7D', '/jobs/1922950', '/jobs/1922911']);
    expect(read).toMatchObject({ company: 'Northwind & Sons Care', siteId: '4429' });
    // Posted more than 60 days ago: never listed, so its page isn't read.
    expect(read.postings.map((p) => [p.title, p.locations, p.postedAt])).toEqual([
      ['Caregiver', ['Eugene, OR'], '2026-12-15'],
      ['Nurse & Lead', ['Eugene, OR (hybrid)'], '2026-12-15'],
    ]);
    expect(read.postings[0]!.description).toBe('Compensation: $75,000 - $82,500 per year\nJob type: full-time\nHelp people at home.');
    // The list's own pay field wins over the page.
    expect(indexPostings(seed, read, null, '2026-12-23').jobs[0]!.pay).toEqual({ min: 19.75, max: 23, period: 'hour' });
    expect(trustedUrl(seed, read.postings[0]!)).toBe(`https://${HOST}/jobs/1922911`);
    expect(trustedUrl(seed, { ...read.postings[0]!, url: 'https://example.com/jobs/1922911' })).toBeNull();
  });

  it('asks for the list alone once the site’s number is known', async () => {
    const s = site([job(1922911)]);
    const read = await s.read({ siteId: '4429', knownCompany: 'Northwind Care', known: () => true });
    expect(s.asked).toEqual(['/core/jobs/4429?getParams=%7B%7D']);
    expect(read).toMatchObject({ siteId: '4429', postings: [{ listOnly: true }] });
    // The number changed: the careers page says what it is now.
    const moved = site([job(1922911)], { id: '77' });
    expect(await moved.read({ siteId: '4429' })).toMatchObject({ siteId: '77', postings: [{}] });
  });

  it('a closed site is gone; more jobs than the list gives is a capped read', async () => {
    await expect(site([], { closed: true }).read()).rejects.toMatchObject({ status: 404 });
    await expect(site([], { closed: true }).read({ siteId: '4429' })).rejects.toMatchObject({ status: 404 });
    expect(await site([job(1)], { count: 301 }).read()).toMatchObject({ truncated: true });
    expect(await site([job(1)]).read()).not.toHaveProperty('truncated');
  });

  it('says where a job is', () => {
    const at = (more: object) => parseIsolved({ data: { jobs: [job(1, more)] } }, HOST)[0]!;
    expect(at({ city: '', jobLocation: 'Ohio, USA' }).locations).toEqual(['Ohio, USA']);
    expect(at({ city: '', jobLocation: '', stateName: '' }).locations).toEqual(['United States']);
    expect(at({ city: 'Laval', abbreviation: 'QC', stateName: 'Quebec', iso3: 'CAN' }).locations).toEqual(['Laval, Quebec, Canada']);
    expect(at({ city: '', jobLocation: 'USA', stateName: null }).locations).toEqual(['United States']);
    expect(at({ city: 'Vilseck', stateName: null, iso3: 'DEU' }).locations).toEqual(['Vilseck, Germany']);
    expect(at({ workplaceType: 'Fully remote' })).toMatchObject({ locations: ['Eugene, OR'], remote: true });
    expect(at({ startDateRef: 'soon' }).postedAt).toBeNull();
    expect(typeFromField(at({ employmentType: 'Full Time - 1st Shift' }).workType!)).toMatchObject({ full: true, part: false });
  });

  it('reads pay only as the employer states it', () => {
    const pay = (more: object) => {
      const p = isolvedPay(job(1, { minSalary: '', maxSalary: '', payTypeFrame: null, ...more }));
      return p && [p.min, p.max, p.period];
    };
    expect(pay({ minSalary: '75,000.00', maxSalary: '82,500.00', payType: 'Salary', payTypeFrame: 'per year' })).toEqual([75000, 82500, 'year']);
    expect(pay({ minSalary: '19.00', payTypeFrame: 'per hour' })).toEqual([19, 19, 'hour']);
    expect(pay({ payDetails: '$19.04' })).toEqual([19.04, 19.04, 'hour']);
    expect(pay({ payDetails: '$122,720.00 - $144,372.80', payType: 'Salary' })).toEqual([122720, 144372.8, 'year']);
    // A top amount alone, a unit that can't be right, another currency, no amount.
    expect(pay({ maxSalary: '4,000', payTypeFrame: 'other' })).toBeNull();
    expect(pay({ maxSalary: '25', payTypeFrame: 'per hour' })).toBeNull();
    expect(pay({ minSalary: '60,000', maxSalary: '67,000', payTypeFrame: 'per hour' })).toBeNull();
    expect(pay({ minSalary: '75,000', maxSalary: '90,000', payTypeFrame: 'per year', payDetails: 'CAD' })).toBeNull();
    expect(pay({ payDetails: 'Paid Weekly - Every Friday' })).toBeNull();
    expect(pay({ payDetails: '$1,000', payType: 'Other' })).toBeNull();
  });
});
