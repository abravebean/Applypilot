import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { describe, expect, it } from 'vitest';
import { indexPostings, probeUrl } from '../src/crawl.ts';
import { dedupeJobs } from '../src/dedupe.ts';
import { seedsFromText } from '../src/seeds.ts';
import { hostOf, parseBambooHr, parseBreezy, parsePersonio, parseRecruitee, READERS } from '../src/sources/index.ts';
import { trustedUrl, untrustedReason } from '../src/trust.ts';
import type { IndexedJob, Posting, Seed } from '../src/types.ts';

const post = (over: Partial<Posting>): Posting => ({ sourceJobId: '1', title: 'Data Analyst', locations: ['Austin, TX'], description: 'Analyze data with SQL.', url: '', postedAt: null, ...over });

describe('recruitee', () => {
  it('finds boards in links and reads published offers with a link on the company board', () => {
    expect(seedsFromText('apply at https://northwind.recruitee.com/o/data-analyst', 'Northwind')).toEqual([{ ats: 'recruitee', slug: 'northwind', name: 'Northwind' }]);
    expect(seedsFromText('https://www.recruitee.com/ and https://support.recruitee.com/')).toEqual([]);
    const read = parseRecruitee({ offers: [
      { id: 7, slug: 'data-analyst', title: 'Data Analyst', status: 'published', company_name: 'Northwind', description: '<p>Analyze <b>data</b></p>', requirements: '<ul><li>SQL</li></ul>', city: 'Amsterdam', country: 'Netherlands', remote: true, published_at: '2026-12-01 10:00:00 UTC' },
      { id: 8, slug: 'old', title: 'Old role', status: 'closed' },
    ] }, 'northwind');
    expect(read.company).toBe('Northwind');
    expect(read.postings).toHaveLength(1);
    expect(read.postings[0]).toMatchObject({ sourceJobId: '7', url: 'https://northwind.recruitee.com/o/data-analyst', locations: ['Amsterdam, Netherlands', 'Remote (Netherlands)'], remote: true });
    expect(read.postings[0]!.description).toContain('SQL');
  });
});

describe('bamboohr', () => {
  it('finds company boards in links, not BambooHR\'s own sites', () => {
    expect(seedsFromText('apply at https://northwind.bamboohr.com/careers/12', 'Northwind')).toEqual([{ ats: 'bamboohr', slug: 'northwind', name: 'Northwind' }]);
    expect(seedsFromText('https://www.bamboohr.com/ https://marketplace.bamboohr.com/ https://help.bamboohr.com/')).toEqual([]);
  });

  it('reads the public list: places as the board gives them, remote and hybrid from its location type', () => {
    const read = parseBambooHr({ result: [
      { id: '54', jobOpeningName: 'Data Analyst', location: { city: 'Tulsa', state: 'Oklahoma' }, atsLocation: { country: null, state: null, city: null }, isRemote: null, locationType: '0' },
      { id: '55', jobOpeningName: 'QA Engineer', location: { city: null, state: null }, atsLocation: { country: 'United States', state: 'Tennessee', city: 'Nashville' }, isRemote: null, locationType: '1' },
      { id: '56', jobOpeningName: 'Product Designer', location: { city: 'Austin', state: 'Texas' }, atsLocation: { country: null, state: null, city: null }, isRemote: null, locationType: '2' },
      { id: '57', jobOpeningName: 'Support Lead', location: { city: null, state: null }, atsLocation: { country: null, state: null, city: null }, isRemote: true, locationType: null },
    ] }, 'northwind');
    expect(read.postings.map((p) => [p.sourceJobId, p.url, p.locations, p.remote ?? false])).toEqual([
      ['54', 'https://northwind.bamboohr.com/careers/54', ['Tulsa, Oklahoma'], false],
      ['55', 'https://northwind.bamboohr.com/careers/55', ['Nashville, Tennessee, United States', 'Remote (United States)'], true],
      ['56', 'https://northwind.bamboohr.com/careers/56', ['Austin, Texas (hybrid)'], false],
      ['57', 'https://northwind.bamboohr.com/careers/57', ['Remote (unspecified)'], true],
    ]);
    // The list has no description or posting date: like Workday, no request per job.
    expect(read.postings.every((p) => p.description === '' && p.postedAt === null)).toBe(true);
  });

  it('treats a board BambooHR redirects to its home page as gone', async () => {
    // The real client, so its own handling of a redirect is what's tested.
    const fetchImpl = (async () => new Response(null, { status: 302, headers: { location: 'https://www.bamboohr.com' } })) as typeof fetch;
    const http = new PoliteHttp({ userAgent: 'test', minIntervalMs: 0, retries: 0, fetchImpl, sleep: async () => {} });
    await expect(READERS.bamboohr({ ats: 'bamboohr', slug: 'nobody' }, { http, now: new Date() })).rejects.toMatchObject({ status: 404 });
  });

  it('trusts only links on the company\'s own BambooHR site', () => {
    const seed: Seed = { ats: 'bamboohr', slug: 'acme' };
    expect(trustedUrl(seed, post({ url: 'https://acme.bamboohr.com/careers/5' }))).toBe('https://acme.bamboohr.com/careers/5');
    expect(trustedUrl(seed, post({ url: 'https://evil.bamboohr.com/careers/5' }))).toBeNull();
  });
});

