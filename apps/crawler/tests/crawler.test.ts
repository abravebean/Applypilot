import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { describe, expect, it } from 'vitest';
import { countryOf, fieldOf, jobId, levelOf, statesIn, workplaceFrom } from '../src/classify.ts';
import { backedOff, crawl, indexPostings } from '../src/crawl.ts';
import { isAllowed, parseRobots, Robots } from '../src/robots.ts';
import { mergeSeeds, seedsFromListings, seedsFromText } from '../src/seeds.ts';
import { parseSmartRecruitersList, parseWorkable, parseWorkdayList, workdayPostedOn } from '../src/sources/index.ts';
import { FileStore, isLive, liveJobs, postedDay } from '../src/store.ts';
import type { BoardState, Seed } from '../src/types.ts';

describe('classify', () => {
  it.each([
    ['Senior QA Engineer', 'qa'],
    ['Registered Nurse - ICU Nights', 'healthcare'],
    ['RN, Med Surg', 'healthcare'],
    ['Nurse Manager', 'healthcare'],
    ['Software Engineer II, Payments', 'software'],
    ['Data Analyst', 'data'],
    ['Sales Engineer', 'sales'],
    ['Account Executive, Mid-Market', 'sales'],
    ['Staff Accountant', 'finance'],
    ['Paralegal', 'legal'],
    ['Technical Recruiter', 'people'],
    ['Product Designer', 'design'],
    ['Senior Product Manager', 'product'],
    ['Warehouse Associate', 'trades'],
    ['Line Cook', 'hospitality'],
    ['Executive Assistant to the CEO', 'admin'],
    ['Executive Assistant to the Vice President', 'admin'],
    ['Assistant Vice President, Collections', 'finance'],
    ['Technology Applications Support - Assistant Vice President', 'it'],
    ['Assistant Vice President, Change Enablement', 'operations'],
    ['Sales Enablement Lead', 'sales'],
    ['Mechanical Engineer', 'engineering'],
    ['Customer Success Manager', 'support'],
    ['3rd Grade Teacher', 'education'],
    ['Security Engineer', 'security'],
  ])('%s → %s', (title, field) => expect(fieldOf(title)).toBe(field));

  it.each([
    ['Software Engineering Intern, Summer 2027', 'intern'],
    ['New Grad Software Engineer', 'entry'],
    ['Software Engineer I', 'entry'],
    ['Senior Software Engineer', 'senior'],
    ['Staff Engineer', 'senior'],
    ['Principal Product Designer', 'senior'],
    ['Engineering Manager', 'lead'],
    ['Store Manager', 'lead'],
    ['Director of Nursing', 'lead'],
    ['Product Manager', 'mid'],
    ['Senior Account Manager', 'senior'],
    ['Case Manager - RN', 'mid'],
    ['Assistant Manager', 'mid'],
    ['Registered Nurse', 'mid'],
    ['Daycare Lead Toddler Teacher - Tutor Time', 'mid'],
    ["Preschool Lead 4's Teacher", 'mid'],
    ['Early Childhood Teacher - Lead', 'mid'],
    ['Lead Teacher Supervisor', 'lead'],
    ['Team Lead', 'lead'],
  ])('%s → %s', (title, level) => expect(levelOf(title)).toBe(level));

  it('reads US states without mistaking words for codes', () => {
    expect(statesIn('Austin, TX')).toEqual(['TX']);
    expect(statesIn('Denver, Colorado')).toEqual(['CO']);
    expect(statesIn('Remote - CA')).toEqual(['CA']);
    expect(statesIn('Work in office or remote')).toEqual([]);
    expect(statesIn('Washington, DC')).toEqual(['DC']);
    expect(statesIn('Seattle, Washington')).toEqual(['WA']);
  });

  it('tells US from international', () => {
    expect(countryOf(['New York, NY'])).toBe('us');
    expect(countryOf(['Remote, United States'])).toBe('us');
    expect(countryOf(['London, UK'])).toBe('intl');
    // "Non USA" is not the US.
    expect(countryOf(['Mexico City, NOAM (Non USA)'])).toBe('intl');
    // Was 'unknown', which put these on the US list: the place itself says it isn't there.
    expect(countryOf(['Remote - Non-US'])).toBe('intl');
    expect(countryOf(['Remote - Outside of US', 'Remote'])).toBe('intl');
    expect(countryOf(['San Francisco, CA', 'Toronto, Canada'])).toBe('mixed');
    expect(countryOf([])).toBe('unknown');
  });

  it('workplace from locations, board flags and clear statements', () => {
    expect(workplaceFrom(['Remote - US'], '', undefined)).toBe('remote');
    expect(workplaceFrom(['Austin, TX'], 'This is a hybrid role, 3 days in office.', undefined)).toBe('hybrid');
    expect(workplaceFrom(['Austin, TX'], '', true)).toBe('remote');
    expect(workplaceFrom(['Austin, TX'], 'Remote work stipend', undefined)).toBe('onsite');
  });

  it('job ids are stable and differ by board', () => {
    expect(jobId('greenhouse:acme', '1')).toBe(jobId('greenhouse:acme', '1'));
    expect(jobId('greenhouse:acme', '1')).not.toBe(jobId('lever:acme', '1'));
    expect(jobId('greenhouse:acme', '1')).toMatch(/^[0-9a-z]{14}$/);
  });
});

