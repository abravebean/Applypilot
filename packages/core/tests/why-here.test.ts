import { describe, expect, it } from 'vitest';
import type { TailoredResume } from '../src/tailoring/types.ts';
import { proofFor, writeWhyHere, writeWhyHereLengths } from '../src/tailoring/why-here.ts';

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

  it('never claims experience from a line that says there is none, that it is planned, or that others did it', () => {
    const says = (line: string, description: string, title = 'QA Engineer') =>
      writeWhyHere({ ...resume, experience: [role('Cashier', 'Example Mart', line)] } as TailoredResume, { company: 'Acme', title, description });
    const asks = 'Requirements\n- Selenium\n- SQL\n- Python';
    expect(says('Have no experience with SQL but eager to learn it quickly', asks)).toBeNull();
    expect(says('Counted the till nightly and plan to learn Python and SQL next year', asks)).toBeNull();
    expect(says('Assisted developers who wrote Selenium suites while testing by hand', asks)).toBeNull();
    expect(says('Tested releases by hand while developers maintained Selenium suites', asks)).toBeNull();
    expect(says('Tracked defects for five releases; Selenium: none, SQL (learning)', asks)).toBeNull();
    // What the line does say it did still counts.
    expect(says('Wrote SQL reports for the store and plan to learn Python next year', asks)).toContain('calls for SQL, and I have experience with that');
  });

  it('quotes a line in the passive instead of making it "I trained by"', () => {
    const got = writeWhyHere({ ...resume, experience: [role('Cashier', 'Example Mart', 'Trained by the store lead to write SQL reports each week')] } as TailoredResume, {
      company: 'Acme',
      title: 'Analyst',
      description: 'Requirements\n- SQL',
    });
    expect(got).toContain('from my resume: “Trained by the store lead to write SQL reports each week.”');
    expect(got).not.toContain('I trained by');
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

describe('one line for a recruiter', () => {
  it('is the resume line that shows the most the posting asks for', () => {
    expect(proofFor(resume, { title: 'QA Engineer', company: 'Acme', description: 'Requirements:\n- SQL\n- Jira' })).toBe('At Northwind Bank, I wrote SQL queries to check nightly data loads and logged defects in Jira.');
  });
  it('is the same job held before when no line shows it, and nothing when the work is different', () => {
    expect(proofFor(resume, { title: 'Senior QA Analyst', company: 'Acme', description: '' })).toBe('My background: QA Analyst at Northwind Bank.');
    expect(proofFor(resume, { title: 'Pastry Chef', company: 'Acme', description: 'Requirements:\n- Bake bread' })).toBeNull();
  });
  it('never claims a skill the line says the person lacks', () => {
    const none = { experience: [{ title: 'Clerk', company: 'Shop', bullets: [{ text: 'Worked beside analysts who wrote SQL queries for the owner' }] }], projects: [] };
    expect(proofFor(none, { title: 'Data Analyst', company: 'Acme', description: 'Requirements:\n- SQL' })).toBeNull();
  });
});
