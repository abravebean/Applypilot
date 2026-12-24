import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { CRAWL_RATE_GROUPS, WORKERS_PER_HOST } from '../src/rates.ts';
import { hostOf } from '../src/sources/index.ts';

describe('crawler rate groups', () => {
  const http = new PoliteHttp({ userAgent: 'test', minIntervalMs: 350, groups: CRAWL_RATE_GROUPS });
  it.each([
    ['acme.recruitee.com', 'recruitee.com'],
    ['acme.bamboohr.com', 'bamboohr.com'],
    ['acme.breezy.hr', 'breezy.hr'],
    ['acme.jobs.personio.de', 'jobs.personio.de'],
    ['acme.jobs.personio.com', 'jobs.personio.com'],
    ['acme.teamtailor.com', 'teamtailor.com'],
    ['acme.applytojob.com', 'applytojob.com'],
    ['api.gem.com', 'api.gem.com'],
    ['example.myworkdayjobs.com', 'myworkdayjobs.com'],
  ])('%s shares one slow lane (>= 1 s)', (host, key) => {
    const b = http.bucketFor(host);
    expect(b.key).toBe(key);
    expect(b.intervalMs).toBeGreaterThanOrEqual(1000);
  });
  it('keeps Workable at one request a second', () => {
    expect(http.bucketFor('apply.workable.com')).toEqual({ key: 'apply.workable.com', intervalMs: 1000 });
  });
  it('leaves other hosts at the default pace', () => {
    expect(http.bucketFor('boards-api.greenhouse.io').intervalMs).toBe(350);
  });
  it('reads Oracle, where each employer has its own site, at two a second over all of them', () => {
    expect(http.bucketFor('acme.fa.us2.oraclecloud.com')).toEqual({ key: 'oraclecloud.com', intervalMs: 500 });
  });
  it('never has more requests waiting than the bot page says', () => {
    const page = readFileSync(new URL('../../web/src/build.ts', import.meta.url), 'utf8');
    expect(page).toContain('at most two requests in flight per job-board provider (four across Oracle,');
    for (const [host, n] of Object.entries(WORKERS_PER_HOST)) expect([host, n]).toEqual([host, host === 'oraclecloud.com' ? 4 : 2]);
    // Each is the lane its boards are read in, or the number would do nothing.
    const lanes = (['greenhouse', 'lever', 'ashby', 'breezy', 'jazzhr', 'isolved', 'oracle'] as const).map((ats) => hostOf({ ats, slug: 'acme' }));
    for (const lane of lanes) expect(WORKERS_PER_HOST[lane], lane).toBeGreaterThan(1);
  });
});