describe('seeds', () => {
  it('pulls every board system out of links', () => {
    const text = `
      https://boards.greenhouse.io/stripe/jobs/123 https://job-boards.greenhouse.io/Figma/jobs/9
      https://boards.greenhouse.io/embed/job_app?for=duolingo&token=1
      https://jobs.lever.co/palantir/abc https://jobs.ashbyhq.com/ramp/xyz
      https://jobs.smartrecruiters.com/Visa/7444 https://apply.workable.com/huggingface/j/ABC/
      https://acme.wd5.myworkdayjobs.com/en-US/External/job/Dallas/QA_R1
      https://boards.greenhouse.io/embed`;
    const seeds = seedsFromText(text);
    expect(seeds).toEqual(
      expect.arrayContaining([
        { ats: 'greenhouse', slug: 'stripe' },
        { ats: 'greenhouse', slug: 'figma' },
        { ats: 'greenhouse', slug: 'duolingo' },
        { ats: 'lever', slug: 'palantir' },
        { ats: 'ashby', slug: 'ramp' },
        { ats: 'smartrecruiters', slug: 'visa' },
        { ats: 'workable', slug: 'huggingface' },
        { ats: 'workday', slug: 'acme/External', host: 'acme.wd5.myworkdayjobs.com' },
      ]),
    );
    expect(seeds.some((s) => s.slug === 'embed')).toBe(false);
  });

  it('takes names from listings and merges duplicates by most common name', () => {
    const a = seedsFromListings([
      { company_name: 'Stripe', url: 'https://boards.greenhouse.io/stripe/jobs/1' },
      { company_name: 'Stripe', url: 'https://boards.greenhouse.io/stripe/jobs/2' },
      { company_name: 'stripe inc', url: 'https://boards.greenhouse.io/stripe/jobs/3' },
      { url: 42 },
    ]);
    const merged = mergeSeeds(a, [{ ats: 'greenhouse', slug: 'stripe' }]);
    expect(merged).toEqual([{ ats: 'greenhouse', slug: 'stripe', name: 'Stripe' }]);
  });
});

describe('robots.txt', () => {
  it('uses our group when named, else *, longest rule wins', () => {
    const r = parseRobots('User-agent: *\nDisallow: /\n\nUser-agent: ApplyPilotBot\nDisallow: /private\nAllow: /private/jobs\n');
    expect(isAllowed(r, '/v1/boards/x/jobs')).toBe(true);
    expect(isAllowed(r, '/private/x')).toBe(false);
    expect(isAllowed(r, '/private/jobs/1')).toBe(true);
    const star = parseRobots('User-agent: *\nDisallow: /wday/\n');
    expect(isAllowed(star, '/wday/cxs/acme/External/jobs')).toBe(false);
    expect(isAllowed(parseRobots(''), '/anything')).toBe(true);
    expect(isAllowed(parseRobots('User-agent: *\nDisallow: /*.json$\n'), '/a.json')).toBe(false);
  });

  it('treats a missing robots.txt as allowed and a broken one as a reason to stay away', async () => {
    const robots = new Robots({}, '2026-12-09', async (url) => (url.includes('missing') ? { status: 404, text: '' } : { status: 503, text: '' }));
    expect(await robots.allows('https://missing.example/x')).toBe(true);
    expect(await robots.allows('https://broken.example/x')).toBe(false);
  });
});

