import { describe, expect, it } from 'vitest';
import { typeFromField, typeFromText, withoutWrongType, workTypeOf } from '../src/discovery/job-type.ts';

const short = (t: ReturnType<typeof typeFromText>) => (t ? [t.full && 'full', t.part && 'part', t.contract && 'contract'].filter(Boolean).join('+') : '');

describe('full-time, part-time or contract, only as the company says it', () => {
  it.each([
    ['FullTime', 'full'], ['PartTime', 'part'], ['Regular Full-Time', 'full'], ['Permanent Full Time', 'full'], ['full_time', 'full'],
    ['fulltime_permanent', 'full'], ['parttime_minijob', 'part'], ['fulltime_fixed_term', 'full+contract'], ['full-or-part-time', 'full+part'],
    ['Contract', 'contract'], ['Seasonal/Temporary Part-Time', 'part+contract'], ['On Call Part-Time', 'part'],
    ['BCBA', ''], ['Other', ''], ['National', ''], ['permanent', ''],
  ])('board field %s → %s', (value, want) => expect(short(typeFromField(value))).toBe(want));

  it.each([
    ['Job Type: Part-Time | Daytime & Evening Hours Available', 'part'],
    ['About us\n- Employment Type: Part-time, Contract\nMore', 'part+contract'],
    ['Position Type: Full-time, Direct W2 - [Not open to C2C or 1099]', 'full'],
    ['Employment Type: Permanent full-time, non-contract', 'full'],
    ['Employment Type: Full-time, not eligible for overtime, contract', 'full+contract'],
    ['Employment Type: Full-Time (contingent upon contract award)', 'full'],
    ['Employment Type Full-Time, Exempt\nEmployment Type: Full-Time, Prime Contractor Employee', 'full'],
    ['Employment Status: Full-time, 12-month / 260-day contract', 'full'],
    ['Employment Type: ☒ Full-Time ☐ Part-Time ☐ Contractor', 'full'],
    ['Employment Status - PRN', 'part'],
    ['Position Status: Temporary Full Time Term Ends: March 31', 'full+contract'],
    ['Schedule: Part-time (Weekends)', 'part'],
    ['Job Type\nFull-time', 'full'],
    ['Schedule: part time or full time, set with you at your interview', 'full+part'],
    ['This is a flexible, part-time position.', 'part'],
    ['This role is part time, with hours that vary.', 'part'],
    ['This is a full-time or part-time role.', 'full+part'],
    ['We are looking for a Part-Time Dental Assistant.', 'part'],
  ])('%s → %s', (text, want) => expect(short(typeFromText(text))).toBe(want));

  it.each([
    'This is NOT Part Time.',
    'If this position is full-time or part-time benefit eligible, you get a package.',
    'A casual work environment with seasonal goals.',
    'You will write contracts and manage temporary files.',
    'We offer a 2-week part-time phased return after parental leave.',
    'You will hire part-time staff for the holiday season.',
    'Travel coverage including a per diem allowance.',
    'Position: Contract Manager, Legal',
    'Schedule: contract reviews twice a week',
  ])('says nothing: %s', (text) => expect(typeFromText(text)).toBeNull());
});

