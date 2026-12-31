import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { typeFromField } from '@applypilot/core/discovery/job-type.ts';
import { describe, expect, it } from 'vitest';
import { crawl, indexPostings, probeUrl } from '../src/crawl.ts';
import { fieldOf } from '../src/classify.ts';
import { EMPLOYER_SITES, employerSite } from '../src/employer-sites.ts';
import { CRAWL_RATE_GROUPS } from '../src/rates.ts';
import { Robots } from '../src/robots.ts';
import { hostOf, parseSiteJob, READERS } from '../src/sources/index.ts';
import { trustedUrl } from '../src/trust.ts';
import type { BoardState, Seed } from '../src/types.ts';

const HOST = 'careers.regiscorp.com';
const seed: Seed = { ats: 'site', slug: HOST, name: 'Regis' };
const NOW = new Date('2026-12-25T12:00:00Z');
const id = (n: number) => n.toString(16).toUpperCase().padStart(32, '0');
const address = (n: number, lang = '') => `https://${HOST}/${lang}stylist/job/${id(n)}`;
const data = (more: object = {}) => ({
  '@context': 'https://schema.org',
  '@type': 'JobPosting',
  title: 'Hair Stylist &amp; Colorist',
  description: '<p>Supercuts is hiring. SmartStyle is our sister brand.</p>',
  datePosted: '2026-12-11T14:04:01.918592+00:00',
  employmentType: ['FULL_TIME', 'PART_TIME'],
  baseSalary: { currency: 'USD', value: { unitText: 'HOUR', minValue: '25.00', maxValue: '35.00' } },
  jobLocation: [{ '@type': 'Place', address: { addressLocality: 'New Hartford', addressRegion: 'NY', addressCountry: 'US' } }],
  ...more,
});
const page = (more: object = {}) => `<script type="application/ld+json">${JSON.stringify([data(more), { '@type': 'Organization', name: 'Regis' }])}</script>`;
const FILLED = '<h1>We’re sorry… the job you are trying to apply for has been filled.</h1>';

/** The careers site: `pages` by job number; `asked` records every request. */
function careers(pages: Record<number, string | number>, o: { sitemap?: string } = {}) {
  const asked: string[] = [];
  const map = () => `<urlset>${Object.keys(pages).flatMap((n) => [address(Number(n)), address(Number(n), 'fr/')]).map((u) => `<url><loc>${u}</loc></url>`).join('')}<url><loc>https://${HOST}/benefits</loc></url></urlset>`;
  const fetchImpl = (async (input: string | URL | Request) => {
    const url = String(input);
    asked.push(url);
    if (url.endsWith('/robots.txt')) return new Response('User-agent: *\nDisallow:');
    if (url === `https://${HOST}/sitemap.xml`) return new Response(o.sitemap ?? map());
    const n = Number.parseInt(url.split('/').at(-1)!, 16);
    const p = pages[n];
    return typeof p === 'string' ? new Response(p) : new Response('', { status: p ?? 404, ...(p === 302 ? { headers: { location: '/' } } : {}) });
  }) as typeof fetch;
  const http = new PoliteHttp({ userAgent: 'ApplyPilotBot-test', minIntervalMs: 0, groups: [], retries: 0, fetchImpl });
  return { asked, http, read: (more: object = {}) => READERS.site(seed, { http, now: NOW, ...more }) };
}

const run = async (s: ReturnType<typeof careers>, saved: Map<string, BoardState>, now = NOW) =>
  crawl({
    seeds: [seed],
    store: { readBoard: async (key: string) => structuredClone(saved.get(key) ?? null), writeBoard: async (b: BoardState) => void saved.set(b.key, structuredClone(b)) } as never,
    http: s.http,
    robots: new Robots({}, now.toISOString().slice(0, 10), async (url) => ({ status: 200, text: await (await s.http.request(url)).text() })),
    now,
    budgetMs: 60_000,
  });

