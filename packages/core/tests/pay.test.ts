import { describe, expect, it } from 'vitest';
import { formatPay, parsePay, payEdge, workplaceOf } from '../src/discovery/pay.ts';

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

describe('money that is not the pay', () => {
  it.each([
    ['Travel ICU nurse. Student Loan Repayment (up to $20,000)', null],
    ['Uncapped earnings. Sign-on bonus. ($20,000-$25,000). Full benefits.', null],
    ['Medical Director + $30k Director Stipend and 13 weeks off', null],
    ['Competitive hourly pay rates. Living Out Allowance (LOA) of $150.00 USD paid daily', null],
    ['Compensation base equivalent of $36k for first 2-4 weeks, then commission', null],
    ['Learn on the job with $25,000 of tools', null],
    ['Employer paid life insurance 1x annual salary up to $100k', null],
    ['Salary: 85,000 - 95,000 PLN', null],
    ['Compensation: CAD $130,000–$160,000 base salary, plus bonus', null],
  ])('%s', (text, want) => expect(parsePay(text)).toEqual(want));

  it.each([
    ['Total package: $184,500 - $100,000 salary - $36,000 annual housing stipend', 100_000, 100_000, 'year'],
    ['Minimum Salary: $28,480 Maximum Salary: $52,093', 28_480, 52_093, 'year'],
    ['Starting Salary: $28,482– Maximum Earnings Potential $47,769.', 28_482, 47_769, 'year'],
    ['Shift: Day Base Salary Min: 83000 Base Salary Max: 175000 Vice President', 83_000, 175_000, 'year'],
    ['Min Salary: $31.55/hr Mid Salary: $35.28/hr Max Salary: $39.00/hr Job', 31.55, 39, 'hour'],
    ['Pay Range: $604,136.00 Minimum- $944,258.00 Pay Range Statement', 604_136, 944_258, 'year'],
    ['Salary (Annual/Hourly): $82,477 (Minimum) - $115,974 (Midpoint) - $149,471 (Maximum)', 82_477, 149_471, 'year'],
    ['Minimum Salary: 60,000 Maximum Salary: 85,000 Worthiness', 60_000, 85_000, 'year'],
    ['Salary Description 65,000-75,000', 65_000, 75_000, 'year'],
    ['The salary range for this role is $170,000 -…\n$270,000.', 170_000, 270_000, 'year'],
    ['annual pay range of $80,000…\n- $100,000 depending on experience', 80_000, 100_000, 'year'],
    ['Pay: $25.00 to $30.00 paid per hour', 25, 30, 'hour'],
    ['Minimum: $140,000.00 - Maximum: $150,000.00 USD', 140_000, 150_000, 'year'],
    ['Base Salary Range: $110,000 - $140,000 plus bonus', 110_000, 140_000, 'year'],
    ['Payscale: $150,000-$200,000 Bonus: this position is eligible', 150_000, 200_000, 'year'],
    ['No revenue quota. What you get - $70,000–$85,000 annual base salary', 70_000, 85_000, 'year'],
    ['Salary Range: $35.75 - $44.68 Grant-funded position?: No', 35.75, 44.68, 'hour'],
    ['Minimum hourly rate: $21.50 Maximum hourly rate: $30.25 per hour', 21.5, 30.25, 'hour'],
  ])('%s', (text, min, max, period) => expect(parsePay(text)).toMatchObject({ min, max, period }));
});

describe('the most or the least a posting offers', () => {
  const edge = (text: string) => payEdge(text, parsePay(text)!);
  it.each([
    ['NEW DEALERSHIP OPENING! Earn up to $100 per hour!', 'most'],
    ['Salary offered is up to $80/hr depending on experience', 'most'],
    ['Pay starts at $22 per hour', 'least'],
    ['The starting hourly rate for this role is $60 per hour', 'least'],
    ['Pay: $17.50+ per hour', 'least'],
    ['Compensation: $25/hr and up', 'least'],
    ['Pay: $24 per hour', null],
    ['Pay: $16/hour + weekly performance bonuses', null],
    ['Pay: $18+ an hour', 'least'],
    ['Pay: up to $22 - $25 per hour', null],
  ])('%s', (text, want) => expect(edge(text)).toBe(want));
  it('one figure for both ends is the pay itself', () => {
    expect(edge('Minimum Salary: $24.00 Maximum Salary: $24.00 per hour')).toBeNull();
    expect(edge('Minimum Salary: $24.00 per hour')).toBe('least');
  });
  it('reads past a bonus of the same size', () => expect(payEdge('Bonus up to $50,000. Salary: $50,000 per year', { min: 50_000, max: 50_000 })).toBeNull());
});

describe('a range with "Min" and "Max" after its ends', () => {
  it('is a range', () => expect(parsePay('The estimated pay range for this role is $53,395 Min to $80,093 Max per year.')).toMatchObject({ min: 53395, max: 80093, period: 'year' }));

  it('takes a driver’s average year, not the best one', () => {
    for (const t of ['Average Annualized= $73, 056, Top Annualized= $103,607', 'Pay: Avg Annualized: $73,056. Home daily.']) expect(parsePay(t)).toMatchObject({ min: 73056, max: 73056, period: 'year' });
  });
});
