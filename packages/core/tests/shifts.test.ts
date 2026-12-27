import { describe, expect, it } from 'vitest';
import { shiftsOf } from '../src/discovery/shifts.ts';

const read = (title: string, text = '') => {
  const s = shiftsOf(title, text);
  return [s.night && 'night', s.weekend && 'weekend'].filter(Boolean).join('+');
};

describe('night and weekend jobs', () => {
  it.each([
    ['Overnight Stocker', 'night'],
    ['Certified Nursing Assistant (Full Time, 11pm - 7am)', 'night'],
    ['Medication Technician*Part Time 11P-7A*Weekly Pay', 'night'],
    ['Memory Care LPN 6p-6a', 'night'],
    ['Physician (Nocturnist)', 'night'],
    ['Warehouse Associate - 2nd Shift (3:30pm - 1:30am)', ''],
    ['Cook 5am-1pm', ''],
    ['Machine Operator - 3rd Shift', 'night'],
    ['Caregiver (NOC Shift)', 'night'],
    ['Medication Technician - NOC', 'night'],
    ['Night Auditor - Part Time', 'night'],
    ['In-Home Night Nurse (RN/LVN) - Over Night Shifts', 'night'],
    ['Security Officer - Weekend Nights', 'night+weekend'],
    ['Cashier - Weekends', 'weekend'],
    ['Assembly Tech - 3x12 (Fri - Sun)', 'weekend'],
    ['Saturday Receptionist', 'weekend'],
    ['Team Member (Sundays 2p-6p)', 'weekend'],
    ['Physical Therapist - Weekend Home Health', 'weekend'],
    ['RN - Weekends Home Hospice', 'weekend'],
    ['RN (Nights 7 on/ 7 off)', 'night'],
    ['Physician - Virtual Urgent Care (Nights - 7 days on & 7 days off)', 'night'],
    ['Diesel Technician - Weekends Off', ''],
    ['NOC Engineer', ''],
    ['Network Operations Center (NOC) Analyst', ''],
    ['3rd Grade Teacher', ''],
    ['Third Party Risk Manager', ''],
    ['Overnight Camp Coordinator', ''],
    ['CDL Driver - Home Every Night', ''],
    ['CDL-A Driver - Home Weekends', ''],
    ['X-Ray Technologist | No Nights, Weekends, or Holidays', ''],
    ['Diesel Technician - Weekends Off!', ''],
    ['Caregiver - Every Other Weekend', ''],
    ['Housekeeper - Tuesday-Saturday', ''],
    ['Warehouse Associate Sunday - Thursday', ''],
    ['Maintenance Tech - Days Off: Sunday & Monday', ''],
    ['Satellite Systems Operator', ''],
  ])('title: %s → "%s"', (title, want) => expect(read(title)).toBe(want));

  it.each([
    ['Shift: Night', 'night'],
    ['Work Schedule: Overnight | Four 10-hour shifts', 'night'],
    ['Hours: Tuesday-Saturday, 11:00 p.m.-7:30 a.m.', 'night'],
    ['Shifts available: 2:45p-11p and 11p-7a', 'night'],
    ['- Day and overnight shifts available', 'night'],
    ['Schedule: Saturday and Sunday, 3pm-11pm', 'weekend'],
    ['Schedule:\n- Saturday & Sunday, 9:00 AM - 5:00 PM', 'weekend'],
    ['- Weekend shifts', 'weekend'],
    ['Part-time, PRN, day, night, overnight, and weekend shifts', 'night+weekend'],
    ['- Morning, evening, overnight & weekend shifts', 'night+weekend'],
    ['Schedule: Monday to Thursday, 5:30 am to 3:30 pm. Three-day weekend every week.', ''],
    ['Must be willing to work evening, night, and weekend shifts', ''],
    ['Shift: Weekend Nights', 'night+weekend'],
    // Being available, now and then, or the opposite.
    ['Must be able to work nights, weekends and holidays.', ''],
    ['Flexible schedule, including nights and weekends', ''],
    ['May work occasional overnight shifts', ''],
    ['No nights, weekends, or on-call', ''],
    ['Overnight travel as needed', ''],
    ['Schedule: M-F, 9am – 5pm, some weekend and evening availability required', ''],
    ['Schedule: weekend availability highly preferred', ''],
    ['One weekend shift required (not both)', ''],
    ['Shift: Every third weekend', ''],
    ['Weekend Schedule: No', ''],
    ['Shift: Sunday to Thursday, 8am to 5pm (off Friday/Saturday)', ''],
    // What is paid on top.
    ['- Shift differentials: Additional $1.00/hour for PM shifts, $2.00/hour for NOC shifts, and $4.00/hr for weekend shifts!', ''],
    ['+$1.00/hr overnight shift differential', ''],
    ['Ready to step away from night shifts and call?', ''],
    ['Quiet hours are 10pm - 7am', ''],
  ])('text: %s → "%s"', (text, want) => expect(read('Team Member', text)).toBe(want));

  it('knows a few hours of cleaning in the evening from a night shift', () => {
    expect(read('Part-Time Evening Bank Cleaner', 'Schedule: Monday/Wednesday/Friday. Approximately 1 hours per night. Flexible start after 5:30pm')).toBe('');
    expect(read('Cleaner', 'Schedule: 3 nights per week')).toBe('night');
  });
  it('keeps to the shift the title names', () => {
    expect(read('Test Technician (1st Shift)', '- 1st shift 6:00 AM - 2:30 PM\n- 3rd shift 10 PM - 6:30 AM')).toBe('');
    expect(read('RN, Day Shift', 'Night shift nurses are paid more.')).toBe('');
  });

  it('leaves out what the employer says of its other jobs', () => {
    expect(read('Reporting Analyst', 'Shift: Day\nMany of our positions offer the opportunity to work day or night shifts, weekdays or weekends.')).toBe('');
    // A board's own field is often left at "Day": the text knows better.
    expect(read('Nurse', 'Shift: Day\n- 12-Hour Night Shift')).toBe('night');
  });

  it('reads a list of days with the hours run together', () => {
    expect(read('Security Officer', 'Job Schedule:\nDayTime\nMon10:00 PM - 06:00 AM\nThur10:00 PM - 06:00 AM')).toBe('night');
    expect(read('Security Officer', 'Job Schedule:\nDayTime\nSat07:00 AM - 03:00 PM\nSun07:00 AM - 03:00 PM')).toBe('weekend');
    expect(read('Security Officer', 'Job Schedule:\nDayTime\nMon07:00 AM - 03:00 PM\nSat07:00 AM - 03:00 PM')).toBe('');
    // A shop's opening hours.
    expect(read('Parts Clerk', 'Hours:\nMonday – Friday: 8:00 am – 5:00 pm\nSaturday: 8:00 am – 3:00 pm')).toBe('');
  });

  it('believes a title that ends in "Day"', () => {
    const text = 'Shift: Night\nWe also run a night shift.';
    expect(read('Forklift Operator, Day', text)).toBe('');
    expect(read('Clinical Pharmacist - Part-time - Day', text)).toBe('');
    expect(read('Production Associate Day 1 Benefits', text)).toBe('night');
    expect(read('Registered Nurse', text)).toBe('night');
  });
});

