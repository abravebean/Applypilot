import { describe, expect, it } from 'vitest';
import { answerField, type AnswerContext, type FormField } from '../src/apply/questions.ts';
import { educationFrom, schoolsFrom } from '../src/onboard/education.ts';
import { configFromSetup, type PersonSetup } from '../src/onboard/setup.ts';

const now = new Date('2026-12-23');
const read = (...lines: string[]) => educationFrom(lines.map((line) => ({ line })), now);

describe('school, degree and field of study from the resume', () => {
  it('reads one line', () => {
    expect(read('State University, B.S. Computer Science, 2017')).toEqual({ school: 'State University', degree: "Bachelor's", discipline: 'Computer Science' });
    expect(read('State University, B.A. History, 2015')).toEqual({ school: 'State University', degree: "Bachelor's", discipline: 'History' });
    expect(read('Bachelor of Science in Biology | Front Range College | May 2021')).toEqual({ school: 'Front Range College', degree: "Bachelor's", discipline: 'Biology' });
    expect(read('MASTER OF SCIENCE IN DATA ANALYTICS - STATE UNIVERSITY')).toEqual({ school: 'STATE UNIVERSITY', degree: "Master's", discipline: 'DATA ANALYTICS' });
    expect(read('Associate Degree in Nursing, Front Range College')).toEqual({ school: 'Front Range College', degree: "Associate's", discipline: 'Nursing' });
    expect(read('State University, BSN, 2018')).toEqual({ school: 'State University', degree: "Bachelor's" });
    expect(read('Ph.D. in Chemistry, State University, 2018')).toEqual({ school: 'State University', discipline: 'Chemistry' });
    expect(read('State University, MBA, 2018')).toEqual({ school: 'State University', degree: "Master's" });
  });

  it('reads a school and its degree on two lines, and a separate date', () => {
    expect(read('Front Range University\tBoulder, CO', 'Bachelor of Arts, Economics\t2016 – 2020')).toEqual({ school: 'Front Range University', degree: "Bachelor's", discipline: 'Economics' });
    expect(read('State University', "Bachelor's degree, Computer Science · (2014 - 2018)")).toEqual({ school: 'State University', degree: "Bachelor's", discipline: 'Computer Science' });
    expect(educationFrom([{ line: 'State University, B.S. Biology', detail: '2019' }], now)).toEqual({ school: 'State University', degree: "Bachelor's", discipline: 'Biology' });
  });

  it('takes the highest degree, and only the level when two are equal', () => {
    expect(read('State University, M.S. Statistics, 2019', 'Front Range College, B.A. Mathematics, 2015')).toEqual({ school: 'State University', degree: "Master's", discipline: 'Statistics' });
    expect(read('State University, B.S. Biology, 2019', 'Front Range College, B.A. History, 2015')).toEqual({ degree: "Bachelor's" });
  });

  it('answers a form from the resume in setup, and leaves a school the list does not name', () => {
    const setup = {
      id: 'pat', managedBy: null,
      contact: { firstName: 'Pat', lastName: 'Example', email: 'pat@example.com', phone: '555-010-0199' },
      location: { city: 'Houston', state: 'TX' }, experienceYears: 3,
      master: {
        contact: { name: 'Pat Example', location: 'Houston, TX', phone: '555-010-0199', email: 'pat@example.com' },
        summaries: [{ id: 's1', approved: true, text: 'Analyst.' }], skills: [{ category: 'Tools', items: ['SQL'] }],
        experience: [{ id: 'e1', title: 'Analyst', company: 'Acme', location: 'Houston, TX', start: '2022-06', end: 'present', bullets: [{ id: 'b1', text: 'Built reports.' }] }],
        projects: [], certifications: [], education: [{ line: 'State University, B.S. Biology, 2019' }],
      },
      targets: { titles: ['Analyst'], nearbyCities: [], remoteUs: true, industries: [] },
      answers: { authorizedToWorkInUs: true, requiresSponsorship: false, salaryUsd: null, noticeWeeks: 2, willingToRelocate: false, arrangements: ['remote'], over18: true, backgroundCheckOk: true, consentDataProcessing: true },
      authorization: null,
    } as unknown as PersonSetup;
    const ctx: AnswerContext = { config: configFromSetup(setup), resumePath: 'r.pdf', source: 'greenhouse' };
    const pick = (label: string, options: string[]) => {
      const a = answerField({ label, type: 'select', required: true, options } as FormField, ctx);
      return 'value' in a ? a.value : a.kind;
    };
    expect(pick('Degree', ["Associate's Degree", "Bachelor's Degree", "Master's Degree"])).toBe("Bachelor's Degree");
    expect(pick('Discipline', ['Biology', 'Business'])).toBe('Biology');
    expect(pick('School', ['State College', 'Other'])).toBe('unknown');
  });

  it('leaves out what it cannot be sure of', () => {
    expect(read('State University, B.S. Biology, expected 2028')).toEqual({});
    expect(read('State University, B.S. Biology, May 2027')).toEqual({});
    expect(read('State University, coursework toward B.S. Biology, 2015')).toEqual({});
    expect(read('Night school')).toEqual({});
    expect(read('Front Range College, Certificate in Office Administration, 2008')).toEqual({});
    expect(read()).toEqual({});
    // MA, MS and MD are states too.
    expect(read('State University, Boston, MA', 'B.A. History, 2015')).toEqual({ school: 'State University', degree: "Bachelor's", discipline: 'History' });
    expect(read('Front Range College, Baltimore, MD, B.S. Biology, 2015')).toMatchObject({ degree: "Bachelor's" });
    expect(read('State University, MS, 2019', 'Front Range College, B.S. Biology, 2015')).toEqual({});
    expect(read('State University, MS Statistics, 2019')).toEqual({ school: 'State University', degree: "Master's", discipline: 'Statistics' });
    // The campus is part of the name; "University of California" alone would be another answer.
    expect(read('University of California, Berkeley, B.A. History, 2015')).toEqual({ degree: "Bachelor's", discipline: 'History' });
    expect(read('University of California, B.A. History, 2015').school).toBe('University of California');
    expect(read('State University, B.S. with honors in Biology and a GPA of 3.9, 2017').discipline).toBeUndefined();
  });
});

