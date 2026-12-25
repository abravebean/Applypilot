import { describe, expect, it } from 'vitest';
import { SHARED, TRIES, downSystems } from '../src/systems.ts';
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
    for (const own of ['workday', 'oracle', 'isolved', 'site'] as const) expect(SHARED).not.toContain(own);
  });
});
