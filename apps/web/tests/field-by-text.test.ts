import { describe, expect, it } from 'vitest';
import { fieldOf } from '@applypilot/crawler/src/classify.ts';
import { fieldByEmployer, fieldBySkills, fieldByText } from '../src/field-by-text.ts';

const long = (text: string) => `${text}\n${'You will join a friendly team and grow with us. '.repeat(12)}`;
const APP = long('Build our SaaS codebase in TypeScript, React and Python on AWS. Review pull requests and design APIs.');
const PLANT = long('Mechanical design in SolidWorks, HVAC and piping for manufacturing plants. Some Python and AWS is a plus.');
const FACTORY = long('Lead the tooling, machining and HVAC teams. Mechanical design in AutoCAD for our manufacturing plant.');
const ADMIN = long('Run Active Directory, VMware, Microsoft 365, Cisco switches and firewalls. Keep backups and DNS healthy.');
const LAWYERS = long('A personal injury law firm needs a case manager to help attorneys with litigation and demand letters.');
const CLINIC = long('Help patients with treatment plans, case management and discharge. Behavioral health and Medicaid experience needed.');
const DINER = long('Run our restaurant: greet guests, plan the menu, lead kitchen cooks and keep food safety high.');

describe('titles that say too little are filed by their text', () => {
  it.each([
    ['Staff Engineer', 'engineering', APP, 'software'],
    ['Senior Product Engineer II', 'engineering', APP, 'software'],
    ['Director of Engineering', 'engineering', APP, 'software'],
    ['Research Engineer', 'science', APP, 'software'],
    ['Web SDK Engineer', 'engineering', APP, 'software'],
    ['Staff Payments Engineer', 'engineering', APP, 'software'],
    ['Bridge Engineer', 'engineering', PLANT, 'engineering'],
    ['Staff Engineer', 'engineering', PLANT, 'engineering'],
    ['Senior Mechanical Engineer', 'engineering', APP, 'engineering'],
    ['Systems Engineer', 'engineering', ADMIN, 'it'],
    ['Engineering Manager', 'software', FACTORY, 'engineering'],
    ['Member of Technical Staff', 'software', FACTORY, 'engineering'],
    ['Engineering Manager', 'software', APP, 'software'],
    ['Embedded Software Engineer', 'software', FACTORY, 'software'],
    ['Firmware Engineering Manager', 'software', FACTORY, 'software'],
    ['Case Manager', 'healthcare', LAWYERS, 'legal'],
    ['Case Manager', 'healthcare', CLINIC, 'healthcare'],
    ['Program Manager', 'product', CLINIC, 'healthcare'],
    ['Program Manager', 'product', APP, 'product'],
    ['General Manager', 'operations', DINER, 'hospitality'],
    ['General Manager', 'operations', PLANT, 'operations'],
    ['Registered Nurse', 'healthcare', LAWYERS, 'healthcare'],
    ['2027 Summer Associate', 'other', LAWYERS, 'legal'],
    ['Summer Associate', 'other', APP, 'other'],
    ['Staff Engineer', 'engineering', 'Python, React, AWS, APIs', 'engineering'],
  ] as const)('%s (%s)', (title, field, description, want) => expect(fieldByText({ title, description }, field)).toBe(want));
});

