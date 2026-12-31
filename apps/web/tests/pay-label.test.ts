import { expect, it } from 'vitest';
import { payLabel, PAY_STEPS } from '../src/shared.ts';
import { readPlain } from '../src/plain-search.ts';

it('says a minimum pay the way it was asked for', () => {
  expect([15, 17.5, 25, 40].map((h) => payLabel(h * 2080))).toEqual(['$15/hr', '$17.50/hr', '$25/hr', '$40/hr']);
  expect([...PAY_STEPS, 70_000, 62_500, 260_000].map(payLabel)).toEqual(['$40k', '$60k', '$80k', '$100k', '$150k', '$200k', '$300k', '$70k', '$62.5k', '$260k']);
});

it('an amount no full-time job pays is not read as the pay', () => {
  expect(readPlain('driver $1,000 bonus', [])?.payMin).toBeUndefined();
  expect(readPlain('driver $15/hr', [])).toEqual({ q: 'driver', payMin: 31_200 });
});
