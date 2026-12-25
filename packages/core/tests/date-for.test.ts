import { describe, expect, it } from 'vitest';
import { dateFor } from '../src/apply/form-scan.ts';

describe('dateFor', () => {
  it.each([
    ['date', null, '2026-01-08'],
    ['text', 'MM/DD/YYYY', '01/08/2026'],
    ['text', 'dd.mm.yyyy', '08.01.2026'],
    ['text', 'MM/YYYY', '01/2026'], // Paylocity
    ['text', 'mm/yy', '01/26'],
    ['text', null, '01/08/2026'],
  ])('writes a day as a %s box with the hint %s takes it', (type, hint, want) => {
    expect(dateFor(type, hint, '2026-01-08')).toBe(want);
  });
});
