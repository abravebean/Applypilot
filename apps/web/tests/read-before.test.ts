import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { IndexedJob } from '@applypilot/crawler/src/types.ts';
import { loadLines, readerHash, saveLines, type Line } from '../src/read-before.ts';
import { ownWords } from '../src/own-words.ts';
import { placesShown, toJobs } from '../src/to-job.ts';

const DAY = '2026-12-20';
const raw = (i: number, more: Partial<IndexedJob> = {}): IndexedJob =>
  ({
    id: `job${i}`, title: i % 2 ? `Registered Nurse ${i}` : `Software Engineer ${i}`, company: `Acme ${i % 7}`, board: `greenhouse:acme${i % 9}`, ats: 'greenhouse', url: 'https://boards.greenhouse.io/acme/jobs/1',
    locations: [i % 3 ? 'Dallas, TX' : 'Remote'], description: `Acme ${i % 7} is a leader.\nRequirements\n- ${i % 2 ? 'RN license and BLS' : 'Python and SQL'}\n- "Quotes",\ttabs &amp; signs`, workplace: 'onsite', field: 'other', level: 'mid', pay: null,
    postedAt: '2026-12-01', firstSeen: '2026-12-01', firstSeenIsNew: true, lastSeen: DAY, yearsMin: null, ...more,
  }) as unknown as IndexedJob;

describe('what the last build read from each posting', () => {
  it('is used only for a posting that is the same, and gives the same jobs', async () => {
    const raws = Array.from({ length: 40 }, (_, i) => raw(i));
    const kept = new Map<string, Line>();
    const places = new Map<string, string[]>();
    const first = await toJobs(raws, DAY, 0, { before: kept, places });
    expect(first).toEqual(await toJobs(raws, DAY, 0));
    const dir = mkdtempSync(join(tmpdir(), 'before-'));
    saveLines(dir, 'code1', kept);
    const before = loadLines(dir, 'code1');
    expect(before).toEqual(kept);

    // A mark on every line shows which ones are taken from the file.
    for (const [id, [hash, job]] of before) before.set(id, [hash, job.replace(/"title":"[^"]*"/, '"title":"FROM THE FILE"')]);
    const next = [...raws.slice(2).map((r) => ({ ...r, lastSeen: '2026-12-21' })), raw(1, { title: 'Dental Hygienist' }), raw(99)];
    const again = new Map<string, string[]>();
    const jobs = await toJobs(next, '2026-12-21', 0, { before, places: again });
    for (const r of next) expect(again.get(r.id)).toEqual(placesShown(r));
    expect(places.size).toBe(40);
    expect(jobs.filter((j) => j.title === 'FROM THE FILE')).toHaveLength(38); // seen again a day later is not a change
    expect(jobs.slice(38).map((j) => j.title)).toEqual(['Dental Hygienist', 'Registered Nurse 99']);
    expect([...before.keys()].sort()).toEqual(next.map((r) => r.id).sort()); // closed jobs are not kept for ever
    expect(loadLines(dir, 'code2').size).toBe(0); // other code read them
  });

  it('counts a posting date only once its day has come, whichever build read it', async () => {
    const ahead = [raw(1, { postedAt: '2026-12-22', firstSeenIsNew: false })];
    const kept = new Map<string, Line>();
    expect((await toJobs(ahead, DAY, 0, { before: kept }))[0]!.posted).toBe('');
    // The job was already listed on December 1, so that day stands and not the later one its board gives.
    expect((await toJobs(ahead, '2026-12-22', 0, { before: kept }))[0]!.posted).toBe('2026-12-01');
  });

  it('gives the same jobs shared between workers', async () => {
    const raws = Array.from({ length: 2_500 }, (_, i) => raw(i));
    const kept = new Map<string, Line>();
    const alone = await toJobs(raws, DAY, 0);
    expect(await toJobs(raws, DAY, 2, { before: kept })).toEqual(alone);
    const lines = [...kept.values()];
    expect(await toJobs(raws, DAY, 2, { before: kept })).toEqual(alone);
    expect([...kept.values()].every((l, i) => l === lines[i])).toBe(true);
  });

  it('a damaged file is no file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'before-'));
    mkdirSync(join(dir, 'code1'));
    writeFileSync(join(dir, 'code1', '0.txt'), 'job1\tabc\t{"id":"job1"}\njob2\tabc\t{"id":"jo');
    expect([...loadLines(dir, 'code1').keys()]).toEqual(['job1']);
    mkdirSync(join(dir, 'code1', '1.txt'));
    expect(loadLines(dir, 'code1').size).toBe(0);
  });

  it('is named by the code that reads postings, the same on every run', async () => {
    expect(await readerHash()).toBe(await readerHash());
  });
});

it('what companies say of themselves is the same shared between threads', async () => {
  const says = (n: string, k: number) => `${n} is a family of home care agencies in ${k} towns.\nWe have over ${k},000 employees across the country.`;
  const texts = new Map(Array.from({ length: 1_100 }, (_, i) => [`Acme${i} Care`, i % 3 ? [says(`Acme${i} Care`, 10 + (i % 80)), says(`Acme${i} Care`, 10 + (i % 80))] : []] as const));
  const alone = await ownWords(texts);
  expect(alone.get('Acme1 Care')).toEqual({ about: 'Acme1 Care is a family of home care agencies in 11 towns.', people: '11,000+' });
  expect(await ownWords(texts, 1)).toEqual(alone);
});
