import { describe, expect, it } from 'vitest';
import type { IndexedJob } from '@applypilot/crawler/src/types.ts';
import { payOf, toJob, toJobs } from '../src/to-job.ts';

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
  it('a title’s own city is said once, and is read when the posting names no other', () => {
    const job = (title: string, locations: string[], workplace = 'onsite') => {
      const j = toJob({ ...raw(1), title, locations, workplace } as IndexedJob, '2026-12-20');
      return [j.title, j.location, j.place, j.states.join()];
    };
    expect(job('Veterinarian - Dallas, TX', ['Dallas, TX'])).toEqual(['Veterinarian', 'Dallas, TX', 'Dallas, TX', 'TX']);
    expect(job('Veterinarian - Tulsa, OK', ['United States'])).toEqual(['Veterinarian', 'Tulsa, OK', 'Tulsa, OK', 'OK']);
    expect(job('Veterinarian - Tulsa, OK', ['Texas'])[1]).toBe('Texas'); // the two disagree: the board's own field stands
    expect(job('Account Executive - Tulsa, OK', ['United States'], 'remote')[0]).toBe('Account Executive - Tulsa, OK');
    expect(job('Veterinarian - Dallas, TX', ['Dallas, TX', 'Austin, TX'])[0]).toBe('Veterinarian - Dallas, TX');
  });
  it('pay follows today’s rules, not those of the night the posting was read', () => {
    const pay = (description: string, saved: IndexedJob['pay'], ats: IndexedJob['ats'] = 'greenhouse') => payOf({ ats, title: 'Clerk', description, pay: saved });
    const year = (min: number, max = min) => ({ min, max, period: 'year' as const });
    expect(pay('Pay Range $20—$25 USD', null)).toEqual({ min: 20, max: 25, period: 'hour' });
    expect(pay('The salary range is $196,000 to $245,000 CAD.', year(196_000))).toBeNull();
    expect(pay('You close deals of $100k to $500k.', year(100_000, 500_000))).toBeNull();
    expect(pay('Base is between $70,000 and $90,000/year.', year(70_000))).toEqual(year(70_000, 90_000));
    // Found past the part of a long posting that is saved, or given by the board as its own field: it stands.
    expect(pay('We are a friendly team.', year(80_000))).toEqual(year(80_000));
    expect(pay('Earn $25 an hour.', year(80_000), 'lever')).toEqual(year(80_000));
    expect(pay('', year(80_000))).toEqual(year(80_000));
  });
  it('a posting that can’t be read fails the build instead of losing jobs', async () => {
    const raws = [...Array.from({ length: 1_500 }, (_, i) => raw(i)), { ...raw(1), locations: null } as unknown as IndexedJob];
    await expect(toJobs(raws, '2026-12-20', 2)).rejects.toThrow();
  });
});
