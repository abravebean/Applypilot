import { describe, expect, it } from 'vitest';
import { pastDetail } from '../src/apply/past.ts';
import { canRemember, keepable, pastAnswers, pastSchools, remember, highSchoolAnswers, knowsHighSchool, rememberedAnswer, tooPrivate, withPlainHighSchool } from '../src/apply/remembered.ts';
import { educationFrom, schoolsFrom } from '../src/onboard/education.ts';

const job = (name: string, detail: string) => ({ kind: 'job' as const, name, detail });
const box = (label: string) => ({ label, type: 'text', required: true }) as const;

describe('details of one past job or school', () => {
  it('are told by the words of their box, never pay or other people', () => {
    const jobs: Array<[string, string | null]> = [
      ['Company Phone Number (required)', 'phone'], ['Address Line 1', 'street'], ['Address Line 2(optional)', 'street2'], ['County', 'county'], ['Zip Code', 'zip'], ['Reason for Leaving', 'leaving'], ['May We Contact for Reference?', 'contact'], ['May we contact this employer?', 'contact'],
      ['Supervisor Phone', null], ['Supervisor Name', null], ['Ending Salary', null], ['May we contact you by text?', null], ['Responsibilities', null], ['Reference', null],
    ];
    for (const [label, detail] of jobs) expect(pastDetail('job', label), label).toBe(detail);
    const schools: Array<[string, string | null]> = [['School Name (required)', 'school'], ['Area of Study', 'discipline'], ['Did you Graduate?', 'graduated'], ['Degree Obtained', 'degree'], ['School Type', 'kind'], ['Highest level of education', null], ['GPA', null], ['Did you graduate from high school?', null]];
    for (const [label, detail] of schools) expect(pastDetail('school', label), label).toBe(detail);
  });

  it('are kept with that job only, and not used for a question of the same words elsewhere', () => {
    const saved = remember({}, [
      { label: 'x', value: 'Moved away', past: job('Cook, Blue Fork', 'leaving') },
      { label: 'x', value: '555-010-0100', past: job('Cook, Blue Fork', 'phone') },
      { label: 'x', value: 'Back to school', past: job('Server, Red Spoon', 'leaving') },
      { label: 'x', value: '123-45-6789', past: job('Server, Red Spoon', 'phone') },
      { label: 'x', value: '$20', past: job('Server, Red Spoon', 'salary') },
    ]);
    expect([...pastAnswers(saved, 'job', 'COOK, Blue Fork')]).toEqual([['leaving', 'Moved away'], ['phone', '555-010-0100']]);
    expect([...pastAnswers(saved, 'job', 'Server, Red Spoon')]).toEqual([['leaving', 'Back to school']]);
    expect(Object.values(saved).map((r) => r.label)).toContain('Reason for leaving (Cook, Blue Fork)');
    expect(rememberedAnswer(box('Reason for leaving (Cook, Blue Fork)'), saved)).toBeNull();
    // Kept when more is added later.
    expect(Object.keys(remember(saved, [{ label: 'Do you own a car?', value: 'Yes' }]))).toHaveLength(4);
  });

  it('never put one school’s facts beside another’s: without the school they are not kept', () => {
    for (const l of ['School Name', 'Area of Study', 'Degree Obtained', 'Did you Graduate?', 'School Type']) expect(canRemember(box(l)), l).toBe(false);
    const saved = remember({}, [{ label: '', value: 'Hill High School', past: { kind: 'school', name: 'Hill High School', detail: 'school' } }]);
    expect(pastSchools(saved)).toEqual(['Hill High School']);
  });

  it('a state the browser put in the County box is no county, also one kept before', () => {
    expect(keepable('County', 'MT')).toBe(false);
    for (const c of ['Gallatin', 'Washington']) expect(keepable('County', c), c).toBe(true);
    const old = { county: { label: 'County', value: 'MT', at: '2027-01-01' } };
    expect(rememberedAnswer(box('County'), old)).toBeNull();
    expect(remember(old, [])).toEqual({});
  });

  it('a ZIP code is no secret code', () => {
    expect(canRemember(box('ZIP code'))).toBe(true);
    for (const l of ['Access code', 'Zip code and PIN code', 'Security code']) expect(tooPrivate(l, '1234'), l).toBe(true);
  });
});

