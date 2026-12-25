import { describe, expect, it } from 'vitest';
import { looksUnpaid } from '../src/trust.ts';

// A posting read as unpaid never reaches the site, so "unpaid" said of a lunch, an invoice or an agency must not count.

describe('a paid job that says "unpaid" in passing', () => {
  it.each([
    'Shift is 8 hours with a 30-minute unpaid lunch.',
    'Lunch is unpaid.',
    'Unpaid FMLA and parental leave.',
    'Follow up on unpaid invoices.',
    'Research unpaid claims and denials with insurance companies.',
    'No unpaid overtime.',
    'On-call time is unpaid unless you are called in.',
    'Summers are unpaid.',
    'Two unpaid days off a year.',
    'Unpaid internships do not count as experience.',
    'No compensation will be paid to agencies.',
    'Resumes from recruiters are unsolicited and may be used without compensation.',
    'No salary range is listed because it depends on the state.',
    'No pay cut for remote work.',
    'Employees may be suspended without pay.',
    'Recruit and train people for each volunteer position.',
    'Match neighbors to a volunteer opportunity.',
    'This is not a commission-only role.',
    'Commission-only roles are not offered here.',
    'Pay is not provided for travel time.',
    'Six months experience in a work or volunteer position is required.',
    'May be some travel, on a volunteer basis.',
    'These are paid positions and are not offered on a volunteer basis.',
    'Supervise unpaid volunteers.',
    'Collect unpaid balances at the time of registration.',
    'We follow a "No PO, No Pay" policy.',
    'Two years of paid or unpaid childcare experience.',
  ])('is kept: %s', (line) => {
    expect(looksUnpaid('Office Clerk', `Join our office.\n${line}`)).toBe(false);
  });

  it.each([
    'This is an unpaid internship with an unpaid lunch.',
    'This position is unpaid.',
    'The internship is currently unpaid.',
    'Compensation: Unpaid',
    'Unpaid until funding is secured.',
    'Summer Marketing Intern (unpaid)',
    'There is no pay for this role.',
    'This internship is without pay.',
    'Our agency works with third parties, and this internship has no compensation.',
    'Board service is unpaid.',
    'All clinical experience as a student or volunteer is unpaid.',
    'Temporary, part-time, Volunteer/Unpaid',
    'Status: Unpaid',
    'Volunteer research position, unpaid',
    'This is a volunteer opportunity.',
    'This is a commission-only role.',
  ])('is left out: %s', (line) => {
    expect(looksUnpaid('Office Clerk', `Join our office.\n${line}`)).toBe(true);
  });

  it.each(['Volunteer Coordinator', 'Volunteer Manager - (Torrington)', 'Volunteer & Intern Coordinator', 'Director of Volunteer Services', 'Volunteer Engagement Specialist', 'Executive Director of Volunteer Strategy', 'Manager, Volunteer Program Management'])(
    'the paid job of leading volunteers is kept: %s',
    (title) => {
      expect(looksUnpaid(title, 'Train and thank our volunteers. $24 an hour.')).toBe(false);
    },
  );

  it.each(['Volunteer Firefighter', 'Volunteer Assistant Coach', 'Hospice Volunteer', 'Volunteer Social Media Manager', 'Board Member - Volunteer Position', 'Volunteer Coordinator (unpaid)'])('a volunteer is not: %s', (title) => {
    expect(looksUnpaid(title, 'Join us.')).toBe(true);
  });
});
