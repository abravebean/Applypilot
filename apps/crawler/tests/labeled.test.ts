import { describe, expect, it } from 'vitest';
import { fieldOf, levelOf } from '../src/classify.ts';

// Hand-labeled real-world titles: what a job seeker would expect each to be filed under.
// Add a row whenever a title lands in the wrong place on the site.
const LEVELS: Array<[string, ReturnType<typeof levelOf>]> = [
  ['Caregiver for Senior Client', 'mid'],
  ['Senior Client Partner', 'senior'],
  ['Student - TA Methods 4', 'mid'],
  ['Staff Nurse', 'mid'],
  ['Staff Accountant', 'mid'],
  ['Staff Software Engineer', 'senior'],
  ['Dental Assistant', 'mid'],
  ['Registered Dental Hygienist', 'mid'],
  ['Office Manager - Dental Practice', 'mid'],
  ['Practice Manager', 'lead'],
  ['Shift Supervisor', 'lead'],
  ['Store Manager', 'lead'],
  ['Assistant Store Manager', 'mid'],
  ['Assistant Nurse Manager - Resource Team', 'mid'],
  ['Assistant Manager Trainee', 'entry'],
  ['E&I Engineer', 'mid'],
  ['I&C Technician', 'mid'],
  ['Engineer I', 'entry'],
  ['Early Career & University Recruiter', 'mid'],
  ['Senior Program Manager, Intern Experience', 'senior'],
  ['Marketing Intern', 'intern'],
  ['Account Manager', 'mid'],
  ['Senior Product Manager', 'senior'],
  ['Technical Program Manager', 'mid'],
  ['Customer Success Manager', 'mid'],
  ['Director of Engineering', 'lead'],
  ['VP, Sales', 'lead'],
  ['AVP, Finance', 'lead'],
  ['SVP Product Marketing', 'lead'],
  ['Head of Design', 'lead'],
  ['Staff Software Engineer', 'senior'],
  ['Principal Data Scientist', 'senior'],
  ['Solutions Architect', 'senior'],
  ['Engineering Manager, Payments', 'lead'],
  ['Nurse Manager - ICU', 'lead'],
  ['Software Engineer II', 'mid'],
  ['Junior Accountant', 'entry'],
  ['Summer Intern - Finance', 'intern'],
];

const FIELDS: Array<[string, ReturnType<typeof fieldOf>]> = [
  ['Principal Software Engineer', 'software'],
  ['Principal Consultant', 'operations'],
  ['Assistant Principal', 'education'],
  ['Home Health Aide', 'healthcare'],
  ['Housekeeper', 'hospitality'],
  ['Design Engineer', 'engineering'],
  ['UX Design Engineer', 'design'],
  ['Dental Assistant', 'healthcare'],
  ['Registered Dental Hygienist', 'healthcare'],
  ['Pharmacy Technician', 'healthcare'],
  ['Registered Nurse - Med Surg', 'healthcare'],
  ['Line Cook', 'hospitality'],
  ['Barista', 'hospitality'],
  ['Warehouse Associate', 'trades'],
  ['CDL Truck Driver', 'trades'],
  ['HVAC Technician', 'trades'],
  ['Software Engineer', 'software'],
  ['Accountant', 'finance'],
];

describe('hand-labeled titles', () => {
  it.each(LEVELS)('level: %s → %s', (title, want) => expect(levelOf(title)).toBe(want));
  it.each(FIELDS)('field: %s → %s', (title, want) => expect(fieldOf(title)).toBe(want));
});