describe('every school of the resume, for forms with a box for each', () => {
  const schools = (...lines: string[]) => schoolsFrom(lines.map((line) => ({ line })), now);
  it('keeps each degree with its school, and one date alone as when it ended', () => {
    expect(schools('Bachelor of Science in Biology, Example State College, Aug 2014 - May 2018', 'Associate of Arts, Lakeview Community College, 2014')).toEqual([
      { school: 'Example State College', degree: "Bachelor's", discipline: 'Biology', start: '2014-08', end: '2018-05' },
      { school: 'Lakeview Community College', degree: "Associate's", end: '2014' },
    ]);
    expect(schools('Example State College', 'B.S. Computer Science, 2018', 'GPA 3.8')).toEqual([{ school: 'Example State College', degree: "Bachelor's", discipline: 'Computer Science', end: '2018' }]);
    expect(schools("Bachelor's in Nursing, Regis College, 2019")).toEqual([{ school: 'Regis College', degree: "Bachelor's", discipline: 'Nursing', end: '2019' }]);
  });
  it('never gives an unfinished degree as earned, or a date still to come', () => {
    expect(schools('Pursuing B.S. in Biology, Example College, 2023 - Present')).toEqual([{ school: 'Example College', discipline: 'Biology', start: '2023' }]);
    expect(schools('B.S. in Biology, Example College, May 2027')).toEqual([{ school: 'Example College', discipline: 'Biology' }]);
  });
  it('leaves it to the person when a line is unclear', () => {
    expect(schools('BSN, University of Colorado, Denver, 2018')).toBeNull();
    expect(schools('M.S. Statistics', 'B.S. Math', 'Example College')).toBeNull();
    expect(schools()).toBeNull();
  });
});
