/**
 * The public job data has a second reader besides this site: Auto-Apply-Bot reads /data/index.json and /d/<id>.json.
 * If a test here fails, that reader breaks too: add columns at the end, or raise `v` and tell it.
 */
import { readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isAllowed, parseRobots } from '@applypilot/core/discovery/robots.ts';
import { decodeIndex, encodeIndex, packIndex, type IndexFile, type Job, type PackedIndex } from '../src/shared.ts';
import { buildFixtureSite } from './ui/fixture.ts';

let out: string;
beforeAll(async () => {
  out = await buildFixtureSite('2026-12-20');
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

  it('every indexed job has a file with its link, system, places, text, country and workplace', async () => {
    const index = (await json('data/index.json')) as IndexFile;
    expect(index.v).toBe(1);
    const files = new Set(await readdir(join(out, 'd')));
    expect(index.jobs.filter((r) => !files.has(`${r[0]}.json`))).toEqual([]);
    const row = index.jobs.find((r) => r[1] === 'QA Analyst')!;
    expect(await json(`d/${row[0]}.json`)).toMatchObject({
      id: row[0], title: 'QA Analyst', company: 'Acme Software', url: 'https://jobs.lever.co/acme/qa', ats: 'lever', locations: ['Hybrid - Chicago, IL'], country: 'us', workplace: 'hybrid', description: expect.stringContaining('Playwright'),
    });
  });

  it('list.json, which the site’s pages download, holds the same jobs as index.json', async () => {
    const index = (await json('data/index.json')) as IndexFile;
    const list = (await json('data/list.json')) as PackedIndex;
    expect(index.jobs.length).toBeGreaterThan(0);
    expect(decodeIndex(list)).toEqual(decodeIndex(index));
    expect([...decodeIndex(list, 0, 2), ...decodeIndex(list, 2, 1e6)]).toEqual(decodeIndex(index));
    expect(decodeIndex(packIndex(encodeIndex([], '2026-12-20')))).toEqual([]);
  });

  it('robots.txt lets the bot read the US index and single jobs, and keeps every other crawler out of the data', async () => {
    const robots = await readFile(join(out, 'robots.txt'), 'utf8');
    const may = (token: string, path: string) => isAllowed(parseRobots(robots, token), path);
    expect(['/', '/data/index.json', '/d/abc1234defg567.json', '/data/index-intl.json', '/data/list.json'].map((p) => may('auto-apply-bot', p))).toEqual([true, true, true, false, false]);
    expect(['/', '/jobs/texas/', '/data/index.json', '/d/abc1234defg567.json', '/data/list.json'].map((p) => may('othercrawler', p))).toEqual([true, true, false, false, false]);
  });
});