describe('list parsers', () => {
  const now = new Date('2026-12-09T12:00:00Z');
  it('workday posted dates: exact days only', () => {
    expect(workdayPostedOn('Posted Today', now)).toBe('2026-12-09');
    expect(workdayPostedOn('Posted Yesterday', now)).toBe('2026-12-08');
    expect(workdayPostedOn('Posted 3 Days Ago', now)).toBe('2026-12-06');
    expect(workdayPostedOn('Posted 30+ Days Ago', now)).toBeNull();
  });

  it('workday list', () => {
    const p = parseWorkdayList(
      { total: 2, jobPostings: [
        { title: 'Registered Nurse', externalPath: '/job/Dallas-TX/RN_R1', locationsText: 'Dallas, TX', postedOn: 'Posted Today' },
        { title: 'Pharmacist', externalPath: '/job/x/P_R2', locationsText: '3 Locations', postedOn: 'Posted 30+ Days Ago' },
      ] },
      'acme.wd5.myworkdayjobs.com', 'External', now,
    );
    expect(p[0]).toMatchObject({ title: 'Registered Nurse', locations: ['Dallas, TX'], url: 'https://acme.wd5.myworkdayjobs.com/External/job/Dallas-TX/RN_R1', postedAt: '2026-12-09' });
    expect(p[1]!.locations).toEqual([]);
  });

  it('smartrecruiters and workable lists', () => {
    const sr = parseSmartRecruitersList({ content: [{ id: '74', name: 'Store Manager', releasedDate: '2026-12-01T00:00:00Z', company: { name: 'Visa' }, location: { city: 'Austin', region: 'TX', country: 'us', remote: false } }] }, 'visa');
    expect(sr).toEqual({ company: 'Visa', postings: [expect.objectContaining({ title: 'Store Manager', locations: ['Austin, TX, US'], url: 'https://jobs.smartrecruiters.com/visa/74' })] });
    const wk = parseWorkable({ name: 'Hugging Face', jobs: [{ title: 'ML Engineer', shortcode: 'AB1', telecommuting: true, country: 'United States', description: '<p>Build <b>models</b></p>', published_on: '2026-12-02' }] }, 'huggingface');
    expect(wk.postings[0]).toMatchObject({ title: 'ML Engineer', description: 'Build models', remote: true, locations: ['United States', 'Remote (United States)'] });
  });
});

describe('index records', () => {
  const seed: Seed = { ats: 'greenhouse', slug: 'acme', name: 'Acme' };
  it('keeps first-seen dates, finds pay, skills and years, skips untitled postings', () => {
    const first = indexPostings(seed, { postings: [
      { sourceJobId: '1', title: 'QA Engineer', locations: ['Austin, TX'], description: 'Requirements: 3+ years of experience with Playwright and SQL. Salary range $90,000 - $120,000 per year.', url: 'https://x/1', postedAt: null },
      { sourceJobId: '2', title: '', locations: [], description: '', url: 'https://x/2', postedAt: null },
    ] }, null, '2026-12-01');
    expect(first.jobs).toHaveLength(1);
    const j = first.jobs[0]!;
    expect(j).toMatchObject({ company: 'Acme', field: 'qa', states: ['TX'], country: 'us', pay: { min: 90000, max: 120000, period: 'year' }, yearsMin: 3, firstSeen: '2026-12-01' });
    expect(j.skills).toEqual(expect.arrayContaining(['playwright', 'sql']));
    const prev = { key: 'greenhouse:acme', seed, company: 'Acme', lastRead: '2026-12-01', lastError: null, jobs: first.jobs };
    const second = indexPostings(seed, { postings: [{ sourceJobId: '1', title: 'QA Engineer', locations: ['Austin, TX'], description: '', url: 'https://x/1', postedAt: null }] }, prev, '2026-12-05');
    expect(second.newCount).toBe(0);
    expect(second.jobs[0]).toMatchObject({ firstSeen: '2026-12-01', lastSeen: '2026-12-05' });
  });

  it('backs off failing boards exponentially', () => {
    const s = (count: number, day: string) => ({ key: 'k', seed, company: 'A', lastRead: null, lastError: { day, status: 500, message: 'x', count }, jobs: [] });
    expect(backedOff(s(1, '2026-12-08'), '2026-12-09')).toBe(false);
    expect(backedOff(s(3, '2026-12-08'), '2026-12-09')).toBe(true);
    expect(backedOff(s(3, '2026-12-04'), '2026-12-09')).toBe(false);
  });

  it('live and posted-day rules', () => {
    const j = { lastSeen: '2026-11-25', postedAt: '2030-01-01', firstSeen: '2026-11-20', firstSeenIsNew: true } as never;
    expect(isLive(j, '2026-12-09')).toBe(false);
    expect(postedDay(j, '2026-12-09')).toBe('2026-11-20');
    expect(postedDay({ ...(j as object), firstSeenIsNew: false } as never, '2026-12-09')).toBeNull();
  });
});

