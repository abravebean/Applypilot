import { expect, it } from 'vitest';
import { placesIn, townsOnLine } from '../../src/place-words.ts';

it('BUG-32: a place that is only brackets, commas or spaces names nowhere, and stops nothing', () => {
  for (const empty of ['( )', '()', ', ,', ',', '-', '( ), ( )', '\u200b', '']) {
    expect(placesIn(empty)).toEqual([]);
    expect(townsOnLine(empty)).toEqual([]);
  }
  expect(placesIn('( ); Austin, TX')).toEqual(['Austin, TX']);
});
