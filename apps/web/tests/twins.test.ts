/** One word, two lines of work: found by reading made-up resumes against the real jobs (Dec 24 2026). */
import { fieldOf } from '@applypilot/crawler/src/classify.ts';
import { describe, expect, it } from 'vitest';
import { fieldsOf, jobFit, lacksLicense, whyFits, type MatchProfile } from '../src/match.ts';
import { DEFAULT_FILTERS, matches, relevance, type Job } from '../src/shared.ts';

const job = (title: string, skills: string[] = []): Job => ({
  id: title, title, company: 'Acme', location: 'Dallas, TX', moreLocations: 0, states: ['TX'], country: 'us', workplace: 'onsite', field: fieldOf(title), level: 'mid',
  pay: null, posted: '2026-12-24', skills, yearsMin: null, place: 'Dallas, TX', otherPlaces: [],
});
const person = (titles: string[], skills: string[] = []): MatchProfile => ({ v: 1, titles, skillItems: [], skills, years: 4, states: [], remoteOk: true });

/** [who, their skills, their kind of job, not their kind of job] */
const CASES: Array<[string[], string[], string[], string[]]> = [
  [['Medical Billing Specialist'], ['medical billing'], ['Medical Billing Specialist', 'Medical Billing Associate', 'Billing Specialist', 'Senior Billing Specialist'], ['Medical Assistant', 'Medical Assistant - Part-Time', 'Medical Assistant-Senior', 'Assistant-Medical', 'Medical Courier']],
  [['Project Architect'], ['revit', 'autocad'], ['Project Architect', 'Senior Project Architect', 'Project Architect - Retail'], ['Solutions Architect', 'Architect - Infrastructure Systems', 'Principal Architect', 'Sr. Project Network Architect']],
  [['Solutions Architect'], ['aws', 'terraform'], ['Solutions Architect', 'Cloud Solutions Architect'], ['Landscape Architect', 'Project Architect']],
  [['Security Analyst'], ['splunk', 'siem'], ['Security Analyst', 'Cyber Security Analyst', 'Security Operations Analyst'], ['Security Associate', 'Security Associate (overnight)', 'Security - Nights & Weekends', 'Security', 'Security Officer']],
  [['Security Officer'], ['cpr'], ['Security Officer - 3rd Shift', 'Part Time Security Officer', 'Security Associate', 'Security'], ['Information Security Analyst', 'Security Engineer']],
  [['Production Assistant', 'Video Editor'], ['premiere pro', 'after effects'], ['Video Editor', 'Broadcast Production Assistant', 'Part-Time Production Assistant'], ['Production Associate', 'Production Associate - 2nd Shift', 'Production - Repair Technician']],
  [['Production Supervisor'], ['lean manufacturing'], ['Production Supervisor', 'Senior Production Supervisor', 'Supervisor Production'], ['Production Associate', 'Video Production Supervisor']],
  [['Sales Engineer'], ['salesforce'], ['Sales Engineer', 'Senior Sales Engineer', 'Lead Sales Engineer'], ['Sales Associate', 'Sales (Level 1)']],
  [['Interior Designer'], ['sketchup'], ['Interior Designer', 'Junior Interior Designer', 'Senior Interior Designer - Hospitality'], ['Designer', 'Senior Designer, Wovens - On 34th', 'Designer V, AS Mechanical']],
  [['Store Manager', 'Sales Associate'], ['merchandising', 'cash handling'], ['Store Manager', 'Retail Sales Associate'], ['Enterprise Sales Manager', 'Sales Development Manager']],
  [['Postdoctoral Research Fellow'], ['cell culture', 'pcr'], ['Postdoctoral Fellow', 'Research Fellow - Oncology'], ['Policy Fellow', 'Legal Fellow, Advocacy']],
  [['Truck Driver'], ['cdl'], ['Truck Driver', 'CDL Truck Driver Roll Off'], ['Work-From-Home Truck Driver Recruiter (1099 Partner)']],
  [['Dental Assistant'], [], ['Dental Assistant', 'Dental Assistant (RDA)', 'Pediatric Dental Assistant'], ['Dental Scheduler', 'Dental Coder (Onsite)', 'Dental Instructor (Part Time)']],
  [['Claims Adjuster'], [], ['Claims Adjuster', 'Auto Claims Adjuster Trainee', 'Field Property Claims Adjuster II'], ['Claims Associate', 'Controller', 'Board of Real Estate Appraisers']],
  [['Office Manager'], [], ['Office Manager'], ['Office Assistant', 'Office Associate III']],
  [['Executive Assistant'], [], ['Executive Assistant', 'Senior Executive Assistant'], ['Senior Executive']],
  [['Supply Chain Analyst'], ['sql'], ['Supply Chain Analyst', 'Senior Supply Chain Analyst'], ['Policy Analyst, Asian Studies Center', 'Junior Data Analyst', 'Supply Chain Associate']],
  [['Construction Project Manager'], ['procore'], ['Construction Project Manager', 'Project Manager III - Substation', 'Senior Project Manager - Construction'], ['Project Manager, Human Resources', 'Senior Project Manager, Client Implementations', 'Project Manager (P&C Insurance)']],
  [['UX Designer'], ['figma'], ['UX Designer', 'Senior UI/UX Designer', 'UX Designer II - Digital Products'], ['Designer V, AS Mechanical', 'Designer, Nursery and Upholstery']],
  [['School Counselor'], ['counseling'], ['School Counselor', 'Elementary School Counselor', 'Professional School Counselor'], ['Counselor - School Age Child Care', 'After School Counselor', 'PreK Extended Day After School Counselor']],
  [['Medical Receptionist'], [], ['Medical Receptionist', 'Medical Receptionist - Orthopedics', 'Medical Assistant / Front Office'], ['Assistant Manager Front Office', 'Front Office Manager - Conrad New York Downtown', 'Hotel Front Desk Agent']],
  [['Personal Assistant'], [], ['Personal Assistant', 'Personal Assistant - Metro Atlanta'], ['Personal de Limpieza Comercial', 'Personal de Empaque Medio Tiempo']],
  [['Hair Stylist'], [], ['Hair Stylist', 'Stylist', 'Barber', 'Salon Stylist'], ['Barber Instructor', 'Stylist (Retail) (Part-time)', 'Bridal Stylist']],
  [['Nurse Practitioner'], ['epic'], ['Nurse Practitioner', 'Family Nurse Practitioner', 'Nurse Practitioner - Urgent Care'], ['Staff Nurse - Inpatient', 'Nurse Assistant - Cert', 'Lead Nurse', 'Registered Nurse']],
  [['Police Officer'], [], ['Police Officer', 'Lateral Police Officer', 'Patrol Officer'], ['Copywriter / Junior Copywriter', 'Host - Copper & Sage GSQ', 'Copier Service Technician']],
  [['iOS Developer'], ['swift'], ['iOS Developer', 'Senior iOS Engineer', 'Mobile Engineer'], ['Developer III - MES USA']],
  // What was right stays right.
  [['Graphic Designer'], ['figma'], ['Graphic Designer', 'Senior Graphic Designer'], []],
  [['Project Manager'], ['jira'], ['Project Manager', 'IT Project Manager'], []],
  [['Hotel Front Desk Agent'], [], ['Front Desk Agent', 'Hotel Front Desk Agent'], []],
  [['Childcare Worker'], [], ['Toddler Teacher', 'Childcare Worker'], []],
  [['Line Cook'], [], ['Line Cook', 'Cook'], []],
  [['Bank Teller'], [], ['Bank Teller', 'Teller'], []],
  [['Staff Accountant'], [], ['Staff Accountant', 'Accountant', 'Senior Accountant'], []],
  [['Data Analyst'], ['sql'], ['Data Analyst', 'Junior Data Analyst'], []],
  [['Registered Nurse'], [], ['Registered Nurse, Telemetry', 'RN'], []],
  [['Administrative Assistant'], [], ['Administrative Assistant', 'Administrative Associate'], []],
  [['Data Entry Clerk'], [], ['Data Entry Associate', 'Data Entry Clerk'], []],
  [['Cashier'], [], ['Cashier', 'Cashier Associate'], []],
  [['Lab Technician'], [], ['Lab Technician', 'Lab Assistant I'], []],
  [['Delivery Driver'], [], ['Driver', 'Delivery Associate'], []],
  [['Financial Controller'], [], ['Controller', 'Assistant Controller'], []],
  [['Warehouse Associate'], [], ['Warehouse Associate', 'Warehouse Worker'], []],
];
describe.each(CASES)('%s', (titles, skills, own, others) => {
  const p = person(titles, skills);
  const kind = (t: string) => whyFits(job(t), p).includes('Your kind of job');
  it('is shown their own kind of job as that', () => expect(own.filter((t) => !kind(t))).toEqual([]));
  it('is not told that other work is', () => {
    expect(others.filter(kind)).toEqual([]);
    const fields = fieldsOf(p);
    const least = Math.min(...own.map((t) => jobFit(job(t), p, fields)));
    for (const t of others) expect([t, jobFit(job(t), p, fields) < least]).toEqual([t, true]);
  });
});

