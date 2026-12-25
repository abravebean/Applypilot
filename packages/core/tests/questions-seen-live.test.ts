import { describe, expect, it } from 'vitest';
import { answerField, yearsTopic, type AnswerContext, type FormField } from '../src/apply/questions.ts';
import { configFromSetup, type PersonSetup } from '../src/onboard/setup.ts';

/** Wordings that got a wrong answer on real forms (Dec 25 2026), with a made-up nurse in Denver. */
const job = (id: string, title: string, company: string, start: string, end: string) => ({ id, title, company, location: 'Denver, CO', start, end, bullets: [{ id: `${id}-1`, text: 'Cared for patients.' }] });
const setup = {
  id: 'ana',
  contact: { firstName: 'Ana', lastName: 'Example', email: 'ana@example.com', phone: '555-010-0111' },
  location: { city: 'Denver', state: 'CO' },
  experienceYears: 4,
  master: {
    contact: { name: 'Ana Example', location: 'Denver, CO', phone: '555-010-0111', email: 'ana@example.com' },
    summaries: [{ id: 's1', approved: true, text: 'Nurse.' }],
    skills: [{ category: 'Clinical', items: ['Triage'] }],
    experience: [job('e1', 'Registered Nurse', 'Pine Clinic', '2023-06', 'present'), job('e2', 'Nurse Aide', 'Oak Hospital', '2021-01', '2023-05')],
    projects: [],
    certifications: [],
    education: [],
  },
  targets: { titles: ['Registered Nurse'], nearbyCities: [], remoteUs: false, industries: [] },
  answers: { authorizedToWorkInUs: true, requiresSponsorship: false, noticeWeeks: 2, willingToRelocate: false, arrangements: ['onsite'], over18: true, consentDataProcessing: true },
  authorization: null,
} as unknown as PersonSetup;
const ctx: AnswerContext = { config: configFromSetup(setup), resumePath: '/tmp/r.pdf', source: 'greenhouse' };
const text = (label: string, type: FormField['type'] = 'text') => answerField({ label, type, required: true }, ctx);
const yesNo = (label: string) => answerField({ label, type: 'select', required: true, options: ['Yes', 'No'] }, ctx);
const said = (a: ReturnType<typeof answerField>) => ('value' in a ? a.value : a.kind);

describe('wrong answers seen on real forms', () => {
  it('leaves "based in <a city> and authorized to work there" to them', () => {
    expect(said(yesNo('Are you currently based in Atlanta or Minneapolis and are you authorized to work there?'))).toBe('unknown');
    expect(said(yesNo('Do you live in Ohio and are you legally authorized to work in the United States?'))).toBe('unknown');
    // Still theirs to be answered: no city in it.
    expect(said(yesNo('Are you authorized to work in the United States?'))).toBe('Yes');
    expect(said(yesNo('Are you located in the United States and authorized to work here?'))).toBe('Yes');
    expect(said(yesNo('Are you authorized to work in the country where this job is based?'))).toBe('Yes');
  });
  it('does not give total years for years of one kind of work', () => {
    expect(yearsTopic('How many years of experience do you have practicing family law and/or immigration law?')).not.toBe('');
    expect(said(text('How many years of experience do you have practicing family law and/or immigration law?'))).toBe('unknown');
    expect(said(text('How many years of experience do you have working in a dental office?'))).toBe('unknown');
    expect(said(text('How many years of experience do you have supporting the federal government?'))).toBe('unknown');
    expect(yearsTopic('How many years of relevant work experience do you have?')).toBe('');
    expect(yearsTopic('How many years of experience do you have working in this field?')).toBe('');
  });
  it('gives the current employer only when that one is asked for', () => {
    expect(said(text('Who is your third most current employer and what was your title?'))).toBe('unknown');
    expect(said(text('Who is your second most current employer and what was your title?'))).toBe('unknown');
    expect(said(text('Who is your 4th most recent employer?'))).toBe('unknown');
    expect(said(text('Current employer'))).toBe('Pine Clinic');
    expect(said(text('Who is your most current employer and what is your job title?'))).toBe('Pine Clinic, Registered Nurse');
  });
  it('answers a notice period with the notice, not the job title', () => {
    expect(said(text('Notice period in current position'))).toBe('2 weeks');
    expect(said(text('How long have you been in your current position?'))).toBe('unknown');
    expect(said(text('Current job title'))).toBe('Registered Nurse');
  });
  it('gives both names when both are asked for, in the order asked', () => {
    expect(said(text('Name and Surname'))).toBe('Ana Example');
    expect(said(text('First name & last name'))).toBe('Ana Example');
    expect(said(text('First and Last Name'))).toBe('Ana Example');
    expect(said(text('Last Name, First Name'))).toBe('Example, Ana');
    expect(said(text('Surname'))).toBe('Example');
    expect(said(text('Last name'))).toBe('Example');
  });
  it('agrees to data use for this application only, never for later jobs or a release of information', () => {
    const forThis = 'I provide Oakline with explicit consent to process my personal data for the purpose of conducting a recruitment process for the position I am applying for.';
    const forLater = 'I provide Oakline with explicit consent to process my personal data for the purpose of conducting recruitment processes for future vacancies.';
    const release = 'Electronic Signature: By choosing "I Accept", I hereby authorize and consent to the release of my personal information.';
    expect(said(yesNo(forThis))).toBe('Yes');
    expect(said(yesNo(forLater))).toBe('unknown');
    expect(said(yesNo('I agree that you may keep my personal data in your talent pool'))).toBe('unknown');
    expect(said(answerField({ label: release, type: 'select', required: true, options: ['I Accept', 'I Decline'] }, ctx))).toBe('unknown');
    expect(said(answerField({ label: forLater, type: 'checkbox', required: false }, ctx))).toBe('skip');
  });
});
