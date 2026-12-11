import { describe, expect, it } from 'vitest';
import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { WORKDAY_MAX_DETAILS } from '@applypilot/core/discovery/sources/workday.ts';
import { employerKey, refreshFeed } from '../src/feed.ts';
import { addWorkdaySite, getConfig, getSetup, saveSetup } from '../src/profile.ts';
import { getJobs, memoryKV } from '../src/store.ts';
import { boardFetch, nurseSetup } from './helpers.ts';

/** A fictional hospital's Workday career site, as its own search page reads it, behind the usual boards. */
const HOST = 'https://saintluke.wd1.myworkdayjobs.com';
const API = `${HOST}/wday/cxs/saintluke/Careers`;
const RN = '<p>Active Colorado RN license. 2+ years of acute care. BLS and ACLS. Patient assessment, IV therapy, Epic EHR.</p>';

function workdayFetch(postings: Array<{ title: string; path: string; where?: string }>, robots = 'User-agent: *\nAllow: /') {
  const boards = boardFetch();
  const calls: string[] = [];
  const f = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith(HOST)) return boards(input as string);
    calls.push(`${init?.method ?? 'GET'} ${url}`);
    if (url === `${HOST}/robots.txt`) return new Response(robots);
    if (url === `${API}/jobs`) {
      const { offset, limit } = JSON.parse(String(init?.body));
      return Response.json({ total: postings.length, jobPostings: postings.slice(offset, offset + limit).map((p) => ({ title: p.title, externalPath: p.path, locationsText: p.where ?? 'Denver, CO', postedOn: 'Posted Today' })) });
    }
    const p = postings.find((x) => url === `${API}${x.path}`);
    if (!p) return new Response('{}', { status: 404 });
    return Response.json({ jobPostingInfo: { title: p.title, jobDescription: RN, location: p.where ?? 'Denver, CO', startDate: '2026-12-07' } });
  }) as typeof fetch;
  return { f, calls };
}

const http = (f: typeof fetch) => new PoliteHttp({ userAgent: 'test', minIntervalMs: 0, groups: [], fetchImpl: f, sleep: async () => {} });
const NOW = new Date('2026-12-08T12:00:00Z');

async function withWorkday() {
  const kv = memoryKV();
  await saveSetup(kv, await nurseSetup([]));
  await addWorkdaySite(kv, "Saint Luke's (fictional)", `${HOST}/en-US/Careers`);
  return { kv, config: (await getConfig(kv))! };
}

