import { describe, expect, it } from 'vitest';
import { parsePay } from '../src/discovery/pay.ts';

describe('pay by the day, said before the amount', () => {
  it.each(['Salary : Daily rate: $110.40 - $133.84\nWork days: 187', 'Daily rate: $145.00', 'Weekly pay: $900 - $1,100', 'Per diem rate: $120.00 - $135.00'])('is not an hourly wage: %s', (t) => expect(parsePay(t)).toBeNull());
  it('leaves hourly and yearly pay alone, also where it says when the money comes', () => {
    expect(parsePay('Weekly pay: $22.50 - $25.75 per hour')).toMatchObject({ min: 22.5, max: 25.75, period: 'hour' });
    expect(parsePay('Hourly rate: $17.89 and up')).toMatchObject({ min: 17.89, period: 'hour' });
    expect(parsePay('Monthly salary: $62,000 - $75,000 per year')).toMatchObject({ min: 62000, period: 'year' });
  });
});
