import { describe, expect, it } from 'vitest';
import { countsCommission, employerUnnamed, isOwnContractor, startsIfWon } from '../src/discovery/strings-attached.ts';

describe('a job that starts only if a contract is won', () => {
  it.each([
    'This position is contingent upon contract award.',
    '**Contingent Upon Award**',
    'Status: Active. *Pending Contract Award*',
    'THIS POSITION IS CONTINGENT ON CONTRACT AWARD',
    'Employment is contingent upon contract award and satisfaction of security requirements',
    'This role is contingent upon the award of the contract.',
    'Openings: 3 | Full-time, 100% dedicated | Contingent upon contract award',
    'The position is contingent on a successful contract award.',
    'Contingent Upon Both Contract Award and Customer Approval',
    'This position is contingent on Element 84 receiving the contract award.',
    'Employment is contingent upon task-order award and final requirements.',
    'Actual hiring is contingent upon signed award.',
    'We are currently seeking qualified candidates to include in our proposal for an upcoming government contract.',
  ])('yes: %s', (line) => expect(startsIfWon('Analyst', `Join us.\n${line}`)).toBe(true));

  it.each([
    'Position Contingent Upon Contract Award: No',
    'This position is not contingent on contract award; it is funded.',
    'Employment is contingent upon a background check.',
    'You will support contract award and closeout.',
    'This is a grant-funded position and is contingent upon funding availability.',
    'The bonus is contingent upon award of the annual plan.',
    'Offers are contingent on passing a drug test. We are an award-winning company.',
    'Write the proposal and work with candidates and clients on every bid.',
    'Candidates should include a writing sample, such as a winning proposal.',
  ])('no: %s', (line) => expect(startsIfWon('Analyst', `Join us.\n${line}`)).toBe(false));
});

describe('an independent contractor', () => {
  it.each([
    'This is a 1099 independent contractor engagement.',
    'Job Type: 1099 Independent Contractor',
    '- Independent contractor position (1099)',
    'This is a full-time 1099 role',
    'Engagement: Independent Contractor (1099)',
    'Independent contractor (1099), approximately 25-35/week',
    'Worker type: 1099 independent contractor assignment',
    'This is an independent contractor position with competitive compensation',
  ])('yes: %s', (line) => expect(isOwnContractor('Therapist', `Join us.\n${line}`)).toBe(true));
  it('reads the title too', () => expect(isOwnContractor('Field Inspector 1099 Contractor', '')).toBe(true));

  it.each([
    'We do not accept 1099 independent consultants.',
    'This position is available as a full time W2 or 1099 contract role.',
    'We will use this to evaluate your application for employment or an independent contractor role, as applicable.',
    'Prepare 1099 forms for contractors and process payroll.',
    'Manage 1099 contractors in the field.',
    'We offer both W-2 employee and 1099 independent contractor opportunities.',
    'Onboard 1099 contractors.',
    'For 1099 contractor roles, this includes live identity verification.',
    'Our clinicians, mostly nurse practitioners working as 1099 contractors, see patients in 40 states.',
    'Understanding of a 1099 contract.',
  ])('no: %s', (line) => expect(isOwnContractor('Therapist', `Join us.\n${line}`)).toBe(false));
});

describe('an employer the posting does not name', () => {
  it.each([
    ['Project Manager', 'This position is listed on behalf of a partner company, who manages all applications and next steps.'],
    ['CDL-A Driver', 'This position is with a trucking carrier we recruit for. The carrier is named to qualified applicants.'],
    ['Controller', 'Our client, a leading maker of medical devices, is seeking a Controller.'],
    ['Plant Manager', 'We are recruiting on behalf of our client in Ohio.'],
    ['Affiliate Manager', 'Our client is an international online gaming company offering sports betting.'],
    ['Network Engineer', 'We seek an engineer for a confidential public-sector client in Galveston.'],
  ])('%s: %s', (title, text) => expect(employerUnnamed(title, text)).toBe(true));
  it.each([
    ['Caregiver', 'Our client is looking for a caregiver three mornings a week.'],
    ['Account Manager', 'You will negotiate on behalf of our clients and keep them happy.'],
    ['Paralegal', 'Draft letters on behalf of clients.'],
    ['Consultant', 'We work with clients in every industry.'],
  ])('named, or something else is meant: %s: %s', (title, text) => expect(employerUnnamed(title, text)).toBe(false));
});

