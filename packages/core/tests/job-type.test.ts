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
    ['Caregiver', null, 'Status: full- and part-time', 'full+part'],
    ['Archaeologist', 'Seasonal Full-Time', 'This is a part-time position.', 'part+contract'],
    ['Restaurant Server', null, 'Meet our guests.', ''],
  ])('%s, board %s: %j → %s', (title, field, text, want) => expect(short(workTypeOf(title, field, text))).toBe(want));

  it('drops our own first line when it is wrong, and nothing a person wrote', () => {
    expect(withoutWrongType('Night Nurse (Part-Time)', null, 'Compensation: $30 per hour\nJob type: full-time\nCare for people.')).toBe('Compensation: $30 per hour\nCare for people.');
    expect(withoutWrongType('Night Nurse', null, 'Job type: full-time\nCare for people.')).toBe('Job type: full-time\nCare for people.');
    expect(withoutWrongType('Night Nurse (Part-Time)', null, 'Job Type: Full-time\nCare for people.')).toBe('Job Type: Full-time\nCare for people.');
  });
});
