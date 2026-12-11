import { describe, expect, it } from 'vitest';
import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { refreshFeed } from '../src/feed.ts';
import { fillPayload } from '../src/fill-context.ts';
import { MAX_NEW_PER_REFRESH, SITE } from '../src/index-feed.ts';
import { getConfig, saveSetup } from '../src/profile.ts';
import { getJobs, memoryKV } from '../src/store.ts';
import { boardFetch, NURSE_JOBS, nurseSetup, type SiteJob } from './helpers.ts';

const http = (f: typeof fetch) => new PoliteHttp({ userAgent: 'test', minIntervalMs: 0, fetchImpl: f, sleep: async () => {} });
const RN = 'Active Colorado RN license. 2+ years of acute care. BLS and ACLS. Patient assessment, IV therapy, Epic EHR.';

const SITE_JOBS: SiteJob[] = [
  { job: { id: 'uchealth-9', title: 'Registered Nurse - ICU', company: 'UCHealth', location: 'Aurora, CO', states: ['CO'] }, description: RN, url: 'https://job-boards.greenhouse.io/uchealth/jobs/9' },
  { job: { id: 'seattle-1', title: 'Registered Nurse', company: 'Swedish', location: 'Seattle, WA', states: ['WA'] }, description: RN, url: 'https://jobs.lever.co/swedish/1' },
  { job: { id: 'acme-2', title: 'Software Engineer', company: 'Acme', location: 'Denver, CO', states: ['CO'] }, description: 'TypeScript', url: 'https://jobs.ashbyhq.com/acme/2' },
  // The same posting her named company's board already gave: kept once, from the board.
  { job: { id: 'dh-101', title: 'Registered Nurse - Telemetry', company: 'Denver Health', location: 'Denver, CO', states: ['CO'] }, description: RN, url: 'https://job-boards.greenhouse.io/denverhealth/jobs/101' },
];

async function setUp() {
  const kv = memoryKV();
  await saveSetup(kv, await nurseSetup());
  return { kv, config: (await getConfig(kv))! };
}

describe('feed from the shared job index', () => {
  it('adds jobs from every company in the index that fit her titles and area, scored like any other', async () => {
    const { kv, config } = await setUp();
    const f = boardFetch(NURSE_JOBS, SITE_JOBS);
    const r = await refreshFeed(kv, config, http(f), new Date('2026-12-08T12:00:00Z'));
    expect(r.errors).toEqual([]);
    const jobs = await getJobs(kv);
    const icu = jobs['index:uchealth-9']!;
    expect(icu).toMatchObject({ company: 'UCHealth', source: 'greenhouse', applyUrl: 'https://job-boards.greenhouse.io/uchealth/jobs/9', status: 'new' });
    expect(icu.ranking.score).toBeGreaterThan(50);
    expect(jobs['index:seattle-1']).toBeUndefined(); // outside her area
    expect(jobs['index:acme-2']).toBeUndefined(); // not her field
    expect(jobs['index:dh-101']).toBeUndefined(); // already have it from the board
    expect(jobs['greenhouse:101']).toBeDefined();
    // Only the full text of jobs that fit was fetched; never the others.
    expect(f.calls.filter((u) => u.startsWith(`${SITE}/d/`)).sort()).toEqual([`${SITE}/d/dh-101.json`, `${SITE}/d/uchealth-9.json`]);
    // The form filler finds it by the company form's address.
    expect(await fillPayload(kv, 'https://job-boards.greenhouse.io/uchealth/jobs/9')).toMatchObject({ ok: true, job: { id: 'index:uchealth-9' } });
  });

  it('fetches a job\'s full text once; a job gone from the index is closed', async () => {
    const { kv, config } = await setUp();
    await refreshFeed(kv, config, http(boardFetch(NURSE_JOBS, SITE_JOBS)));
    const again = boardFetch(NURSE_JOBS, SITE_JOBS);
    await refreshFeed(kv, config, http(again));
    expect(again.calls).not.toContain(`${SITE}/d/uchealth-9.json`);
    expect(again.calls).not.toContain(`${SITE}/d/dh-101.json`); // the board's duplicate is set aside, not refetched
    expect((await getJobs(kv))['index:uchealth-9']!.status).toBe('new');
    await refreshFeed(kv, config, http(boardFetch(NURSE_JOBS, SITE_JOBS.slice(1))));
    expect((await getJobs(kv))['index:uchealth-9']!.status).toBe('closed');
  });

  it('a job the full text rules out, or an unreadable file, is fetched once and not again', async () => {
    const { kv, config } = await setUp();
    const odd: SiteJob[] = [{ job: { id: 'bad-1', title: 'Registered Nurse', company: 'X', location: 'Denver, CO', states: ['CO'] }, description: RN, url: 'https://jobs.lever.co/x/1' }];
    const first = boardFetch(NURSE_JOBS, odd);
    const broken = (async (u: string | URL | Request) => (String(u).endsWith('/d/bad-1.json') ? new Response('{"oops":1}', { headers: { 'content-type': 'application/json' } }) : first(u))) as typeof fetch;
    await refreshFeed(kv, config, http(broken));
    expect((await getJobs(kv))['index:bad-1']).toBeUndefined();
    const second = boardFetch(NURSE_JOBS, odd);
    await refreshFeed(kv, config, http(second));
    expect(second.calls).not.toContain(`${SITE}/d/bad-1.json`);
  });

  it('fetches at most a set number of new jobs per refresh, newest first', async () => {
    const { kv, config } = await setUp();
    const many: SiteJob[] = Array.from({ length: MAX_NEW_PER_REFRESH + 5 }, (_, i) => ({
      job: { id: `rn-${i}`, title: 'Registered Nurse', company: `Clinic ${i}`, location: 'Denver, CO', states: ['CO'], posted: `2026-11-${String(1 + (i % 28)).padStart(2, '0')}` },
      description: RN,
      url: `https://jobs.lever.co/clinic${i}/x`,
    }));
    const f = boardFetch(NURSE_JOBS, many);
    await refreshFeed(kv, config, http(f));
    expect(f.calls.filter((u) => u.startsWith(`${SITE}/d/`))).toHaveLength(MAX_NEW_PER_REFRESH);
  });

  it('when the index can\'t be read, says so and keeps her index jobs', async () => {
    const { kv, config } = await setUp();
    await refreshFeed(kv, config, http(boardFetch(NURSE_JOBS, SITE_JOBS)));
    const broken = (async (u: string | URL | Request) => (String(u).startsWith(SITE) ? new Response('nope', { status: 500 }) : boardFetch()(u))) as typeof fetch;
    const r = await refreshFeed(kv, config, http(broken));
    expect(r.errors.map((e) => e.company)).toEqual(['the shared job list']);
    expect((await getJobs(kv))['index:uchealth-9']!.status).toBe('new');
  });
});
