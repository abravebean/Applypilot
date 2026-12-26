import { describe, expect, it } from 'vitest';
import { hourlyInTitle, otherPay, yearlyInTitle } from '../src/discovery/pay-other.ts';

const say = (text: string, title = 'Driver') => {
  const p = otherPay(title, `Join us.\n${text}\nJob type: full-time`);
  return p && `${p.min}-${p.max}/${p.period}`;
};

describe('pay by the week, day or visit', () => {
  it.each([
    ['Compensation: $1,400 - $1,500 per week', '1400-1500/week'],
    ['Drivers earn $1,550 to $1,650 per week with weekly home time.', '1550-1650/week'],
    ['- $680-$950 per week', '680-950/week'],
    ['$1920-$2300 Weekly.', '1920-2300/week'],
    ['- Weekly Living Allowance: $675.00 per week, fixed rate (pre-tax)', '675-675/week'],
    ['The anticipated base salary for this position is $3,232/week to $4,500/week.', '3232-4500/week'],
    ['The minimum and maximum salary for this position is $8,250 - $11,000 monthly.', '8250-11000/month'],
    ['Compensation: $4003.34 per month', '4003.34-4003.34/month'],
    ['Compensation: $800 - $1,200 per day', '800-1200/day'],
    ['This position is paid at a daily rate of $130 per day.', '130-130/day'],
    ['Compensation: $900 per diem', '900-900/day'],
    ['Set your own schedule, earn up to $167/day, and make a difference', '167-167/day'],
    ['- Pay: $80-$85 per visit based on qualifications', '80-85/visit'],
    ['The visit rate for this role ranges from $43-$50 per visit', '43-50/visit'],
    ['Earn $75–$90 per session providing telehealth therapy.', '75-90/session'],
    ['- Competitive base rate: $40–$65 per class, based on experience', '40-65/class'],
  ])('%s', (text, want) => expect(say(text)).toBe(want));
  it('reads the title', () => expect(say('', 'Part-Time Optometrist | Western Colorado | $800/Visit')).toBe('800-800/visit'));

  it.each([
    'Daily Lunch Stipend — $100/week to cover your midday meals',
    'HSA: a $100/month company contribution to your HSA',
    '- $50 monthly home data stipend',
    '- $750/mo allowance for the use of your vehicle',
    'Childcare reimbursement up to $350/day for travel',
    'Short-term disability pays up to $1,350 per week',
    'Competitive compensation of $20.00 - $30.00 per week, paid weekly',
    'Compensation ranging from $75,000 to $120,000 per week',
    'Commuter Support: $150 monthly reimbursement',
    'Pay: $25 per hour, $100 per month for your phone',
    'Meal per diem of $75/day when you travel',
    'Our customers save $500 per month.',
    '- $400/mo lunch credit',
    '- $500 per month credit for waiving medical benefits',
    'Our top performers earn up to $11,000+ per month in incentive pay.',
    'Monthly pay: earn an additional $1,750 USD per month in variable compensation.',
    '- Paid an additional $320 per week (on top of hourly pay) during training',
    'With earning potential of $9,000 per month, this is an opportunity to grow.',
    'New reps typically target $5,000 to $8,000 a month through performance bonuses.',
    'Pay: $20.71 a Class A CDL is required',
    'Compensation: $20.71 / Class A or B license',
  ])('nothing: %s', (text) => expect(say(text)).toBeNull());
});

describe('pay written in a title', () => {
  it('a part of the title before it is not what the money is for', () => {
    expect(otherPay('Travel - Registered Nurse - Labor & Delivery - FlexStaff - $3,226 /wk', '')).toEqual({ min: 3226, max: 3226, period: 'week' });
    expect(otherPay('Travel Nurse - Housing Stipend $900/wk', '')).toBeNull();
  });
  it('dollars and cents are an hourly wage', () => {
    expect(hourlyInTitle('Local Driver - Freight - $27.16 - $34.65')).toEqual({ min: 27.16, max: 34.65, period: 'hour' });
    expect(hourlyInTitle('Experienced Security Officer - $24-$24.85')).toEqual({ min: 24, max: 24.85, period: 'hour' });
    expect(otherPay('$3,943/Weekly - Travel MRI Technologist', '')).toEqual({ min: 3943, max: 3943, period: 'week' });
    expect(hourlyInTitle('Team Member $14.00 average starting hourly rate')).toEqual({ min: 14, max: 14, period: 'hour' });
    for (const t of ['Road Driver - Mileage Rate: $0.7071 - $0.8057', 'LPN - $5.00/hr Shift Differential', 'Nurse ($10,000.00 bonus)', 'Trader $25 Entry', 'Tutor - $25.00 / session', 'Clerk - Stipend $50.00']) expect(hourlyInTitle(t)).toBeNull();
  });
});

it('a yearly amount said only in the title', () => {
  const year = (min: number, max = min) => ({ min, max, period: 'year' });
  expect(yearlyInTitle('Family Medicine Physician - Dayton, OH | $260K Base + Bonus')).toEqual(year(260_000));
  expect(yearlyInTitle('Truck Equipment Design Engineer--$70,000-$85,000 Annual Salary')).toEqual(year(70_000, 85_000));
  expect(yearlyInTitle('Supply Chain Lead - Remote - $160-$220k Base')).toEqual(year(160_000, 220_000));
  expect(yearlyInTitle('Regional Driver – $97K Avg Pay')).toEqual(year(97_000));
  for (const no of ['Driver – Up to $89K Annual', 'Sales Consultant | $75K+ Potential', 'Driver – $100K+ Annual Potential', 'RN - $10K Sign-On Bonus', 'Account Executive (Accounts $50 million)', 'Annual Target $105K']) expect(yearlyInTitle(no)).toBeNull();
});

it('the unit said before the amount', () => {
  for (const [text, pay] of [
    ['Hiring Range (Monthly Pay): $7,599 – $8,750', '7599-8750/month'],
    ['Monthly salary range: $5,000.00 - $6,500.00', '5000-6500/month'],
    ['Weekly pay: $1,100 - $1,300', '1100-1300/week'],
    ['Average weekly pay is $1,400', '1400-1400/week'],
  ] as const) expect(say(text), text).toBe(pay);
  // By the hour, by the year, a bonus, or no believable week.
  for (const text of ['Weekly pay: $25 - $30/hr', 'Monthly salary: $5,000/year', 'Weekly pay, $1,000 sign-on bonus', 'Weekly pay: $1,000 sign-on bonus', 'Weekly pay: $500 referral bonus', 'Weekly pay: $18 - $22', 'Bi-weekly Salary $1,538.46', 'Semi-monthly pay: $2,000']) expect(say(text), text).toBeNull();
});