describe('crawl (fake network)', () => {
  const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  const seeds: Seed[] = [
    { ats: 'greenhouse', slug: 'acme' },
    { ats: 'lever', slug: 'gone' },
    { ats: 'workday', slug: 'hosp/Careers', host: 'hosp.wd1.myworkdayjobs.com', name: 'Hope Hospital' },
    { ats: 'ashby', slug: 'blocked' },
  ];
  const fetchImpl = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith('/robots.txt')) {
      if (url.includes('ashbyhq')) return new Response('User-agent: *\nDisallow: /posting-api/job-board/blocked', { status: 200 });
      return new Response('', { status: 404 });
    }
    if (url.includes('/boards/acme/jobs')) return ok({ jobs: [{ id: 1, title: 'Registered Nurse', absolute_url: 'https://x/1', location: { name: 'Dallas, TX' }, content: '&lt;p&gt;Pay: $40 - $55 per hour&lt;/p&gt;' }] });
    if (url.includes('/boards/acme')) return ok({ name: 'Acme Health' });
    if (url.includes('lever.co')) return new Response('not found', { status: 404 });
    if (url.includes('/wday/cxs/hosp/Careers/jobs')) {
      const body = JSON.parse(String(init?.body));
      const all = Array.from({ length: 25 }, (_, i) => ({ title: `Nurse ${i}`, externalPath: `/job/x/N_${i}`, locationsText: 'Plano, TX', postedOn: 'Posted Today' }));
      return ok({ total: 25, jobPostings: all.slice(body.offset, body.offset + body.limit) });
    }
    return new Response('?', { status: 500 });
  }) as typeof fetch;

  it('reads boards, closes gone ones, obeys robots.txt and writes per-board state', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'crawl-'));
    const store = new FileStore(dir);
    await store.init();
    const http = new PoliteHttp({ userAgent: 'test', minIntervalMs: 0, groups: [], retries: 0, fetchImpl, sleep: async () => {} });
    const robots = new Robots({}, '2026-12-09', async (url) => {
      const r = await fetchImpl(url);
      return { status: r.status, text: await r.text() };
    });
    const report = await crawl({ seeds, store, http, robots, now: new Date('2026-12-09T08:00:00Z'), budgetMs: 60_000 });
    // First read of every board: nothing counts as "new" yet, since nothing was there to compare with.
    expect(report).toMatchObject({ boardsRead: 2, boardsGone: 1, boardsBlockedByRobots: 1, jobsSeen: 26, newJobs: 0 });
    // Per system: the counts add up to the totals, and the log says them.
    const per = Object.values(report.bySource);
    expect(per.reduce((n, c) => n + c.read, 0)).toBe(2);
    expect(per.reduce((n, c) => n + c.gone, 0)).toBe(1);
    expect(per.reduce((n, c) => n + c.planned, 0)).toBe(report.boardsPlanned);
    const acme = await store.readBoard('greenhouse:acme');
    expect(acme!.company).toBe('Acme Health');
    expect(acme!.jobs[0]).toMatchObject({ field: 'healthcare', pay: { min: 40, max: 55, period: 'hour' } });
    expect((await store.readBoard('lever:gone'))!.lastError).toMatchObject({ status: 404, count: 1 });
    expect((await liveJobs(store, '2026-12-09')).length).toBe(26);
    expect(acme!.since).toBe('2026-12-09');
    expect(postedDay(acme!.jobs[0]!, '2026-12-09')).toBeNull();

    // Same day again: nothing is re-read.
    const again = await crawl({ seeds, store, http, robots, now: new Date('2026-12-09T09:00:00Z'), budgetMs: 60_000 });
    expect(again.boardsPlanned).toBe(0);
  });

  it('holds one saved board at a time: all of them together are larger than the memory', async () => {
    const steps: string[] = [];
    const store = {
      readBoard: async (k: string) => (steps.push(`load ${k}`), { key: k, seed: { ats: 'lever', slug: 'gone' }, company: k, lastRead: '2026-12-08', since: null, lastError: null, jobs: [] }) as unknown as BoardState,
      writeBoard: async (s: BoardState) => void steps.push(`save ${s.key}`),
    };
    const http = new PoliteHttp({ userAgent: 'test', minIntervalMs: 0, groups: [], retries: 0, fetchImpl, sleep: async () => {} });
    const robots = new Robots({}, '2026-12-09', async () => ({ status: 404, text: '' }));
    await crawl({ seeds: [{ ats: 'lever', slug: 'a' }, { ats: 'lever', slug: 'b' }], store, http, robots, now: new Date('2026-12-09T08:00:00Z'), budgetMs: 60_000 });
    expect(steps).toEqual(['load lever:a', 'load lever:b', 'load lever:a', 'save lever:a', 'load lever:b', 'save lever:b']);
  });

  it('stops starting boards after the time budget and leaves them for the next run', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'crawl-'));
    const store = new FileStore(dir);
    await store.init();
    const http = new PoliteHttp({ userAgent: 'test', minIntervalMs: 0, groups: [], retries: 0, fetchImpl, sleep: async () => {} });
    const robots = new Robots({}, '2026-12-09', async () => ({ status: 404, text: '' }));
    let t = 0;
    const lines: string[] = [];
    const report = await crawl({ seeds: seeds.slice(0, 1).concat({ ats: 'greenhouse', slug: 'acme2' }), store, http, robots, now: new Date('2026-12-09T08:00:00Z'), budgetMs: 5, clock: () => (t += 10), log: (l) => lines.push(l) });
    expect(report.boardsNotReached).toBe(2);
    expect(report.boardsRead).toBe(0);
    expect(report.bySource.greenhouse).toMatchObject({ planned: 2, read: 0, notReached: 2 });
    expect(lines).toContain('  source greenhouse: read 0/2, not reached 2, gone 0, failed 0, blocked by robots.txt 0');
    expect(lines.at(-1)).toMatch(/^  time: \d+ of \d+ minutes used$/);
  });
});