describe('people who keep a building running, and people who admit patients', () => {
  const HOTEL = 'You keep our hotel running: guest rooms, boilers, plumbing, painting and preventive maintenance. '.repeat(5);
  const ROCKET = 'You own the design of the vehicle. Bachelor of Science in Mechanical Engineering. HVAC, boilers and chillers a plus, plumbing too. '.repeat(4);
  const WARD = 'You meet patients and families, check Medicare and Medicaid, and plan discharge with the nursing team. '.repeat(5);
  const NURSES = 'You talk with prospective students about our nursing program, its clinical hours with patients, and tuition. '.repeat(5);
  it.each([
    ['Chief Engineer', 'engineering', HOTEL, 'trades'],
    ['Engineer II', 'engineering', HOTEL, 'trades'],
    ['Director of Engineering', 'engineering', HOTEL, 'trades'],
    ['Chief Engineer', 'engineering', ROCKET, 'engineering'],
    ['Mechanical Engineer', 'engineering', HOTEL, 'engineering'],
    ['Critical Facilities Engineer', 'engineering', HOTEL, 'engineering'],
    ['Admissions Director', 'education', WARD, 'healthcare'],
    ['Admissions Counselor', 'education', NURSES, 'education'],
  ] as const)('%s (%s) → %s', (title, field, description, want) => expect(fieldByText({ title, description }, field)).toBe(want));
});

it('a title that names no kind of work takes what its employer nearly always hires for', () => {
  const at = (company: string, field: 'other' | 'hospitality' | 'trades', n: number, flags = 0) => Array.from({ length: n }, () => ({ company, title: 'Team Leader', field, flags }));
  const [diner] = at('Acme Diner', 'other', 1);
  const [mixed] = at('Acme Group', 'other', 1);
  const [small] = at('Tiny Cafe', 'other', 1);
  const [agency] = at('Acme Staffing', 'other', 1, 4);
  const jobs = [diner!, mixed!, small!, agency!, ...at('Acme Diner', 'hospitality', 9), ...at('Acme Diner', 'trades', 1), ...at('Acme Group', 'hospitality', 5), ...at('Acme Group', 'trades', 5), ...at('Tiny Cafe', 'hospitality', 4), ...at('Acme Staffing', 'trades', 9, 4)];
  expect([...fieldByEmployer(jobs, 4)]).toEqual([[diner, 'hospitality']]);
});

it('the front desk of an employer that is a clinic is healthcare, a hotel’s is not', () => {
  const job = (company: string, title: string, field: 'hospitality' | 'healthcare') => ({ company, title, field });
  const desk = job('Acme Eye Doctors', 'Front Desk Coordinator', 'hospitality');
  const gym = job('Acme Eye Doctors', 'Front Desk Representative - Fitness Center', 'hospitality');
  const hotel = job('Acme Inn', 'Front Desk Agent', 'hospitality');
  const many = (company: string, field: 'hospitality' | 'healthcare') => Array.from({ length: 9 }, () => job(company, 'Assistant', field));
  expect([...fieldByEmployer([desk, gym, hotel, ...many('Acme Eye Doctors', 'healthcare'), ...many('Acme Inn', 'hospitality')], 4)]).toEqual([[desk, 'healthcare']]);
});

it('a shift supervisor works where the employer does: at a guard company, a group home or a diner', () => {
  type Kind = 'hospitality' | 'healthcare' | 'security' | 'operations' | 'finance' | 'sales' | 'admin';
  const job = (company: string, title: string, field: Kind) => ({ company, title, field });
  const many = (company: string, field: Kind) => Array.from({ length: 19 }, () => job(company, 'Someone', field));
  const guards = job('Acme Guards', 'Shift Supervisor - Weekends', 'hospitality');
  const home = job('Acme Homes', 'House Manager', 'hospitality');
  const bank = job('Acme Bank', 'Assistant Branch Manager - Elm Street', 'operations');
  const chain = job('Acme Diner', 'District Manager', 'operations');
  const stay = [
    job('Acme Homes', 'Assistant Manager - Food Service', 'hospitality'),
    job('Acme Diner', 'Shift Supervisor', 'hospitality'),
    job('Acme Guards', 'District Manager', 'operations'),
    job('Acme Diner', 'Office Manager', 'operations'),
    job('Acme Phones', 'Assistant Manager', 'hospitality'),
  ];
  const others = [...many('Acme Guards', 'security'), ...many('Acme Homes', 'healthcare'), ...many('Acme Bank', 'finance'), ...many('Acme Diner', 'hospitality'), ...many('Acme Phones', 'sales')];
  expect([...fieldByEmployer([guards, home, bank, chain, ...stay, ...others], 4)]).toEqual([[guards, 'security'], [home, 'healthcare'], [bank, 'finance'], [chain, 'hospitality']]);
});

