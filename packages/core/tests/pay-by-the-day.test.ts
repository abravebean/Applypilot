import { describe, expect, it } from 'vitest';
import { parsePay } from '../src/discovery/pay.ts';

describe('pay by the day, said before the amount', () => {
  it.each(['Salary : Daily rate: $110.40 - $133.84\nWork days: 187', 'Daily rate: $145.00', 'Weekly pay: $900 - $1,100', 'Per diem rate: $120.00 - $135.00'])('is not an hourly wage: %s', (t) => expect(parsePay(t)).toBeNull());
  it.each(['Salary: $106.00 - $126.16\nDays: 187 days per year (8 hrs per day)', 'The full day (7.5 hour) per diem rate will be $150.00.', 'Salaried / Non-Exempt / $22,530 Annual / Daily Rate: $120.49 / Hourly Rate: $15.06'])('is not hourly in a posting that counts days: %s', (t) => {
    const pay = parsePay(t);
    expect(pay?.period === 'hour' && pay.max > 100).toBe(false);
  });
  it('keeps $100 an hour where the posting says so, and a number of days is no pay', () => {
    expect(parsePay('Daily rate available. Salary: $100/Hour, 187 days per year')).toMatchObject({ min: 100, period: 'hour' });
    expect(parsePay('Starting Salary $15.48 per hour\n- 209 days/year, 10-month position')).toMatchObject({ min: 15.48, max: 15.48, period: 'hour' });
  });
  it('leaves hourly and yearly pay alone, also where it says when the money comes', () => {
    expect(parsePay('Weekly pay: $22.50 - $25.75 per hour')).toMatchObject({ min: 22.5, max: 25.75, period: 'hour' });
    expect(parsePay('Hourly rate: $17.89 and up')).toMatchObject({ min: 17.89, period: 'hour' });
    expect(parsePay('Monthly salary: $62,000 - $75,000 per year')).toMatchObject({ min: 62000, period: 'year' });
  });
});
