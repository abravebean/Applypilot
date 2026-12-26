import { expect, it } from 'vitest';
import { offersCompared, offerSum, readOffer, yearOf } from '../src/offers.ts';

it('counts a year from the hour or the year, less insurance and the commute', () => {
  expect(yearOf({ pay: 20, per: 'hour' })).toEqual({ pay: 41_600, left: 41_600 });
  expect(yearOf({ pay: 20, per: 'hour', hours: 30, health: 100, commute: 25 })).toEqual({ pay: 31_200, left: 28_800 });
  expect(offerSum({ pay: 60_000, per: 'year', hours: 30 })).toBe('$60,000 a year.');
  expect(offerSum({ per: 'hour', hours: 40 })).toBe('Add the pay to compare.');
});

it('compares only offers whose pay is known', () => {
  const a = { company: 'A', offer: { pay: 50_000, per: 'year' as const } };
  const b = { company: 'B', offer: { pay: 25, per: 'hour' as const, health: 200 } };
  expect(offersCompared([a, { company: 'B', offer: {} }])).toBe('');
  expect(offersCompared([b, a])).toBe('A leaves $400 a year more than B, before taxes.');
  expect(offersCompared([a, { ...a, company: 'C' }])).toBe('A and C leave the same, before taxes.');
});

it('reads what was typed or stored, and drops what isn’t a number', () => {
  expect(readOffer({ pay: '$52,000', per: 'year', hours: 'forty', health: -5, commute: '' })).toEqual({ per: 'year', pay: 52_000 });
  for (const odd of [null, 'x', 7, [], { pay: Infinity, per: 'week' }]) expect(readOffer(odd)).toEqual({ per: 'hour' });
});