describe('hours when the title, the text and the board disagree', () => {
  it.each([
    ['Caregiver', 'Full-Time', 'Pay: $21\nJob Type: Part-Time', 'part'],
    ['Alarm Monitor', 'Full time', 'This is a Part-Time position.', 'part'],
    ['Automotive Technician', 'Part-time', 'Employment Type: Full-Time', 'full'],
    ['Practical Nurse', 'Part-time', 'Job Type: Full-time, Part-time, or PRN', 'full+part'],
    ['Cook (Full Time)', 'Part-time', 'Job Type\nPart-time', 'full'],
    ['Restaurant Server', 'Part Time', 'Job type: full-time\nMeet our guests.', 'part'],
    ['Restaurant Server', null, 'Job type: full-time\nMeet our guests.', 'full'],
    ['Restaurant Server', null, 'Job type: full-time, part-time\nMeet our guests.', 'full+part'],
    ['Pizza Crew Member', 'Full Time/Part Time', 'Looking for part-time money? Apply now.', 'full+part'],
    ['Night Auditor', 'Full Time/Part Time', 'Status: Full-time', 'full+part'],
    ['FT External Mall Patrol', 'Full Time', 'Status: Part-time', 'full'],
    ['Environmental Aide I - FT (7:00am-3:00pm)', null, 'Keep the hospital clean.', 'full'],
    ['Caregiver', null, 'Status: full- and part-time', 'full+part'],
    ['Archaeologist', 'Seasonal Full-Time', 'This is a part-time position.', 'part+contract'],
    ['Restaurant Server', null, 'Meet our guests.', ''],
  ])('%s, board %s: %j → %s', (title, field, text, want) => expect(short(workTypeOf(title, field, text))).toBe(want));

  it('a text that says part-time and never full-time beats a board left on full-time', () => {
    expect(workTypeOf('Brand Ambassador', 'FullTime', 'Brand Ambassador\nPart-Time\nKnock on doors.')).toEqual({ full: false, part: true, contract: false });
    expect(workTypeOf('Program Manager', 'Full-time', 'We are seeking a part-time Program Manager to lead support.')).toEqual({ full: false, part: true, contract: false });
    // Said of others, or beside "full-time": the board stands.
    expect(workTypeOf('Program Manager', 'Full-time', 'You lead a team with part-time staff.')).toEqual({ full: true, part: false, contract: false });
    expect(workTypeOf('Caregiver', 'Full-time', 'Part-Time\nFull-time hours come up often.')).toEqual({ full: true, part: false, contract: false });
  });

  it('drops our own first line when it is wrong, and nothing a person wrote', () => {
    expect(withoutWrongType('Night Nurse (Part-Time)', null, 'Compensation: $30 per hour\nJob type: full-time\nCare for people.')).toBe('Compensation: $30 per hour\nCare for people.');
    expect(withoutWrongType('Night Nurse', null, 'Job type: full-time\nCare for people.')).toBe('Job type: full-time\nCare for people.');
    expect(withoutWrongType('Night Nurse (Part-Time)', null, 'Job Type: Full-time\nCare for people.')).toBe('Job Type: Full-time\nCare for people.');
  });
});

describe('what a posting says of itself inside a sentence', () => {
  const type = (text: string, title = 'Coordinator', field: string | null = null) => {
    const t = workTypeOf(title, field, text);
    return t ? [t.full && 'full', t.part && 'part', t.contract && 'contract'].filter(Boolean).join('+') : '';
  };
  it.each([
    ['The base salary range for this full-time position is $80,000 to $90,000.', 'full'],
    ['As a part-time Brand Ambassador, you bring our brand to life every day.', 'part'],
    ['Assignment Category: Full-time regular\nJob Shift: Night', 'full'],
    ['Assignment Category: Part Time 2 - Per Diem\nJob Type: Seasonal 13 week contract', 'part+contract'],
    ['This is a seasonal position. Hours vary with the weather.', 'contract'],
    ['This is a full-time temporary position for a project of 4 to 6 months.', 'full+contract'],
    ['This W2 contract role is open to local educators.', 'contract'],
    ['We are hiring for a temporary Administrative Assistant to work until March.', 'contract'],
    // Said of others, of benefits, or the opposite.
    ['All full-time employees receive equity in the business.', ''],
    ['As a full-time employee you will be eligible for benefits.', ''],
    ['This is not a temporary position.', ''],
    ['This is a permanent role, not a seasonal position.', ''],
    ['We are seeking a Smart Contract Engineer to work on our product.', ''],
    ['Hello Heart is hiring a Contract Operations Manager to support our team.', ''],
    ['As a stylist-in-training in this temporary 90-day position, you learn the business.', ''],
    ['Pay for this full-time position is $20. Pay for this part-time position is $18.', ''],
  ])('%s → %s', (text, said) => expect(type(text)).toBe(said));
  it('the board and the title still decide the hours', () => {
    expect(type('The range for this full-time position is $50,000.', 'Clerk', 'PartTime')).toBe('part');
    expect(type('This is a seasonal position.', 'Clerk, Part-Time')).toBe('part+contract');
  });
});

