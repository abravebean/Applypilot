import { describe, expect, it } from 'vitest';
import { PoliteHttp } from '../src/discovery/http.ts';
import { parseRobots, isAllowed } from '../src/discovery/robots.ts';
import { parseWorkdayUrl, readWorkday, workdayPostedOn, WORKDAY_MAX_DETAILS } from '../src/discovery/sources/workday.ts';
import type { Employer } from '../src/config/schema.ts';

const NOW = new Date('2026-12-09T12:00:00Z');
const site = { host: 'mercyhealth.wd5.myworkdayjobs.com', tenant: 'mercyhealth', site: 'Careers' };
const employer: Employer = { name: 'Mercy Health (fictional)', ats: 'workday', workday: site };
const API = 'https://mercyhealth.wd5.myworkdayjobs.com/wday/cxs/mercyhealth/Careers';

type Posting = { title: string; externalPath: string; locationsText?: string; postedOn?: string };
const posting = (n: number, title = 'Registered Nurse - ICU'): Posting => ({ title, externalPath: `/job/Denver-CO/RN_R${n}`, locationsText: 'Denver, CO', postedOn: 'Posted 2 Days Ago' });
const detail = (p: Posting) => ({
  jobPostingInfo: {
    title: p.title,
    jobDescription: '<p>Active Colorado <b>RN license</b>. BLS.</p>',
    location: 'Denver, CO',
    additionalLocations: ['Aurora, CO'],
    startDate: '2026-12-07',
    externalUrl: `https://mercyhealth.wd5.myworkdayjobs.com/Careers${p.externalPath}`,
  },
});

/** A fake Workday site: list pages (POST .../jobs) and job details (GET .../job/...), with every call recorded. */
function fakeSite(postings: Posting[], robots = 'User-agent: *\nDisallow: /wday/authgwy/') {
  const calls: Array<{ method: string; url: string; body?: { limit: number; offset: number; searchText: string } }> = [];
  const f = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method: init?.method ?? 'GET', url, body });
    if (url.endsWith('/robots.txt')) return new Response(robots, { status: 200 });
    if (url === `${API}/jobs`) {
      const hits = postings.filter((p) => !body.searchText || p.title.toLowerCase().includes(body.searchText.toLowerCase()));
      return Response.json({ total: hits.length, jobPostings: hits.slice(body.offset, body.offset + body.limit) });
    }
    const p = postings.find((x) => url === `${API}${x.externalPath}`);
    return p ? Response.json(detail(p)) : new Response('{}', { status: 404 });
  }) as typeof fetch;
  return { calls, http: new PoliteHttp({ userAgent: 'test', minIntervalMs: 0, groups: [], fetchImpl: f, sleep: async () => {} }) };
}

const ctx = (http: PoliteHttp, searchTerms = ['Registered Nurse']) => ({ http, searchTerms, titleLooksRelevant: (t: string) => /nurse|rn\b/i.test(t) });

describe('parseWorkdayUrl: a career-site link the person pastes', () => {
  it.each([
    ['https://mercyhealth.wd5.myworkdayjobs.com/en-US/Careers', site],
    ['https://mercyhealth.wd5.myworkdayjobs.com/Careers/job/Denver-CO/RN_R1', site],
    ['https://MercyHealth.wd5.myworkdayjobs.com/en-us/Careers?q=nurse', site],
    ['https://wd1.myworkdaysite.com/en-US/recruiting/acmeco/External', { host: 'wd1.myworkdaysite.com', tenant: 'acmeco', site: 'External' }],
  ])('%s', (url, want) => {
    expect(parseWorkdayUrl(url)).toEqual(want);
  });

  it.each(['http://mercyhealth.wd5.myworkdayjobs.com/Careers', 'https://mercyhealth.wd5.myworkdayjobs.com/', 'https://evil.com/mercyhealth.wd5.myworkdayjobs.com/Careers', 'https://www.linkedin.com/jobs', 'not a url'])(
    'rejects %s',
    (url) => {
      expect(parseWorkdayUrl(url)).toBeNull();
    },
  );
});

