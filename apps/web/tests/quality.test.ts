/** Kevin, a software QA analyst, was shown "QA/Expeditor" at a restaurant (Dec 24 2026): quality of software and quality of everything else are told apart. */
import { fieldOf } from '@applypilot/crawler/src/classify.ts';
import { describe, expect, it } from 'vitest';
import { fieldsOf, quickMatch, whyFits, type MatchProfile } from '../src/match.ts';
import { qualityWork } from '../src/quality.ts';
import { DEFAULT_FILTERS, matches, sortJobs, type Job } from '../src/shared.ts';

const TODAY = '2026-12-24';
const job = (title: string, o: Partial<Job> = {}): Job => ({
  id: title, title, company: 'Acme', location: 'Dallas, TX', moreLocations: 0, states: ['TX'], country: 'us', workplace: 'onsite', field: fieldOf(title), level: 'mid',
  pay: null, posted: TODAY, skills: [], yearsMin: null, place: 'Dallas, TX', otherPlaces: [], ...o,
});
const person = (titles: string[], skills: string[]): MatchProfile => ({ v: 1, titles, skillItems: [], skills, years: 3, states: [], remoteOk: true });
const TESTS = ['selenium', 'jira', 'sql', 'manual testing', 'regression testing', 'postman'];
const score = (j: Job, p: MatchProfile) => quickMatch(j, p).score;

describe('the kind of quality work', () => {
  it('files analysts and testers under QA, not data, and a restaurant’s QA under restaurants', () => {
    for (const t of ['Quality Analyst', 'Software Quality Analyst', 'Sr. Quality Analyst', 'Quality Control Analyst II', 'UAT Analyst', 'Quality Analyst - IT (On Site)']) expect([t, fieldOf(t)]).toEqual([t, 'qa']);
    for (const t of ["QA/Expeditor - Fossil Creek Chili's", 'QA / Expo', 'Food Expeditor']) expect([t, fieldOf(t)]).toEqual([t, 'hospitality']);
    for (const t of ['Data Quality Analyst', 'Data Analyst']) expect([t, fieldOf(t)]).toEqual([t, 'data']);
    expect(fieldOf('Clinical Quality Analyst')).toBe('healthcare');
  });
  it('reads it from the title, then the skills', () => {
    for (const t of ['Software Quality Assurance Specialist', 'QA Automation Lead', 'Web Application QA Analyst', 'Jr/Mid Software Tester', 'SDET']) expect([t, qualityWork(job(t))]).toEqual([t, 'software']);
    for (const t of ["QA/Expeditor - Miramar Chili's", 'Clinical Quality Assurance Specialist', 'Supplier Quality Engineer', 'Quality Inspector III', 'Sr. Quality Control Analyst, Microbiology', 'Financial Crimes Quality Assurance (QA) Analyst II', 'Emissions Tester Technician']) expect([t, qualityWork(job(t))]).toEqual([t, 'other']);
    expect(qualityWork(job('QA Analyst'))).toBe('unknown');
    expect(qualityWork(job('QA Analyst', { skills: ['postman'] }))).toBe('software');
  });

  it.each([['QA Analyst'], ['Software Quality Analyst'], ['Quality Analyst'], ['Quality Assurance Analyst']])('a software tester ("%s") sees software testing first, and never restaurant, lab or factory quality as their kind of job', (title) => {
    const p = person([title, 'IT Support Technician'], [...TESTS, 'quality assurance']);
    const skill = { skills: ['quality assurance'] };
    const good = [job('Software QA Analyst', skill), job('QA Engineer', skill), job('Software Tester')].map((j) => score(j, p));
    const same = score(job('QA Analyst', skill), p);
    const wrong = ["QA/Expeditor - Fossil Creek Chili's", 'Clinical Quality Assurance Specialist', 'Quality Control Analyst, Microbiology', 'Quality Inspector III', 'Supplier Quality Manager'].map((t) => job(t, skill));
    for (const w of wrong) {
      expect(score(w, p)).toBeLessThan(45);
      expect(whyFits(w, p)).not.toContain('Your kind of job');
    }
    expect(Math.min(...good, same)).toBeGreaterThan(Math.max(...wrong.map((w) => score(w, p))) + 15);
    expect([...fieldsOf(p)]).not.toContain('data');
  });
  it('someone who checks parts keeps those jobs, and isn’t sent to software testing', () => {
    const p = person(['Quality Inspector'], ['quality control']);
    expect(score(job('Quality Inspector III'), p)).toBeGreaterThan(score(job('Software QA Engineer'), p) + 20);
  });
  it('with nothing on the resume to tell, nothing changes', () => {
    const p = person(['Quality Specialist'], []);
    expect(score(job('Quality Specialist'), p)).toBeGreaterThan(60);
  });
});

describe('searching for it', () => {
  const found = (q: string, titles: string[]) => {
    const f = { ...DEFAULT_FILTERS, q };
    return sortJobs(titles.map((t) => job(t)).filter((j) => matches(j, f, TODAY)), f, TODAY).map((j) => j.title);
  };
  const all = ['QA Analyst', 'Software Tester', "QA/Expeditor - Fossil Creek Chili's", 'Roofing Quality & Safety Inspector', 'Clinical Testing Psychologist', 'Quality Control Analyst, Method Lifecycle'];
  it('“software quality analyst” finds the jobs employers call something else', () => {
    for (const q of ['software quality analyst', 'software qa analyst', 'software quality assurance analyst', 'software qa']) expect([q, found(q, all).sort()]).toEqual([q, ['QA Analyst', 'Software Tester']]);
  });
  it('“quality analyst” and “qa analyst” lead with that job, and never find the restaurant’s', () => {
    for (const q of ['quality analyst', 'qa analyst', 'quality assurance analyst']) {
      expect(found(q, all)[0]).toBe('QA Analyst');
      expect(found(q, all)).not.toContain("QA/Expeditor - Fossil Creek Chili's");
    }
    expect(found('qa', all)).not.toContain("QA/Expeditor - Fossil Creek Chili's");
    expect(found('qa expeditor', all)).toEqual(["QA/Expeditor - Fossil Creek Chili's"]);
    expect(found('software quality analyst', ['Nuclear Quality Assurance Engineer', 'Financial Crimes Quality Assurance (QA) Analyst II', 'QA Engineer'])).toEqual(['QA Engineer']);
    expect(found('qa', all)).not.toContain('Clinical Testing Psychologist');
  });
});
