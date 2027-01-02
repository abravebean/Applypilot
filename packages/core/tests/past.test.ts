import { describe, expect, it } from 'vitest';
import { pastDetail } from '../src/apply/past.ts';
import { canRemember, keepable, pastAnswers, pastSchools, remember, rememberedAnswer, tooPrivate } from '../src/apply/remembered.ts';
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
