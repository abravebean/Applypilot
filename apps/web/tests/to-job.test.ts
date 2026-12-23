import { describe, expect, it } from 'vitest';
import type { IndexedJob } from '@applypilot/crawler/src/types.ts';
import { toJob, toJobs } from '../src/to-job.ts';

const raw = (i: number): IndexedJob =>
  ({
    id: `job${i}`, title: i % 2 ? `Registered Nurse ${i}` : `Software Engineer ${i}`, company: `Acme ${i % 7}`, board: 'greenhouse:acme', ats: 'greenhouse', url: 'https://boards.greenhouse.io/acme/jobs/1',
    locations: [i % 3 ? 'Dallas, TX' : 'Remote'], description: `Acme ${i % 7} is a leader.\nRequirements\n- ${i % 2 ? 'RN license and BLS' : 'Python and SQL'}\n- No visa sponsorship is available`, workplace: 'onsite', field: 'other', level: 'mid', pay: null, postedAt: '2026-12-01', firstSeen: '2026-12-01', lastSeen: '2026-12-20', yearsMin: null,
  }) as unknown as IndexedJob;

describe('reading postings for the build', () => {
  it('shared between workers, the jobs come back the same and in the same order', async () => {
    const raws = Array.from({ length: 2_500 }, (_, i) => raw(i)); // three batches, one short
    const alone = await toJobs(raws, '2026-12-20', 0);
    expect(alone.map((j) => j.id)).toEqual(raws.map((r) => r.id));
    expect(alone[1]).toEqual(toJob(raws[1]!, '2026-12-20'));
    expect(alone[0]!.skills).toEqual(expect.arrayContaining(['python', 'sql']));
    expect(await toJobs(raws, '2026-12-20', 2)).toEqual(alone);
  });
  it('a posting that can’t be read fails the build instead of losing jobs', async () => {
    const raws = [...Array.from({ length: 1_500 }, (_, i) => raw(i)), { ...raw(1), locations: null } as unknown as IndexedJob];
    await expect(toJobs(raws, '2026-12-20', 2)).rejects.toThrow();
  });
});
