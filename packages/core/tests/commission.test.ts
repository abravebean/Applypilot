import { describe, expect, it } from 'vitest';
import { paysOnlyCommission } from '../src/discovery/pay.ts';

describe('postings whose pay is all commission', () => {
  it.each([
    'Model: 100% commission, independent-contractor business.',
    'Full commission structure (uncapped) – earn $200,000 to $300,000+ annually',
    'Compensation: 100% commission pay with uncapped earning potential.',
    'Unlimited earning potential (Hourly pay during training followed by 100% commission)',
    '1099 independent contractor, commission-based',
    'The compensation for this role is 100% commission.',
  ])('yes: %s', (line) => expect(paysOnlyCommission('Sales Rep', `Join us.\n${line}`)).toBe(true));
  it('a share of a fee with nothing promised', () => {
    expect(paysOnlyCommission('Truck Load Dispatcher', 'For every load you book, you keep 60% of the dispatch fee. Earnings are not guaranteed.')).toBe(true);
    expect(paysOnlyCommission('Recruiter', 'Your share is 60% of each placement fee. What you make depends on your hires; nothing is guaranteed.')).toBe(true);
    expect(paysOnlyCommission('Stylist', 'You earn 45% of all service sales on top of $15 an hour.')).toBe(false);
  });
  it('reads the title too', () => expect(paysOnlyCommission('Home Performance Sales | Phoenix | 100% Commission', '')).toBe(true));
  it.each([
    'Base plus commission pay (or 1099)',
    '1099 independent contractor option with a straight commission structure of 40% on new business.',
    'Run the full commission cycle, from crediting through payouts.',
    'Full autonomy, full commission credit.',
    'Experience in a quota-carrying, commission-based role',
    'This is a commission-based position. The expected base salary range is $80,000 - $100,000 per year.',
    'Compensation is based on 50% commission or $11 per hour, whichever is greater.',
    'Salary plus uncapped commission.',
  ])('no: %s', (line) => expect(paysOnlyCommission('Sales Rep', `Join us.\n${line}`)).toBe(false));
});

it.each([
  "An aggressive pay plan. It isn't straight commission.",
  'Build toward $150,000+ as you advance to a full commission role.',
  'Compensation: $140,000-$180,000 + 100% commission',
])('no: %s', (line) => expect(paysOnlyCommission('Sales Rep', line)).toBe(false));
