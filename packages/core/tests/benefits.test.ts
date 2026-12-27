import { describe, expect, it } from 'vitest';
import { considersRecord, offersHealth, offersRetirement } from '../src/discovery/benefits.ts';

const yes = (f: (t: string) => boolean, lines: string[]) => expect(lines.filter((x) => !f(x))).toEqual([]);
const no = (f: (t: string) => boolean, lines: string[]) => expect(lines.filter((x) => f(x))).toEqual([]);

describe('what a posting offers', () => {
  it('health insurance, however it is listed', () => {
    yes(offersHealth, [
      'Benefits: medical, dental, and vision insurance',
      '- Medical/Dental/Vision',
      'We offer health insurance after 60 days.',
      'Benefits include but are not limited to: medical, dental, vision, and paid time off',
      'Platinum-level healthcare, vision, dental, and life insurance',
      'Medical (BC/BS), Dental (Delta), and Vision (VSP)',
      '100% employer sponsored healthcare',
    ]);
  });
  it('not the work, somebody else’s, or none', () => {
    no(offersHealth, [
      'Experience billing medical insurance',
      'Verify patients’ health insurance before each visit',
      'Sell health insurance plans to seniors',
      'This position is not eligible for medical, dental, vision, or PTO benefits.',
      'We do not offer health insurance.',
      'Medical insurance claims processing',
      'Monitor system health and performance plans',
      'A leader in the healthcare industry',
      'Dental assistant for a busy office',
    ]);
  });
  it('a retirement plan', () => {
    yes(offersRetirement, ['401(k) with company match', '401k match', '- 401-K', '403(b) plan', 'Pension', 'including but not limited to 401k and PTO', 'Retirement plan with employer contributions']);
    no(offersRetirement, ['Interns are not eligible for 401(k).', 'Work with clients on their retirement plans', 'Audit 401(k) plans', 'Room 401 King Street', 'Retirement community dining aide']);
  });
  it('one perk of a list, beside others with "assistance", "members" or "accounts" in their names', () => {
    yes(offersRetirement, [
      'Tuition assistance, loan assistance and 401(k) retirement package and company match.',
      'Team members may have access to a 401(k) with employer match',
      'Short-term disability, long-term disability, 401(k) match, flexible spending accounts, employee assistance program',
      'Medical, dental, vacation, retirement, employee discounts and more!',
      '- Retirement: we match the first 5% of your contributions',
      'Benefits include: PERA retirement, paid time off',
      'From retirement to health care, from total well-being to your daily commute',
      'Professional development grants, 401k plan and many other benefits',
      '- Prepare for the Future: 401(k) with company match',
      'Gym partnership with ClassPass, 401(k) matching plan',
    ]);
    yes(offersHealth, [
      'Benefit programs, generally including health insurance, flexible spending accounts, health savings accounts',
      'Team members may have access to medical, dental, and vision coverage',
      'Benefits Package: 401(k) matching, medical, paid time off (after 1 year) and EAP.',
      'Enjoy comprehensive health and wellness coverage and a 401(k) match',
      'Benefits include health, pharmacy, optical and dental care benefits',
      'Medical with wellness incentives, dental, and vision',
      'Health, 401(k), PTO & Sick Leave',
      'Student loan repayment, health insurance and PTO',
      'We offer great pay. Coordinates with your life: health insurance, PTO.',
    ]);
  });
  it('words of a list that are the employer’s business or its rules', () => {
    no(offersRetirement, [
      'We offer property and casualty insurance, retirement and investment solutions, and individual insurance.',
      'Provide assistance with 401(k) enrollment to clients',
      'Process approved employee changes, benefits, retirement plan and separation requirements within applicable deadlines.',
      'Work with payroll to keep records aligned, and support the retirement plan audit',
      'Promotion, compensation, and retirement are based solely on merit',
      'Marketing to health groups, retirement homes, nursing homes',
      'No 401k.',
    ]);
    no(offersHealth, ['Assistance with health insurance claims', 'We handle the hard stuff: payroll, health insurance, 401(k)s, and HR', 'Files medical and financial records', 'Vacation and Health/Flex Time', '- Administers team member benefit programs, including medical, dental, vision, life insurance and disability', 'At least 10 years in benefits or health insurance.', 'With over 60 partnerships with health plans, PBMs and others', 'Work beside dedicated medical, dental, and behavioral health professionals.', 'Follow student health plans', 'Works with health and life sciences companies']);
  });
  it('a record that is considered, not one that rules out', () => {
    yes(considersRecord, [
      'We will consider for employment qualified applicants with arrest and conviction records.',
      'Qualified applicants with criminal histories will be considered.',
      'Applicants with a felony conviction are encouraged to apply.',
      'Qualified applications with arrest or conviction records will be considered for employment in accordance with the Los Angeles County Fair Chance Ordinance.',
      'We consider everyone without regard to race, color, religion, sex, age, national origin, disability, veteran status, or any other protected characteristic under federal, state, or local law, including those with a criminal history, in a manner consistent with the law.',
      'We are a second chance employer',
      'We will consider applicants under the San Francisco Fair Chance Ordinance',
      'We are a background-friendly workplace',
    ]);
    no(considersRecord, [
      'Must pass a criminal background check.',
      'Must have no criminal convictions; all applications will be considered.',
      'We cannot consider applicants with a criminal record.',
      'A criminal record will be considered disqualifying.',
      'Applicants with a felony conviction will not be considered.',
      'Convictions will be considered when deciding on an offer.',
      'Criminal history will be considered on a case-by-case basis.',
      'Bachelor’s in Criminal Justice; we welcome new graduates',
      'Give your second chance to shine',
    ]);
  });
});

