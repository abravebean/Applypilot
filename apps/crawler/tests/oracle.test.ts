import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { typeFromField } from '@applypilot/core/discovery/job-type.ts';
import { parsePay } from '@applypilot/core/discovery/pay.ts';
import { describe, expect, it } from 'vitest';
import { seedsFromCdx } from '../src/commoncrawl.ts';
import { indexPostings, probeUrl } from '../src/crawl.ts';
import { mergeSeeds, seedsFromText } from '../src/seeds.ts';
import { hostOf, oracleEmployer, parseOracle, parseOracleJob, READERS } from '../src/sources/index.ts';
import { trustedUrl } from '../src/trust.ts';

const SLUG = 'abcd.fa.us2';
const HOST = `https://${SLUG}.oraclecloud.com`;
const item = (Id: string, more: object = {}) => ({ Id, Title: 'Registered Nurse', PostedDate: '2026-12-18', PrimaryLocation: 'Tampa, FL, United States', PrimaryLocationCountry: 'US', WorkplaceType: '', secondaryLocations: [], ...more });
const list = (total: number, ...jobs: object[]) => ({ items: [{ TotalJobsCount: total, requisitionList: jobs }] });

/** An Oracle host with these sites; `asked` records every request. */
function host(sites: Record<string, { name: string; jobs: ReturnType<typeof item>[] }>, about: object | null | ((id: string) => object | string | null) = { ExternalDescriptionStr: '<p>Care for patients.</p>' }) {
  const asked: string[] = [];
  const fetchImpl = (async (input: string | URL | Request) => {
    const url = decodeURIComponent(String(input));
    asked.push(url);
    const page = /\/sites\/([^/]+)$/.exec(url);
    if (page) return new Response(`<html><meta property="og:site_name" content="${sites[page[1]!]!.name}"/></html>`);
    if (url.includes('RequisitionDetails')) {
      const detail = typeof about === 'function' ? about(/Id="([^"]+)"/.exec(url)![1]!) : about;
      return typeof detail === 'string' ? new Response(detail, { status: 429 }) : Response.json({ items: detail ? [detail] : [] });
    }
    const site = sites[/siteNumber=([^,]+)/.exec(url)![1]!];
    if (!site) return new Response('gone', { status: 404 });
    const offset = Number(/offset=(\d+)/.exec(url)![1]);
    return Response.json(list(site.jobs.length, ...site.jobs.slice(offset, offset + 200)));
  }) as typeof fetch;
  const http = new PoliteHttp({ userAgent: 'ApplyPilotBot-test', minIntervalMs: 0, groups: [], retries: 0, fetchImpl });
  const read = (more: object = {}, from = Object.keys(sites)) => READERS.oracle({ ats: 'oracle', slug: SLUG, sites: from }, { http, now: new Date('2026-12-23T12:00:00Z'), ...more });
  return { asked, read };
}