describe('readWorkday: a company\'s public Workday career site', () => {
  it('searches by her titles, keeps matching titles, and reads each one\'s full text', async () => {
    const { http, calls } = fakeSite([posting(1), posting(2, 'Software Engineer'), posting(3, 'Registered Nurse - Telemetry')]);
    const r = await readWorkday(employer, ctx(http), { now: NOW });
    expect(r.complete).toBe(true);
    expect(r.jobs.map((j) => j.title)).toEqual(['Registered Nurse - ICU', 'Registered Nurse - Telemetry']);
    expect(r.jobs[0]).toMatchObject({
      source: 'workday',
      ats: 'workday',
      sourceJobId: 'mercyhealth/Careers/job/Denver-CO/RN_R1',
      company: 'Mercy Health (fictional)',
      locations: ['Denver, CO', 'Aurora, CO'],
      descriptionText: expect.stringContaining('RN license'),
      listingUrl: 'https://mercyhealth.wd5.myworkdayjobs.com/Careers/job/Denver-CO/RN_R1',
      applyUrl: 'https://mercyhealth.wd5.myworkdayjobs.com/Careers/job/Denver-CO/RN_R1',
      postedAt: '2026-12-07',
    });
    expect(calls.filter((c) => c.method === 'POST').map((c) => c.body?.searchText)).toEqual(['Registered Nurse']);
    // The software job was never opened.
    expect(calls.some((c) => c.url.includes('R2'))).toBe(false);
  });

  it('checks robots.txt first and reads nothing when it says no', async () => {
    const { http, calls } = fakeSite([posting(1)], 'User-agent: *\nDisallow: /wday/');
    await expect(readWorkday(employer, ctx(http), { now: NOW })).rejects.toThrow(/robots\.txt/);
    expect(calls.map((c) => c.url)).toEqual(['https://mercyhealth.wd5.myworkdayjobs.com/robots.txt']);
  });

  it('opens at most a few new jobs per read and reuses text it already has', async () => {
    const many = Array.from({ length: WORKDAY_MAX_DETAILS + 5 }, (_, i) => posting(i + 1));
    const { http, calls } = fakeSite(many);
    const kept = { descriptionText: 'Kept text from last time.', locations: ['Denver, CO'], postedAt: '2026-12-01' };
    const r = await readWorkday(employer, ctx(http), { now: NOW, known: (id) => (id === 'mercyhealth/Careers/job/Denver-CO/RN_R1' ? kept : undefined) });
    const opened = calls.filter((c) => c.method === 'GET' && c.url.includes('/job/'));
    expect(opened.length).toBe(WORKDAY_MAX_DETAILS);
    expect(opened.some((c) => c.url.endsWith('/RN_R1'))).toBe(false);
    expect(r.jobs.find((j) => j.sourceJobId.endsWith('RN_R1'))).toMatchObject(kept);
    // The rest wait for the next read, and the read says it didn't see everything.
    expect(r.jobs.length).toBe(WORKDAY_MAX_DETAILS + 1);
    expect(r.complete).toBe(false);
  });

  it('never makes up a date: "30+ Days Ago" and no start date stay unknown', async () => {
    expect(workdayPostedOn('Posted 30+ Days Ago', NOW)).toBeNull();
    expect(workdayPostedOn('Posted Today', NOW)).toBe('2026-12-09');
    expect(workdayPostedOn('Posted 3 Days Ago', NOW)).toBe('2026-12-06');
  });

  it('refuses an employer without a Workday site', async () => {
    const { http } = fakeSite([]);
    await expect(readWorkday({ name: 'X', ats: 'workday' } as Employer, ctx(http), { now: NOW })).rejects.toThrow(/Workday/);
  });
});

describe('robots.txt rules now live in core (the crawler and the extension share them)', () => {
  it('longest rule wins', () => {
    const r = parseRobots('User-agent: *\nDisallow: /wday/\nAllow: /wday/cxs/');
    expect(isAllowed(r, '/wday/cxs/acme/External/jobs')).toBe(true);
    expect(isAllowed(r, '/wday/authgwy/x')).toBe(false);
  });
});
