/**
 * The public job data has a second reader besides this site: Auto-Apply-Bot reads /data/index.json and the job files in /d/.
 * If a test here fails, that reader breaks too: add columns at the end, or raise `v` and tell it.
 */
import { readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isAllowed, parseRobots } from '@applypilot/core/discovery/robots.ts';
import { decodeIndex, encodeIndex, fromPack, packIndex, packOf, type IndexFile, type Job, type PackedIndex } from '../src/shared.ts';
import { wholeJob } from '../src/same-text.ts';
import { buildFixtureSite } from './ui/fixture.ts';

/** One posting in five cities, its text long enough to be kept once (src/same-text.ts). */
const CITIES = ['Boise, ID', 'Tulsa, OK', 'Fargo, ND', 'Reno, NV', 'Mobile, AL'];
const STORY = Array.from({ length: 12 }, (_, i) => `Kitchen story ${i + 1}: a small team opened its doors and wanted fewer missed meals, so we sat down with them.`).join('\n');
const KITCHENS: Parameters<typeof buildFixtureSite>[2] = [{ seed: { ats: 'lever', slug: 'kitchens', name: 'Kitchens' }, postings: CITIES.map((city, i) => ({ sourceJobId: `c${i}`, title: 'Line Cook', locations: [city], description: STORY, url: `https://jobs.lever.co/kitchens/c${i}`, postedAt: '2026-12-18T12:00:00Z' })) }];

let out: string;
beforeAll(async () => {
  out = await buildFixtureSite('2026-12-20', {}, KITCHENS);
});
afterAll(() => rm(out, { recursive: true, force: true }));
const json = async (path: string) => JSON.parse(await readFile(join(out, path), 'utf8'));

