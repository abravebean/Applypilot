import { readFileSync } from 'node:fs';
import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { describe, expect, it } from 'vitest';
import { crawl, indexPostings, probeUrl } from '../src/crawl.ts';
import { dedupeJobs, MANY_TITLES } from '../src/dedupe.ts';
import { seedsFromText } from '../src/seeds.ts';
import { hostOf, PAGES_A_VISIT, parseBambooDetail, parseBambooHr, parseBreezy, parseGem, parseJazzHr, parseJobPage, parsePersonio, parseRecruitee, parseTeamtailor, READERS } from '../src/sources/index.ts';
import { statesIn } from '../src/classify.ts';
import { trustedUrl, untrustedReason } from '../src/trust.ts';
import { zipState } from '../src/zip-state.ts';
import type { Robots } from '../src/robots.ts';
import { isLive } from '../src/store.ts';
import type { BoardState, IndexedJob, Posting, Seed } from '../src/types.ts';

const PAGES = PAGES_A_VISIT.bamboohr;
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

describe("an employer's name on systems whose job list names nobody", () => {
  const read = async (ats: 'ashby' | 'lever', knownCompany?: string, allowed = true, page = "<title>Oakline&#39;s Jobs</title>") => {
    const asked: string[] = [];
    const fetchImpl = (async (input: string | URL) => {
      const url = String(input);
      asked.push(url);
      if (url.includes('api.ashbyhq.com')) return Response.json({ jobs: [{ id: '1', title: 'Data Analyst', jobUrl: 'https://jobs.ashbyhq.com/oaklines/1', location: 'Austin, TX', descriptionPlain: 'Analyze data.' }] });
      if (url.includes('api.lever.co')) return Response.json([{ id: '1', text: 'Data Analyst', hostedUrl: 'https://jobs.lever.co/oaklines/1', categories: { location: 'Austin, TX' } }]);
      return new Response(page, { status: page ? 200 : 500 });
    }) as typeof fetch;
    const http = new PoliteHttp({ fetchImpl, userAgent: 't', minIntervalMs: 0, retries: 0 });
    const { company, postings } = await READERS[ats]({ ats, slug: 'oaklines' }, { http, now: new Date(), knownCompany, allowed: async () => allowed });
    expect(postings).toHaveLength(1);
    return { company, asked: asked.length };
  };

  it("takes it from the title of the job page, once", async () => {
    expect(await read('ashby')).toEqual({ company: "Oakline's", asked: 2 });
    expect(await read('lever', undefined, true, '<title>Oakline &amp; Sons</title>')).toEqual({ company: 'Oakline & Sons', asked: 2 });
    expect(await read('ashby', 'Oaklines')).toEqual({ company: undefined, asked: 1 });
  });

  it('goes without when the page is closed to it or says nothing', async () => {
    expect(await read('ashby', undefined, false)).toEqual({ company: undefined, asked: 1 });
    expect((await read('lever', undefined, true, '')).company).toBeUndefined();
    expect((await read('lever', undefined, true, '<p>Hello</p>')).company).toBeUndefined();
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
    // The list has no description or posting date: each job's own page has them (below).
    expect(read.postings.every((p) => p.description === '' && p.postedAt === null)).toBe(true);
  });

  // Shape recorded from the live careers sites on 2026-12-23 (form fields left out).
  const detail = (over: Record<string, unknown> = {}) => ({ result: { jobOpening: { jobOpeningName: 'Construction Helper', employmentStatusLabel: 'Full Time', description: '<p><span style="font-weight: bold">JOB DESCRIPTION</span></p>\n<p><br>2+ years of experience with SQL.</p>', compensation: '$20 hourly', datePosted: '2026-12-04', ...over }, formFields: {} } });

  it('reads a job’s own page: text, the pay and type the company filled in, and the day it was posted', () => {
    const d = parseBambooDetail(detail())!;
    expect(d.postedAt).toBe('2026-12-04');
    expect(d.description).toMatch(/^Compensation: \$20 hourly\nJob type: Full Time\nJOB DESCRIPTION/);
    expect(parseBambooDetail(detail({ compensation: null, employmentStatusLabel: ' ' }))!.description).toMatch(/^JOB DESCRIPTION/);
    expect(parseBambooDetail(detail({ description: '<p> </p>' }))!.description).toBe('');
    // A 2013 posting is very old, not one with no date.
    expect(parseBambooDetail(detail({ datePosted: '2013-07-12' }))!.postedAt).toBe('2015-01-01');
    expect(parseBambooDetail(detail({ datePosted: null }))!.postedAt).toBeNull();
    expect(parseBambooDetail({})).toBeNull();
  });

  describe('job pages across nights', () => {
    const seed: Seed = { ats: 'bamboohr', slug: 'northwind', name: 'Northwind' };
    const listed = (n: number, state = 'Texas') => ({ id: String(n), jobOpeningName: `Helper ${n}`, location: { city: 'Austin', state }, atsLocation: null, isRemote: null, locationType: '0' });
    const night = async (list: unknown[], prev: BoardState | null, day: string, answer: (id: string) => Response | null = () => null, allow = true, oneVisit = false) => {
      const asked: string[] = [];
      const fetchImpl = (async (url: string) => {
        const id = /careers\/(\d+)\/detail$/.exec(String(url))?.[1];
        if (!id) return Response.json({ result: list });
        asked.push(id);
        return answer(id) ?? Response.json(detail());
      }) as unknown as typeof fetch;
      const http = new PoliteHttp({ userAgent: 'test', minIntervalMs: 0, groups: [], retries: 0, fetchImpl, sleep: async () => {} });
      const states = new Map<string, BoardState>(prev ? [[prev.key, prev]] : []);
      const store = { readBoard: async (k: string) => states.get(k) ?? null, writeBoard: async (s: BoardState) => void states.set(s.key, s) };
      const robots = { check: async (url: string) => (allow || !url.endsWith('/detail') ? 'allowed' : 'disallowed') } as unknown as Robots;
      // `oneVisit`: the time is up right after the first visit.
      let looks = 0;
      const report = await crawl({ seeds: [seed], store, http, robots, now: new Date(`${day}T12:00:00Z`), budgetMs: 60_000, ...(oneVisit ? { clock: () => (looks++ < 2 ? 0 : 120_000) } : {}) });
      return { asked, report, state: states.get('bamboohr:northwind')!, pages: report.bySource.bamboohr };
    };

    it('reads the newest few, once each, and keeps what they said on later nights', async () => {
      const list = Array.from({ length: PAGES + 3 }, (_, i) => listed(i + 1));
      const first = await night(list, null, '2026-12-20', () => null, true, true);
      expect(first.asked).toEqual(Array.from({ length: PAGES }, (_, i) => String(PAGES + 3 - i)));
      expect(first.pages).toMatchObject({ read: 1, notReached: 0, pagesRead: PAGES, pagesWaiting: 3 });
      expect(first.report.boardsNotReached).toBe(0);
      const second = await night(list, first.state, '2026-12-21');
      expect(second.asked).toEqual(['3', '2', '1']);
      expect(second.pages).toMatchObject({ pagesRead: 3, pagesWaiting: 0 });
      const third = await night(list, second.state, '2026-12-22');
      expect(third.asked).toEqual([]);
      expect(third.state.jobs).toHaveLength(list.length);
      for (const j of third.state.jobs) expect(j).toMatchObject({ pay: { min: 20, max: 20, period: 'hour' }, yearsMin: 2, postedAt: '2026-12-04', firstSeen: '2026-12-20', lastSeen: '2026-12-22' });
      expect(third.state.jobs[0]!.skills).toContain('sql');
    });
    it('goes on to the other job pages when there is time left, and picks up later the same day', async () => {
      const list = Array.from({ length: 2 * PAGES + 3 }, (_, i) => listed(i + 1));
      const all = await night(list, null, '2026-12-20');
      expect(all.asked).toEqual(list.map((j) => j.id).reverse());
      expect(all.pages).toMatchObject({ read: 1, pagesRead: list.length, pagesWaiting: 0 });
      expect(all.state.jobs.every((j) => j.pageRead === '2026-12-20' && j.description)).toBe(true);
      // Everything is read: a second crawl that day leaves the board alone.
      expect((await night(list, all.state, '2026-12-20')).report.boardsPlanned).toBe(0);
      const part = await night(list, null, '2026-12-20', () => null, true, true);
      const rest = await night(list, part.state, '2026-12-20');
      expect(rest.asked).toHaveLength(PAGES + 3);
      expect(rest.pages).toMatchObject({ pagesRead: PAGES + 3, pagesWaiting: 0 });
      // Asked to slow down half way: what was read stays, and it stops there.
      let n = 0;
      const slow = await night(list, null, '2026-12-20', () => (++n > PAGES + 2 ? new Response('', { status: 429 }) : null));
      expect(slow.asked).toHaveLength(PAGES + 3);
      expect(slow.state.jobs.filter((j) => j.description)).toHaveLength(PAGES + 2);
    });
    it('reads a page once more for the level it says, which was not kept before December 27, 2026', async () => {
      const list = ['Payroll Administrator', 'Office Coordinator', 'Senior Buyer'].map((jobOpeningName, i) => ({ ...listed(i + 1), jobOpeningName }));
      const first = await night(list, null, '2026-12-20', (id) => (id === '1' ? Response.json(detail({ minimumExperience: 'Mid-level' })) : null));
      expect(first.state.jobs.some((j) => j.starter)).toBe(false);
      expect((await night(list, first.state, '2026-12-26')).asked).toEqual([]);
      const said = (id: string) => Response.json(id === '2' ? detail({ minimumExperience: 'Entry-level' }) : { result: {} });
      const again = await night([...list, listed(4)], first.state, '2026-12-27', said);
      // The new job first; the senior one says its level itself.
      expect(again.asked).toEqual(['4', '2', '1']);
      const saved = Object.fromEntries(again.state.jobs.map((j) => [j.title, [j.starter, j.pageRead]]));
      expect(saved).toEqual({ 'Payroll Administrator': [undefined, '2026-12-20'], 'Office Coordinator': [true, '2026-12-27'], 'Senior Buyer': [undefined, '2026-12-20'], 'Helper 4': [undefined, '2026-12-27'] });
      // A page that says nothing now takes nothing away.
      expect(again.state.jobs.find((j) => j.title === 'Payroll Administrator')!.description).toContain('JOB DESCRIPTION');
      const next = await night(list, again.state, '2026-12-28');
      expect(next.asked).toEqual(['1']);
      expect(next.state.jobs.find((j) => j.title === 'Office Coordinator')!.starter).toBe(true);
    });
    it('asks again when a job number gets a new title, and not at all for jobs abroad', async () => {
      const first = await night([listed(1), listed(2, 'Ontario, Canada')], null, '2026-12-20');
      expect(first.asked).toEqual(['1']);
      expect((await night([{ ...listed(1), jobOpeningName: 'Foreman' }], first.state, '2026-12-21')).asked).toEqual(['1']);
    });
    it('goes past a closed job, stops when asked to slow down, and keeps the list either way', async () => {
      const list = [listed(1), listed(2), listed(3)];
      const closed = await night(list, null, '2026-12-20', (id) => (id === '3' ? new Response('', { status: 404 }) : null));
      expect(closed.asked).toEqual(['3', '2', '1']);
      expect(closed.state.jobs.map((j) => j.description !== '')).toEqual([true, true, false]);
      const slow = await night(list, null, '2026-12-20', () => new Response('', { status: 429 }));
      expect(slow.asked).toEqual(['3']);
      expect(slow.state.jobs).toHaveLength(3);
      expect(slow.state.lastRead).toBe('2026-12-20');
    });
    it('hides an unread job numbered before an old one, until its own page says otherwise', async () => {
      const list = Array.from({ length: PAGES + 2 }, (_, i) => listed(i + 1));
      const live = (s: BoardState, day: string) => s.jobs.filter((j) => isLive(j, day)).length;
      const old = () => Response.json(detail({ datePosted: '2025-01-05' }));
      const first = await night(list, null, '2026-12-20', old, true, true);
      expect(live(first.state, '2026-12-20')).toBe(0);
      expect(first.state.jobs.filter((j) => j.olderThan === '2025-01-05')).toHaveLength(2);
      const second = await night(list, first.state, '2026-12-21'); // the two left turn out to be new
      expect(second.asked).toEqual(['2', '1']);
      expect(live(second.state, '2026-12-21')).toBe(2);
      expect(second.state.jobs.some((j) => j.olderThan)).toBe(false);
      const fresh = await night(list, null, '2026-12-20');
      expect(live(fresh.state, '2026-12-20')).toBe(list.length);
    });
    it('leaves job pages alone when robots.txt says so', async () => {
      const r = await night([listed(1)], null, '2026-12-20', () => null, false);
      expect(r.asked).toEqual([]);
      expect(r.state.jobs).toHaveLength(1);
    });
    it('a scam or an old posting stays hidden on later nights, when only the list is read', async () => {
      const list = [listed(1), listed(2)];
      const say = (id: string) => Response.json(id === '1' ? detail({ description: '<p>Text our HR on WhatsApp to set up your interview.</p>' }) : detail({ datePosted: '2024-03-06' }));
      const first = await night(list, null, '2026-12-20', say);
      const second = await night(list, first.state, '2026-12-21', say);
      expect(second.asked).toEqual([]);
      expect(second.state.jobs.map((j) => isLive(j, '2026-12-21'))).toEqual([false, false]);
    });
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
    for (const title of ['Default Job Template', 'Test Posting', 'DO NOT APPLY - internal', 'Sample Job', 'Lorem ipsum', 'test', 'General template', 'Service Coordinator Template']) expect(untrustedReason(lever, post({ ...ok, title }))).toBe('filler');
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

  const text = 'Help families choose a plan from home. '.repeat(10);
  const many = (over: (i: number) => Partial<IndexedJob>, n = MANY_TITLES + 5) =>
    Array.from({ length: n }, (_, i) => job({ id: `m${i}`, title: `Remote Role ${'abcdefghijklmnopqrst'[i]}x`, workplace: 'remote', locations: [`City ${i}, Texas`, 'Remote (US)'], states: ['TX'], description: text, firstSeen: i === 3 ? '2026-12-01' : '2026-12-10', ...over(i) }));

  it('lists one remote job posted under many made-up titles and cities once, as a remote job', () => {
    const out = dedupeJobs([job({ id: 'real' }), ...many(() => ({}))]);
    expect(out.map((j) => j.id)).toEqual(['real', 'm3']);
    expect(out[1]).toMatchObject({ locations: ['Remote (US)'], states: [] });
  });
  it.each([
    ['one title for each state (a license)', () => ({ title: 'Licensed Therapist' })],
    ['its own text for each job', (i: number) => ({ description: `${text} Team ${i}.` })],
    ['on-site jobs', () => ({ workplace: 'onsite' as const })],
    ['no text to compare', () => ({ description: '' })],
  ])('keeps %s', (_, over) => expect(dedupeJobs(many(over))).toHaveLength(MANY_TITLES + 5));
  it('keeps a few titles that share a text', () => expect(dedupeJobs(many(() => ({}), MANY_TITLES - 1))).toHaveLength(MANY_TITLES - 1));
});

/** Recorded from the live providers on 2026-12-21 (descriptions shortened); see tests/fixtures. */
const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

describe('gem', () => {
  const read = parseGem(JSON.parse(fixture('gem-posts.json')), 'arc');
  it('finds boards on jobs.gem.com, not Gem\'s own API or site', () => {
    expect(seedsFromText('https://jobs.gem.com/arc/am9icG9zdDo', 'Arc')).toEqual([{ ats: 'gem', slug: 'arc', name: 'Arc' }]);
    expect(seedsFromText('https://api.gem.com/job_board/v0/arc/job_posts/ https://www.gem.com/')).toEqual([]);
  });
  it('reads the posts of the recorded board: place, remote, hybrid, date, full text and link', () => {
    expect(read.postings).toHaveLength(3);
    expect(read.postings[0]).toMatchObject({
      title: 'Senior Software Engineer',
      locations: ['United States - Remote', 'Canada - Remote'],
      remote: true,
      url: expect.stringMatching(/^https:\/\/jobs\.gem\.com\/arc\//),
    });
    expect(read.postings[0]!.description).toContain('About the Role');
    expect(read.postings[0]!.postedAt).toMatch(/^2026-/);
    // Gem names a city and country with no state; the hybrid arrangement is kept in the place so the site can show it.
    expect(read.postings[2]!.locations).toEqual(['San Francisco, United States (hybrid)']);
    expect(read.postings[2]!.remote).toBeUndefined();
  });
  it('ignores a malformed answer', () => {
    expect(parseGem(null as never, 'x').postings).toEqual([]);
    expect(parseGem([{ id: '', title: 'x' }] as never, 'x').postings).toEqual([]);
  });
  it('probes its own list, reads from one API host and trusts only links on the board\'s own Gem page', () => {
    const seed: Seed = { ats: 'gem', slug: 'arc' };
    expect(probeUrl(seed)).toBe('https://api.gem.com/job_board/v0/arc/job_posts/');
    expect(hostOf(seed)).toBe('api.gem.com');
    expect(trustedUrl(seed, post({ url: 'https://jobs.gem.com/arc/abc' }))).toBe('https://jobs.gem.com/arc/abc');
    expect(trustedUrl(seed, post({ url: 'https://jobs.gem.com/other/abc' }))).toBeNull();
    expect(trustedUrl(seed, post({ url: 'https://evil.example/arc/abc' }))).toBeNull();
  });
});

describe('teamtailor', () => {
  const read = parseTeamtailor(fixture('teamtailor-feed.xml'), 'acme');
  const byTitle = (t: string) => read.postings.find((p) => p.title.startsWith(t))!;
  it('finds company boards in links, not Teamtailor\'s own sites', () => {
    expect(seedsFromText('apply at https://northwind.teamtailor.com/jobs/1-qa', 'Northwind')).toEqual([{ ats: 'teamtailor', slug: 'northwind', name: 'Northwind' }]);
    expect(seedsFromText('https://www.teamtailor.com/ https://support.teamtailor.com/ https://app.teamtailor.com/')).toEqual([]);
  });
  it('reads each job of the recorded feeds with its date and text', () => {
    expect(read.postings).toHaveLength(4);
    const p = byTitle('Dental Hygienists');
    expect(p.sourceJobId).toBe('b015e9d3-ab2a-4968-be32-5922d8ff1e07');
    expect(p.postedAt).toBe('2026-12-21T16:59:00.000Z');
    expect(p.description.length).toBeGreaterThan(50);
    expect(p.description).not.toContain('<');
  });
  it('gets the US state from the ZIP code, which is all the feed gives', () => {
    expect(byTitle('Dental Hygienists').locations).toEqual(['Glendale, Wisconsin, United States', 'Greendale, Wisconsin, United States', 'Fox Point, Wisconsin, United States']);
    expect(byTitle('Dental Hygienists').locations.flatMap(statesIn)).toEqual(['WI', 'WI', 'WI']);
  });
  it('takes a state from the address only as letters after a comma, never from a street name', () => {
    const feed = (address: string, zip: string) => `<rss xmlns:tt="x"><channel><item><title>Cook</title><guid>1</guid><link>https://a.teamtailor.com/jobs/1-cook</link><tt:locations><tt:location><tt:address>${address}</tt:address><tt:zip>${zip}</tt:zip><tt:city>Austin</tt:city><tt:country>United States</tt:country></tt:location></tt:locations></item></channel></rss>`;
    expect(parseTeamtailor(feed('500 Main St, Austin, TX 78701', ''), 'a').postings[0]!.locations).toEqual(['Austin, Texas, United States']);
    expect(parseTeamtailor(feed('7155 N Port Washington Rd', ''), 'a').postings[0]!.locations).toEqual(['Austin, United States']);
  });
  it('leaves non-US places as they are and marks hybrid and remote', () => {
    const hybrid = byTitle('Solutions Marketing Director');
    expect(hybrid.locations[0]).toBe('Solna, Sweden (hybrid)');
    expect(hybrid.remote).toBeUndefined();
    const remote = byTitle('Sales Development Associate');
    expect(remote).toMatchObject({ remote: true, locations: ['Germany, Germany', 'Remote (Germany)'] });
  });
  it('links to the company\'s Teamtailor host even when the feed names its own domain', () => {
    expect(byTitle('Dental Hygienists').url).toMatch(/^https:\/\/acme\.teamtailor\.com\/jobs\/8929020-dental/);
    expect(byTitle('Auxiliaire').url).toBe('https://acme.teamtailor.com/jobs/8861560-auxiliaire-de-creche-aepe-h-f-lormont');
  });
  it('probes its own feed and trusts only links on the company\'s own Teamtailor host', () => {
    const seed: Seed = { ats: 'teamtailor', slug: 'acme' };
    expect(probeUrl(seed)).toBe('https://acme.teamtailor.com/jobs.rss');
    expect(hostOf(seed)).toBe('teamtailor.com');
    expect(trustedUrl(seed, post({ url: 'https://acme.teamtailor.com/jobs/1-x' }))).toBe('https://acme.teamtailor.com/jobs/1-x');
    expect(trustedUrl(seed, post({ url: 'https://evil.teamtailor.com/jobs/1-x' }))).toBeNull();
    expect(trustedUrl(seed, post({ url: 'https://acme.teamtailor.com.evil.com/jobs/1' }))).toBeNull();
  });
  it('treats a page that is not a feed as a board that does not exist', async () => {
    const http = new PoliteHttp({ userAgent: 't', minIntervalMs: 0, fetchImpl: async () => new Response('<html>404</html>', { status: 200 }) });
    await expect(READERS.teamtailor({ ats: 'teamtailor', slug: 'nope' }, { http, now: new Date() })).rejects.toMatchObject({ status: 404 });
  });
});

describe('zipState', () => {
  it.each([['53217', 'WI'], ['80513-9189', 'CO'], ['10271', 'NY'], ['75001', 'TX'], ['94105', 'CA'], ['02108', 'MA'], ['20001', 'DC'], ['22201', 'VA'], ['99501', 'AK'], ['05501', 'MA'], ['73301', 'TX']])('%s is in %s', (zip, st) => {
    expect(zipState(zip)).toBe(st);
  });
  it.each([['169 79'], ['TW1 2EX'], [''], ['00501'], ['2100']])('%j is not a US ZIP the table covers', (zip) => {
    expect(zipState(zip)).toBeNull();
  });
});

describe('jazzhr', () => {
  const read = parseJazzHr(fixture('jazzhr-board-spruce.html'));
  it('finds company boards in links, not JazzHR\'s own sites', () => {
    expect(seedsFromText('https://northwind.applytojob.com/apply/AbC123/Analyst', 'Northwind')).toEqual([{ ats: 'jazzhr', slug: 'northwind', name: 'Northwind' }]);
    expect(seedsFromText('https://www.applytojob.com/ https://app.applytojob.com/')).toEqual([]);
  });
  it('reads the company and every opening of the recorded careers page', () => {
    expect(read.company).toBe('Spruce Power');
    expect(read.postings).toHaveLength(4);
    expect(read.postings[0]).toMatchObject({ locations: ['Houston, TX'], description: '', postedAt: null, url: expect.stringMatching(/^https:\/\/spruce\.applytojob\.com\/apply\/[A-Za-z0-9]+\//) });
    expect(read.postings[0]!.sourceJobId).toBe(/\/apply\/([A-Za-z0-9]+)\//.exec(read.postings[0]!.url)![1]);
  });
  it('writes out a place given as only the state\'s letters, so the state is found', () => {
    expect(read.postings[3]!.locations).toEqual(['New Jersey']);
    expect(statesIn('New Jersey')).toEqual(['NJ']);
  });
  it('marks a remote place', () => {
    const html = '<li class="list-group-item"><h3 class=\'list-group-item-heading\'><a href="https://a.applytojob.com/apply/Zz9/Dev">Dev</a></h3><ul class=\'list-inline\'><li><i class=\'fa fa-map-marker\'></i>Remote</li></ul></li>';
    expect(parseJazzHr(html).postings[0]).toMatchObject({ locations: ['Remote'], remote: true });
  });
  it('probes its own careers page and trusts only links on the company\'s own JazzHR host', () => {
    const seed: Seed = { ats: 'jazzhr', slug: 'spruce' };
    expect(probeUrl(seed)).toBe('https://spruce.applytojob.com/apply');
    expect(hostOf(seed)).toBe('applytojob.com');
    expect(trustedUrl(seed, post({ url: 'https://spruce.applytojob.com/apply/Zz9/Dev' }))).toBe('https://spruce.applytojob.com/apply/Zz9/Dev');
    expect(trustedUrl(seed, post({ url: 'https://other.applytojob.com/apply/Zz9/Dev' }))).toBeNull();
  });
  it('treats the inactive-page answer as a board that does not exist', async () => {
    const http = new PoliteHttp({ userAgent: 't', minIntervalMs: 0, fetchImpl: async () => new Response('<html><title>JazzHR - Inactive Career Page</title></html>', { status: 200 }) });
    await expect(READERS.jazzhr({ ats: 'jazzhr', slug: 'gone' }, { http, now: new Date() })).rejects.toMatchObject({ status: 404 });
  });
});

describe('a job’s own page on JazzHR and Breezy HR', () => {
  // Shapes recorded from live pages on 2026-12-23, shortened.
  const ld = (over: Record<string, unknown> = {}) =>
    `<html><script type="application/ld+json">{"@type":"Organization","name":"Northwind"}</script><script type="application/ld+json">${JSON.stringify({ '@context': 'http://schema.org/', '@type': 'JobPosting', title: 'Nurse', description: '<p>Care for patients.</p><ul><li>3+ years of experience with Epic</li></ul>', datePosted: '2026-12-01', employmentType: 'PART_TIME', ...over })}</script></html>`;

  it('reads the data the page holds for machines: text, day, job type and stated pay', () => {
    expect(parseJobPage(ld())).toEqual({ postedAt: '2026-12-01', description: expect.stringMatching(/^Job type: part-time\nCare for patients\./) });
    const pay = (baseSalary: unknown) => parseJobPage(ld({ baseSalary })).description!.split('\n')[0];
    expect(pay({ currency: 'USD', value: { minValue: 52000, maxValue: 68000, unitText: 'YEAR' } })).toBe('Compensation: $52,000 - $68,000 per year');
    expect(pay({ currency: 'USD', value: { value: '21.5', unitText: 'HOUR' } })).toBe('Compensation: $21.5 per hour');
    for (const none of [{ currency: 'EUR', value: { minValue: 5, maxValue: 6 } }, { currency: 'USD', value: { minValue: 0, maxValue: 0 } }, {}]) expect(pay(none)).toBe('Job type: part-time');
  });
  it('falls back to the text visitors see, up to its own closing tag, and dates nothing by guess', () => {
    const html = `<div class='row'><div class='col col-xs-7 description' id="job-description"><p>Prepare taxes.</p><div>For <div>small</div> firms.</div></div><div id="job-application-form">First name</div></div>`;
    expect(parseJobPage(html)).toEqual({ description: expect.stringMatching(/^Prepare taxes\.[\s\S]*firms\.$/) });
    expect(parseJobPage(`<script type="application/ld+json">{ broken</script><div class="description"><p>Drive.</p></div>`).description).toBe('Drive.');
    expect(parseJobPage('<html>Closed</html>')).toEqual({ description: '' });
  });

  const night = async (seed: Seed, board: Response, prev: BoardState | null, day: string, page: (url: string) => Response = () => new Response(ld())) => {
    const asked: string[] = [];
    const fetchImpl = (async (url: string) => {
      if (/\/(json|apply)$/.test(String(url))) return board;
      asked.push(String(url));
      return page(String(url));
    }) as unknown as typeof fetch;
    const http = new PoliteHttp({ userAgent: 'test', minIntervalMs: 0, groups: [], retries: 0, fetchImpl, sleep: async () => {} });
    const states = new Map<string, BoardState>(prev ? [[prev.key, prev]] : []);
    const store = { readBoard: async (k: string) => states.get(k) ?? null, writeBoard: async (s: BoardState) => void states.set(s.key, s) };
    await crawl({ seeds: [seed], store, http, robots: { check: async () => 'allowed' } as unknown as Robots, now: new Date(`${day}T12:00:00Z`), budgetMs: 60_000 });
    return { asked, state: [...states.values()][0]! };
  };

  it('Breezy: newest first, skips listings too old to show, and reads each once', async () => {
    const seed: Seed = { ats: 'breezy', slug: 'northwind' };
    const one = (id: string, day: string) => ({ id, name: `Nurse ${id}`, url: `https://northwind.breezy.hr/p/${id}`, published_date: `${day}T10:00:00.000Z`, location: { city: 'Tulsa', country: { name: 'United States' }, state: { name: 'Oklahoma' } } });
    const list = () => Response.json([one('a', '2026-12-01'), one('b', '2026-12-15'), one('old', '2026-06-01')]);
    const first = await night(seed, list(), null, '2026-12-20');
    expect(first.asked).toEqual(['https://northwind.breezy.hr/p/b', 'https://northwind.breezy.hr/p/a']);
    // Published on the list's day; the page's day is when it was first drafted.
    expect(first.state.jobs.map((j) => j.postedAt?.slice(0, 10))).toEqual(['2026-12-01', '2026-12-15', '2026-06-01']);
    const second = await night(seed, list(), first.state, '2026-12-21');
    expect(second.asked).toEqual([]);
    expect(second.state.jobs.map((j) => [j.title, j.yearsMin, j.description !== ''])).toEqual([['Nurse a', 3, true], ['Nurse b', 3, true], ['Nurse old', null, false]]);
  });
  it('JazzHR: takes the posting day from the page, and does not ask again for a page with no text', async () => {
    const seed: Seed = { ats: 'jazzhr', slug: 'spruce' };
    const list = () => new Response(fixture('jazzhr-board-spruce.html'));
    const first = await night(seed, list(), null, '2026-12-20');
    expect(first.asked.length).toBeGreaterThan(0);
    expect(first.asked.every((u) => u.startsWith('https://spruce.applytojob.com/apply/'))).toBe(true);
    expect(first.state.jobs[0]!.postedAt).toBe('2026-12-01');
    const empty = await night(seed, list(), null, '2026-12-20', () => new Response('<html></html>'));
    expect((await night(seed, list(), empty.state, '2026-12-21')).asked).toEqual([]);
  });
});
