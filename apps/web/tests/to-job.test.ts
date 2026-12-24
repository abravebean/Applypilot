import { describe, expect, it } from 'vitest';
import type { IndexedJob } from '@applypilot/crawler/src/types.ts';
import { FLAG } from '../src/shared.ts';
import { payOf, placesShown, toJob, toJobs, sanePay, yearsOf } from '../src/to-job.ts';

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
    expect(job('Now Hiring in Tulsa, OK: Technician, We Train You', ['All of New York State'])[1]).toBe('Tulsa, OK');
  });
  it('keeps the pay of a posting cut short, where the pay line lost its heading', () => {
    const pay = { min: 17, max: 20, period: 'hour' as const };
    const cut = (end: string, start = 'We care for families') => payOf({ ats: 'greenhouse', title: 'Behavior Technician', description: `${start}…\n${end}`, pay });
    expect(cut('$17—$20 USD')).toEqual(pay);
    expect(cut('Sign-on bonuses and gift cards for our team members come to $17 or $20 for every friend you refer')).toBeNull();
    expect(cut('$17—$20 USD', 'Lunch worth $17')).toBeNull();
    expect(cut('We are committed to fair pay', 'Pay is $17 per hour -')).toEqual({ ...pay, max: 17 });
    expect(cut('We are committed to fair pay', 'The hourly pay range is $17 -')).toEqual(pay);
  });
  it('says when a lone amount is the most or the least a posting offers', () => {
    const flags = (description: string) => (toJob({ ...raw(1), title: 'Sales Associate', description } as IndexedJob, '2026-12-20').flags ?? 0) & (FLAG.payMost | FLAG.payLeast);
    expect(flags('Earn up to $100 per hour!')).toBe(FLAG.payMost);
    expect(flags('Pay starts at $22 per hour.')).toBe(FLAG.payLeast);
    expect(flags('Pay: $22 per hour.')).toBe(0);
  });
  it('a painter a board calls remote works in the town, on the list and on the job’s page', () => {
    const painter = { ...raw(1), title: 'Professional Painter', locations: ['Tampa, Florida, United States', 'Remote (United States)'], workplace: 'remote' } as IndexedJob;
    const j = toJob(painter, '2026-12-20');
    expect([j.workplace, j.place, j.moreLocations]).toEqual(['onsite', 'Tampa, FL', 0]);
    expect(placesShown(painter)).toEqual([j.location]);
    const analyst = { ...painter, title: 'Data Analyst' };
    expect(toJob(analyst, '2026-12-20').workplace).toBe('remote');
    expect(placesShown(analyst)).toHaveLength(2);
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

describe('pay worth showing', () => {
  const year = (min: number, max: number) => ({ min, max, period: 'year' as const });
  const hour = (min: number, max: number) => ({ min, max, period: 'hour' as const });
  it('leaves out slips and ranges that say nothing', () => {
    expect(sanePay(year(60_000, 960_000), 'healthcare')).toBeNull();
    expect(sanePay(year(50_000, 1_000_000), 'sales')).toBeNull();
    expect(sanePay(hour(19, 221), 'admin')).toBeNull();
    expect(sanePay(hour(250, 250), 'trades')).toBeNull();
    expect(sanePay(year(750_000, 750_000), 'engineering')).toBeNull();
  });
  it('keeps high pay where it is real', () => {
    for (const [p, f] of [[hour(150, 250), 'healthcare'], [year(500_000, 850_000), 'science'], [year(400_000, 1_000_000), 'sales'], [hour(16, 40), 'hospitality'], [year(35_000, 150_000), 'sales'], [year(238_000, 561_000), 'education'], [hour(200, 350), 'support']] as const) expect(sanePay(p, f)).toEqual(p);
    expect(sanePay(null, 'sales')).toBeNull();
  });
});

describe('years of experience', () => {
  const years = (title: string, description: string, yearsMin: number | null) => yearsOf({ title, description, yearsMin } as IndexedJob);
  it('are read again at each build, unless the text was cut or never read', () => {
    expect(years('Analyst', 'With over 15 years of proven success, we grow. You have 2 years of experience.', 15)).toBe(2);
    expect(years('Analyst', 'We help people…\nSponsorship is not offered', 6)).toBe(6);
    expect(years('Analyst', '', 3)).toBe(3);
  });
  it('an entry-level job listed with its higher rungs asks for none of theirs', () => {
    const both = '- Entry-level Technician: learn repairs\n- Experienced Technician (min 5 years of professional experience): heavy engine work';
    expect(years('Entry-level Auto Technician', both, 5)).toBeNull();
    expect(years('Auto Technician', both, 5)).toBe(5);
  });
});
