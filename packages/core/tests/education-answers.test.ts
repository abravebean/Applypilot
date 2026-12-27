import { describe, expect, it } from 'vitest';
import { answerField, type AnswerContext, type FormField } from '../src/apply/questions.ts';
import { diplomaOption, educationFrom, schoolsFrom } from '../src/onboard/education.ts';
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

  it('takes a degree of this year as earned once its month is over', () => {
    const earned = { school: 'State University', degree: "Bachelor's", discipline: 'Biology' };
    for (const when of ['May 2026', 'August 2022 - May 2026', '08/2022 – 05/2026', '2026-05', 'May 9, 2026', 'Spring 2026', 'Class of May 2026']) expect(read(`State University, B.S. Biology, ${when}`), when).toEqual(earned);
    for (const when of ['2026', '2022 - 2026', 'December 2026', '12/2026', 'Fall 2026', 'Winter 2026', 'May 2027', 'Expected May 2026', 'May 2022 - 2026']) expect(read(`State University, B.S. Biology, ${when}`), when).toEqual({});
    expect(schoolsFrom([{ line: 'State University, B.S. Biology, August 2022 - May 2026' }], now)).toEqual([{ ...earned, start: '2022-08', end: '2026-05' }]);
    expect(schoolsFrom([{ line: 'State University, M.S. Biology, August 2026 - present' }], now)).toEqual([{ school: 'State University', discipline: 'Biology', start: '2026-08' }]);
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
    const grad = structuredClone(setup);
    grad.master.education = [{ line: 'Reno High School, Diploma, 2015' }];
    const its = { ...ctx, config: configFromSetup(grad) };
    const highest = (options: string[]) => answerField({ label: 'What is your highest level of education?', type: 'select', required: true, options } as FormField, its);
    expect(highest(['Some high school', 'High school diploma/GED', "Bachelor's Degree"])).toMatchObject({ kind: 'option', value: 'High school diploma/GED' });
    expect(highest(['Associate', "Bachelor's Degree"]).kind).toBe('unknown');
  });

  it('a high school diploma or a GED is an answer when nothing after it is listed', () => {
    expect(read('Reno High School, Reno, NV — Diploma, 2015')).toEqual({ school: 'Reno High School', degree: 'High School' });
    expect(read('High School Diploma', 'Reno High', '2011 – 2015')).toEqual({ school: 'Reno High', degree: 'High School' });
    expect(read('2015 Diploma, Reno High School')).toEqual({ school: 'Reno High School', degree: 'High School' });
    expect(read('GED, State of Nevada, 2012')).toEqual({ degree: 'GED' });
    // Did they finish? Did they study on?
    expect(read('Reno High School, 2015')).toEqual({});
    expect(read('Reno High School, Diploma, 2015', 'Certificate in Medical Assisting, Carrington College, 2019')).toEqual({});
    expect(read('Reno High School, Diploma, expected 2027')).toEqual({});
    expect(read('State University, B.S. Biology, 2019', 'Reno High School, Diploma, 2015')).toMatchObject({ school: 'State University', degree: "Bachelor's" });
  });

  it('the one choice that says high school is done, however it is worded', () => {
    const list = ['Some High School', 'High School Diploma', 'GED', 'Some College', 'Associate Degree'];
    expect([diplomaOption(list, 'High School'), diplomaOption(list, 'GED')]).toEqual(['High School Diploma', 'GED']);
    const joined = ['Less than high school', 'High school diploma or equivalent (GED)', "Bachelor's"];
    expect([diplomaOption(joined, 'High School'), diplomaOption(joined, 'GED')]).toEqual([joined[1], joined[1]]);
    expect(diplomaOption(['High School Diploma', 'Associate'], 'GED')).toBeNull();
    expect(diplomaOption(['No High School', 'Some High School'], 'High School')).toBeNull();
  });

  it('reads past a minor, a label and "Some college"', () => {
    expect(read('University of Nevada, Reno', 'Bachelor of Arts in Psychology, minor in Spanish', 'May 2018')).toEqual({ school: 'University of Nevada, Reno', degree: "Bachelor's", discipline: 'Psychology' });
    expect(read("Bachelor's Degree: Nursing (BSN)", 'School: Orvis School of Nursing', 'Graduated: 05/2019')).toEqual({ school: 'Orvis School of Nursing', degree: "Bachelor's" });
    expect(read('Some college coursework, Truckee Meadows Community College')).toEqual({});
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
    // The campus is part of the name; "University of California" alone would be another answer. An unknown one is left.
    expect(read('University of California, Berkeley, B.A. History, 2015')).toEqual({ school: 'University of California, Berkeley', degree: "Bachelor's", discipline: 'History' });
    expect(read('University of Nevada, Reno, NV | B.A. History, 2015').school).toBe('University of Nevada, Reno');
    expect(read('University of Houston, Houston, TX | B.A. History, 2015').school).toBe('University of Houston');
    expect(read('University of the Pacific, Stockton, CA | B.A. History, 2015').school).toBe('University of the Pacific');
    expect(read('University of the Pacific, Stockton | B.A. History, 2015').school).toBeUndefined();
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
    expect(schools('BSN, University of the Pacific, Stockton, 2018')).toBeNull();
    expect(schools('M.S. Statistics', 'B.S. Math', 'Example College')).toBeNull();
    expect(schools()).toBeNull();
  });
});
