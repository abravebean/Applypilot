import { HttpError, type PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { typeFromText } from '@applypilot/core/discovery/job-type.ts';
import { parsePay } from '@applypilot/core/discovery/pay.ts';
import { describe, expect, it } from 'vitest';
import { crawl, probeUrl } from '../src/crawl.ts';
import { seedsFromText } from '../src/seeds.ts';
import { hostOf, parsePaylocity, parsePaylocityJob } from '../src/sources/index.ts';
import { trustedUrl } from '../src/trust.ts';
import type { BoardState } from '../src/types.ts';

const ID = '0a1b2c3d-1111-2222-3333-444455556666';
const seed = { ats: 'paylocity' as const, slug: ID };
const job = (id: number, more: object = {}) => ({
  JobId: id, JobTitle: 'Repair Technician', LocationName: 'Main shop', PublishedDate: '2026-12-17T20:33:44-06:00', IsInternal: false, IsRemote: false, IndeedRemoteType: 2,
  JobLocation: { City: 'Brookville', State: 'PA', Country: 'USA' }, ...more,
});
const listPage = (...jobs: object[]) => `<html><script>window.pageData = ${JSON.stringify({ ModuleTitle: 'Northwind Drilling, Inc.', Jobs: jobs })};</script></html>`;
const jobPage = (pay = true) => `<html><head><script type="application/ld+json">${JSON.stringify({
  '@type': 'JobPosting', title: 'Repair Technician', datePosted: '2026-12-01', description: '<p>Description</p><p>Fix tools.</p>',
  ...(pay ? { baseSalary: { currency: 'USD', value: { minValue: 22, maxValue: 27, unitText: 'HOUR' } } } : {}),
})}</script></head><body><div class="job-preview-details"><div class="mobile-apply-btn"><a class="apply-link-marker button" href="/x">Apply</a></div>
<div class="vertical-padding"><div class="job-listing-header">Job Type</div><div>Part-time</div></div>
<div class="job-listing-header">Description</div><div><p>Fix tools.</p></div><div class="job-listing-header">Requirements</div><div><ul><li>3+ years of repair experience</li></ul></div></div><div>Footer</div></body></html>`;

describe('paylocity', () => {
  it('finds careers pages in links by their id, not single jobs', () => {
    expect(seedsFromText(`https://recruiting.paylocity.com/recruiting/jobs/All/${ID.toUpperCase()}/Northwind https://recruiting.paylocity.com/recruiting/jobs/details/12345/x`)).toEqual([seed]);
  });

  it('reads the list the page carries: company, place, date, remote and hybrid', () => {
    const read = parsePaylocity(listPage(
      job(1),
      job(2, { IsRemote: true, JobLocation: { Country: 'USA' }, LocationName: 'Remote Worker - N/A' }),
      job(3, { IsRemote: true, IndeedRemoteType: 1 }),
      job(4, { JobLocation: { City: 'Toronto', State: 'ON', Country: 'CAN' } }),
      job(5, { IsInternal: true }),
      job(6, { JobLocation: null }),
    ))!;
    expect(read.company).toBe('Northwind Drilling, Inc.');
    expect(read.postings.map((p) => [p.sourceJobId, p.locations, p.remote ?? false])).toEqual([
      ['1', ['Brookville, PA'], false],
      ['2', ['Remote (United States)'], true],
      ['3', ['Brookville, PA (hybrid)'], false],
      ['4', ['Toronto, ON, CAN'], false],
      ['6', ['Main shop'], false],
    ]);
    expect(read.postings[0]).toMatchObject({ postedAt: '2026-12-18T02:33:44.000Z', listOnly: true, url: 'https://recruiting.paylocity.com/recruiting/jobs/Details/1' });
    expect(parsePaylocity('<html>We are sorry</html>')).toBeNull();
  });

  it('reads every section of a job’s own page, its type and its pay', () => {
    const text = parsePaylocityJob(jobPage()).description!;
    expect(text).toContain('Fix tools.');
    expect(text).toContain('3+ years of repair experience');
    expect(text).not.toMatch(/Apply|Footer/);
    expect(parsePay(text)).toMatchObject({ min: 22, max: 27, period: 'hour' });
    expect(typeFromText(text)).toMatchObject({ part: true, full: false });
    expect(parsePay(parsePaylocityJob(jobPage(false)).description!)).toBeNull();
  });

  it('trusts only the job’s own page and probes the list it reads', () => {
    const p = parsePaylocity(listPage(job(1)))!.postings[0]!;
    expect(trustedUrl(seed, p)).toBe(p.url);
    for (const url of ['https://recruiting.paylocity.com/recruiting/jobs/Details/2', 'https://example.com/recruiting/jobs/Details/1']) expect(trustedUrl(seed, { ...p, url })).toBeNull();
    expect(new URL(probeUrl(seed)).host).toBe(hostOf(seed));
  });

  const visit = async (answer: (url: string) => string, prev: BoardState | null, day: string) => {
    const asked: string[] = [];
    const states = new Map<string, BoardState>(prev ? [[`paylocity:${ID}`, prev]] : []);
    const http = { requestCount: 0, rateLimitedGroups: () => [], request: async (url: string) => { asked.push(url.split('/jobs/')[1]!); return { text: async () => answer(url) }; } } as unknown as PoliteHttp;
    const store = { readBoard: async (k: string) => states.get(k) ?? null, writeBoard: async (b: BoardState) => void states.set(b.key, b) } as never;
    const report = await crawl({ seeds: [seed], store, http, robots: { check: async () => 'allowed' } as never, now: new Date(`${day}T12:00:00Z`), budgetMs: 60_000 });
    return { asked, state: states.get(`paylocity:${ID}`)!, report };
  };

  it('reads each recent job’s page once and leaves out old listings', async () => {
    const answer = (url: string) => (url.includes('/All/') ? listPage(job(1), job(2, { PublishedDate: '2026-12-20T08:00:00-06:00' }), job(3, { PublishedDate: '2026-03-01T08:00:00-06:00' })) : jobPage());
    const first = await visit(answer, null, '2026-12-23');
    expect(first.asked).toEqual([`All/${ID}`, 'Details/2', 'Details/1']);
    expect(first.state.company).toBe('Northwind Drilling, Inc.');
    expect(first.state.jobs.map((j) => [j.postedAt?.slice(0, 10), j.pay?.min])).toEqual([['2026-12-20', 22], ['2026-12-18', 22]]);
    const second = await visit(answer, first.state, '2026-12-24');
    expect(second.asked).toEqual([`All/${ID}`]);
    expect(second.state.jobs.map((j) => j.pay?.min)).toEqual([22, 22]);
  });

  it('reads a page once more when its saved text has words run together', async () => {
    const answer = (url: string) => (url.includes('/All/') ? listPage(job(1), job(2)) : jobPage());
    const first = await visit(answer, null, '2026-12-23');
    const glued = first.state.jobs.find((j) => j.url.endsWith('/2'))!;
    const whole = glued.description;
    glued.description = 'Title: Senior TechnicianLocation: Raleigh, NC';
    const again = await visit(answer, first.state, '2026-12-27');
    expect(again.asked).toEqual([`All/${ID}`, 'Details/2']);
    expect(again.state.jobs.find((j) => j.url.endsWith('/2'))!.description).toBe(whole);
    expect((await visit(answer, again.state, '2026-12-28')).asked).toEqual([`All/${ID}`]);
  });

  it('a careers page that is gone counts as gone', async () => {
    const { report } = await visit((url) => { throw new HttpError(302, url, 'redirected'); }, null, '2026-12-23');
    expect(report.boardsGone).toBe(1);
  });
});