describe('night hours in a line that says more', () => {
  it.each([
    'Work Hours: 9pm – 7am with rotating weekends',
    'Hourly Full-Time, 3rd shift – 6:00pm – 6:00am, 24/7 Schedule (3 days on, 2 days off)',
    '- Must be available to work 9:00PM-5:00AM',
    'Work Schedule: Nights shift, 7:30pm-8:00am variable days including weekends and holidays',
    'C shift, 5pm-5am Sunday-Tuesday, every other Wednesday',
    'TOUR OF DUTY: Sunday evening to Thursday morning, 6:00 pm through 4:30 am.',
    '- Full-Time Night Shift - 10 pm to 6:30 am, working every other weekend',
    'Shift: Rotating Night Shift, 7:00 PM – 7:00 AM',
  ])('nights: %s', (line) => expect(shiftsOf('Technician', `Acme is hiring.\n${line}\nApply today.`).night).toBe(true));
  it.each([
    'Shift Differential (6:00 PM – 6:00 AM): $2.00 per hour',
    'May be asked to cover calls from 7pm to 7am',
    'Shift: 2nd shift, 3:00pm - 11:30pm with rotating weekends',
    'Rotating shifts: 6am-6pm and 6pm-6am, including weekends',
    'Our plant runs three shifts, including one from 11pm to 7am',
  ])('not nights: %s', (line) => expect(shiftsOf('Technician', `Acme is hiring.\n${line}\nApply today.`).night).toBe(false));
});
