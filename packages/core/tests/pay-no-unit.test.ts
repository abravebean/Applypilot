import { describe, expect, it } from 'vitest';
import { parsePay } from '../src/discovery/pay.ts';

const pay = (t: string) => {
  const p = parsePay(t);
  return p ? `${p.min}-${p.max}/${p.period}` : '';
};

describe('hourly pay written without "per hour"', () => {
  it.each([
    ['Pay Range $20—$24 USD', '20-24/hour'],
    ['Pay Range $47—$60 USD', '47-60/hour'], // Greenhouse's own field holds full amounts
    ['Pay: $27.70 Shift: Monday - Friday', '27.7-27.7/hour'],
    ['The target base range for this position is $38.46- $44.23 and is part of total rewards', '38.46-44.23/hour'],
    ['Compensation: $25 - $35', '25-35/hour'],
    ['Hourly Rate: $75.00 - $95.00', '75-95/hour'],
    ['This is a non-exempt role. Salary range: $50 - $60', '50-60/hour'],
    // A unit that used to be missed.
    ['Starting pay $25+/hr, based on experience', '25-25/hour'],
    ['Compensation range is $80 - $100 Per hr', '80-100/hour'],
    ['Pay rate: $17.00-$18.00/per hour', '17-18/hour'],
    ['Pay Range: $36 - $39.60 (hourly)', '36-39.6/hour'],
    // An amount with its unit always wins over one without.
    ['Pay Range $20—$24 USD. Salary: $50,000 - $60,000 per year', '50000-60000/year'],
  ])('%s → %s', (text, want) => expect(pay(text)).toBe(want));

  it.each([
    'Salary range: $55 - $65', // thousands or hours: can't be known
    'Base salary range: $175-$230',
    'All In range of $150-$190 which includes base salary',
    'Compensation $40 000 - $45 000 base salary',
    'Annual Salary: $1—$2 USD',
    'Pay: $40 per visit',
    'Pay range: $40-$45 per member visit',
    'Pay: $30 Per Batch delivery',
    'Compensation: $30 per 60 min session',
    'Compensation $47 one-time',
    'Compensation: $25 gift card',
    'our annualized revenue run rate of $30M',
    'patients pay $15 out of pocket',
    'Shift differential pay: $12',
    'Salary: $20.12 - $22.50 per year',
    'The pay is $23.00 CAD',
  ])('not read: %s', (text) => expect(pay(text)).toBe(''));
});