/** 161,599 of 395,263 jobs said nothing about hours on 2026-12-26; about one in ten of them does say it, in wordings nobody had read. */
describe('hours in a line or a sentence of its own', () => {
  it.each([
    ['About us\nFull time\nApply now', 'full'],
    ['Part-Time\n\nSell our spring line', 'part'],
    ['- Flexible part-time or full-time schedule', 'full+part'],
    ['Hourly Full-Time/1st Shift', 'full'],
    ['- Full-time hourly position with a competitive salary.', 'full'],
    ['- Full-time, set daytime route.', 'full'],
    ['Full time | Night shift- 6pm to 6am', 'full'],
    ['Schedule Type: Full-Time', 'full'],
    ['Full Time or Part Time: Full-Time/Part-Time', 'full+part'],
    ['Job Type/FTE: Full-Time (0.9 FTE)', 'full'],
    ['Immediate Opportunities: Full-time Home Daily Class A CDL Truck Drivers', 'full'],
    ['Classification: Full Time, Non-Exempt', 'full'],
    ['- Full time/Part time shifts available', 'full+part'],
    ['FTE: 1.0', 'full'],
    ['FTE%: 100.00', 'full'],
    ['50% FTE, 20 hours per week.', 'part'],
    ['The General Service Technician role is full time or part-time and is an hourly position', 'full+part'],
    ['Join the team! This role will be Full-Time Day Shift', 'full'],
    ['We\'re offering Full-time, Part-time, and PRN roles', 'full+part'],
    ['Full-time; Part-time and PRN positions available.', 'full+part'],
    ['WSP is currently initiating a search for a Full-Time Construction Inspector', 'full'],
    ['We are looking for a full-time Service Technician', 'full'],
    ['- Full-Time: Monday-Friday 8:00AM-4:30 PM CST', 'full'],
    ['Full-Time, Sunday 11:00 pm- 7:30 am; Tuesday-Friday 2:00 am- 10:30 am', 'full'],
    ['Boston\n- Part Time: 15-25 hours per week, 3 days per week', 'part'],
    ['Full Time Evenings', 'full'],
    ['San Antonio, TX | Full-Time | Monday–Friday, 8:00 AM – 5:00 PM', 'full'],
    ['AWARE · Great Falls, Montana · Full-time', 'full'],
    ['17.51 Hourly Rate | Full-Time | Shift Details: Days and shifts will vary', 'full'],
    ['Gambrills, Maryland | Full-Time or Part-Time', 'full+part'],
    ['Shift Type: Full-Time', 'full'],
    ['Time Basis: Full-Time', 'full'],
    ['Employment: Full-Time', 'full'],
    ['FTE: Full time, 1.0 FTE', 'full'],
    ['Duration: Full-Time', 'full'],
    ['Full-Time/Part-Time: Full-Time', 'full'],
    ['Part-Time or Full-Time: Full-Time - 5 days/week', 'full'],
    ['Contract Type: Full-time, 10-month non-exempt', 'full'],
    ['Employee Status: Full Time, Exempt', 'full'],
    ['Personnel Status: Full Time', 'full'],
    ['Schedule (FT/PT): Regular Full Time', 'full'],
    ['Schedule Details: Mon-Fri, Full-time.', 'full'],
    ['Kind of job: Security, Security- Part Time', 'part'],
    ['Location: District Wide | Status: Full Time 12 Month | Schedule: 40 Hours/Week', 'full'],
    ['Type of Work: Full-Time', 'full'],
    ['Category/Shift: Hourly Full-Time', 'full'],
    ['Shifts: Part-time 2p-10p', 'part'],
    ['Now Hiring - Full‑Time and Part-Time Licensed Hair Stylists', 'full+part'],
    ['ABM has a full time opening for an Office Clerk', 'full'],
    ['We are accepting applications for the full-time position of Prison File Clerk', 'full'],
  ])('%s → %s', (text, want) => expect(short(typeFromText(text))).toBe(want));

  it.each([
    'Full-time employees:\n- Health insurance',
    'Full-Time Benefits',
    '- Full-time only: dental insurance',
    'Pay is based on full-time employment.',
    'Authorized to work in the United States on a full-time basis',
    'Some roles require full-time in-office presence.',
    'FTE: 0.9',
    '- Per diem',
    '- Part Time/Per Diem also accrue Paid Time Off',
    'Part-Time\n- Discount\nFull-Time – All Prior Benefits PLUS\n- Medical',
    'Arcadis offers benefits for full time and part time positions.',
    'Join a team of energetic people in a wide variety of full-time and part-time roles',
    'This can lead to a part time or full time position',
    'FTE: 8 hours per day',
    'Two years of full-time experience',
    'We will tell you whether the role is full-time later',
    'Interns may move into full-time positions',
    'Seeking a full-time or part-time student',
    '- Paid vacation | Holidays (full-time)',
    'Full-Time: 10 days of paid time off, health insurance',
    'Medical | Dental | 401(k) for full-time team members',
    'Full time hours are not guaranteed',
    'Full Time (35 hrs+ per week) may be eligible for:',
    'Travel | Per Diem | Hotel paid',
  ])('still says nothing: %s', (text) => expect(typeFromText(text)).toBeNull());

  it('a board that says it is still believed first', () => {
    expect(short(workTypeOf('Nurse', 'Part-time', 'Full time\nCare for patients'))).toBe('part');
  });
});

