import { parseAshby } from '@applypilot/core/discovery/sources/ashby.ts';
import { parseGreenhouse } from '@applypilot/core/discovery/sources/greenhouse.ts';
import { parseLever } from '@applypilot/core/discovery/sources/lever.ts';
import { describe, expect, it } from 'vitest';
import { indexPostings } from '../src/crawl.ts';
import { parseBreezy, parseGem, parsePersonio, parseRecruitee } from '../src/sources/index.ts';

const employer = { name: 'Northwind', board: 'northwind' } as never;

describe('each board’s own field for full-time, part-time or contract', () => {
  it.each([
    ['greenhouse', () => parseGreenhouse({ jobs: [{ id: 1, title: 'Cook', absolute_url: 'https://x', metadata: [{ name: 'Region', value: 'West' }, { name: 'Employment Type', value: 'Part-time' }] }] }, employer)[0]!.workType, 'Part-time'],
    ['greenhouse with a list there', () => parseGreenhouse({ jobs: [{ id: 1, title: 'Cook', absolute_url: 'https://x', metadata: [{ name: 'Job Type', value: ['A'] }] }] }, employer)[0]!.workType, null],
    ['lever', () => parseLever([{ id: '1', text: 'Cook', hostedUrl: 'https://x', categories: { commitment: 'Regular Part-Time' } }], employer)[0]!.workType, 'Regular Part-Time'],
    ['ashby', () => parseAshby({ jobs: [{ id: '1', title: 'Cook', jobUrl: 'https://x', employmentType: 'PartTime' }] }, employer)[0]!.workType, 'PartTime'],
    ['recruitee', () => parseRecruitee({ offers: [{ id: 1, slug: 'cook', title: 'Cook', employment_type_code: 'parttime_permanent' }] }, 'northwind').postings[0]!.workType, 'parttime_permanent'],
    ['breezy', () => parseBreezy([{ id: '1', name: 'Cook', type: { name: 'Part-Time' } }], 'northwind').postings[0]!.workType, 'Part-Time'],
    ['personio', () => parsePersonio('<workzag-jobs><position><id>1</id><name>Cook</name><schedule>part-time</schedule></position></workzag-jobs>', 'northwind.jobs.personio.de').postings[0]!.workType, 'part-time'],
    ['gem', () => parseGem([{ id: '1', title: 'Cook', employment_type: 'part_time' }], 'northwind').postings[0]!.workType, 'part_time'],
  ])('%s', (_, read, want) => expect(read()).toBe(want));

  it('is kept with the job, and left out when the board has none', () => {
    const base = { locations: ['Austin, TX'], description: 'Cook meals.', postedAt: null };
    const seed = { ats: 'gem' as const, slug: 'northwind' };
    const url = (n: number) => `https://jobs.gem.com/northwind/${n}`;
    const { jobs } = indexPostings(seed, { postings: [{ ...base, sourceJobId: '1', title: 'Cook', url: url(1), workType: 'part_time' }, { ...base, sourceJobId: '2', title: 'Baker', url: url(2) }] }, null, '2026-12-23');
    expect(jobs.map((j) => j.workType)).toEqual(['part_time', undefined]);
  });
});