describe('employers’ own careers sites', () => {
  it('reads a job from the data its page gives to machines', () => {
    const job = parseSiteJob(page(), employerSite(HOST)!, '2026-12-25')!;
    expect(job).toMatchObject({ title: 'Hair Stylist & Colorist', locations: ['New Hartford, NY, United States'], postedAt: '2026-12-11', company: 'Supercuts' });
    expect(job.description).toContain('Compensation: $25 - $35 per hour');
    expect(typeFromField(job.workType)).toEqual(typeFromField('full-time, part-time'));
  });

  it('never reads Canada’s "CA" as California', () => {
    const [place] = parseSiteJob(page({ jobLocation: { address: { addressLocality: 'Nepean', addressRegion: 'ON', addressCountry: 'CA' } } }), employerSite(HOST)!, '2026-12-25')!.locations;
    expect(place).toBe('Nepean, ON, Canada');
    const { jobs } = indexPostings(seed, { postings: [{ sourceJobId: '1', title: 'Stylist', locations: [place!], description: '', url: address(1), postedAt: null }] }, null, '2026-12-25');
    expect(jobs[0]).toMatchObject({ country: 'intl', states: [] });
  });

  it('writes out Germany’s "DE" and India’s "IN", which are not Delaware and Indiana', () => {
    const at = (addressLocality: string, addressRegion: string, addressCountry: string) =>
      parseSiteJob(page({ jobLocation: { address: { addressLocality, addressRegion, addressCountry } } }), employerSite(HOST)!, '2026-12-25')!.locations;
    expect(at('Wertheim', 'Baden-Württemberg', 'DE')).toEqual(['Wertheim, Baden-Württemberg, Germany']);
    expect(at('Vadodara', 'GJ', 'IN')).toEqual(['Vadodara, GJ, India']);
  });

  it('reads a town named like a state in its own state', () => {
    const places = parseSiteJob(page({ jobLocation: { address: { addressLocality: 'Indiana', addressRegion: 'Pennsylvania', addressCountry: 'US' } } }), employerSite(HOST)!, '2026-12-25')!.locations;
    expect(places).toEqual(['Indiana, PA, United States']);
    const { jobs } = indexPostings(seed, { postings: [{ sourceJobId: '1', title: 'Stylist', locations: places, description: '', url: address(1), postedAt: null }] }, null, '2026-12-25');
    expect(jobs[0]!.states).toEqual(['PA']);
  });

  it('lists no job that is filled, expired or has no posting day', () => {
    const at = employerSite(HOST)!;
    expect(parseSiteJob(FILLED, at, '2026-12-25')).toBeNull();
    expect(parseSiteJob(page({ validThrough: '2026-12-24' }), at, '2026-12-25')).toBeNull();
    expect(parseSiteJob(page({ validThrough: '2027-02-20' }), at, '2026-12-25')).not.toBeNull();
    expect(parseSiteJob(page({ datePosted: undefined }), at, '2026-12-25')).toBeNull();
  });

  it('reads each page once, then again after two weeks to see that the job is still open', async () => {
    const pages: Record<number, string | number> = { 1: page(), 2: page({ title: 'Salon Manager', description: '<p>Lead a salon.</p>' }), 3: FILLED, 4: 302 };
    const saved = new Map<string, BoardState>();
    const first = careers(pages);
    expect(await run(first, saved)).toMatchObject({ boardsRead: 1, boardsFailed: 0, jobsSeen: 2 });
    const jobs = () => saved.get(`site:${HOST}`)!.jobs;
    expect(jobs().map((j) => [j.title, j.company, j.states])).toEqual([['Hair Stylist & Colorist', 'Supercuts', ['NY']], ['Salon Manager', 'Regis', ['NY']]]);
    expect(first.asked.some((u) => u.includes('/fr/'))).toBe(false);

    // The next day only the pages that gave no job are asked for again, and what was read stands.
    const before = jobs();
    const next = careers(pages);
    await run(next, saved, new Date('2026-12-26T12:00:00Z'));
    expect(next.asked).not.toContain(address(1));
    expect(jobs().map((j) => ({ ...j, lastSeen: '' }))).toEqual(before.map((j) => ({ ...j, lastSeen: '' })));

    // Two weeks on, one was filled though the sitemap still names it, and one left the sitemap.
    const later = careers({ 1: FILLED });
    await run(later, saved, new Date('2027-01-10T12:00:00Z'));
    expect(later.asked).toContain(address(1));
    expect(jobs()).toEqual([]);
  });

  it('a place abroad saved with its country as a code is read again at once', async () => {
    const abroad = page({ jobLocation: [{ address: { addressLocality: 'Barcelona', addressRegion: 'CT', addressCountry: 'ES' } }] });
    const pages = { 1: page(), 2: abroad, 3: page() };
    const saved = new Map<string, BoardState>();
    await run(careers(pages), saved);
    const jobs = () => saved.get(`site:${HOST}`)!.jobs;
    Object.assign(jobs().find((j) => j.locations[0]!.startsWith('Barcelona'))!, { locations: ['Barcelona, CT, ES'], country: 'us', states: ['CT'] });
    const next = careers(pages);
    await run(next, saved, new Date('2026-12-27T12:00:00Z'));
    expect(next.asked.filter((u) => u.startsWith(address(1).slice(0, -1)))).toEqual([address(2)]);
    expect(jobs().find((j) => j.locations[0]!.startsWith('Barcelona'))).toMatchObject({ locations: ['Barcelona, CT, Spain'], country: 'intl' });
  });

  it('reads a large site in turns and keeps every turn', async () => {
    const saved = new Map<string, BoardState>();
    const s = careers(Object.fromEntries(Array.from({ length: 650 }, (_, i) => [i + 1, page()])));
    const report = await run(s, saved);
    expect(saved.get(`site:${HOST}`)!.jobs).toHaveLength(650);
    expect(saved.get(`site:${HOST}`)!.jobs.every((j) => j.description.includes('Supercuts') && j.pageRead === '2026-12-25')).toBe(true);
    expect(report.bySource.site).toMatchObject({ pagesRead: 650 });
  });

  it('lists only so many jobs of a big employer, and fills the gaps as they age out', async () => {
    const big = EMPLOYER_SITES[HOST]! as { most?: number };
    big.most = 5;
    try {
      const saved = new Map<string, BoardState>();
      const pages = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [i + 1, page()]));
      await run(careers(pages), saved);
      const first = saved.get(`site:${HOST}`)!.jobs.map((j) => j.url).sort();
      expect(first).toHaveLength(5);
      // The next day the same five, and nothing more is asked for.
      const next = careers(pages);
      await run(next, saved, new Date('2026-12-26T12:00:00Z'));
      expect(next.asked.filter((u) => u.includes('/job/'))).toEqual([]);
      expect(saved.get(`site:${HOST}`)!.jobs.map((j) => j.url).sort()).toEqual(first);
      // One is filled: another takes its place.
      const gone = Number.parseInt(first[0]!.split('/').at(-1)!, 16);
      const { [gone]: _, ...rest } = pages;
      await run(careers(rest), saved, new Date('2026-12-27T12:00:00Z'));
      const jobs = saved.get(`site:${HOST}`)!.jobs.map((j) => j.url);
      expect(jobs).toHaveLength(5);
      expect(jobs).not.toContain(first[0]);
    } finally {
      delete big.most;
    }
  });

  it('doesn\'t believe "posted today" while a site is first read, nor a day that moves later', async () => {
    const saved = new Map<string, BoardState>();
    const posted = () => Object.fromEntries(saved.get(`site:${HOST}`)!.jobs.map((j) => [Number.parseInt(j.url.split('/').at(-1)!, 16), j.postedAt]));
    await run(careers({ 1: page({ datePosted: '2026-12-25' }), 2: page({ datePosted: '2026-12-10' }) }), saved);
    expect(posted()).toEqual({ 1: null, 2: '2026-12-10' });
    // Two weeks on both pages say "today", and a job new to the site says it too.
    const day = '2027-01-10';
    await run(careers({ 1: page({ datePosted: day }), 2: page({ datePosted: day }), 3: page({ datePosted: day }) }), saved, new Date(`${day}T12:00:00Z`));
    expect(posted()).toEqual({ 1: null, 2: '2026-12-10', 3: day });
    expect(saved.get(`site:${HOST}`)!.jobs.some((j) => j.firstSeenIsNew)).toBe(false);
  });

  it('gives no day to "posted today" while many of a site\'s jobs are read for the first time, weeks on', async () => {
    const saved = new Map<string, BoardState>();
    await run(careers({ 1: page() }), saved);
    const day = '2027-01-10';
    const many = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [i + 1, page({ datePosted: i % 2 ? day : '2027-01-02' })]));
    await run(careers(many), saved, new Date(`${day}T12:00:00Z`));
    const days = saved.get(`site:${HOST}`)!.jobs.map((j) => j.postedAt);
    expect(days).toHaveLength(200);
    expect(days).not.toContain(day);
    expect(days.filter((d) => d === '2027-01-02')).toHaveLength(99);
  });

  it('takes short turns on a site read slowly, so the crawl can end on time', async () => {
    const site = EMPLOYER_SITES[HOST]! as { everyMs?: number };
    site.everyMs = 15_000;
    try {
      const s = careers(Object.fromEntries(Array.from({ length: 45 }, (_, i) => [i + 1, page()])));
      const read = await s.read();
      expect(read.postings.filter((p) => !p.listOnly)).toHaveLength(20);
    } finally {
      delete site.everyMs;
    }
  });

  it('keeps jobs a sitemap of only the newest ones no longer names', async () => {
    const site = EMPLOYER_SITES[HOST]! as { newestOnly?: true };
    site.newestOnly = true;
    try {
      const saved = new Map<string, BoardState>();
      await run(careers({ 1: page(), 2: page() }), saved);
      await run(careers({ 2: page(), 3: page() }), saved, new Date('2026-12-26T12:00:00Z'));
      expect(saved.get(`site:${HOST}`)!.jobs).toHaveLength(3);
    } finally {
      delete site.newestOnly;
    }
  });

  it('reads data with bare tabs and line ends in it, and leaves codes that name no kind of job', () => {
    const html = page({ description: 'Care for patients.@@Nights.', employmentType: ['DP', 'FULL_TIME'] }).replace('@@', '\n\t');
    const job = parseSiteJob(html, employerSite(HOST)!, '2026-12-25')!;
    expect(job.description).toContain('Care for patients. Nights.');
    expect(job.workType).toBe('full-time');
    expect(job.description).toContain('Job type: full-time');
  });

  it('reads a region that carries its country', () => {
    const [place] = parseSiteJob(page({ jobLocation: { address: { addressLocality: 'Denver', addressRegion: 'CO,US', addressCountry: 'US' } } }), employerSite(HOST)!, '2026-12-25')!.locations;
    expect(place).toBe('Denver, CO, United States');
  });

  it('stops when the site asks to slow down, and keeps its jobs when the sitemap breaks', async () => {
    const s = careers({ 1: page(), 2: 429, 3: page() });
    expect((await s.read()).postings).toHaveLength(1);
    expect(s.asked).not.toContain(address(3));
    await expect(careers({}, { sitemap: '<urlset></urlset>' }).read()).rejects.toMatchObject({ status: 500 });
  });

  it('passes over one broken page, and stops when three in a row fail', async () => {
    expect((await careers({ 1: 500, 2: page(), 3: 500, 4: page() }).read()).postings).toHaveLength(2);
    const down = careers({ 1: page(), 2: 500, 3: 500, 4: 500, 5: page() });
    expect((await down.read()).postings).toHaveLength(1);
    expect(down.asked).not.toContain(address(5));
  });

  it('never takes an empty page for a closed job', async () => {
    const saved = new Map<string, BoardState>();
    await run(careers({ 1: page(), 2: page() }), saved);
    const jobs = () => saved.get(`site:${HOST}`)!.jobs.map((j) => j.title);
    expect(jobs()).toHaveLength(2);
    // Two weeks on the pages are asked for again, and the site is sending empty ones.
    await run(careers({ 1: '', 2: '<html><head></head><body></body></html>' }), saved, new Date('2027-01-10T12:00:00Z'));
    expect(jobs()).toHaveLength(2);
    // Three in a row: it wants us slower, so the rest waits for the next run.
    const slow = careers({ 1: page(), 2: '', 3: '', 4: '', 5: page() });
    expect((await slow.read()).postings).toHaveLength(1);
    expect(slow.asked).not.toContain(address(5));
  });

  it('asks for nothing robots.txt closes', async () => {
    const s = careers({ 1: page(), 2: page() });
    expect((await s.read({ allowed: async (u: string) => u !== address(2) })).postings).toHaveLength(1);
    expect(s.asked).not.toContain(address(2));
  });

  it('tells single jobs from the site’s other pages', () => {
    const has = (host: string, url: string) => EMPLOYER_SITES[host]!.job.exec(url)?.[1];
    expect(has('jobs.sportclips.com', 'https://jobs.sportclips.com/jobs/details/michigan//salon-coordinator/salon-coordinator/14545')).toBe('14545');
    expect(has('careers.sunrun.com', 'https://careers.sunrun.com/employment/bakersfield-operations-jobs/21632/8597232/6252001-5332921/4')).toBeUndefined();
    expect(has('careers.lifetime.life', 'https://careers.lifetime.life/job/R-178509/Pickleball-Attendant')).toBe('R-178509');
    expect(has('jobs.firststudentinc.com', 'https://jobs.firststudentinc.com/jobs/view/School-Bus-Driver/Prince-George-British-Columbia-CA/996b84f6/')).toBeUndefined();
    for (const [host, url, id] of [
      ['corporate.target.com', 'https://corporate.target.com/jobs/w27/32/full-time-hourly-warehouse-operations-t0556', 'full-time-hourly-warehouse-operations-t0556'],
      ['jobs.cvshealth.com', 'https://jobs.cvshealth.com/us/en/job/R0775025/Store-Associate', 'R0775025'],
      ['careers.rtx.com', 'https://careers.rtx.com/global/en/job/01852381/Engineer', '01852381'],
      ['jobs.boeing.com', 'https://jobs.boeing.com/job/hazelwood/engineer/185/101852757184', '101852757184'],
      ['careers.l3harris.com', 'https://careers.l3harris.com/en/job/rochester/senior-associate/4832/104990026992', '104990026992'],
      ['careers.fedex.com', 'https://careers.fedex.com/sr-operations-admin/job/P25-363643-2', 'P25-363643-2'],
      ['apply.starbucks.com', 'https://apply.starbucks.com/careers/job/481082091802-shift-supervisor-charlotte-north-carolina-united-states?domain=starbucks.com', '481082091802'],
      ['www.accenture.com', 'https://www.accenture.com/us-en/careers/jobdetails?id=R00374460_en', 'R00374460_en'],
    ] as const)
      expect(has(host, url), url).toBe(id);
    for (const [host, url] of [
      ['jobs.loves.com', 'https://jobs.loves.com/es/maintenance-technician-part-time/job/499215'],
      ['apply.starbucks.com', 'https://apply.starbucks.com/careers/job/481082091803-barista-vancouver-british-columbia-canada?domain=starbucks.com'],
      ['jobs.boeing.com', 'https://jobs.boeing.com/category/engineering-jobs/185/9386/1'],
    ] as const)
      expect(has(host, url), url).toBeUndefined();
    expect(has('jobs.firststudentinc.com', 'https://jobs.firststudentinc.com/jobs/view/Monitor-Aide/Plaistow-New-Hampshire-US/68581dea/')).toBe('68581dea');
  });

  it('gives each site its own lane, one page a second or slower, and links only to it', () => {
    for (const [host, s] of Object.entries(EMPLOYER_SITES)) {
      expect(new URL(s.sitemap).host).toBe(host);
      expect(hostOf({ ats: 'site', slug: host })).toBe(host);
      expect(CRAWL_RATE_GROUPS).toContainEqual({ hostSuffix: host, minIntervalMs: s.everyMs ?? 1000 });
      expect(s.everyMs ?? 1000).toBeGreaterThanOrEqual(1000);
      expect(probeUrl({ ats: 'site', slug: host })).toBe(s.sitemap);
    }
    const p = { sourceJobId: '1', title: 'x', locations: [], description: '', postedAt: null };
    expect(trustedUrl(seed, { ...p, url: address(1) })).toBe(address(1));
    expect(trustedUrl(seed, { ...p, url: 'https://elsewhere.example/job/1' })).toBeNull();
  });

  it('files salon jobs with the stylists', () => {
    for (const t of ['Salon Leader', 'Salon Manager', 'Licensed Assistant Salon Manager', 'Salon Coordinator']) expect(fieldOf(t), t).toBe('hospitality');
  });
});
