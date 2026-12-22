import { describe, expect, it } from 'vitest';
import { degreeOf, FLAG, postingFlags } from '../src/shared.ts';

const visa = (t: string) => { const f = postingFlags(t); return f & FLAG.noSponsor ? 'no' : f & FLAG.sponsors ? 'yes' : ''; };

describe('what a posting says about visas and degrees', () => {
  it.each([
    ['Benefits include but are not limited to employer-sponsored health insurance.', ''],
    ['We do not charge for company-sponsored lunches.', ''],
    ['We will sponsor your certification.', ''],
    ['We sponsor local events.', ''],
    ['Visa sponsorship is available.', 'yes'],
    ['We will sponsor visas for the right person.', 'yes'],
    ['We sponsor H-1B visas.', 'yes'],
    ['We are not able to sponsor visas at this time.', 'no'],
    ['Visa sponsorship is not available.', 'no'],
    ['This role is not eligible for visa sponsorship.', 'no'],
    ['Sponsorship is not offered.', 'no'],
    ['Candidates must be able to work without sponsorship.', 'no'],
  ])('visa: %s → "%s"', (text, want) => expect(visa(text)).toBe(want));

  it.each([
    ['Requirements:\nHigh school diploma or GED', 0],
    ["Requirements:\nHigh school diploma required; bachelor's degree preferred", 0],
    ["Requirements:\nHigh school diploma\nBachelor's degree in accounting", 2],
    ['Requirements:\nHigh school teaching experience', null],
  ])('degree: %s → %s', (text, want) => expect(degreeOf({ flags: postingFlags(text) })).toBe(want));
});
