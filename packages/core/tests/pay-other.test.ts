import { describe, expect, it } from 'vitest';
import { otherPay } from '../src/discovery/pay-other.ts';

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
  ])('nothing: %s', (text) => expect(say(text)).toBeNull());
});