/** From part-time jobs on 2026-12-26: about 2,000 showed insurance that only their full-time colleagues get. */
describe('benefits of a part-time job', () => {
  it.each([
    ['its own line', '- Access to medical, dental, and vision benefits for full-time employees.'],
    ['brackets', '- Health, Dental, Vision and Life Insurance (Full Time Only after 60 days)'],
    ['one sentence of many', 'We hire now. Full-time positions also offer medical, dental and vision insurance. Apply today.'],
    ['the line above the list', 'In addition, full-time employees are offered:\n- Paid time off\n- Medical, Prescription, Dental & Vision Insurance'],
    ['a heading', 'Perks\n- Free lunch\nFull-Time Benefits Package\n- Medical and dental plans'],
    ['more for some', 'Benefits for all team members include a discount, with additional benefits available for full time employees like medical/vision/dental plans.'],
    ['a heading that is a dot itself', '- Discounts\n- Full-time staff also get:\n- Health insurance'],
  ])('kept for full-time staff: %s', (_what, text) => {
    expect(offersHealth(text, true)).toBe(false);
    expect(offersHealth(text)).toBe(true);
  });

  it.each([
    ['both named', '- Medical, dental and vision for full-time and part-time employees'],
    ['both above the list', 'All AutoZoners (Full-Time and Part-Time):\n- Competitive pay\n- Medical, dental and vision plans'],
    ['both in short', 'Health benefits options are available for all part- and full-time employees at Ensemble.'],
    ['nothing said', 'Benefits:\n- Health insurance'],
    ['another perk is for full-time staff', 'Benefits:\n- Company paid life insurance for full time employees\n- Health insurance'],
    ['another sentence is about full-time work', 'Grow into a full-time career. We offer medical, dental and vision insurance.'],
    ['said twice', 'Full-time staff:\n- Medical, dental and vision insurance\nPart-time staff:\n- Medical and dental insurance'],
  ])('offered: %s', (_what, text) => {
    expect(offersHealth(text, true)).toBe(true);
  });

  it('a retirement plan is read the same way', () => {
    expect(offersRetirement('Full-time only:\n- 401(k) with match', true)).toBe(false);
    expect(offersRetirement('- 401(k) for everyone\nFull-time only:\n- Pension', true)).toBe(true);
  });
});

it('a promise made only to applicants in one place says nothing about a job elsewhere', () => {
  const heading = 'Los Angeles Unincorporated County Candidates Only: Qualified applicants with arrest or conviction records will be considered for employment.';
  expect(considersRecord(heading, ['TX'])).toBe(false);
  expect(considersRecord(heading, ['CA', 'TX'])).toBe(true);
  expect(considersRecord(heading)).toBe(true);
  expect(considersRecord('San Francisco Residents Only\nWe will consider qualified applicants with arrest and conviction records.', ['NJ'])).toBe(false);
  expect(considersRecord('Pursuant to the San Francisco Fair Chance Ordinance, we will consider qualified applicants with arrest and conviction records.', ['TX'])).toBe(true);
  // The name of the law alone promises nothing.
  expect(considersRecord('The background check follows the California Fair Chance Act.')).toBe(false);
  expect(considersRecord(`${heading.slice(0, -1)} in accordance with the Los Angeles County Fair Chance Ordinance for Employers.`, ['TX'])).toBe(false);
  expect(considersRecord('Our Fair Chance policy: people with a criminal record are encouraged to apply.', ['TX'])).toBe(true);
});
