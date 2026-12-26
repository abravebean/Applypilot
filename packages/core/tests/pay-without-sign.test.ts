import { describe, expect, it } from 'vitest';
import { payWithoutSign } from '../src/discovery/pay.ts';

const say = (text: string) => {
  const p = payWithoutSign(text);
  return p && `${p.min}-${p.max}/${p.period}`;
};

describe('pay with no dollar sign', () => {
  it.each([
    ['Compensation: 80k-100k', '80000-100000/year'],
    ['Compensation: 90-150k', '90000-150000/year'],
    ['Salary Range: 90K - 125K', '90000-125000/year'],
    ['Salary :150-170K DOE', '150000-170000/year'],
    ['For this role, the target salary range is 170,000 - 200,000 (actual range may vary)', '170000-200000/year'],
    ['We offer a base salary of 250,000 - 350,000 USD and equity.', '250000-350000/year'],
    ['The salary range for this role is 86,800 USD - 165,200 USD.', '86800-165200/year'],
    ['Pay range: 22.50 USD - 30.25 USD per hour', '22.5-30.25/hour'],
    ['Compensation: 65,000 to 75,000', '65000-75000/year'],
    ['Compensation: 78,000/yr', '78000-78000/year'],
    ['Compensation: 145000-175000', '145000-175000/year'],
    ['Compensation: 72000', '72000-72000/year'],
    ['Compensation: 20.00-24.00', '20-24/hour'],
    ['Compensation: 45.00 to 55.00 hrly', '45-55/hour'],
    ['Compensation: 15-17 Per Hour DOE', '15-17/hour'],
    ['Compensation: 19/hr', '19-19/hour'],
    ['Pay Rate: 21.50', '21.5-21.5/hour'],
    ['Base salary: 140k to 240k, plus equity.', '140000-240000/year'],
  ])('%s', (text, want) => expect(say(`Join us.\n${text}\nJob type: full-time`)).toBe(want));

  it.each([
    'Competitive Pay - 401(k) with match',
    'Compensation: 42% of collections',
    'Compensation: 7000 - 8000 PLN gross',
    'Compensation: 60,000 - 70,000 EUR',
    'Compensation: 6089.17 per month',
    'Holiday pay: 23 days a year',
    'Pay: 60% of the dispatch fee',
    'Compensation: 45,000 per month',
    'Our base of 100k customers. Compensation is competitive.',
    'Compensation: 100% commission',
    'Zip codes: 10001 - 10025',
    'Pay: 12 weeks of paid leave',
  ])('nothing: %s', (text) => expect(say(`Join us.\n${text}\nJob type: full-time`)).toBeNull());
});