it('jobs that name the person’s kind of work come before the ones that don’t say', () => {
  const pm = person(['Construction Project Manager']);
  const fit = (t: string) => jobFit(job(t), pm, fieldsOf(pm));
  expect(fit('Senior Project Manager - Construction')).toBeGreaterThan(fit('Project Manager, Video Team'));
  expect(fit('Construction Project Manager')).toBeGreaterThan(fit('Project Manager'));
});

it('a driver with a commercial license sees jobs that use it first, and still sees the others', () => {
  const p = person(['Truck Driver'], ['cdl']);
  const fit = (t: string, skills: string[] = []) => jobFit(job(t, skills), p, fieldsOf(p));
  for (const t of ['Route Driver (Non-CDL)', 'Delivery Driver - No CDL Required']) expect([t, fit('CDL Truck Driver') > fit(t, ['cdl']), fit(t) > 0.3]).toEqual([t, true, true]);
});

it('someone who has done both kinds is shown both', () => {
  const p = person(['Security Officer', 'Information Security Analyst'], ['siem']);
  for (const t of ['Security Officer', 'Security Analyst']) expect([t, whyFits(job(t), p).includes('Your kind of job')]).toEqual([t, true]);
});

it('a delivery driver without a commercial license is told a semi needs one', () => {
  const van = person(['Delivery Driver']);
  for (const t of ['Driver, CDL', 'Driver, Roll Off', 'Class A CDL Driver', 'Driver - Over the Road']) expect([t, lacksLicense(job(t), van)]).toEqual([t, true]);
  for (const t of ['Driver', 'Delivery Driver (No CDL)', 'Non-CDL Driver', 'Route Driver']) expect([t, lacksLicense(job(t), van)]).toEqual([t, false]);
  expect(lacksLicense(job('Driver, CDL'), person(['Delivery Driver'], ['cdl']))).toBe(false);
  expect(lacksLicense(job('Driver, CDL'), person(['Truck Driver']))).toBe(false);
});