describe('breezy', () => {
  it('finds company boards in links, not Breezy\'s own sites', () => {
    expect(seedsFromText('apply: https://northwind.breezy.hr/p/abc123-qa-analyst', 'Northwind')).toEqual([{ ats: 'breezy', slug: 'northwind', name: 'Northwind' }]);
    expect(seedsFromText('https://www.breezy.hr/ https://developer.breezy.hr/docs https://app.breezy.hr/')).toEqual([]);
  });

  it('reads the public list: places, remote, posting date, own link; no description and no request per job', () => {
    const read = parseBreezy([
      { id: 'a1', friendly_id: 'abc123-qa-analyst', name: 'QA Analyst', url: 'https://northwind.breezy.hr/p/abc123-qa-analyst', published_date: '2026-12-18T10:00:00.000Z',
        location: { city: 'Tulsa', is_remote: false, country: { name: 'United States', id: 'US' }, state: { name: 'Oklahoma', id: 'OK' } }, company: { name: 'Northwind Test Co' } },
      { id: 'b2', name: 'Support Lead', location: { name: 'Remote', is_remote: true, country: { name: 'United States' }, state: null } },
      { id: 'c3', name: '' },
    ], 'northwind');
    expect(read.company).toBe('Northwind Test Co');
    expect(read.postings.map((p) => [p.sourceJobId, p.url, p.locations, p.remote ?? false, p.postedAt])).toEqual([
      ['abc123-qa-analyst', 'https://northwind.breezy.hr/p/abc123-qa-analyst', ['Tulsa, Oklahoma, United States'], false, '2026-12-18T10:00:00.000Z'],
      ['b2', 'https://northwind.breezy.hr/p/b2', ['Remote (United States)'], true, null],
    ]);
    expect(read.postings.every((p) => p.description === '')).toBe(true);
    expect(parseBreezy(null as never, 'x').postings).toEqual([]);
  });

  it('probes its own list and trusts only links on the company\'s own Breezy site', () => {
    const seed: Seed = { ats: 'breezy', slug: 'acme' };
    expect(probeUrl(seed)).toBe('https://acme.breezy.hr/json');
    expect(hostOf(seed)).toBe('breezy.hr');
    expect(trustedUrl(seed, post({ url: 'https://acme.breezy.hr/p/1-x' }))).toBe('https://acme.breezy.hr/p/1-x');
    expect(trustedUrl(seed, post({ url: 'https://evil.breezy.hr/p/1-x' }))).toBeNull();
    expect(trustedUrl(seed, post({ url: 'https://acme.breezy.hr.evil.com/p/1' }))).toBeNull();
  });
});