describe('review fixes', () => {
  const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
  const seed: Seed = { ats: 'greenhouse', slug: 'acme', name: 'Acme' };
  const job = (id: number, title = 'Nurse') => ({ id, title, absolute_url: `https://x/${id}`, location: { name: 'Dallas, TX' }, content: '', first_published: null, updated_at: '2026-12-09T00:00:00Z' });
  const setup = async (fetchImpl: typeof fetch, robotsStatus = 404) => {
    const dir = await mkdtemp(join(tmpdir(), 'crawl-'));
    const store = new FileStore(dir);
    await store.init();
    const http = new PoliteHttp({ userAgent: 'test', minIntervalMs: 0, groups: [], retries: 0, fetchImpl, sleep: async () => {} });
    const robots = () => new Robots({}, '2026-12-09', async () => {
      if (robotsStatus === 0) throw new Error('timeout');
      return { status: robotsStatus, text: '' };
    });
    return { store, http, robots };
  };

  it('a robots.txt that cannot be fetched leaves every board and its jobs alone', async () => {
    const { store, http, robots } = await setup((async () => ok({ jobs: [job(1)] })) as typeof fetch);
    await crawl({ seeds: [seed], store, http, robots: robots(), now: new Date('2026-12-08T08:00:00Z'), budgetMs: 60_000 });
    const before = await store.readBoard('greenhouse:acme');
    for (const status of [0, 503, 429]) {
      const s2 = await setup((async () => ok({ jobs: [] })) as typeof fetch, status);
      await s2.store.writeBoard(before!);
      const r = await crawl({ seeds: [seed], store: s2.store, http: s2.http, robots: s2.robots(), now: new Date('2026-12-09T08:00:00Z'), budgetMs: 60_000 });
      expect(r.boardsNotReached).toBe(1);
      expect(await s2.store.readBoard('greenhouse:acme')).toEqual(before);
    }
  });

  it('rate limits, a server that is down and network errors are "not reached", not failures', async () => {
    for (const fetchImpl of [async () => new Response('slow down', { status: 429 }), async () => new Response('down', { status: 503 }), async () => { throw new TypeError('fetch failed'); }]) {
      const { store, http, robots } = await setup(fetchImpl as typeof fetch);
      const r = await crawl({ seeds: [seed], store, http, robots: robots(), now: new Date('2026-12-09T08:00:00Z'), budgetMs: 60_000 });
      expect(r).toMatchObject({ boardsNotReached: 1, boardsFailed: 0 });
      expect(await store.readBoard('greenhouse:acme')).toBeNull();
    }
  });

  it('greenhouse dates: first_published only; a job new on a known board gets a real date', async () => {
    let jobs = [job(1)];
    const { store, http, robots } = await setup((async () => ok({ jobs })) as typeof fetch);
    await crawl({ seeds: [seed], store, http, robots: robots(), now: new Date('2026-12-08T08:00:00Z'), budgetMs: 60_000 });
    jobs = [job(1), job(2, 'Charge Nurse')];
    const r = await crawl({ seeds: [seed], store, http, robots: robots(), now: new Date('2026-12-09T08:00:00Z'), budgetMs: 60_000 });
    expect(r.newJobs).toBe(1);
    const b = await store.readBoard('greenhouse:acme');
    const [old, fresh] = [b!.jobs.find((j) => j.title === 'Nurse')!, b!.jobs.find((j) => j.title === 'Charge Nurse')!];
    expect(old.postedAt).toBeNull();
    expect(postedDay(old, '2026-12-09')).toBeNull();
    expect(postedDay(fresh, '2026-12-09')).toBe('2026-12-09');
  });

  it('a new date on a job still open does not make it new', () => {
    const read = (day: string) => ({ postings: [{ sourceJobId: '1', title: 'Nurse', locations: [], description: '', url: 'https://x/1', postedAt: day }] });
    const first = indexPostings(seed, read('2026-12-01'), null, '2026-12-08');
    const saved = { key: 'greenhouse:acme', seed, company: 'Acme', lastRead: '2026-12-08', since: '2026-12-08', lastError: null, jobs: first.jobs };
    const again = indexPostings(seed, read('2026-12-20T09:00:00Z'), saved, '2026-12-21');
    expect(again.jobs[0]!.postedAt).toBe('2026-12-01');
    // An employer that corrects the day to an earlier one is believed.
    expect(indexPostings(seed, read('2026-11-20'), saved, '2026-12-21').jobs[0]!.postedAt).toBe('2026-11-20');
    // Saved with its new date before this rule: the day it was first seen stands.
    expect(postedDay({ ...first.jobs[0]!, postedAt: '2026-12-20' }, '2026-12-21')).toBe('2026-12-08');
  });

  it('a capped read keeps the jobs it did not reach', () => {
    const prev = indexPostings(seed, { postings: [1, 2, 3].map((i) => ({ sourceJobId: String(i), title: `Job ${i}`, locations: [], description: '', url: `https://x/${i}`, postedAt: null })) }, null, '2026-12-08');
    const state = { key: 'greenhouse:acme', seed, company: 'Acme', lastRead: '2026-12-08', since: '2026-12-08', lastError: null, jobs: prev.jobs };
    const capped = indexPostings(seed, { truncated: true, postings: [{ sourceJobId: '1', title: 'Job 1', locations: [], description: '', url: 'https://x/1', postedAt: null }] }, state, '2026-12-09');
    expect(capped.jobs.map((j) => j.title).sort()).toEqual(['Job 1', 'Job 2', 'Job 3']);
    expect(capped.jobs.find((j) => j.title === 'Job 2')!.lastSeen).toBe('2026-12-08');
  });

  it('excluded boards and companies are emptied and not read', async () => {
    let calls = 0;
    const { store, http, robots } = await setup((async () => { calls++; return ok({ jobs: [job(1)] }); }) as typeof fetch);
    const r = await crawl({ seeds: [seed, { ats: 'lever', slug: 'other', name: 'Other Co' }], store, http, robots: robots(), now: new Date('2026-12-09T08:00:00Z'), budgetMs: 60_000, exclusions: { boards: ['greenhouse:acme'], companies: ['other co'], jobs: [] } });
    expect(r.boardsExcluded).toBe(2);
    expect(calls).toBe(0);
  });

  it('robots: only an exact product token is our group', () => {
    const r = parseRobots('User-agent: bot\nDisallow:\n\nUser-agent: *\nDisallow: /\n');
    expect(isAllowed(r, '/x')).toBe(false);
  });
});

