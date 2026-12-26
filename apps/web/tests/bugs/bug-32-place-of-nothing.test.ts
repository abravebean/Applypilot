import { expect, it, vi } from 'vitest';
import type { IndexedJob } from '@applypilot/crawler/src/types.ts';
import { readBatch } from '../../src/to-job.ts';
import { placesIn, townsOnLine } from '../../src/place-words.ts';

it('BUG-32: a place that is only brackets, commas or spaces names nowhere, and stops nothing', () => {
  for (const empty of ['( )', '()', ', ,', ',', '-', '( ), ( )', '\u200b', '']) {
    expect(placesIn(empty)).toEqual([]);
    expect(townsOnLine(empty)).toEqual([]);
  }
  expect(placesIn('( ); Austin, TX')).toEqual(['Austin, TX']);
});

const posting = (id: string, more: object = {}): IndexedJob =>
  ({
    id, title: 'Registered Nurse', company: 'Acme', board: 'greenhouse:acme', ats: 'greenhouse', url: 'https://boards.greenhouse.io/acme/jobs/1', locations: ['Dallas, TX'], description: 'Requirements\n- RN license',
    workplace: 'onsite', field: 'healthcare', level: 'mid', pay: null, postedAt: '2026-12-01', firstSeen: '2026-12-01', firstSeenIsNew: true, lastSeen: '2026-12-20', yearsMin: null, ...more,
  }) as unknown as IndexedJob;
// Stands in for any posting a rule stumbles over.
const odd = (id: string) => posting(id, { locations: [null] });

it('BUG-32: a posting that no rule was ready for is listed with less, and the others as always', () => {
  const said = vi.spyOn(console, 'log').mockImplementation(() => {});
  const { jobs, places } = readBatch([posting('a'), odd('b'), posting('c')], '2026-12-20');
  expect(jobs.map((j) => [j.id, j.title, j.company])).toEqual(['a', 'b', 'c'].map((id) => [id, 'Registered Nurse', 'Acme']));
  expect(places[0]).toEqual(places[2]);
  expect(jobs[2]).toEqual({ ...jobs[0], id: 'c' });
  expect(said.mock.calls.flat().join()).toContain('b could not be read (greenhouse:acme)');
  // A fault in our own rules would hit many: then the build stops, and the site stays as it was.
  expect(() => readBatch(Array.from({ length: 11 }, (_, i) => odd(`o${i}`)), '2026-12-20')).toThrow();
  said.mockRestore();
});
