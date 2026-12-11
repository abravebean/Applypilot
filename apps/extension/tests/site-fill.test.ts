import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { FILLABLE_HOSTS, SITE_JOB_ID } from '@applypilot/web/src/shared.ts';
import { refreshFeed } from '../src/feed.ts';
import { fillPayload } from '../src/fill-context.ts';
import { SITE } from '../src/index-feed.ts';
import { getConfig, saveSetup } from '../src/profile.ts';
import { pickFromSite } from '../src/site-fill.ts';
import { SITE_JOB_ID as CONTENT_ID } from '../src/content/site.ts';
import { getJobs, memoryKV } from '../src/store.ts';
import { boardFetch, nurseSetup, type SiteJob } from './helpers.ts';

const http = (f: typeof fetch) => new PoliteHttp({ userAgent: 'test', minIntervalMs: 0, fetchImpl: f, sleep: async () => {} });
const RN = 'Active Colorado RN license. 2+ years of acute care. BLS and ACLS. Patient assessment, IV therapy, Epic EHR.';
const SITE_JOBS: SiteJob[] = [
  // Not one of her titles: she picked it on the website herself.
  { job: { id: 'pct77abc', title: 'Patient Care Technician', company: 'UCHealth', location: 'Aurora, CO', states: ['CO'] }, description: `${RN} Patient care technician on a busy unit.`, url: 'https://job-boards.greenhouse.io/uchealth/jobs/77' },
  { job: { id: 'wday12ab', title: 'Registered Nurse', company: 'Big Hospital', location: 'Denver, CO', states: ['CO'] }, description: RN, url: 'https://bighospital.wd1.myworkdayjobs.com/Careers/job/RN_R1', ats: 'workday' },
  // The same posting her named company's board already gave.
  { job: { id: 'dh101abc', title: 'Registered Nurse - Telemetry', company: 'Denver Health', location: 'Denver, CO', states: ['CO'] }, description: RN, url: 'https://job-boards.greenhouse.io/denverhealth/jobs/101' },
];
// Its file only: not in the site's list, so the feed never brings it in by itself.
const fetcher = () => {
  const f = boardFetch(undefined, []);
  const files = new Map(SITE_JOBS.map((s) => [`${SITE}/d/${s.job.id}.json`, s]));
  const wrapped = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const s = files.get(url);
    if (s) {
      f.calls.push(url);
      return Response.json({ moreLocations: 0, country: 'us', workplace: 'onsite', field: 'healthcare', level: 'mid', pay: null, posted: '2026-12-08', skills: [], yearsMin: null, place: '', otherPlaces: [], ...s.job, locations: [s.job.location], description: s.description, url: s.url, ats: s.ats ?? 'greenhouse' });
    }
    return f(input as string, init);
  }) as typeof fetch;
  return Object.assign(wrapped, { calls: f.calls });
};

async function setUp() {
  const kv = memoryKV();
  await saveSetup(kv, await nurseSetup());
  return kv;
}

describe('"Fill with extension" on a website job page', () => {
  it('keeps the job in her list and gives back only the company form to open', async () => {
    const kv = await setUp();
    const r = await pickFromSite(kv, http(fetcher()), 'pct77abc', new Date('2026-12-08T12:00:00Z'));
    expect(r).toEqual({ ok: true, url: 'https://job-boards.greenhouse.io/uchealth/jobs/77', jobId: 'index:pct77abc' });
    const job = (await getJobs(kv))['index:pct77abc']!;
    expect(job).toMatchObject({ title: 'Patient Care Technician', company: 'UCHealth', source: 'greenhouse', status: 'new', fromSite: true });
    expect(job.ranking.score).toBeGreaterThan(0);
  });

  it('then the filler on that form has her tailored resume for it', async () => {
    const kv = await setUp();
    await pickFromSite(kv, http(fetcher()), 'pct77abc');
    const p = await fillPayload(kv, 'https://job-boards.greenhouse.io/uchealth/jobs/77');
    expect(p.ok && p.job).toMatchObject({ id: 'index:pct77abc', company: 'UCHealth' });
    expect(p.ok && p.resume?.name).toBe('Maria-Lopez-Resume-UCHealth.pdf');
  });

  it('stays in her list on the next refresh, though it is not one of her titles', async () => {
    const kv = await setUp();
    await pickFromSite(kv, http(fetcher()), 'pct77abc');
    // Next day the site lists it (so it is not "gone"), but it doesn't match her titles.
    const listed = boardFetch(undefined, [SITE_JOBS[0]!]);
    await refreshFeed(kv, (await getConfig(kv))!, http(listed));
    expect((await getJobs(kv))['index:pct77abc']?.status).toBe('new');
  });

  it('the same posting she already has from the company board is not stored twice', async () => {
    const kv = await setUp();
    await refreshFeed(kv, (await getConfig(kv))!, http(boardFetch()));
    const r = await pickFromSite(kv, http(fetcher()), 'dh101abc');
    expect(r).toMatchObject({ ok: true, jobId: 'greenhouse:101' });
    expect((await getJobs(kv))['index:dh101abc']).toBeUndefined();
    const p = await fillPayload(kv, 'https://job-boards.greenhouse.io/denverhealth/jobs/101');
    expect(p.ok && p.resume).toBeTruthy(); // exactly one match, so the resume is attached
  });

  it('says plainly when it can\'t: not set up, a form it can\'t fill, a bad id, a job file it can\'t read', async () => {
    const f = fetcher();
    expect(await pickFromSite(memoryKV(), http(f), 'pct77abc')).toMatchObject({ ok: false, reason: 'setup' });
    const kv = await setUp();
    expect(await pickFromSite(kv, http(f), 'wday12ab')).toMatchObject({ ok: false, reason: 'not-fillable' });
    expect(await pickFromSite(kv, http(f), '../../evil')).toMatchObject({ ok: false, reason: 'bad-id' });
    expect(await pickFromSite(kv, http(f), 'nosuchjob1')).toMatchObject({ ok: false, reason: 'unavailable' });
    expect(f.calls.some((u) => u.includes('evil'))).toBe(false);
    expect(Object.keys(await getJobs(kv))).toEqual([]);
  });
});

describe('the extension and the website agree', () => {
  const manifest = JSON.parse(readFileSync('static/manifest.json', 'utf8')) as { content_scripts: Array<{ matches: string[]; js: string[] }>; host_permissions: string[] };
  it('the form filler runs on exactly the hosts the website offers the button for', () => {
    const filler = manifest.content_scripts.find((c) => c.js.includes('content/filler.js'))!;
    expect(filler.matches.map((m) => new URL(m.replace('*', 'x')).hostname).sort()).toEqual([...FILLABLE_HOSTS].sort());
  });
  it('the site script runs only on the website\'s job pages, and the id rule is the same', () => {
    const site = manifest.content_scripts.find((c) => c.js.includes('content/site.js'))!;
    expect(site.matches).toEqual([`${SITE}/job/*`]);
    expect(manifest.host_permissions).toContain(`${SITE}/*`);
    expect(CONTENT_ID.source).toBe(SITE_JOB_ID.source);
  });
});