describe('real-data fixes', () => {
  it.each([
    ['Optical Engineer, Communications', 'engineering'],
    ['Mechanical Design Engineer, Valves', 'engineering'],
    ['Lead Product Designer, Analytics', 'design'],
    ['Founding Engineer (AI/Agents)', 'software'],
    ['Senior EHS Manager', 'operations'],
    ['Software Engineer, Test & Automation', 'software'],
    ['QA Engineer', 'qa'],
    ['Registered Nurse - ICU', 'healthcare'],
    ['Enterprise Account Manager', 'sales'],
    ['MTS, Full-Stack Product Engineer', 'software'],
  ])('%s → %s', (title, field) => expect(fieldOf(title)).toBe(field));

  it('cleans repeated location parts', async () => {
    const { cleanLocation } = await import('../src/crawl.ts');
    expect(cleanLocation('San Carlos, California, California, United States')).toBe('San Carlos, California, United States');
    for (const none of ['-', '-, - (hybrid)', 'Any, Any (hybrid)', 'TBD', 'Other', 'N/A']) expect(cleanLocation(none)).toBe('');
    expect(cleanLocation('BLANK, Multiple Locations')).toBe('Multiple Locations');
    expect(cleanLocation('WPMT-TV Harrisburg')).toBe('Harrisburg');
    expect(cleanLocation('Kansas City')).toBe('Kansas City');
    expect(cleanLocation('Nashville, TN 37201\n36.164952659\n-86.77738413')).toBe('Nashville, TN 37201');
    expect(cleanLocation('Nashville, TN 37201, 36.164952659, -86.77738413')).toBe('Nashville, TN 37201');
    expect(cleanLocation('Houston, TX, US; Dallas, TX, US')).toBe('Houston, TX, US; Dallas, TX, US');
    expect(cleanLocation('New York, New York, United States')).toBe('New York, NY, United States');
    expect(cleanLocation('San Francisco , California')).toBe('San Francisco, California');
    expect(cleanLocation('San Mateo, California, United States, California, United States')).toBe('San Mateo, California, United States');
    expect(cleanLocation('San Carlos, CA, California, United States')).toBe('San Carlos, CA, United States');
  });
});

