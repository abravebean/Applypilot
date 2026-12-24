import { describe, expect, it } from 'vitest';
import type { TailoredResume } from '../src/tailoring/types.ts';
import { writeWhyHere, writeWhyHereLengths } from '../src/tailoring/why-here.ts';

const role = (title: string, company: string, ...lines: string[]) => ({
  id: company,
  title,
  company,
  location: null,
  start: '2021',
  end: 'Present',
  bullets: lines.map((text, i) => ({ id: `${company}-${i}`, text })),
});
const resume = {
  contact: { name: 'Sam Rivera', location: 'Austin, TX', phone: '', email: 'sam@example.com' },
  summary: { id: 's', text: '' },
  skills: [],
  experience: [
    role(
      'QA Analyst',
      'Northwind Bank',
      'Built Playwright regression tests that run in CI on every pull request',
      'Wrote SQL queries to check nightly data loads and logged defects in Jira',
    ),
    role('Maintenance Technician', 'Sunrise Homes', 'Responsible for work orders and repairs across 240 units'),
  ],
  projects: [],
  certifications: [],
  education: [],
} as unknown as TailoredResume;
const posting = `About us
Acme makes payroll software for small restaurants.
We are an equal opportunity employer.
Requirements
- Playwright
- SQL and Jira`;

describe('writeWhyHere', () => {
  it('says what the company does, what the role calls for, and the resume lines that show it, word for word', () => {
    const said = writeWhyHere(resume, { company: 'Acme, Inc.', title: 'QA Engineer (Remote)', description: posting })!;
    expect(said).toMatch(/^I’d like to work at Acme, which makes payroll software for small restaurants\. The QA Engineer role calls for /);
    expect(said).toContain('I also built Playwright regression tests that run in CI on every pull request.');
    expect(said).toContain('At Northwind Bank, I wrote SQL queries to check nightly data loads and logged defects in Jira.');
  });

  it('comes in three lengths made of the same lines, and leaves out a long one that would add nothing', () => {
    const [qa, ...rest] = resume.experience;
    const more = { ...resume, experience: [{ ...qa!, bullets: [...qa!.bullets, { id: 'x', text: 'Tested mobile releases with Playwright and SQL scripts' }, { id: 'y', text: 'Tracked open defects in Jira for two product teams' }] }, ...rest] } as TailoredResume;
    const job = { company: 'Acme, Inc.', title: 'QA Engineer', description: posting };
    const all = writeWhyHereLengths(more, job)!;
    expect(all.medium).toBe(writeWhyHere(more, job));
    expect(all.medium.startsWith(all.short)).toBe(true);
    expect(all.short).not.toContain('At Northwind Bank');
    expect(all.long!.length).toBeGreaterThan(all.medium.length);
    expect(all.long!.match(/Playwright|Jira/g)!.length).toBeGreaterThan(all.medium.match(/Playwright|Jira/g)!.length);
    expect(writeWhyHereLengths(resume, job)!.long).toBeUndefined();
  });

  it('never repeats the company praising itself', () => {
    for (const about of ['Acme is a leading provider of payroll software.', 'Acme is an innovative company that helps restaurants.', 'Acme helps the best restaurants grow.']) {
      const said = writeWhyHere(resume, { company: 'Acme', title: 'QA Engineer', description: posting.replace('Acme makes payroll software for small restaurants.', about) });
      expect(said).toMatch(/^I’d like to work at Acme because the QA Engineer role calls for /);
    }
  });

  it('gives no answer when the resume shows nothing the job asks for, or only shares "Technician" with it', () => {
    expect(writeWhyHere(resume, { company: 'Acme', title: 'Dental Hygienist', description: 'Requirements\n- Dental hygiene license' })).toBeNull();
    expect(writeWhyHere(resume, { company: 'Acme', title: 'Medication Technician', description: 'Requirements\n- CPR card' })).toBeNull();
  });

  it('quotes a line that does not start with a verb instead of rewording it', () => {
    expect(writeWhyHere(resume, { company: 'Acme', title: 'Apartment Maintenance Technician', description: '' })).toContain(
      'At Sunrise Homes, from my resume: “Responsible for work orders and repairs across 240 units.”',
    );
  });

  it('does not name a hidden employer', () => {
    expect(writeWhyHere(resume, { company: 'Confidential', title: 'QA Analyst', description: posting })).toMatch(/^I’d like this job because /);
  });

  it.each([
    ['Clinic Nurse - Bozeman', 'the Clinic Nurse role'],
    ['Senior/Staff QA Engineer', 'this role'],
    ['Manager, QA', 'this role'],
    ['QA TESTER NEEDED NOW 2026', 'this role'],
  ])('names "%s" as %s', (title, said) => {
    expect(writeWhyHere(resume, { company: 'Acme', title, description: 'Requirements\n- Playwright' })).toContain(`because ${said} calls for Playwright`);
  });
});
