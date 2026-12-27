import { describe, expect, it } from 'vitest';
import { SHARED, TRIES, downSystems, politely } from '../src/systems.ts';
import type { Ats, Seed } from '../src/types.ts';

const boards = (ats: Ats, n: number = TRIES): [Ats, Seed[]] => [ats, Array.from({ length: n }, (_, i) => ({ ats, slug: `co${i}`, name: `Co ${i}` }))];

describe('a job system that is down', () => {
  it('is one where every board asked for answers with a server error', async () => {
    expect(await downSystems(new Map([boards('gem'), boards('lever')]), async (url) => (url.includes('gem.com') ? 503 : 200))).toEqual(['gem']);
  });
  it('is up as soon as one board answers, and is not asked again', async () => {
    let asked = 0;
    expect(await downSystems(new Map([boards('gem')]), async () => (++asked === 2 ? 200 : 503))).toEqual([]);
    expect(asked).toBe(2);
  });
  it('is not judged by a refusal, a closed board, robots.txt or a network failure here', async () => {
    for (const said of [429, 403, 404, null]) expect(await downSystems(new Map([boards('workable')]), async () => said)).toEqual([]);
  });
  it('is not judged by a handful of employers', async () => {
    expect(await downSystems(new Map([boards('hireology', TRIES - 1)]), async () => 500)).toEqual([]);
  });
  it('is only one all its employers share', () => {
    for (const own of ['workday', 'oracle', 'site'] as const) expect(SHARED).not.toContain(own);
    // Each employer has an address of its own there, yet all of them went down at once on Dec 27, 2026.
    expect(SHARED).toContain('isolved');
  });
  it('is asked at its robots.txt first, whose own server error is the answer', async () => {
    const asked: string[] = [];
    const answers = (robots: Response, board: number) => async (url: string) => (asked.push(url), url.endsWith('/robots.txt') ? robots.clone() : new Response('', { status: board }));
    const ask = (robots: Response, board = 200) => politely({}, '2026-12-27', answers(robots, board), 0)('https://acme.isolvedhire.com/jobs/');
    expect(await ask(new Response('Unexpected Downtime', { status: 503 }))).toBe(503);
    expect(asked).toEqual(['https://acme.isolvedhire.com/robots.txt']);
    expect(await ask(new Response('User-agent: *\nDisallow: /'), 503)).toBe(null);
    expect(await ask(new Response('', { status: 404 }), 503)).toBe(503);
    expect(await ask(new Response('User-agent: *\nAllow: /'))).toBe(200);
  });
});
