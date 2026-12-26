import { describe, expect, it } from 'vitest';
import { fieldOf, levelFor, levelOf } from '../src/classify.ts';

/** Titles as real employers write them, from a sample read by eye (DECISIONS 119). */
describe('level from the title', () => {
  it.each([
    ['Kitchen Staff', 'mid'], ['Summer Camp Staff, Waco (2027)', 'mid'], ['Tax Staff', 'mid'], ['Quality Control Staff Member', 'mid'], ['Staff Attorney, Affordable Housing Program', 'mid'],
    ['Staff Software Engineer', 'senior'], ['Senior / Staff Product Engineer', 'senior'], ['Member of Technical Staff', 'senior'], ['Staff Penetration Tester', 'senior'], ['Software Engineer, Staff', 'senior'],
    ['Registered Nurse, Senior Living Visits', 'mid'], ['Part Time Senior Caregiver', 'mid'], ['Primary Care Provider - Senior Health', 'mid'], ['Senior Health Economist', 'senior'], ['Senior Community Manager', 'senior'],
    ['Teachers: K-5', 'mid'], ['Material Handler, 1st shift, Site 3', 'mid'], ['LPN - 1:1', 'mid'], ['Systems Engineer 3', 'senior'], ['Software Engineer 3, Billing Platform', 'senior'], ['[Mid Level] Quality Technician 3 - Phones', 'mid'],
    ['Network Engineer 1 (D26)', 'entry'], ['CDL Driver 1, Class A', 'entry'],
    ['Elementary Assistant Principal', 'lead'], ['High School Principal', 'lead'], ['Principal Engineer', 'senior'],
    ['Postdoctoral Fellow', 'mid'], ['Retail Sales Expert', 'mid'], ['Subject Matter Expert', 'senior'],
    ['Associate Veterinarian', 'mid'], ['New Grad Associate Veterinarian', 'entry'], ['Warehouse Associate', 'entry'],
    ['Medical Assistant Apprenticeship', 'entry'], ['Apprentice Electrician', 'entry'], ['Internship/Apprenticeship, Welding', 'intern'], ['Registered Nurse (RN), Inpatient - NICU Level 4', 'mid'], ['Clinical Nurse Level 4', 'senior'], ['Lead Generator', 'mid'],
    ['Store Manager Trainee', 'entry'], ['Manager in Training', 'entry'], ['Store Manager in Training (MIT)', 'entry'], ['Store Manager', 'lead'], ['Software Engineer, New Grads 2027', 'entry'],
    ['Registered Nurse - IV Team', 'mid'], ['Infusion RN – Oncology & IV Therapy', 'mid'], ['LPN, IV Certified', 'mid'], ['Machine Operator IV', 'senior'],
    ['Senior Home Caregiver', 'mid'], ['Experienced Caregiver for Seniors', 'mid'], ['Senior Care & Personal Support Aide', 'mid'], ['Senior Care Manager', 'senior'],
    ['Utility Technician I to III', 'mid'], ['Electrician I, II, III, IV, or Journey Level', 'mid'], ['Mechanic 1/2/3', 'mid'], ['Technician III', 'senior'], ['Mechanical Installer I, II or III', 'mid'], ['Journeyman Electrician - Working Lead', 'lead'],
    ['Staff Geotechnical Engineer', 'mid'], ['Staff Civil Engineer - Hydraulics', 'mid'], ['Staff Structural Engineer', 'senior'],
    ['Junior Golf Leader', 'mid'], ['Junior High Teacher', 'mid'], ['Junior Accountant', 'entry'], ['Journeyman - Water Plant (4-Year Apprentice, Electrician)', 'mid'],
    // A capital I drawn as a line is no grade, and "Jr/Sr" at the end is a school.
    ['Plastic/Cosmetic Surgeon I Jacksonville, FL I Flexible Schedule', 'mid'], ['Unit Secretary I Part Time I 8am-6:30pm', 'mid'], ['Unit Secretary I - Part Time', 'entry'],
    ['School Based Counselor - Pulaski Jr/Sr', 'mid'], ['CSAS Jr./Sr. High Science Teacher', 'mid'],
    ['Staff Psychologist - Interdisciplinary Program', 'mid'], ['Lead Product Manager', 'senior'], ['Group Product Manager', 'senior'], ['Product Manager', 'mid'], ['Medical Group Program Manager, Radiology', 'mid'],
    ['Patient Care Representative - Family Care Plaza 4', 'mid'], ['Guest Environment Expert - Turndown', 'mid'], ['Internship Coordinator', 'mid'],
    // People who run a program for interns or co-ops are not the interns.
    ['BSW Internship & Online Coordinator', 'mid'], ['Assistant Director, Employer Partnerships Co-op', 'lead'], ['Agriculture & Co-Op Education Director', 'lead'], ['Software Engineer Co-op', 'intern'], ['Marketing Intern', 'intern'], ['Recruiting Intern', 'intern'], ['Technical Recruiter - Interns', 'mid'],
  ])('%s → %s', (title, level) => expect(levelOf(title)).toBe(level));
});

