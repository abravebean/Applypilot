import { describe, expect, it } from 'vitest';
import { formatPay, parsePay, workplaceOf } from '../src/discovery/pay.ts';

describe('parsePay: the pay range a posting states', () => {
  it.each([
    ['The salary range for this role is $120,000 - $150,000 per year.', { min: 120_000, max: 150_000, period: 'year' }],
    ['Base pay: $120k–$150k', { min: 120_000, max: 150_000, period: 'year' }],
    ['Compensation: $165,000 to $210,000 USD', { min: 165_000, max: 210_000, period: 'year' }],
    ['Pay: $38.50 - $52.00 per hour, plus differentials', { min: 38.5, max: 52, period: 'hour' }],
    ['$45/hr', { min: 45, max: 45, period: 'hour' }],
    ['Starting at $28 an hour', { min: 28, max: 28, period: 'hour' }],
    ['Annual salary: $95,000', { min: 95_000, max: 95_000, period: 'year' }],
  ])('%s', (text, want) => {
    expect(parsePay(text)).toEqual({ ...want, currency: 'USD' });
  });

  it.each([
    'We raised $50M from top investors.',
    'Generous 401k match and a $2,000 learning budget.',
    'Sign-on bonus of $10,000 for nurses.',
    'Serving 1,000,000 patients a year.',
    'No pay information here.',
  ])('finds nothing in "%s"', (text) => {
    expect(parsePay(text)).toBeNull();
  });

  it('prefers a stated range over a lone number elsewhere', () => {
    expect(parsePay('Up to $5,000 relocation. Salary $110,000-$130,000.')).toEqual({ min: 110_000, max: 130_000, period: 'year', currency: 'USD' });
  });

  it('formats for a job card', () => {
    expect(formatPay({ min: 120_000, max: 150_000, period: 'year', currency: 'USD' })).toBe('$120k–$150k');
    expect(formatPay({ min: 38.5, max: 52, period: 'hour', currency: 'USD' })).toBe('$38.50–$52/hr');
    expect(formatPay({ min: 95_000, max: 95_000, period: 'year', currency: 'USD' })).toBe('$95k');
  });
});

describe('workplaceOf', () => {
  it('reads remote, hybrid and onsite from locations and text', () => {
    expect(workplaceOf(['Remote - US'], '')).toBe('remote');
    expect(workplaceOf(['New York, NY'], 'This is a hybrid role, 3 days in office.')).toBe('hybrid');
    expect(workplaceOf(['Denver, CO (Hybrid)'], '')).toBe('hybrid');
    expect(workplaceOf(['Denver, CO'], 'Work alongside our team on the unit.')).toBe('onsite');
    // A remote mention that isn't about this job doesn't make it remote.
    expect(workplaceOf(['Aurora, CO'], 'Our remote patient monitoring program...')).toBe('onsite');
  });
});