describe('a bootcamp on the resume', () => {
  it('is a school with its course, and never a degree', () => {
    for (const line of ['Bright Assembly, Software Development Bootcamp (coursework, full stack projects) Sep 2022 – Mar 2023', 'Bright Assembly | Software Development Bootcamp', 'Software Development Bootcamp, Bright Assembly, Denver, CO']) {
      expect(schoolsFrom([{ line }])?.[0], line).toMatchObject({ school: 'Bright Assembly', discipline: 'Software Development Bootcamp', bootcamp: true });
      expect(schoolsFrom([{ line }])![0]!.degree, line).toBeUndefined();
      expect(educationFrom([{ line }])).toEqual({});
    }
  });
  it('takes no degree from the line beside it', () => {
    const camp = { line: 'Bright Assembly, Data Science Bootcamp, 2022' };
    expect(educationFrom([{ line: 'B.S. Biology, 2018' }, camp]).school).toBeUndefined();
    expect(schoolsFrom([camp, { line: 'B.S. Biology, 2018' }])).toBeNull();
    expect(schoolsFrom([{ line: 'Reno College, B.S. Biology, 2018' }, camp])).toMatchObject([{ school: 'Reno College', degree: "Bachelor's" }, { school: 'Bright Assembly' }]);
  });
  it('is left alone when the line doesn’t say who gave it', () => {
    expect(schoolsFrom([{ line: 'Coding Bootcamp, 2022' }])).toBeNull();
  });
});

describe('a high school the resume leaves out', () => {
  const at = '2026-12-31T00:00:00.000Z';
  const facts = (saved: Parameters<typeof pastAnswers>[0], name: string) => Object.fromEntries(pastAnswers(saved, 'school', name));
  it('typed before schools had details of their own becomes a school, with nothing of another school', () => {
    const old = {
      'school name': { label: 'School Name', value: 'Bright Assembly', at },
      'area of study': { label: 'Area of Study', value: 'Software Bootcamp', at },
      'degree obtained': { label: 'Degree Obtained', value: 'High School', at },
      'school name school name is required': { label: 'School Name School name is required', value: 'Hill Highschool', at },
    };
    const now = withPlainHighSchool(old);
    expect(pastSchools(now)).toEqual(['Hill Highschool']);
    expect(facts(now, 'Hill Highschool')).toEqual({ school: 'Hill Highschool', kind: 'High School', degree: 'High School', graduated: 'Yes' });
    expect(withPlainHighSchool(now)).toBe(now);
    // No diploma said: whether they graduated stays theirs. Two high schools, or no name of one: nothing is moved.
    expect(facts(withPlainHighSchool({ s: { label: 'School Name', value: 'Hill High School', at } }), 'Hill High School')).toEqual({ school: 'Hill High School', kind: 'High School' });
    const two = { a: { label: 'School Name', value: 'Hill High School', at }, b: { label: 'School', value: 'Lake High School', at } };
    expect(withPlainHighSchool(two)).toBe(two);
    for (const r of [{ label: 'School Name', value: 'High School' }, { label: 'School Name', value: 'Hill College' }, { label: 'Favorite place', value: 'Hill High School' }]) expect(knowsHighSchool(withPlainHighSchool({ x: { ...r, at } })), r.value).toBe(false);
  });
  it('added on the Fill page is known, also when its name doesn’t say so', () => {
    const saved = remember({}, highSchoolAnswers('Reno High', { city: 'Reno', state: '', graduated: 'No' }));
    expect(facts(saved, 'Reno High')).toEqual({ school: 'Reno High', kind: 'High School', city: 'Reno', graduated: 'No' });
    expect(knowsHighSchool(saved)).toBe(true);
  });
});