describe('an amount with commission, bonuses or tips in it', () => {
  it.each([
    ['Pay: $150,000 - $600,000 Total Compensation ($24,000 base salary + uncapped commission)', 150000, 600000],
    ['Compensation & Benefits\n- Pay range: $40,000–$160,000 annually (commission; total compensation depends on sales)', 40000, 160000],
    ['Experienced Automotive Sales Consultant – $48,000–$200,000+ Earning Potential', 48000, 200000],
    ['Compensation: $80,000 - $250,000 per base + commission', 80000, 250000],
    ['Compensation: $120,000 base + uncapped commission (Total Earnings Potential $300,000–$800,000+)', 300000, 800000],
    ['The total compensation for this role in the first year is $400K-$900K, which is inclusive of base salary, bonuses and more', 400000, 900000],
    ['Compensation: $100,000 - $300,000/year *Compensation is commission-based.', 100000, 300000],
    ['Total annual earnings range from $36,000 to $125,000, including bonuses, sales incentives', 36000, 125000],
    ['OTE: $180,000 - $220,000', 180000, 220000],
    ['Earn $25 - $35 per hour including tips', 25, 35],
    ['The range for this role is $175,000.00 - $600,000.00 in total compensation.', 175000, 600000],
    ['the total cash compensation range (base + bonus) is $200,000 to $250,000', 200000, 250000],
    ['The estimated salary range for this role is $200,000 - $275,000 OTE depending on experience.', 200000, 275000],
    ['The anticipated on target earning (OTE) range for this role is $400,000-$430,000 USD, with a 50/50 split', 400000, 430000],
    ['Learn more below.\nAnnual OTE Salary\n$350,000\u2014$350,000 USD', 350000, 350000],
    ['Salary + Commission Total\n$146,000\u2014$165,500 USD', 146000, 165500],
    ['Salary: $125,000-$225,000 (OTE, base + commission)', 125000, 225000],
    ['Salary: $55K - $100K (salary and uncapped commission)', 55000, 100000],
    ['Our design consultants make anywhere between $152,000 - $350,000/year with our bonus structure.', 152000, 350000],
    ['Pay: $22\u2013$27/hr average ($11 + Profit Share + Tips)', 22, 27],
    ['$70,000 Base Salary | $100,000\u2013$130,000 Total Annual Earning Potential | Full-Time', 100000, 130000],
    ['Compensation: Base: 90,000, OTE: $180,000', 180000, 180000],
    ['The anticipated on target earning (OTE) range for this role is $400,000-$430,000 USD, with a 50/50 split, in addition to meaningful equity.', 400000, 430000],
    ['Compensation: $36,920 - $100,000 per base + commission', 36920, 100000],
    ['Compensation: $130,000 - $185,000 per year\nField Sales Trainer | 130k - 185K+ Earning Potential', 130000, 185000],
    ['Estimated annual salary of $350,000- $380,000 (base/variable) with uncapped commissions.', 350000, 380000],
    ['Total Targeted Cash\n$115,000\u2014$185,000 USD', 115000, 185000],
    ['Boston, MA: $178,000 - $197,000\nOn target ranges above include base plus a portion of variable compensation.', 178000, 197000],
    ['Potential pay range of $18.00-$23.50 per flat rate hour. This includes incentive-based pay, so your skills drive your income.', 18, 23.5],
    ['Team members can earn from $25 to $33 per hour. Pay earned is from Base Pay, Commissions and Tips.', 25, 33],
    ['The OTE (on-target earnings) inclusive of base + commission is in the range of $190,000 to $230,000 (base salary of $95,000 to $115,000).', 190000, 230000],
    ['Our drivers make an average $100,000 to $105,000 per year.', 100000, 105000],
    ['$15.00 an hour + tips (averaging $18-21 an hour)', 18, 21],
    ['Compensation: $53,600 target total ($41,600 base + $12,000 variable target after training).', 53600, 53600],
  ])('counts them: %s', (text, min, max) => expect(countsCommission(text, { min, max })).toBe(true));
  it.each([
    ['Base pay: $80,000 - $300,000 - The salary range listed here has been provided', 80000, 300000],
    ['Salary range: $90,000 - $110,000 plus commission', 90000, 110000],
    ['The base salary range for this role is $90,000 - $110,000. Total compensation may include bonus and equity.', 90000, 110000],
    ['The US base salary range for this role is $90,000 - $110,000 and is not inclusive of bonus.', 90000, 110000],
    ['Our total compensation package includes a salary of $90,000 - $110,000 plus benefits', 90000, 110000],
    ['$17 - $20 per hour. Tips are extra', 17, 20],
    ['Pay range: $70,000 to $85,000 per year, bonus eligible', 70000, 85000],
    ['$150,000 - $170,000k base, ($225,000- $275,000k OTE)', 150000, 170000],
    ['Total Target Compensation (TTC): $175,000 base salary + $175,000 target commission = $350,000 OTE.', 175000, 175000],
    ['Compensation: $65,000\u2013$85,000 base salary, plus $15,000\u2013$50,000 in target annual commission, with uncapped earning potential.', 65000, 85000],
    ['Compensation: $150,000-$165,000 base; $300,000-$330,000 total expected compensation (base plus commission)', 150000, 165000],
    ['the pay range is expected to be between $93,500 and $112,000/year, with an expected On Target Earnings (OTE) between $110,000 and $140,000/year (including bonus)', 93500, 112000],
    ['A bonus when you refer a new team member to one of our 180+ partner hospitals. Salary: $18.00 - $21.00 per hour', 18, 21],
    ['Behavior Technicians earn $15.50 to $25.00 per hour (W-2).', 15.5, 25],
    ['Set your own schedule, earn up to $172/day, and make a difference', 172, 172],
    ['Compensation $52,000\u2013$76,000 annually with bonus opportunities', 52000, 76000],
    ['Salary: $130k \u2013 $200k base + bonus + equity', 130000, 200000],
    ['$140,000- $170,000 USD with bonus eligibility.', 140000, 170000],
    ['Salary Description $17 - 19/hour + Tips + Overtime', 17, 19],
    ['The estimated pay range is $120,000 - $170,000 in base salary plus annual bonus potential.', 120000, 170000],
    ['Base: $155,000–$165,000 (OTE is double base; commissions are uncapped)', 155000, 165000],
    ['A new guard will earn no less than $105,000 in base earnings during their first year', 105000, 105000],
    ['Compensation: $15 - $16 per base + bonus', 15, 16],
    ['Compensation: $80,000 - $90,000 per base + commission', 80000, 90000],
    ['The expected base pay range for this position in the San Francisco area is $72,000 - $90,000, not inclusive of potential equity, bonus or benefits.', 72000, 90000],
    ['Pay range $35-$40 per hour, plus commission based on experience.', 35, 40],
    ['$20.32 per hour + tips averaging $5-$9 per shift hour', 20.32, 20.32],
  ])('is the base: %s', (text, min, max) => expect(countsCommission(text, { min, max })).toBe(false));
  it('reads the note a company puts in every posting, for its sales jobs only', () => {
    const text = 'For sales roles, the range provided is the role’s On Target Earnings ("OTE") range.\nAnnual Salary:\n$380,000—$450,000 USD';
    expect(countsCommission(text, { min: 380_000, max: 450_000 }, 'Strategic Account Executive')).toBe(true);
    expect(countsCommission(text, { min: 380_000, max: 450_000 }, 'Electrical Engineer')).toBe(false);
  });
});

it('staff jobs that only mention contractors, and jobs that take both, are no contractor jobs', () => {
  expect(isOwnContractor('Actuary', 'These benefits are for full-time employees only. 1099/Contract Providers are ineligible for these benefits.')).toBe(false);
  expect(isOwnContractor('Therapist', 'Paid per session:\n- 1099 contractor: starting at 15 hours per week\n- W2 employee: starting at 25 hours per week')).toBe(false);
});
