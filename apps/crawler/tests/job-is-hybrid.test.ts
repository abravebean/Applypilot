import { describe, expect, it } from 'vitest';
import { settleWorkplace } from '../src/classify.ts';

// Jobs shown as on-site whose own text calls them hybrid. Wordings from live postings, December 2026.
it.each([
  'This position will be hybrid in Plano, TX and candidates must live within a 50-mile radius',
  'Acme offers a dynamic hybrid working model for this role, requiring 3 days per week in our SF Hub',
  'Full time · Hybrid (3 days per week onsite)',
  '- Hybrid Office: Minimum of 3x in office per week',
  'Location | San Francisco, CA (Hybrid)',
  '- Acme offers a flexible/hybrid model of 3 days onsite and 2 days remote (onsite Tuesdays, Wednesdays and a third day unique to each team)',
  'We follow a flexible hybrid model that translates to more than half of your time on-site in our San Francisco office',
  'We operate on a hybrid model with a minimum of two days per week at office locations.',
  'Please note, this position is designated as flexible (aka hybrid), and the expectation is',
  'We expect this role to be hybrid, with some time in-office',
  'Note: This will be a hybrid onsite internship position',
  'Remote/Hybrid/Onsite: Hybrid',
  'Due to the requirement to perform a portion of work onsite, this position will be considered hybrid',
  'This role is based in Chicago, IL and will operate on a hybrid basis, with a base',
  'The role is based in our New York City office on a hybrid (4+1) schedule',
  'Location/Schedule: Arlington, TX - Hybrid',
  'We operate a hybrid working model, with roughly 50% of your time in the office',
  'That’s why we’ve adopted a hybrid approach, with teams in the office around four days a week.',
  'This is a New York-based position with a hybrid in-office presence of 2 to 3 days per week.',
  'Workplace Designation: Hybrid',
  '- Hybrid',
  'Additional Details: Monday - Friday, 6:00 PM - 2:30 AM, Hybrid.',
  'Hybrid: Monday-Thursday in office',
])('hybrid: %s', (line) => expect(settleWorkplace('Account Manager', `Acme is hiring.\n${line}\nRequirements`, 'onsite')).toBe('hybrid'));

it.each([
  'This position is not eligible for a hybrid work schedule',
  'Most teams follow a hybrid workplace model',
  'Some roles may allow hybrid or remote work based on business needs',
  'Although Acme is on a hybrid model this specific role requires being in office 5 days a week',
  'A flexible hybrid model and robust time off policies encourage work-life balance',
  'This role is designed for a hybrid operator who writes code and talks to customers',
  'This position offers an on-site, hybrid, or remote work arrangement',
  'Must be able to work in-office only; remote or hybrid options are not available',
  'Note: this position may become hybrid after training',
  'Job Title: Yard Jockey/Forklift Operator Hybrid',
  '- Experience with distributed or hybrid onsite/remote teams',
  '- Competitive Compensation: This role offers a hybrid compensation structure designed to provide stability',
  'Location: Remote, On-Site or Hybrid',
])('still on-site: %s', (line) => expect(settleWorkplace('Account Manager', `Acme is hiring.\n${line}\nRequirements`, 'onsite')).toBe('onsite'));

it('a driver of hybrid cars does not work from home', () => {
  expect(settleWorkplace('Delivery Driver', 'This position will be hybrid in Plano, TX', 'onsite')).toBe('onsite');
});

it.each([
  'Employees work onsite 4 days a week and 1 day remotely.',
  'This role is based in our Brooklyn, NY office, requiring four days in the office and one day remote per week.',
  'The schedule is Monday - Friday with 4 days onsite, 1 day remote.',
  'We offer a working environment with three days in the office and up to two days at home.',
  'Location: Onsite in Whippany, NJ, with the flexibility to work from home one day a week.',
])('some days at home every week: %s', (line) => expect(settleWorkplace('Account Manager', `Acme is hiring.\n${line}\nRequirements`, 'onsite')).toBe('hybrid'));

it.each([
  'Will eventually move to 3 days onsite, 2 days remote.',
  'Option to work remotely up to two days per week following a three-month probationary period.',
  'Hybrid availability: 5 days/week in our office for the first 6 months; then 4 days in person and 1 day remote.',
  'You may be eligible for the option to work remotely one day a week.',
])('days at home only later or perhaps: %s', (line) => expect(settleWorkplace('Account Manager', `Acme is hiring.\n${line}\nRequirements`, 'onsite')).toBe('onsite'));

describe('care given at the patient’s home', () => {
  const place = (title: string, line: string) => settleWorkplace(title, `Acme cares for people.\n${line}\nRequirements`, 'remote');
  it.each([
    ['Per Diem Clinical Research Nurse - Home Visits', 'This is a travel role that requires on-site visits to participants homes.'],
    ['Per Diem Respiratory Therapist', 'Reliable transportation and the ability to travel to patients’ homes within the assigned service area.'],
    ['Bilingual Behavior Therapist', 'We are looking for people to join our team, providing in-home services in the Baltimore area.'],
  ])('%s is not remote', (title, line) => expect(place(title, line)).toBe('onsite'));
  it.each([
    ['Triage Nurse', 'Our clinicians visit patients in their homes; you answer their calls.'],
    ['Registered Nurse', 'You care for patients by telehealth while our paramedics travel to patients’ homes.'],
    ['Software Engineer', 'Our nurses travel to patients’ homes.'],
  ])('%s stays remote', (title, line) => expect(place(title, line)).toBe('remote'));
});
