import { describe, expect, it } from 'vitest';
import { personsDay } from '../src/follow-up.ts';

describe('the day My jobs goes by', () => {
  it('is the person’s own, not the day the site was built', () => {
    expect(personsDay('2026-12-24', new Date(2027, 0, 1, 9))).toBe('2027-01-01');
    // Evening in America: the site was built "tomorrow".
    expect(personsDay('2026-12-25', new Date(2026, 11, 24, 21))).toBe('2026-12-24');
    // A clock that is years behind is not believed.
    expect(personsDay('2026-12-24', new Date(2020, 0, 1))).toBe('2026-12-24');
  });
});
