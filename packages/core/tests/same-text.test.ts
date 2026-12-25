import { describe, expect, it } from 'vitest';
import { sameText } from '../src/apply/form-scan.ts';

describe('whether a box still says what was written', () => {
  it('takes a number the page wrote in another shape', () => {
    expect(sameText('tel', '(303) 555-0188', '303-555-0188')).toBe(true);
    expect(sameText('tel', '+1 303-555-0188', '303-555-0188')).toBe(true);
    expect(sameText('tel', '+13035550188', '+1 303 555 0188')).toBe(true);
  });
  it('does not take the same digits as another country’s number (Recruitee)', () => {
    expect(sameText('tel', '+30 35550188', '303-555-0188')).toBe(false);
    expect(sameText('text', '+30 35550188', '303-555-0188')).toBe(false);
    expect(sameText('tel', '+30 35550188', '+30 35550188')).toBe(true);
  });
});