describe('Workday career sites she names, read from her own browser', () => {
  it('adds a site from its link, once, and refuses anything that is not a Workday career site', async () => {
    const { kv } = await withWorkday();
    const s = (await getSetup(kv))!;
    expect(s.targets.employers).toEqual([{ name: "Saint Luke's (fictional)", ats: 'workday', workday: { host: 'saintluke.wd1.myworkdayjobs.com', tenant: 'saintluke', site: 'Careers' } }]);
    await addWorkdaySite(kv, 'Same place again', `${HOST}/Careers/job/Denver/RN_R1`);
    expect((await getSetup(kv))!.targets.employers).toHaveLength(1);
    await expect(addWorkdaySite(kv, 'Nope', 'https://www.linkedin.com/jobs/view/1')).rejects.toThrow(/Workday/);
    await expect(addWorkdaySite(kv, '', `${HOST}/Careers`)).rejects.toThrow(/name/);
    expect(employerKey(s.targets.employers[0]!)).toBe('workday:saintluke.wd1.myworkdayjobs.com/Careers');
  });

  it('finds her jobs on it, scores them, and never opens jobs outside her titles', async () => {
    const { kv, config } = await withWorkday();
    const { f, calls } = workdayFetch([
      { title: 'Registered Nurse - ICU', path: '/job/Denver-CO/RN-ICU_R100' },
      { title: 'Accountant', path: '/job/Denver-CO/Accountant_R101' },
      { title: 'Registered Nurse - Days', path: '/job/Seattle-WA/RN_R102', where: 'Seattle, WA' },
    ]);
    const r = await refreshFeed(kv, config, http(f), NOW);
    expect(r.errors).toEqual([]);
    const jobs = await getJobs(kv);
    const icu = jobs['workday:saintluke/Careers/job/Denver-CO/RN-ICU_R100']!;
    expect(icu).toMatchObject({ company: "Saint Luke's (fictional)", source: 'workday', status: 'new', postedAt: '2026-12-07', applyUrl: `${HOST}/Careers/job/Denver-CO/RN-ICU_R100` });
    expect(icu.ranking.score).toBeGreaterThan(50);
    expect(Object.keys(jobs).filter((id) => id.startsWith('workday:'))).toHaveLength(1); // Seattle is outside her area
    expect(calls[0]).toBe(`GET ${HOST}/robots.txt`);
    expect(calls.some((c) => c.includes('Accountant'))).toBe(false);
  });

  it('does not open a job page again on the next refresh', async () => {
    const { kv, config } = await withWorkday();
    const { f, calls } = workdayFetch([{ title: 'Registered Nurse - ICU', path: '/job/Denver-CO/RN-ICU_R100' }]);
    await refreshFeed(kv, config, http(f), NOW);
    calls.length = 0;
    const again = await refreshFeed(kv, config, http(f), NOW);
    expect(again.kept).toBe(1);
    expect(calls.filter((c) => c.startsWith('GET') && c.includes('/job/'))).toEqual([]);
  });

  it('a read that stopped at its limit closes nothing it did not see', async () => {
    const { kv, config } = await withWorkday();
    const many = Array.from({ length: WORKDAY_MAX_DETAILS + 3 }, (_, i) => ({ title: `Registered Nurse ${i}`, path: `/job/Denver-CO/RN_R${i}` }));
    await refreshFeed(kv, config, http(workdayFetch(many).f), NOW);
    expect(Object.keys(await getJobs(kv))).toHaveLength(WORKDAY_MAX_DETAILS);
    // Next time the site lists newer jobs first and the read stops at its limit again: the earlier ones may
    // still be open further down, so nothing is closed.
    const newer = Array.from({ length: WORKDAY_MAX_DETAILS + 1 }, (_, i) => ({ title: `Registered Nurse ${i}`, path: `/job/Denver-CO/RN_N${i}` }));
    const r = await refreshFeed(kv, config, http(workdayFetch(newer).f), NOW);
    expect(r.closed).toBe(0);
    expect(Object.values(await getJobs(kv)).filter((j) => j.status === 'new')).toHaveLength(2 * WORKDAY_MAX_DETAILS);
  });

  it('when the job is really gone from a full read, it closes', async () => {
    const { kv, config } = await withWorkday();
    await refreshFeed(kv, config, http(workdayFetch([{ title: 'Registered Nurse - ICU', path: '/job/Denver-CO/RN-ICU_R100' }]).f), NOW);
    const r = await refreshFeed(kv, config, http(workdayFetch([]).f), NOW);
    expect(r.closed).toBe(1);
  });

  it('a robots.txt that says no stops the read, says why, and keeps her jobs', async () => {
    const { kv, config } = await withWorkday();
    await refreshFeed(kv, config, http(workdayFetch([{ title: 'Registered Nurse - ICU', path: '/job/Denver-CO/RN-ICU_R100' }]).f), NOW);
    const { f, calls } = workdayFetch([], 'User-agent: *\nDisallow: /');
    const r = await refreshFeed(kv, config, http(f), NOW);
    expect(r.errors[0]).toMatchObject({ company: "Saint Luke's (fictional)", error: expect.stringMatching(/robots\.txt/) });
    expect(calls).toEqual([`GET ${HOST}/robots.txt`]);
    expect(r.closed).toBe(0);
    expect(Object.values(await getJobs(kv)).filter((j) => j.status === 'new')).toHaveLength(1);
  });
});