describe('personio', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?><workzag-jobs>
<position><id>101</id><subcompany>Northwind GmbH</subcompany><office>Austin</office><department>Quality</department>
<name><![CDATA[QA Engineer (m/f/d)]]></name><employmentType>permanent</employmentType><createdAt>2026-12-17T09:30:00+00:00</createdAt>
<jobDescriptions><jobDescription><name>Your tasks</name><value><![CDATA[<p>Write tests</p><ul><li>Playwright</li></ul>]]></value></jobDescription>
<jobDescription><name>Profile</name><value>&lt;p&gt;3+ years of testing &amp;amp; automation&lt;/p&gt;</value></jobDescription></jobDescriptions></position>
<position><id>102</id><office>Berlin</office><name>Office Manager</name></position>
<position><id></id><name>No id</name></position>
</workzag-jobs>`;

  it('finds boards on either Personio host and remembers which', () => {
    expect(seedsFromText('https://northwind.jobs.personio.de/job/101?language=en')).toEqual([{ ats: 'personio', slug: 'northwind', host: 'northwind.jobs.personio.de' }]);
    expect(seedsFromText('https://acme.jobs.personio.com/')).toEqual([{ ats: 'personio', slug: 'acme', host: 'acme.jobs.personio.com' }]);
    expect(seedsFromText('https://www.personio.com/ https://developer.personio.de/')).toEqual([]);
  });

  it('reads the feed: full description from its sections, office, date, own link', () => {
    const read = parsePersonio(xml, 'northwind.jobs.personio.de');
    expect(read.postings.map((p) => [p.sourceJobId, p.title, p.locations, p.url, p.postedAt])).toEqual([
      ['101', 'QA Engineer (m/f/d)', ['Austin'], 'https://northwind.jobs.personio.de/job/101', '2026-12-17T09:30:00.000Z'],
      ['102', 'Office Manager', ['Berlin'], 'https://northwind.jobs.personio.de/job/102', null],
    ]);
    expect(read.postings[0]!.description).toContain('Your tasks');
    expect(read.postings[0]!.description).toContain('- Playwright');
    expect(read.postings[0]!.description).toContain('3+ years of testing & automation');
    expect(read.postings[1]!.description).toBe('');
  });

  it('a name Personio does not know (its HTML page, not a feed) is gone', async () => {
    const fetchImpl = (async () => new Response('<html><body>Not found</body></html>', { status: 200 })) as typeof fetch;
    const http = new PoliteHttp({ userAgent: 'test', minIntervalMs: 0, retries: 0, fetchImpl, sleep: async () => {} });
    await expect(READERS.personio({ ats: 'personio', slug: 'nobody', host: 'nobody.jobs.personio.de' }, { http, now: new Date() })).rejects.toMatchObject({ status: 404 });
    const ok = (async () => new Response(xml, { status: 200 })) as typeof fetch;
    const http2 = new PoliteHttp({ userAgent: 'test', minIntervalMs: 0, retries: 0, fetchImpl: ok, sleep: async () => {} });
    expect((await READERS.personio({ ats: 'personio', slug: 'northwind', host: 'northwind.jobs.personio.de' }, { http: http2, now: new Date() })).postings).toHaveLength(2);
  });

  it('probes the feed on the board\'s own host, has a lane per host, trusts only that host', () => {
    const de: Seed = { ats: 'personio', slug: 'acme', host: 'acme.jobs.personio.de' };
    const com: Seed = { ats: 'personio', slug: 'acme', host: 'acme.jobs.personio.com' };
    expect(probeUrl(de)).toBe('https://acme.jobs.personio.de/xml');
    expect(probeUrl(com)).toBe('https://acme.jobs.personio.com/xml');
    expect(hostOf(de)).toBe('jobs.personio.de');
    expect(hostOf(com)).toBe('jobs.personio.com');
    expect(trustedUrl(de, post({ url: 'https://acme.jobs.personio.de/job/5' }))).toBe('https://acme.jobs.personio.de/job/5');
    expect(trustedUrl(de, post({ url: 'https://acme.jobs.personio.com/job/5' }))).toBeNull();
    expect(trustedUrl(de, post({ url: 'https://evil.jobs.personio.de/job/5' }))).toBeNull();
  });
});

describe('trusted postings only', () => {
  const lever: Seed = { ats: 'lever', slug: 'acme' };
  it('keeps links on the company’s own board and drops links anywhere else', () => {
    expect(trustedUrl(lever, post({ url: 'https://jobs.lever.co/acme/abc' }))).toBe('https://jobs.lever.co/acme/abc');
    expect(trustedUrl(lever, post({ url: 'https://jobs.lever.co/other-co/abc' }))).toBeNull();
    expect(trustedUrl(lever, post({ url: 'http://jobs.lever.co/acme/abc' }))).toBeNull();
    expect(trustedUrl(lever, post({ url: 'https://apply-now.example.net/acme' }))).toBeNull();
    expect(trustedUrl({ ats: 'ashby', slug: 'acme' }, post({ url: 'https://jobs.ashbyhq.com/acme/123' }))).not.toBeNull();
    expect(trustedUrl({ ats: 'workable', slug: 'acme' }, post({ url: 'https://apply.workable.com/acme/j/AB1/' }))).not.toBeNull();
    expect(trustedUrl({ ats: 'recruitee', slug: 'acme' }, post({ url: 'https://evil.recruitee.com/o/x' }))).toBeNull();
    expect(trustedUrl({ ats: 'workday', slug: 'acme/Ext', host: 'acme.wd5.myworkdayjobs.com' }, post({ url: 'https://acme.wd5.myworkdayjobs.com/Ext/job/x' }))).not.toBeNull();
  });

  it('greenhouse: its own pages or the company page embedding that job; anything else goes to the Greenhouse posting', () => {
    const gh: Seed = { ats: 'greenhouse', slug: 'acme' };
    expect(trustedUrl(gh, post({ sourceJobId: '55', url: 'https://job-boards.greenhouse.io/acme/jobs/55' }))).toBe('https://job-boards.greenhouse.io/acme/jobs/55');
    expect(trustedUrl(gh, post({ sourceJobId: '55', url: 'https://acme.example/careers?gh_jid=55' }))).toBe('https://acme.example/careers?gh_jid=55');
    expect(trustedUrl(gh, post({ sourceJobId: '55', url: 'https://acme.example/careers/data-analyst' }))).toBe('https://job-boards.greenhouse.io/acme/jobs/55');
    expect(trustedUrl(gh, post({ sourceJobId: '55', url: 'javascript:alert(1)' }))).toBe('https://job-boards.greenhouse.io/acme/jobs/55');
  });

  it('drops template, test and scam postings but keeps real ones', () => {
    const ok = { url: 'https://jobs.lever.co/acme/1' };
    for (const title of ['Default Job Template', 'Test Posting', 'DO NOT APPLY - internal', 'Sample Job', 'Lorem ipsum', 'test']) expect(untrustedReason(lever, post({ ...ok, title }))).toBe('filler');
    expect(untrustedReason(lever, post({ ...ok, description: 'Text our HR on WhatsApp to set up your interview.' }))).toBe('scam');
    expect(untrustedReason(lever, post({ ...ok, description: 'You will purchase equipment with a check we send and be reimbursed.' }))).toBe('scam');
    for (const title of ['Test Engineer', 'QA Test Automation Lead', 'Software Engineer, Templates', 'Demo Engineer']) expect(untrustedReason(lever, post({ ...ok, title }))).toBeNull();
    expect(untrustedReason(lever, post({ ...ok, description: 'We build Signal integrations and a Telegram bot.' }))).toBeNull();
  });

  it('the index skips untrusted postings and counts them', () => {
    const r = indexPostings(lever, { postings: [post({ url: 'https://jobs.lever.co/acme/1' }), post({ sourceJobId: '2', title: 'Default Job Template', url: 'https://jobs.lever.co/acme/2' }), post({ sourceJobId: '3', url: 'https://elsewhere.example/3' })] }, null, '2026-12-01');
    expect(r.jobs.map((j) => j.url)).toEqual(['https://jobs.lever.co/acme/1']);
    expect(r.filtered).toBe(2);
  });
});

describe('one listing per job across boards', () => {
  const job = (over: Partial<IndexedJob>) => ({ id: 'a', board: 'greenhouse:acme', company: 'Acme, Inc.', title: 'Sr. Data Analyst', locations: ['Austin, TX'], description: 'short', firstSeen: '2026-12-01', ...over }) as IndexedJob;
  it('merges the same job from two boards, keeps the fullest copy and order', () => {
    const out = dedupeJobs([
      job({ id: 'gh' }),
      job({ id: 'other', title: 'Product Manager' }),
      job({ id: 'lv', board: 'lever:acme', company: 'ACME', title: 'Senior Data Analyst', locations: ['Austin , TX'], description: 'a much longer description' }),
      job({ id: 'nyc', locations: ['New York, NY'] }),
    ]);
    expect(out.map((j) => j.id)).toEqual(['other', 'lv', 'nyc']);
  });
});