it('a paralegal is told a litigation associate is a lawyer, and a lawyer is not', () => {
  const para = person(['Litigation Paralegal']);
  for (const t of ['Litigation Associate - Complex Casualty', 'Trademark Associate']) expect([t, lacksLicense(job(t), para), lacksLicense(job(t), person(['Associate Attorney']))]).toEqual([t, true, false]);
  expect(lacksLicense(job('Senior Litigation Paralegal'), para)).toBe(false);
});

it('a recruiter still sees jobs that hire drivers', () => {
  const p = person(['Recruiter']);
  expect(jobFit(job('Truck Driver Recruiter'), p, fieldsOf(p))).toBeGreaterThan(0.5);
});

it('a search for one kind of work puts it above titles that only share the words', () => {
  const finds = (q: string, t: string) => matches(job(t), { ...DEFAULT_FILTERS, q }, '2026-12-24');
  expect([finds('cop', 'Police Officer'), finds('cop', 'Copywriter')]).toEqual([true, false]);
  const score = (q: string, t: string) => relevance(job(t), { ...DEFAULT_FILTERS, q }, '2026-12-24');
  expect(score('art teacher', 'Middle School Art Teacher')).toBeGreaterThan(score('art teacher', 'Middle School Language Arts Teacher'));
  expect(score('personal assistant', 'Executive & Personal Assistant')).toBeGreaterThan(score('personal assistant', 'Personal Care Assistant'));
  expect([finds('school counselor', 'Elementary School Counselor'), finds('school counselor', 'After School Counselor'), finds('camp counselor', 'Summer Camp Counselor')]).toEqual([true, false, true]);
  expect([finds('techador', 'Commercial Roofer'), finds('techador', 'Roofing Sales Representative')]).toEqual([true, false]);
  expect([finds('data entry clerk', 'Data Entry Specialist'), finds('ios developer', 'Senior iOS Engineer')]).toEqual([true, true]);
});
