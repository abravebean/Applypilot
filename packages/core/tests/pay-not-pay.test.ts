import { describe, expect, it } from 'vitest';
import { parsePay } from '../src/discovery/pay.ts';

/** Wordings met in real postings (Dec 2026), with made-up companies. */
const said = (text: string) => {
  const p = parsePay(text);
  return p ? `${p.min}-${p.max}/${p.period}` : null;
};

describe('amounts a job sells, handles or gives away are not its pay', () => {
  it.each([
    'Typical sales will be $100k to $500k, and involve many people.',
    'Our clients have been with us for years, and many spend $500K+/year with us.',
    'Demonstrated expertise in closing $60-100k+ opportunities.',
    'A record of closing net-new business at $100K to $500K.',
    'Experience selling with consistent ACVs of $80k-$150k+.',
    'Our app helps creators earn more, paying out over $500K to creators every month.',
    'Clients commit $250,000 to $300,000 or more, and the sale takes several talks.',
    'Generate $35,000–$40,000 or more in new sales opportunities each week.',
    'Basic Life and AD&D Insurance equal to one-time annual salary, up to $500,000.',
    'Earn up to $20,000 in student loan contributions!',
    'Life insurance (1x your annual base earnings up to a maximum of $350,000).',
    'Manage a portfolio of customers with an estimated value of $500,000 - $1,000,000 USD.',
    '20 employees a year, each earning a $250,000 equity grant.',
    'With the ability to earn up to $20k in incentives.',
    'Track costs of the sampling and testing program, totaling $1,000,000 annually.',
    'You will manage a $500,000 - $800,000 book of residential landscape management accounts.',
    'Accountable to an annual sales goal of $500,000 to $1,000,000, based on experience.',
    'Experience with a quota of $800,000 - $900,000 per year.',
    'You ran a platform business doing over $300K/yr in revenue.',
    'Grew sales from $300,000 to $900,000 a year.',
  ])('none: %s', (text) => expect(said(text)).toBeNull());

  it('goes on to the pay the posting does state', () => {
    expect(said('Typical sales will be $20k to $100k. The salary range for this role is $90,000 - $120,000.')).toBe('90000-120000/year');
  });

  it.each([
    ['Base salary $52,000 - $60,000 + equity grant', '52000-60000/year'],
    ['Hourly Salary: $31.98 + opportunities for quarterly bonuses', '31.98-31.98/hour'],
    ['Base Pay: $19/hr - $250 sign on bonus!', '19-19/hour'],
    ['Therapist II - $32.19/hour - $66,955.2/year', '32.19-32.19/hour'],
    ['Hybrid Commitment: $233,000–$288,700 USD Annually', '233000-288700/year'],
    ['Commitment: 20-25 hours per week Rate: $150/hour', '150-150/hour'],
    ['Strong upselling and closing abilities What’s In It For You: - $60,000 to $90,000 Annual Compensation', '60000-90000/year'],
    ['Annual Benefits Stipend: $21,393 Base Salary: $137,910', '137910-137910/year'],
    ['Pay Range: $24.67. - $30.83/hr. Closing Thursday', '24.67-30.83/hour'],
    ['First-year OTE at quota is $150,000–$175,000. Strong performers earn more.', '150000-175000/year'],
    ['A starting OTE of $90,000. - 40% discount on all events', '90000-90000/year'],
  ])('still pay: %s', (text, want) => expect(said(text)).toBe(want));
});

describe('another country\'s dollars', () => {
  it.each([
    'The salary range for this role is $196,000 to $245,000 CAD.',
    'Compensation for this role averages between $180,000 and $220,000 CAD base salary.',
    'The salary range for this role is between $95,000 and $125,000 (CAD).',
    'Salary: $109,000 to $128,000 CAD/Year',
    'Salary Range - $160,000 - $190,000 (CAD)',
    'Base rate: $26- $28/hour CAD',
    'Pay Range $30/hour to $33/hour CAD',
    'Compensation: $130,500 AUD base with an on target earnings at $217,500, plus equity',
  ])('is not US pay: %s', (text) => expect(said(text)).toBeNull());

  it('reads the US amount beside it', () => {
    expect(said('- Canada: $383,400.00 – $431,323.65 - US: $284,000 – $319,499')).toBe('284000-319499/year');
    expect(said('- Toronto: $170,000 - $231,840 CAD - Salt Lake City: $142,500 - $192,200')).toBe('142500-192200/year');
  });
});