it.each([
  ['Registered Mammographer - Casual', 'healthcare'], ['Senior Professional Fee Coder-Remote', 'healthcare'], ['Dual Rate Supervisor, Full-Time', 'hospitality'], ['Microbiologist, EM', 'science'], ['Field CISO', 'security'],
  ['New Car Salesman', 'sales'], ['Global Treasurer', 'finance'], ['Traffic Signal Worker', 'trades'], ['Head of DevSecOps', 'software'], ['Logistician', 'operations'], ['Sports Director', 'other'],
])('%s is under %s, not Other by mistake', (title, field) => expect(fieldOf(title)).toBe(field));

describe('"contract" as a kind of employment is not law', () => {
  it.each([
    ['(Contract) GTM Recruiter', 'people'], ['Real Estate Photographer, Naples FL (Contract)', 'marketing'], ['CONTRACT - Content Writer', 'marketing'], ['Founding Smart Contract Engineer', 'software'],
    ['Contract Specialist I', 'legal'], ['Senior Contract Manager', 'legal'], ['Contract & Pricing Manager', 'legal'], ['Environmental Services Technician', 'trades'],
  ])('%s → %s', (title, field) => expect(fieldOf(title)).toBe(field));
});

describe('the posting’s own ask over the number or the word in its title', () => {
  it.each([
    ['Junior Analyst', 7, 0, 'mid'], ['Junior Analyst', 3, 0, 'entry'], ['Junior Analyst', null, 0, 'entry'], ['Entry-Level Painter', 5, 0, 'entry'], ['Library Associate III', null, 31_000, 'mid'], ['Assembler III', null, 25_000, 'mid'],
    ['Engineer III', 2, 0, 'mid'], ['Engineer III', 5, 150_000, 'senior'], ['Engineer III', null, 0, 'senior'], ['Senior Cook', null, 31_000, 'senior'], ['Senior Engineer III', 2, 0, 'senior'],
  ] as const)('%s asking %s years at $%s → %s', (title, years, pay, level) => expect(levelFor(title, years, false, pay)).toBe(level));
  it.each([['Van Driver, Senior Program', 'mid'], ['DVM - Associate', 'mid'], ['Associate or Full Professor', 'mid'], ['Senior Program Manager', 'senior']])('%s → %s', (title, level) => expect(levelOf(title)).toBe(level));
});

describe('managers of work, not of people', () => {
  it.each([
    ['Business Development Manager', 'mid'], ['Strategic Partnerships Manager, Healthcare', 'mid'], ['Household Manager & Family Assistant', 'mid'], ['Global Supply Manager, Raw Metals', 'mid'],
    ['Contracts Manager', 'mid'], ['Events Manager', 'mid'], ['Lead Proposal Manager', 'senior'], ['Government Affairs Manager', 'mid'],
    ['Postdoctoral Research Associate', 'mid'], ['Executive Assistant to the Chief Technology Officer', 'mid'], ['Senior Executive Assistant to the CEO', 'senior'], ['Vice President', 'lead'], ['Guest Experience Expert', 'mid'], ['Radar Subject Matter Expert', 'senior'], ['Research Associate', 'entry'], ['Senior Business Development Manager', 'senior'], ['Sr. Communications Manager', 'senior'], ['Junior Contracts Manager', 'entry'],
    ['Supervisory Program Manager', 'lead'], ['Supervisory Nurse (Pediatric Clinic)', 'lead'], ['Registered Nurse (O-3 Billet) Non-Supervisory', 'mid'],
    ['Director of Business Development', 'lead'], ['Store Manager', 'lead'], ['Engineering Manager', 'lead'], ['Nurse Manager', 'lead'],
  ] as const)('%s is %s', (title, level) => expect(levelOf(title)).toBe(level));
  it('a title that says mid-level stays mid-level', () => {
    expect(levelFor('Mid-Level Software Engineer', 8, false)).toBe('mid');
    expect(levelFor('Software Engineer', 8, false)).toBe('senior');
  });
});

describe('heads of a company whose title has no "director" in it', () => {
  it.each([
    ['Controller', 'lead'], ['Senior Controller', 'lead'], ['Plant Controller', 'lead'], ['Controller - Nonprofit', 'lead'], ['General Counsel', 'lead'], ['CFO - Construction', 'lead'], ['Executive Chef, 550 Madison', 'lead'], ['Head Chef', 'lead'], ['President/CEO', 'lead'],
    ['Assistant Controller', 'mid'], ['Document Controller', 'mid'], ['Inventory Controller', 'mid'], ['Senior Project Controller', 'senior'], ['Traffic Controller', 'mid'], ["Controller's Administrative Assistant", 'mid'], ['Controller and IO Product Engineer', 'mid'],
    ['Associate General Counsel, Product', 'senior'], ['Executive Sous Chef', 'mid'], ['CTO Clinical Research Nurse', 'mid'], ['Founder Content Producer', 'mid'], ["President's Office Coordinator", 'mid'],
  ] as const)('%s is %s', (title, level) => expect(levelOf(title)).toBe(level));
});