describe('data other programs read', () => {
  it('index.json is version 1 with its columns in this order', () => {
    const job: Job = {
      id: 'abc1234defg567', title: 'QA Analyst', company: 'Acme', location: 'Dallas, TX', moreLocations: 1, states: ['TX', 'CO'], country: 'us', workplace: 'hybrid',
      field: 'engineering', level: 'mid', pay: { min: 70_000, max: 90_000, period: 'year' }, posted: '2026-12-10', skills: ['sql', 'python'], yearsMin: 2, place: 'Dallas, TX', otherPlaces: ['Denver, CO'], firstSeen: '2026-12-11', flags: 16,
    };
    const day = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;
    const file = encodeIndex([job], '2026-12-20');
    expect(file).toEqual({
      v: 1,
      day: '2026-12-20',
      companies: ['Acme'],
      places: ['Dallas, TX', 'Denver, CO'],
      skills: ['sql', 'python'],
      // id, title, company, location, more, states, country, workplace, field, level, pay min, max, period, posted, skills, years, place, other places, first seen, flags
      jobs: [['abc1234defg567', 'QA Analyst', 0, 'Dallas, TX', 1, 'TX CO', 0, 'h', 'engineering', 'mid', 70_000, 90_000, 1, day('2026-12-10'), '0 1', 2, 0, [1], day('2026-12-11'), 16]],
    });
  });

  it('gives every listed job the same fields in the same order, from either kind of file', () => {
    const full: Job = {
      id: 'a', title: 'QA Analyst', company: 'Acme', logo: 'acme.png', location: 'Dallas, TX', moreLocations: 1, states: ['TX', 'CO'], country: 'us', workplace: 'hybrid',
      field: 'engineering', level: 'mid', pay: { min: 70_000, max: 90_000, period: 'year' }, posted: '2026-12-10', skills: ['sql', 'python'], yearsMin: 2, place: 'Dallas, TX', otherPlaces: ['Denver, CO'], firstSeen: '2026-12-11', flags: 16,
    };
    const bare: Job = { id: 'b', title: 'Cook', company: 'Diner', location: '', moreLocations: 0, states: [], country: 'unknown', workplace: 'onsite', field: 'other', level: 'entry', pay: null, posted: '', skills: [], yearsMin: null, place: '', otherPlaces: [] };
    const rows = encodeIndex([full, bare, full], '2026-12-20');
    for (const file of [rows, packIndex(rows)]) {
      expect(decodeIndex(file)).toEqual([full, bare, full]);
      expect(decodeIndex(file, 1, 9)).toEqual([bare, full]);
      // Alike in shape, so that a browser reads 300,000 of them fast.
      expect(new Set(decodeIndex(file).map((j) => Object.keys(j).join())).size).toBe(1);
    }
  });

  it('every new job, and every job the extension in the store can fill, has a file with its link, system, places, text, country and workplace', async () => {
    const index = (await json('data/index.json')) as IndexFile;
    expect(index.v).toBe(1);
    const files = new Set(await readdir(join(out, 'd')));
    const newest = new Set(decodeIndex((await json('data/list.js')) as PackedIndex).map((j) => j.id));
    const without: string[] = [];
    for (const [id] of index.jobs) {
      const { ats } = (await fromPack<{ id: string; ats: string }>(new Response(await readFile(join(out, packOf(id)))), id))!;
      expect([id, files.has(`${id}.json`)]).toEqual([id, newest.has(id) || ['greenhouse', 'lever', 'ashby'].includes(ats)]);
      if (!files.has(`${id}.json`)) without.push(ats);
    }
    expect(without.length).toBeGreaterThan(0);
    const row = index.jobs.find((r) => r[1] === 'QA Analyst')!;
    expect(await json(`d/${row[0]}.json`)).toMatchObject({
      id: row[0], title: 'QA Analyst', company: 'Acme Software', url: 'https://jobs.lever.co/acme/qa', ats: 'lever', locations: ['Chicago, IL'], country: 'us', workplace: 'hybrid', description: expect.stringContaining('Playwright'),
    });
  });

  it('every job, abroad too, is in the zipped pack named after its last three characters, the same as its own file', async () => {
    const rows = [...((await json('data/index.json')) as IndexFile).jobs, ...((await json('data/index-intl.js')) as IndexFile).jobs];
    expect(rows.length).toBeGreaterThan(5);
    const own = new Set(await readdir(join(out, 'd')));
    for (const [id] of rows) {
      expect(packOf(id)).toBe(`d/${id.slice(-3)}.gz`);
      const zipped = await readFile(join(out, packOf(id)));
      const job = await fromPack<{ id: string; url: string }>(new Response(zipped), id);
      expect(job).toMatchObject({ id, url: expect.stringMatching(/^https:/) });
      if (own.has(`${id}.json`)) expect(job).toEqual({ ...(await json(`d/${id}.json`)), ...((job as { textOf?: string }).textOf ? { description: expect.any(String), textOf: expect.any(String) } : {}) });
      // Unzipped on the way by a server, and a job that has closed.
      expect(await fromPack(new Response(gunzipSync(zipped)), id)).toEqual(job);
      expect(await fromPack(new Response(zipped), `zzzz${id.slice(-3)}`)).toBeNull();
    }
    expect(await fromPack(new Response('{}'), 'constructor')).toBeNull();
  });

  it('a text many jobs of an employer share is whole under one of them; the others keep its start and say where the rest is', async () => {
    const rows = ((await json('data/index.json')) as IndexFile).jobs.filter((r) => r[1] === 'Line Cook');
    type File = { id: string; description: string; textOf?: string };
    const read = async (id: string) => fromPack<File>(new Response(await readFile(join(out, packOf(id)))), id);
    const jobs = await Promise.all(rows.map(async ([id]) => (await read(id))!));
    const kept = jobs.filter((j) => !j.textOf);
    expect([jobs.length, kept.length, kept[0]!.description]).toEqual([5, 1, STORY]);
    for (const j of jobs) {
      if (j !== kept[0]) expect([j.textOf, j.description.length < 700, j.description.length > 300]).toEqual([kept[0]!.id, true, true]);
      expect((await wholeJob(j, read))!.description).toBe(kept[0]!.description);
      // The extension in the store reads no other job's file.
      expect((await json(`d/${j.id}.json`)).description).toBe(kept[0]!.description);
    }
  });

  it('when the job files outgrow what GitHub Pages takes, the old extension’s oldest files give way, never the packs', async () => {
    const small = await buildFixtureSite('2026-12-20', { JOB_FILES_MB: '0.06' }, KITCHENS);
    try {
      const [all, kept] = await Promise.all([out, small].map(async (dir) => (await readdir(join(dir, 'd'))).sort()));
      const packs = (files: string[]) => files.filter((f) => f.endsWith('.gz'));
      const own = (files: string[]) => files.filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
      expect(packs(kept!)).toEqual(packs(all!));
      expect(own(kept!).length).toBeGreaterThan(0);
      expect(own(kept!).length).toBeLessThan(own(all!).length);
      const posted = new Map(decodeIndex((await json('data/index.json')) as IndexFile).map((j) => [j.id, j.posted]));
      const oldestKept = own(kept!).map((id) => posted.get(id)!).sort()[0]!;
      const left = own(all!).filter((id) => !kept!.includes(`${id}.json`));
      expect(left.every((id) => posted.get(id)! <= oldestKept)).toBe(true);
    } finally {
      await rm(small, { recursive: true, force: true });
    }
  });

  it('list.js and list-older.js, which the site’s pages download, hold the same jobs as index.json, newest first', async () => {
    const index = (await json('data/index.json')) as IndexFile;
    const list = (await json('data/list.js')) as PackedIndex;
    const older = decodeIndex((await json('data/list-older.js')) as PackedIndex);
    const newest = decodeIndex(list);
    expect([newest.length > 0, older.length > 0]).toEqual([true, true]);
    expect([...newest, ...older]).toEqual(decodeIndex(index));
    expect([...decodeIndex(list, 0, 2), ...decodeIndex(list, 2, 1e6)]).toEqual(newest);
    // Two weeks back from the 20th; a job with no date is with the older ones.
    expect(newest.every((j) => j.posted >= '2026-12-06')).toBe(true);
    expect(older.every((j) => !j.posted || j.posted < '2026-12-06')).toBe(true);
    expect(decodeIndex(packIndex(encodeIndex([], '2026-12-20')))).toEqual([]);
    // A phone's two parts: the last three weeks, then the rest. Together they are the older jobs.
    const [weeks, months] = [decodeIndex((await json('data/list-weeks.js')) as PackedIndex), decodeIndex((await json('data/list-months.js')) as PackedIndex)];
    const byId = (all: Job[]) => [...all].sort((a, b) => (a.id < b.id ? -1 : 1));
    expect(byId([...weeks, ...months])).toEqual(byId(older));
    expect(weeks.every((j) => j.posted >= '2026-11-29')).toBe(true);
  });

  it('every page names the data’s version, and no page asks for a file Cloudflare keeps no copy of', async () => {
    const v = /<html lang="en" data-v="([0-9a-f]{12})">/;
    const pages = await Promise.all(['index.html', 'job/index.html', 'companies/index.html', 'saved/index.html'].map((f) => readFile(join(out, f), 'utf8')));
    expect(new Set(pages.map((p) => v.exec(p)?.[1])).size).toBe(1);
    expect(pages[0]).toContain(`data/list.js?v=${v.exec(pages[0]!)![1]}`);
    for (const f of (await readdir(join(out, 'assets'))).filter((x) => x.endsWith('.js'))) {
      expect([f, (await readFile(join(out, 'assets', f), 'utf8')).match(/data\/[\w-]+\.json/g)]).toEqual([f, null]);
    }
  });

  it('robots.txt lets the bot read the US index and single jobs, and keeps every other crawler out of the data', async () => {
    const robots = await readFile(join(out, 'robots.txt'), 'utf8');
    const may = (token: string, path: string) => isAllowed(parseRobots(robots, token), path);
    expect(['/', '/data/index.json', '/d/abc1234defg567.json', '/d/567.gz', '/data/index-intl.js', '/data/list.js', '/data/list-older.js'].map((p) => may('auto-apply-bot', p))).toEqual([true, true, true, true, false, false, false]);
    expect(['/', '/jobs/texas/', '/data/index.json', '/d/abc1234defg567.json', '/d/567.gz', '/data/list.js'].map((p) => may('othercrawler', p))).toEqual([true, true, false, false, false, false]);
  });
});