describe('both ends of a range', () => {
  it.each([
    ['Salary Range: $110,000 - $140,000/annually', '110000-140000/year'],
    ['The estimated salary range is $180,000 to $260,000/annual salary + cash', '180000-260000/year'],
    ['Salary range: $168,480 to $215,280/per year', '168480-215280/year'],
    ['Annual Income Potential: $66,000 to $105,600 per yearcompensation model', '66000-105600/year'],
    ['The estimated base compensation is between $225,000 & $350,000.', '225000-350000/year'],
    ['The base salary range for this position is: 180,000 - $210,000. In addition', '180000-210000/year'],
    ['Pay Range: 18.50-$19 hourly', '18.5-19/hour'],
    ['Spend your days outdoors and earn $20 - $25 per hour.', '20-25/hour'],
    ['Base Salary: $88,000–$115,000K (based on experience)', '88000-115000/year'],
    ['Requisition 20,144 - $95,000 salary', null],
    ['Shift differentials with the potential to earn up to an additional $10 per hour, based on shift.', null],
    ['Weekender Differential: $10/hour as applicable for hours worked during weekends', null],
    ['Extra Incentives: - Night shift differential – $10.00 p/hr', null],
    ['Earn a $10/hour weekend differential on top of your pay.', null],
    ['Compensation $10/hour taxable W-2 base. Travel stipend available', null],
    ['Shift differential: $3 - $5 per hour. Pay: $30 - $40 per hour', '30-40/hour'],
    ['Pay with night differential: $32/hour', '32-32/hour'],
    ['This position has a base starting hourly rate of $22.00 per hour. Shift differentials apply', '22-22/hour'],
    ['Salary: $70,000 +monthly commission opportunity', '70000-70000/year'],
    ['Annual Targeted Salary: $50,000 – $58,000 USD Monthly Variable: up to $1,800', '50000-58000/year'],
    ['Earn Up to a $25,000 Sign‑On Bonus — Join the Cardiac team. $25,000 Sign‑On Bonus for eligible, experienced RNs', null],
    ['Pay Rate: $30 per hour Shift Differential: $4/hour 2pm-6am', '30-30/hour'],
    ['Pay Range: $18.12 - $20.12 per hour Weekend Shift Differential of $1.00 per hour', '18.12-20.12/hour'],
    ['Pay: Base + Shift Differential = $22.50 hourly', '22.5-22.5/hour'],
    ['$1,604 gross weekly at 40 hours. $10/hour taxable W-2 pay ($400 weekly) plus $1,204 weekly', null],
    ['Pay: $21 an hour, plus an additional $12 per hour on holidays', '21-21/hour'],
    ['Salaries range from $125,000 and $165,000.', '125000-165000/year'],
    ['Pay: $60,000 a year - 401k and health', '60000-60000/year'],
    ['Compensation: $60,000 - 401K, PTO', '60000-60000/year'],
    ['The salary range is $300,000 - $401,000.', '300000-401000/year'],
  ])('%s', (text, want) => expect(said(text)).toBe(want));

  it('is left out when one end is mistyped', () => expect(said('The base salary for this role ranges from $146,000 to $1243,000.')).toBeNull());
});

it.each([
  ['Compensation: $90,000 - $160,000 + Per Diem & Incentives', [90_000, 160_000]],
  ['Pay: $42-$45,000/year', [42_000, 45_000]],
  ['Compensation: $760,000.00 - $1,100,000.00 annually', [760_000, 1_100_000]],
  ['Pay: $300 per diem', null],
  ['Base: $66,500\nOTE: $80-100,000', [66_500, 66_500]],
  ['We manage budgets of $900,000 - $1,500,000 annually', null],
])('%s', (text, want) => {
  const pay = parsePay(text);
  expect(pay && [pay.min, pay.max]).toEqual(want);
});

describe('what people who work there already are paid', () => {
  it.each<[string, [number, number] | null]>([
    ['The salary range for internal candidates is $24.394 to $28.914 per hour.', null],
    ['The starting salary is $21.50 per hour. The salary range for internal candidates is $24.39 to $28.91 per hour.', [21.5, 21.5]],
    ['Internal applicants: $30 - $40 per hour. External applicants: $20 - $25 per hour.', [20, 25]],
    ['The range for internal and external candidates is $30.00 - $40.00 per hour.', [30, 40]],
    ['For external and internal candidates the range is $30.00 - $40.00 per hour.', [30, 40]],
    ['The base salary range based on market data and placement of internal employees: $150,000-$180,000.', [150_000, 180_000]],
    ['We look at internal equity. The range is $30.00 - $40.00 per hour.', [30, 40]],
  ])('%s', (text, want) => {
    const pay = parsePay(text);
    expect(pay && [pay.min, pay.max]).toEqual(want);
  });
});