describe('an old job under a new date', () => {
  const job = (description: string, postedAt?: string) => ({ title: 'Test Technician', company: 'Harbor Controls', description, postedAt, firstSeen: '2026-12-24', lastSeen: '2026-12-26', firstSeenIsNew: false }) as never;
  const TODAY = '2026-12-26';

  it.each([
    ['Job Posting Date: November 20, 2026 ABOUT US', '2026-11-20'],
    ['<p><b>Posting Date:</b> 11/13/2026</p>', '2026-11-13'],
    ['It stays open for seven days after it was posted on November 06, 2026. Benefits include', '2026-11-06'],
    ['Original Open Date: 2026-11-05\nShift: Night', '2026-11-05'],
    ['Posted Date: Monday November 2, 2026, at 12:00 PM', '2026-11-02'],
  ])('is as old as its text says: "%s"', (text, day) => expect(postedDay(job(text, '2026-12-23'), TODAY)).toBe(day));

  it.each([
    'Date Posted: 2026-12-21',
    'Internal Posting Start Date: 2026-11-02',
    'Last posted on 11/20/2026',
    'Our video, published May 7, 2026',
    'Tentative opening date: April 20, 2026',
    'Posting Date: 11/20/2024',
    'Posting Date: 01/20/2027',
  ])('keeps the day of its board with "%s"', (text) => expect(postedDay(job(text, '2026-12-23'), TODAY)).toBe('2026-12-23'));

  it('is not a year old when January has the old year in it', () => {
    const fresh = { ...(job('Job Posting Date: January 6, 2026', '2027-01-06') as object), firstSeen: '2027-01-06', lastSeen: '2027-01-06' } as never;
    expect(postedDay(fresh, '2027-01-06')).toBe('2027-01-06');
    expect(isLive(fresh, '2027-01-06')).toBe(true);
  });

  it('has a day when only its text names one, and leaves the list after 60 days', () => {
    expect(postedDay(job('Date posted: December 1, 2026'), TODAY)).toBe('2026-12-01');
    expect(isLive(job('Date posted: December 1, 2026'), TODAY)).toBe(true);
    expect(isLive(job('Date posted: September 2, 2026', '2026-12-23'), TODAY)).toBe(false);
  });
});