it('a title that names no kind of work takes the one whose jobs ask for the same skills', () => {
  type Row = { field: 'other' | 'finance' | 'trades'; skills: string[] };
  const many = (field: Row['field'], ...skills: string[]) => Array.from({ length: 50 }, (): Row => ({ field, skills }));
  const taught = [...many('finance', 'accounting', 'excel', 'cpa', 'erp'), ...many('trades', 'cdl', 'forklift', 'osha', 'excel')];
  const [money, mixed, few]: Row[] = [
    { field: 'other', skills: ['accounting', 'excel', 'cpa', 'erp'] },
    { field: 'other', skills: ['accounting', 'cpa', 'cdl', 'forklift'] },
    { field: 'other', skills: ['accounting', 'cpa', 'erp'] },
  ];
  expect([...fieldBySkills([...taught, money!, mixed!, few!])]).toEqual([[money, 'finance']]);
});

it('a residential technician works in a treatment home or on garage doors', () => {
  const home = long('Support residents in our substance use treatment program and keep the house safe. Clinical staff are on call for recovery needs.');
  const doors = long('Install and repair residential garage doors and openers at customers\' homes.');
  expect(fieldByText({ title: 'Residential Technician', description: home }, 'trades')).toBe('healthcare');
  expect(fieldByText({ title: 'Residential Technician', description: doors }, 'trades')).toBe('trades');
});

it('a service assistant clears tables at a restaurant and washes cars at a dealer', () => {
  expect(fieldByText({ title: 'Service Assistant', description: DINER }, 'admin')).toBe('hospitality');
  expect(fieldByText({ title: 'Service Assistant', description: long('Move, wash and charge vehicles at our service center, and greet their owners.') }, 'admin')).toBe('admin');
});

describe('jobs a school district files by kind', () => {
  const at = (title: string, kind: string) => fieldByText({ title, description: `Kind of job: ${kind}\n\nSee attachment.` }, fieldOf(title));
  it.each([
    ['Secondary English', 'Teacher - Regular Ed., Secondary English', 'education'],
    ['SLC Aide', 'Paraprofessional, Instructional, Instructional Aide - Special Education', 'education'],
    ['Counselor - Secondary', 'Guidance Counselor', 'education'],
    ['School Nurse', 'Student Support Services, School Nurse', 'healthcare'],
    ['Health Aide', 'Classified Student Support, Instructional Aide', 'healthcare'],
    ['Bus Driver', 'Transportation', fieldOf('Bus Driver')],
  ])('%s', (title, kind, field) => expect(at(title, kind)).toBe(field));
});

it('a technician of no named trade, and a registrar, belong to the hospital that hires them', () => {
  type Kind = 'engineering' | 'education' | 'healthcare' | 'trades';
  const job = (company: string, title: string, field: Kind) => ({ company, title, field });
  const many = (company: string, field: Kind) => Array.from({ length: 19 }, () => job(company, 'Someone', field));
  const lab = job('Acme Hospital', 'Pathology Technician', 'engineering');
  const births = job('Acme Hospital', 'Vital Stats Registrar', 'education');
  const stay = [
    job('Acme Hospital', 'Biomedical Equipment Technician', 'engineering'),
    job('Acme Hospital', 'Information Services Technician', 'engineering'),
    job('Acme Hospital', 'Clinical Instructor', 'education'),
    job('Acme College', 'Registrar', 'education'),
    job('Acme Works', 'Process Technician', 'engineering'),
  ];
  expect([...fieldByEmployer([lab, births, ...stay, ...many('Acme Hospital', 'healthcare'), ...many('Acme College', 'education'), ...many('Acme Works', 'trades')], 4)]).toEqual([[lab, 'healthcare'], [births, 'admin']]);
});