describe('hours counted, not named', () => {
  const full = { full: true, part: false, contract: false }, part = { full: false, part: true, contract: false };
  it.each([
    'Hours Per Week: 40',
    'Hrs Per Week: 40',
    'Hours / Pay Period: 72-80',
    '- 40 hours/week',
    'Schedule: Day shift available | 36 or 48 hours per week',
    'HOURS: 40 HRS/WEEK FOR 10 WEEKS',
    'Work Schedule: 72 Hours Biweekly. Night shift with weekends and holidays as scheduled.',
    'STANDARD HOURS: 8 Hours/Day, 40 Hours/Week Monday - Friday',
    'Ability to work 50 hours per week.',
  ])('full-time: %s', (line) => expect(typeFromText(`We care for people.\n${line}\nApply today.`)).toEqual(full));
  it.each([
    'Schedule (Hours Per Week): 24',
    'Hours Per Pay Period: 0.2',
    'Hours: 15 to 25 hours per week',
    'Provides help for students; approximately 25 hours per week.',
    'Working Hours: Less than 20 hours per week',
    '3.75 Hours/Day, 10-Month Work Year (10:30 am- 2:15 pm)',
    'Food Prep Assistant 2.25 hrs/day',
  ])('part-time: %s', (line) => expect(typeFromText(`We care for people.\n${line}\nApply today.`)).toEqual(part));
  it.each([
    'Schedule: Intermittent: 0-40 hours per week',
    '- Overtime paid after 40 hours a week.',
    'Health & Welfare: $5.09/hour up to 40 hours/week',
    '- Stand and walk 10-12 hours per day',
    '- Medical and dental coverage (22.5 hours per week or above)',
    '- Availability for at least 10 hours per week across 3 days',
    '- Provides a minimum of 5 hours/day of direct services',
    '- Paid volunteer time: 40 hours per week',
    'Hours range from 10–20 hours/week to 30–40 hours/week',
    'Hours: 32 hours per week',
    '- Overhead reach: Up to 3 hours per day',
    '- At your laptop (~2 hours a day): planning routes',
    '7 1/2 Hours per day',
    '- Commitment to a minimum availability of 10 hours per week.',
    '- Works no fewer than 4 hours per week on each account',
    '- Push/Pull: Up to 50 lbs. between 1 and 2 hours per day',
    '- June 8–10: Virtual Intern Onboarding (3 days, 3 hours/day)',
    'Hours / Pay Period: 60-72',
    '8 hours per day, 3 days per week',
    'Hours: 8:00 a.m. to 4:30 p.m.',
    'Light summers: 10 hours/week for 5 weeks',
  ])('says nothing: %s', (line) => expect(typeFromText(`We care for people.\n${line}\nApply today.`)).toBeNull());
});

describe('a sentence about the week this job takes', () => {
  it.each([
    'Position requires 50 hours a week minimum',
    'Local route: 2000 miles a week; hourly wage $28-32 averaging 60 + hours a week.',
    '- Tuesday-Saturday 8am-4pm (40 hours)',
    '- 45-50 hours workweek',
    'Schedule: 40hrs/wk',
    'Employees are required to work 40 hours per week in office.',
    'Must be able to regularly work 40 hours per week plus overtime as required.',
    'The regular work schedule for this position is approximately 40+ hours per week (Monday-Friday and many weekends).',
    'Must work 40 hours a week spending approximately 20 hours teaching and 20 hours preparing.',
    'Work a standard 50-hour workweek (with applicable overtime paid)',
  ])('full-time: %s', (line) => expect(typeFromText(`We care for people.\n${line}\nApply today.`)).toEqual({ full: true, part: false, contract: false }));
  it.each([
    'Able to work in excess of 40 hours a week',
    '- Overtime pay starting at 40 hours worked per week',
    'You may work up to 60 hours a week in the busy season.',
    'This position is FLEX 0-40 hours per week.',
    'Expected to work 32-40 hours on-site per week.',
    'Summer: Monday – Friday, 8:45 AM – 5:45 PM (40 hrs/wk)',
    'We respond to messages within 48 hours, Monday to Friday.',
    'Pay is based on a 40-hour workweek.',
    'Must be able to work 40 hours per week, or part-time with 20 hours per week.',
  ])('says nothing: %s', (line) => expect(typeFromText(`We care for people.\n${line}\nApply today.`)).toBeNull());
});

