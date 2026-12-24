/** One word, two lines of work: found by reading made-up resumes against the real jobs (Dec 24 2026). */
import { fieldOf } from '@applypilot/crawler/src/classify.ts';
import { describe, expect, it } from 'vitest';
import { fieldsOf, jobFit, lacksLicense, whyFits, type MatchProfile } from '../src/match.ts';
import type { Job } from '../src/shared.ts';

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
  [['Dental Assistant'], [], ['Dental Assistant', 'Dental Assistant (RDA)', 'Pediatric Dental Assistant'], ['Dental Scheduler', 'Dental Coder (Onsite)', 'Dental Instructor (Part Time)']],
  [['Claims Adjuster'], [], ['Claims Adjuster', 'Auto Claims Adjuster Trainee', 'Field Property Claims Adjuster II'], ['Claims Associate', 'Controller', 'Board of Real Estate Appraisers']],
  [['Office Manager'], [], ['Office Manager'], ['Office Assistant', 'Office Associate III']],
  [['Executive Assistant'], [], ['Executive Assistant', 'Senior Executive Assistant'], ['Senior Executive']],
  [['Supply Chain Analyst'], ['sql'], ['Supply Chain Analyst', 'Senior Supply Chain Analyst'], ['Policy Analyst, Asian Studies Center', 'Junior Data Analyst', 'Supply Chain Associate']],
  // What was right stays right.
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
