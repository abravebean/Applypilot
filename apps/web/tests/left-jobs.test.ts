import { describe, expect, it } from 'vitest';
import type { GoneJob, OldJob } from '@applypilot/crawler/src/store.ts';
import { leftPacks } from '../src/left-jobs.ts';
import { leftPackOf } from '../src/packs.ts';

const gone = (id: string, over: Partial<GoneJob> = {}): GoneJob => ({ id, board: 'greenhouse:acme', company: 'acme', title: 'Baker', locations: ['Austin, TX'], field: 'hospitality', workplace: 'onsite', country: 'us', day: '2026-12-20', ...over });
const site = { today: '2026-12-27', listed: () => false, nameOf: (j: { company: string }) => (j.company === 'hidden' ? null : 'Acme'), hiring: () => true, moreOf: () => undefined };
const read = (g: GoneJob[], old: OldJob[] = [], over: Partial<typeof site> = {}) => Object.assign({}, ...leftPacks(g, old, { ...site, ...over }).values()) as Record<string, unknown>;

describe('jobs that left the list', () => {
  it('says which job it was, under the name and town the site writes', () => {
    const packs = leftPacks([gone('abc123')], [], { ...site, moreOf: () => [{ field: true }] });
    expect([...packs.keys()]).toEqual([leftPackOf('abc123')]);
    expect(packs.get('data/left/23.gz')).toEqual({ abc123: { title: 'Baker', company: 'Acme', place: 'Austin, TX', states: ['TX'], workplace: 'onsite', field: 'hospitality', country: 'us', day: '2026-12-20', hiring: true, more: [{ field: true }] } });
  });
  it('leaves out one that is back, abroad, taken out on request, or closed weeks ago', () => {
    expect(read([gone('abc123')], [], { listed: () => true })).toEqual({});
    expect(read([gone('abc123', { country: 'intl' }), gone('abc124', { company: 'hidden' }), gone('abc125', { day: '2026-11-30' })])).toEqual({});
  });
  it('keeps the link of one that is only old', () => {
    const old = { ...gone('abc126', { day: '2026-10-25' }), url: 'https://example.com/jobs/1' };
    expect(read([], [old])).toMatchObject({ abc126: { old: 'https://example.com/jobs/1', day: '2026-10-25' } });
    expect(read([], [{ ...old, day: '2026-08-01' }])).toEqual({});
  });
});