describe('oracle careers sites', () => {
  it('finds employers in links and in the web index, with every site seen, leaving out test copies', () => {
    expect(seedsFromText(`${HOST}/hcmUI/CandidateExperience/en/sites/CX_1001/job/12 https://abcd-test.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX https://fa-abcd-test-saasfaprod1.fa.ocs.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX https://cloud.oracle.com/x`)).toEqual([{ ats: 'oracle', slug: SLUG, sites: ['CX_1001'] }]);
    const line = (site: string) => `com,oraclecloud,us2,fa,abcd)/hcmui/candidateexperience/en/sites/${site}/job/3 20261201 {}`;
    const found = seedsFromCdx([line('cx_1'), line('cx_1'), line('jobsearch')].join('\n'));
    expect(found).toEqual([{ ats: 'oracle', slug: SLUG, sites: ['cx_1', 'jobsearch'] }]);
    expect(mergeSeeds(found, [{ ats: 'oracle', slug: SLUG, sites: ['CX_1', 'CX_2'], name: 'Acme' }])).toEqual([{ ats: 'oracle', slug: SLUG, sites: ['cx_1', 'jobsearch', 'CX_2'], name: 'Acme' }]);
  });

  it('takes the town from the building when the list names only the country or a state', () => {
    const at = (TownOrCity: string, more: object = {}) => ({ LocationName: 'Main', TownOrCity, Region2: 'OH', PostalCode: '45219', Country: 'US', ...more });
    const country = { PrimaryLocation: 'United States' };
    const { postings } = parseOracle(
      list(9,
        item('1', { ...country, workLocation: [at('Cincinnati')] }),
        item('2', { ...country, WorkplaceType: 'Hybrid', workLocation: [at('Reno', { Region2: 'Nevada' })], otherWorkLocations: [at('Reno', { Region2: 'NV' }), at('Florence', { Region2: null, PostalCode: '41042' })] }),
        // Its own town stands, a remote job has none, and an office nobody goes to is no place of work.
        item('3', { workLocation: [at('Cincinnati')] }),
        item('4', { ...country, WorkplaceType: 'Remote', workLocation: [at('Cincinnati')] }),
        item('5', { ...country, workLocation: [at('Denver', { LocationName: 'At Home, US' })] }),
        item('6', { ...country, workLocation: [at('', {}), at('Springfield', { Region2: null, PostalCode: null }), at('Toronto', { Country: 'CA' })] }),
        item('7', { PrimaryLocation: 'Ohio, United States', workLocation: [at('Cincinnati')] }),
        item('8', { PrimaryLocation: 'Texas, United States', workLocation: [at('Cincinnati')] }),
        item('9', { ...country, workLocation: null }),
      ), SLUG, 'CX_1');
    expect(postings.map((p) => p.locations)).toEqual([
      ['Cincinnati, OH, United States'],
      ['Reno, NV, United States (hybrid)', 'Florence, KY, United States (hybrid)'],
      ['Tampa, FL, United States'],
      ['Remote (United States)'],
      ['United States'],
      ['United States'],
      ['Cincinnati, OH, United States'],
      ['Texas, United States'],
      ['United States'],
    ]);
  });

  it('reads the list: US places only, remote, hybrid, and a link to the posting itself', () => {
    const { postings } = parseOracle(
      list(5,
        item('1'),
        item('2', { WorkplaceType: 'Remote', PrimaryLocation: 'United States' }),
        item('3', { WorkplaceType: 'Hybrid', secondaryLocations: [{ Name: 'Austin, TX, United States', CountryCode: 'US' }] }),
        item('4', { PrimaryLocation: 'Toronto, ON, Canada', PrimaryLocationCountry: 'CA' }),
        item('5', { PrimaryLocation: 'London, United Kingdom', PrimaryLocationCountry: 'GB', secondaryLocations: [{ Name: 'Boston, MA, United States', CountryCode: 'US' }] }),
      ), SLUG, 'CX_1');
    expect(postings.map((p) => [p.sourceJobId, p.locations, p.remote ?? false])).toEqual([
      ['1', ['Tampa, FL, United States'], false],
      ['2', ['Remote (United States)'], true],
      ['3', ['Tampa, FL, United States (hybrid)', 'Austin, TX, United States (hybrid)'], false],
      ['5', ['Boston, MA, United States'], false],
    ]);
    const seed = { ats: 'oracle' as const, slug: SLUG };
    expect(postings[0]!.url).toBe(`${HOST}/hcmUI/CandidateExperience/en/sites/CX_1/job/1`);
    expect(trustedUrl(seed, postings[0]!)).toBe(postings[0]!.url);
    expect(trustedUrl({ ...seed, slug: 'other.fa.us2' }, postings[0]!)).toBeNull();
    expect(trustedUrl(seed, { ...postings[0]!, sourceJobId: '9' })).toBeNull();
    expect(hostOf(seed)).toBe('oraclecloud.com');
    expect(probeUrl({ ...seed, sites: ['CX_1'] })).toMatch(new RegExp(`^${HOST}/hcmRestApi/`));
  });

  it('reads a job’s own record: its extra facts with pay, every section, and its type', () => {
    const job = parseOracleJob({ items: [{
      JobSchedule: 'Part time', JobShift: 'Night', ExternalDescriptionStr: '<p>Care for patients.</p>', ExternalQualificationsStr: '<ul><li>2+ years of nursing</li></ul>', CorporateDescriptionStr: '<p>About us</p>',
      requisitionFlexFields: [{ Prompt: 'Salary Range', Value: '$30.00 - $42.50 per hour' }, { Prompt: 'Empty', Value: null }],
    }] })!;
    expect(job.description).toBe('Shift: Night\nSalary Range: $30.00 - $42.50 per hour\nCare for patients.\nQualifications\n- 2+ years of nursing\nAbout us');
    expect(parsePay(job.description!)).toMatchObject({ min: 30, max: 42.5, period: 'hour' });
    expect(typeFromField(job.workType!)).toMatchObject({ part: true, full: false });
    expect(parseOracleJob({ items: [] })).toBeNull();
  });

  it('takes the employer from the site’s name, and none when the name says nothing', () => {
    const names: Array<[string, string | null]> = [
      ['Lifepoint Health', 'Lifepoint Health'], ['Penske Careers', 'Penske'], ['Careers At Butler', 'Butler'], ['Pella Windows &amp; Doors', 'Pella Windows & Doors'],
      ['Job Listings at Liquidity Services Inc.', 'Liquidity Services Inc.'], ['the Myriad Genetics Candidate site', 'Myriad Genetics'], ['Allegheny Intermediate Unit Career Site', 'Allegheny Intermediate Unit'],
      ['OnLok ORC Career Site', 'OnLok'], ['SPH Careers 2023', 'SPH'], ['Verisk Careers | Verisk', 'Verisk'], ['Careers - Langham Hospitality Group', 'Langham Hospitality Group'], ['Crawford Job Listings - Global', 'Crawford'],
      ['FMOL Health Career Portal', 'FMOL Health'], ['City of Greeley -', 'City of Greeley'], ['S&amp;P Global Careers', 'S&P Global'], ['Job Corps', 'Job Corps'], ['Hill Minimal 112022', 'Hill'], ['Molina Talent Acquisition', 'Molina'],
      ['Candidate Experience site', null], ['External Site', null], ['Student', null], ['Careers', null], ['', null], ['CX_1', null],
    ];
    expect(names.map(([n]) => [n, oracleEmployer(n)])).toEqual(names);
  });

  it('reads the site with the most jobs, page by page, each job once, and leaves out old ones', async () => {
    const jobs = Array.from({ length: 450 }, (_, i) => item(String(i), { PostedDate: i < 210 ? '2026-12-20' : '2026-09-01' }));
    const h = host({ CX_1: { name: 'Small', jobs: jobs.slice(0, 3) }, CX_2: { name: 'Acme Careers', jobs } });
    const read = await h.read({ known: (id: string) => id === '0' });
    expect([read.company, read.postings.length, read.truncated]).toEqual(['Acme', 210, undefined]);
    expect(h.asked.filter((u) => u.includes('offset=400'))).toEqual([]);
    expect(h.asked.some((u) => u.includes('Id="0"'))).toBe(false);
    expect(read.postings.filter((p) => p.description).map((p) => p.sourceJobId)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12']);
    expect(h.asked.filter((u) => u.endsWith('/sites/CX_1'))).toEqual([]);
  });

  it('asks about each job that dropped off a capped list, and lets go of the closed ones', async () => {
    const jobs = Array.from({ length: 2100 }, (_, i) => item(String(i)));
    const h = host({ CX_1: { name: 'Acme', jobs } }, (id) => (id === '9001' ? null : { ExternalDescriptionStr: 'Open' }));
    const seed = { ats: 'oracle' as const, slug: SLUG, sites: ['CX_1'] };
    const ids = ['5', '9001', '9002', '9003'];
    const saved = parseOracle(list(4, ...ids.map((id) => item(id, id === '9003' ? { PostedDate: '2026-08-01' } : id === '9001' ? { Title: 'Pharmacist' } : {}))), SLUG, 'CX_1');
    const prev = indexPostings(seed, { company: 'Acme', postings: saved.postings }, null, '2026-12-22');
    const later: Array<[() => Promise<number>, string | undefined]> = [];
    const read = await h.read({ savedJobs: prev.jobs, known: () => true, later: (more: () => Promise<number>, what?: string) => later.push([more, what]) });
    expect([read.truncated, later.map(([, what]) => what)]).toEqual([true, ['closed']]);
    const state = { key: `oracle:${SLUG}`, seed, company: 'Acme', lastRead: '2026-12-22', since: '2026-12-20', lastError: null, jobs: prev.jobs };
    const left = () => { const r = indexPostings(seed, read, state, '2026-12-23'); return [r.jobs.map((j) => j.url.split('/').at(-1)!).filter((id) => Number(id) > 9000), r.closed.length]; };
    expect(left()).toEqual([['9001', '9002', '9003'], 0]);
    // The one still on the list and the one too old to show aren't asked about.
    expect(await later[0]![0]()).toBe(2);
    expect(await later[0]![0]()).toBe(0);
    expect(left()).toEqual([['9002', '9003'], 1]);
  });

  it('a host that asks to slow down closes nothing', async () => {
    const jobs = Array.from({ length: 2100 }, (_, i) => item(String(i)));
    const h = host({ CX_1: { name: 'Acme', jobs } }, () => 'slow down');
    const prev = indexPostings({ ats: 'oracle', slug: SLUG }, { company: 'Acme', postings: parseOracle(list(1, item('9001')), SLUG, 'CX_1').postings }, null, '2026-12-22');
    let ask: () => Promise<number> = async () => -1;
    const read = await h.read({ savedJobs: prev.jobs, known: () => true, later: (more: () => Promise<number>) => { ask = more; } });
    await ask();
    expect([read.gone!.size, await ask()]).toEqual([0, 0]);
  });

  it('a site that is gone doesn’t hide the others; a known employer isn’t looked up again; a closed job keeps its list facts', async () => {
    const h = host({ CX_1: { name: 'Acme', jobs: [item('1')] } }, null);
    const read = await h.read({}, ['gone', 'CX_1']);
    expect([read.company, read.postings.map((p) => p.sourceJobId), read.postings[0]!.description]).toEqual(['Acme', ['1'], '']);
    await expect(h.read({}, ['gone'])).rejects.toMatchObject({ status: 404 });
    h.asked.length = 0;
    const again = await h.read({ knownCompany: 'Acme Health' });
    expect([again.company, again.postings.length]).toEqual(['Acme Health', 1]);
    expect(h.asked.some((u) => /\/sites\/CX_1$/.test(u))).toBe(false);
  });

  it('lists nothing when no site names the employer, or a chain’s homes each list every job', async () => {
    const jobs = [item('1')];
    expect(await host({ CX: { name: 'Candidate Experience site', jobs } }).read()).toEqual({ postings: [] });
    expect(await host({ CX: { name: 'Oak House', jobs }, CX_1: { name: 'Elm House', jobs }, CX_2: { name: 'Ash House', jobs } }).read()).toEqual({ postings: [] });
    expect((await host({ CX: { name: 'Acme', jobs }, CX_1: { name: 'Acme Careers', jobs }, CX_2: { name: 'Substitute Teaching', jobs } }).read()).company).toBe('Acme');
    // The code in the address is never used as a name, even if an earlier read saved it.
    expect(await host({ CX: { name: 'Careers', jobs } }).read({ knownCompany: 'Abcd.Fa.Us2' })).toEqual({ postings: [] });
  });
});