describe('a posting that offers both, though its board took one answer', () => {
  it.each([
    'We welcome full-time and part-time availability. Tell us how many hours you want.',
    'Our unit is looking for a registered nurse for night shift, part time or full time.',
    'You can enjoy flexible scheduling to fit your life, whether you need part-time or full-time hours.',
    '- Full-time or part-time (some flexibility across mornings, afternoons, and evenings)',
    '- Full and Part Time positions available NOW!',
    '- PRN, Part-Time, or Full-Time',
    'Full Time, Part Time, & PRN options available',
    'Richmond, Virginia| Full-Time or Part-Time',
    '$16.24 - $17.55 per hour, based on experience | Full-Time & Part-Time',
    'This role reports to the Manager, can be full or part time depending on business needs.',
    'This role may be filled as either a part-time or full-time position.',
    'Full-time and part-time positions are available with infants, toddlers and preschoolers.',
    'We’re hiring full-time, part-time, and PRN Physical Therapists — including new grads.',
    '- Flexible scheduling with no minimums (full-time, part-time, per diem)',
  ])('both: %s', (line) => {
    for (const board of ['Full-time', 'Part-time', null]) expect(workTypeOf('Caregiver', board, `We care for people.\n${line}\nApply today.`)).toEqual({ full: true, part: true, contract: false });
  });
  it.each([
    'Full/Part Time:',
    'Full-time or Part-time: Full-time',
    'Eligibility varies based on full or part-time status.',
    '- Paid Time Off (full-time and part-time employees)',
    'Vacation and holiday pay for both full-time and part-time stylists! Dental insurance for full-time and part-time staff.',
    'Work in a wide variety of full-time and part-time roles to conduct a search.',
    'Such study may have been performed on a full-time or part-time basis.',
    'This may lead to part / full time employment opportunities.',
    '6 months of volunteer, part time or full time experience',
  ])('the board’s answer stands: %s', (line) => expect(workTypeOf('Caregiver', 'Full-time', `We care for people.\n${line}\nApply today.`)).toEqual({ full: true, part: false, contract: false }));
  it('a title that names the hours decides', () => expect(workTypeOf('Caregiver (Part-time)', 'Full-time', 'Full-time and part-time positions available')).toEqual({ full: false, part: true, contract: false }));
});

describe('on call: PRN and per diem jobs', () => {
  it.each([
    'As a per diem Emergency Credentialed Veterinary Technician, you’re part of a team that thrives.',
    'As a PRN Registered Nurse, you will coordinate care.',
    'We invite you to consider our per diem opportunity to earn more.',
    'You want a flexible per diem role close to home.',
    'PER DIEM LICENSED PRACTICAL NURSE (LPN)',
    'Job Shift: Per Diem',
    'Hours Per Week: Per Diem',
    'Cath Lab Department (Per diem, Day shift)',
    'Join our PRN Lab team supporting two health centers.',
  ])('part-time: %s', (line) => expect(typeFromText(`We care for people.\n${line}\nApply today.`)).toEqual({ full: false, part: true, contract: false }));
  it.each([
    'Some overnight travel, hotel and per diem provided.',
    'Available for Per Diem Employees and Part-time Employees working under 20 hours per week.',
    'Rate is $30.88/hr. plus $1,246 weekly per diem to qualified candidates.',
    'Per Diem: $100/day',
    '- Per diem',
    'Gives PRN medication as ordered.',
    'Requirement may vary for per diem staff.',
  ])('says nothing: %s', (line) => expect(typeFromText(`We care for people.\n${line}\nApply today.`)).toBeNull());
});
