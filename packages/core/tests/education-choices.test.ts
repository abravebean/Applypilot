import { describe, expect, it } from 'vitest';
import { collegeOption, degreeSearch } from '../src/onboard/education.ts';
import { answerField, type AnswerContext, type FormField } from '../src/apply/questions.ts';
import { configFromSetup, type PersonSetup } from '../src/onboard/setup.ts';

describe('a college degree among the choices of a form', () => {
  it.each([
    ["Bachelor's", ['High School', 'Associates', 'Bachelors', 'Masters', 'Doctorate'], 'Bachelors'],
    ["Bachelor's", ['High School', 'Associate Degree', 'Bachelor’s Degree', 'Master’s Degree'], 'Bachelor’s Degree'],
    ["Master's", ['Bachelors Degree', 'Masters Degree', 'PHD'], 'Masters Degree'],
    ["Associate's", ['High School/GED', 'Associate degree', 'Bachelor degree'], 'Associate degree'],
    ["Bachelor's", ['2-year degree', '4-year college degree'], '4-year college degree'],
  ])('%s among %j is %s', (degree, options, want) => expect(collegeOption(options, degree)).toBe(want));

  it.each([
    ["Bachelor's", ['High School', 'College Degree']],
    ["Bachelor's", ['Bachelor of Arts', 'Bachelor of Science']],
    ["Bachelor's", ['High School', "Associate's or Bachelor's", "Master's"]],
    ["Bachelor's", ["Some college, no bachelor's degree", "Master's"]],
    ['High School', ['Associates', 'Bachelors']],
  ])('leaves %s among %j to the person', (degree, options) => expect(collegeOption(options, degree)).toBeNull());

  const setup = {
    id: 'pat', contact: { firstName: 'Pat', lastName: 'Example', email: 'pat@example.com', phone: '555-010-0199' }, location: { city: 'Houston', state: 'TX' }, experienceYears: 3,
    master: { contact: { name: 'Pat Example', location: 'Houston, TX', phone: '555-010-0199', email: 'pat@example.com' }, summaries: [{ id: 's1', approved: true, text: 'Analyst.' }], skills: [{ category: 'Tools', items: ['Excel'] }], experience: [{ id: 'e1', title: 'Analyst', company: 'Acme Health', location: 'Houston, TX', start: '2022-06', end: 'present', bullets: [{ id: 'b1', text: 'Checked reports.' }] }], projects: [], certifications: [], education: [{ line: 'State University, B.S. Biology, 2017' }] },
    targets: { titles: ['Analyst'], nearbyCities: [], remoteUs: true, industries: [] },
    answers: { authorizedToWorkInUs: true, requiresSponsorship: false, arrangements: ['remote'] }, authorization: null,
  } as unknown as PersonSetup;
  const ask = (label: string, options: string[]) => {
    const a = answerField({ label, type: 'select', required: true, options } as FormField, { config: configFromSetup(setup), resumePath: '/r.pdf', source: 'greenhouse', jobTitle: 'Analyst', company: 'Acme' } as unknown as AnswerContext);
    return 'value' in a ? a.value : a.kind;
  };
  it('fills it from the resume, in the words forms ask with', () => {
    const list = ['High School', 'Associates', 'Bachelors', 'Masters'];
    for (const label of ['Highest level of education completed', 'Highest Level of Education Completed:', 'What degree have you earned?']) expect(ask(label, list), label).toBe('Bachelors');
    expect(ask('Do you have a four-year college degree?', ['Yes', 'No'])).toBe('Yes');
    expect(ask('Do you have a four-year degree in engineering?', ['Yes', 'No'])).toBe('unknown');
  });
});

describe('a degree in a list you type in', () => {
  it.each([
    ["Bachelor's", ['High School', 'Associates', 'Bachelors', 'Masters'], 'Bachelors'],
    ["Bachelor's", ["Bachelor's Degree", 'Some college, no Bachelor degree'], "Bachelor's Degree"],
    ["Master's", ['Bachelor’s Degree', 'Master’s Degree'], 'Master’s Degree'],
    ["Bachelor's", ['Bachelor of Arts', 'Bachelor of Science'], undefined],
  ])('%s: typing finds the right one of %j', (degree, all, want) => {
    const { type, choose } = degreeSearch(degree);
    expect(choose(all.filter((o) => o.toLowerCase().includes(type.toLowerCase())))).toBe(want);
  });
});
