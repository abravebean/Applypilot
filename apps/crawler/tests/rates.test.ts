import { describe, expect, it } from 'vitest';
import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { CRAWL_RATE_GROUPS } from '../src/rates.ts';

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
});
