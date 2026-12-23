import { parseResume, textLines } from '@applypilot/core/onboard/parse-resume.ts';
import { describe, expect, it } from 'vitest';
import { profileFromMaster, quickMatch, titleFit } from '../src/match.ts';
import { studyFields } from '../src/study.ts';
import type { Job } from '../src/shared.ts';

const NOW = new Date('2026-12-23T12:00:00Z');
const study = (...lines: string[]) => studyFields(lines.map((line) => ({ line })), NOW);
const job = (title: string, field: Job['field'], level: Job['level'], o: Partial<Job> = {}): Job => ({
  id: title, title, company: 'Acme', location: 'Boston, MA', moreLocations: 0, states: ['MA'], country: 'us', workplace: 'onsite', field, level,
  pay: null, posted: '2026-12-20', skills: [], yearsMin: null, place: 'Boston, MA', otherPlaces: [], firstSeen: '2026-12-20', ...o,
});

describe('what a student studies', () => {
  it('is read from the degree, while it is under way or new', () => {
    expect(study('BA Economics, Boston University, May 2027')).toEqual(['finance', 'data']);
    expect(study('B.S. in Computer Science, State University, 2025')).toContain('software');
    expect(study('State College', 'Bachelor of Science in Nursing | Expected 2027')).toEqual(['healthcare']);
    expect(study('State University, Aug 2023 - Present', 'Bachelor of Business Administration')).toContain('operations');
  });

  it('says nothing for an old degree, no date, a school’s name or a minor', () => {
    expect(study('BA Economics, Boston University, 2012')).toEqual([]);
    expect(study('BA Economics, Boston University')).toEqual([]);
    expect(study('High School Diploma, School of Law and Finance, 2026')).toEqual([]);
    expect(study('BA History, minor in Economics, 2026')).toEqual([]);
  });
});

describe('matching for a student who works in something else', () => {
  const resume = (edu: string) => {
    const d = parseResume(textLines(`Max Hill\nBoston, MA | max@example.com\n\nEDUCATION\n${edu}\n\nEXPERIENCE\nBarista, Cafe Uno, Boston, MA\nSep 2023 - Present\n- Make 150 drinks a shift\n\nSKILLS\nExcel, Python`));
    return profileFromMaster(d.master, d.experienceYears, NOW);
  };
  const intern = job('Finance Intern', 'finance', 'intern', { skills: ['excel'] });
  const senior = job('Senior Financial Analyst', 'finance', 'senior', { yearsMin: 5 });
  const score = (j: Job, edu: string) => quickMatch(j, resume(edu)).score;
  const NEW = 'BA Economics, Boston University, May 2027';
  const OLD = 'BA Economics, Boston University, 2010';

  it('an internship in what they study is a fit; the job they hold still is too', () => {
    expect(score(intern, NEW)).toBeGreaterThan(65);
    expect(score(intern, OLD)).toBeLessThan(35);
    expect(score(job('Barista', 'hospitality', 'entry'), NEW)).toBe(score(job('Barista', 'hospitality', 'entry'), OLD));
  });

  it('years in another line of work don’t make them senior in it', () => {
    expect(score(senior, NEW)).toBeLessThan(50);
  });
});

it('a nurse’s title is no fit for a job that needs an advanced license', () => {
  const fit = (title: string, mine: string) => titleFit(title, [mine], new Set(['healthcare']), 'healthcare');
  expect(fit('Certified Registered Nurse Anesthetist (CRNA)', 'Registered Nurse')).toBeLessThan(0.5);
  expect(fit('Nurse Practitioner', 'Nurse')).toBeLessThan(0.5);
  expect(fit('Family Nurse Practitioner (FNP)', 'Nurse Practitioner')).toBe(1);
  expect(fit('Registered Nurse, ICU', 'Registered Nurse')).toBe(1);
});

it('one shared word in another line of work is not the same role', () => {
  const fit = (title: string, field: Job['field'], mine: string) => titleFit(title, [mine], new Set(['hospitality']), field);
  expect(fit('Solution Architect - Retail', 'software', 'Retail Associate')).toBeLessThan(0.5);
  expect(fit('Retail Associate', 'hospitality', 'Retail Associate')).toBe(1);
  expect(fit('Part-Time Retail Sales Associate', 'sales', 'Retail Sales Associate')).toBe(1);
});
