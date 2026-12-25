import { describe, expect, it } from 'vitest';
import { answerField, type AnswerContext, type FormField } from '../src/apply/questions.ts';
import { configFromSetup, type PersonSetup } from '../src/onboard/setup.ts';

/** Wordings read on 462 public application forms (names changed), each once answered with something untrue or left out. */
const setup = {
  id: 'pat',
  managedBy: 'Sam Example',
  contact: { firstName: 'Pat', lastName: 'Example', email: 'pat@example.com', phone: '555-010-0199' },
  location: { city: 'Houston', state: 'TX' },
  experienceYears: 3.5,
  master: {
    contact: { name: 'Pat Example', location: 'Houston, TX', phone: '555-010-0199', email: 'pat@example.com' },
    summaries: [{ id: 's1', approved: true, text: 'QA analyst.' }],
    skills: [{ category: 'Testing', items: ['SQL'] }],
    experience: [{ id: 'e1', title: 'QA Analyst', company: 'Acme Health', location: 'Houston, TX', start: '2022-06', end: 'present', bullets: [{ id: 'b1', text: 'Tested claims APIs.' }] }],
    projects: [],
    certifications: [],
    education: [],
  },
  targets: { titles: ['QA Analyst'], nearbyCities: [], remoteUs: true, industries: [] },
  answers: { authorizedToWorkInUs: true, requiresSponsorship: false, salaryUsd: 70000, noticeWeeks: 2, willingToRelocate: true, arrangements: ['remote', 'hybrid'], over18: true, backgroundCheckOk: true, consentDataProcessing: true },
  authorization: null,
} as unknown as PersonSetup;
const config = configFromSetup(setup);
Object.assign(config.answers as object, { legal: { bound_by_non_compete_or_non_solicit: false, previously_employed_by_company: false }, travel: { willing: true }, how_did_you_hear: { default: 'Company website' } });
const ctx: AnswerContext = { config, resumePath: '/tmp/r.pdf', source: 'greenhouse' };
const box = (label: string): FormField => ({ label, type: 'text', required: true });
const pick = (label: string, options = ['Yes', 'No'], over: Partial<FormField> = {}): FormField => ({ label, type: 'select', required: true, options, ...over });

describe('questions on real forms that only share words with a saved answer', () => {
  it.each([
    'Tell us about a bug or flaky test you tracked down. How did you find the cause, and what did you change?',
    'If "Employee Referral" was selected for "How did you hear about this job?" please type the full name of the referring employee.',
    'Where are you currently located? This role is on-site. Are you able to meet this requirement?',
    'If your legal name differs from the name used on your application, please list it here:',
    'Do you use an alternative last name (other than your official last name)? Please add here',
    'Confidentiality Agreement Designee full legal name:',
    'Confidentiality Agreement Designee notice email:',
    'Are you open to relocation and if so, to what location(s)?',
    'If you are open to relocate, where specifically?',
    'If you are able to travel, how many days per week or month would be ideal?',
    'If current or former employee of Globex please indicate which office(s) you were employed with.',
  ])('left for the person: %s', (label) => {
    expect(answerField(box(label), ctx).kind).toBe('unknown');
  });

  it('says No to a non-compete, never to every confidentiality agreement', () => {
    expect(answerField(pick('Do you have a non-compete agreement?'), ctx)).toMatchObject({ value: 'No' });
    expect(answerField(pick('Do you have a non-compete or confidentiality agreement that would limit your work here?'), ctx)).toMatchObject({ value: 'No' });
    expect(answerField(pick('Have you entered into a non-disclosure or non-compete agreement of any kind?'), ctx).kind).toBe('unknown');
  });

  it('still answers the plain questions', () => {
    expect(answerField(box('Full legal name'), ctx)).toMatchObject({ value: 'Pat Example' });
    expect(answerField(box('How did you find this job opportunity? How did you hear about us?'), ctx)).toMatchObject({ value: 'Company website' });
    expect(answerField(box('Where are you currently located?'), ctx)).toMatchObject({ value: 'Houston, TX' });
    expect(answerField(pick('Are you willing to relocate?'), ctx)).toMatchObject({ value: 'Yes' });
    expect(answerField(pick('Are you willing to travel?'), ctx)).toMatchObject({ value: 'Yes' });
  });

  it('gives a number where only a number is taken', () => {
    expect(answerField(box('How many relevant years of experience do you have? (Write a solid number only)'), ctx)).toMatchObject({ value: '3' });
  });
});

describe('how they heard of the job, from a list', () => {
  const heard = (options: string[], over: Partial<FormField> = {}) => answerField(pick('How did you hear about us?', options, over), ctx);
  it('ticks one box of a list', () => {
    expect(heard(['Employee referral', 'Globex Website', 'Other'], { type: 'checkbox', group: true })).toMatchObject({ kind: 'option', value: 'Globex Website' });
  });
  it('an ad or shopping there is not how they found the job', () => {
    expect(heard(['Ad on Website', "Shopping Globex's Website", 'LinkedIn']).kind).toBe('unknown');
  });
});

describe('living near the office, which is not the same as being willing to come', () => {
  const says = (f: FormField, places?: string[]) => {
    const a = answerField(f, { ...ctx, ...(places ? { places } : {}) });
    return 'value' in a ? a.value : a.kind;
  };
  it('never says someone in Houston lives somewhere else', () => {
    for (const q of [
      'Are you located in the Detroit Metropolitan Area, and can you come on-site 5 days a week?',
      'Are you currently located in the Greater Boston area and able to commute to our office on a hybrid schedule?',
      'Are you currently located in the SF Bay Area? We do not provide relocation assistance.',
      'Are you within a commutable distance to Foster City and willing to commit to a hybrid work schedule?',
    ])
      expect(says(pick(q)), q).toBe('unknown');
    expect(says(pick('Are you able to work onsite in Logan, Utah?', ['Yes, I currently live within commutable distance to Logan, Utah.', 'No'])), 'option').toBe('unknown');
    expect(says(pick('Are you local to NYC and able to commute in for a hybrid work schedule?', ['Yes, local to NYC', 'No, but willing to relocate to NYC']))).toBe('unknown');
  });
  it('still answers when moving is one of the ways to say yes, or the office is in their area', () => {
    for (const q of ['Are you currently located in Torrance or willing to relocate?', 'If you do not live in the Bay Area, would you consider relocating to the Bay Area?', 'Are you willing to relocate to Pittsburgh?'])
      expect(says(pick(q)), q).toBe('Yes');
    expect(says(pick('Are you located in the Houston area and able to work on-site 3 days a week?'))).toBe('Yes');
    expect(says(pick('Are you within commuting distance and able to work on a hybrid schedule?'), ['Houston, TX'])).toBe('Yes');
  });
});

describe('a No about relatives is about relatives at the company', () => {
  const related = configFromSetup({ ...setup, answers: { ...(setup as any).answers, relativeAtCompany: false } } as unknown as PersonSetup);
  const says = (label: string) => {
    const a = answerField(pick(label), { ...ctx, config: related });
    return 'value' in a ? a.value : a.kind;
  };
  it('answers for relatives', () => {
    for (const q of ['Do you have any relatives who work for the company or any of its subsidiaries?', 'Do you have any family members currently employed by Acme?', 'Do you have any close relatives employed by Acme? If yes, list the name and relationship.'])
      expect(says(q), q).toBe('No');
  });
  it('leaves friends, people they know and family in government to them', () => {
    for (const q of [
      'Are you friends or relatives with any current employees at Acme?',
      'Do you know anyone or are you related to anyone who works at Acme?',
      'Do you have any relatives or personal acquaintances who are currently employed by Acme?',
      'Do you have any family members or people you have close relationships with who work for Acme?',
      'Are you the immediate family member of a current or former government employee who has interacted with Acme as part of their official duties?',
    ])
      expect(says(q), q).toBe('unknown');
  });
  it('does not say they need a work permit because they are allowed to work', () => {
    expect(says('Do you now or in the future require authorization to work in this job’s located country?')).toBe('unknown');
    expect(says('Are you legally authorized to work in the United States?')).toBe('Yes');
  });
});

it('takes a yes to privacy policies as nothing more than that', () => {
  const says = (label: string) => answerField(pick(label), ctx).kind;
  for (const q of [
    'Please confirm you have reviewed and agree to the Acme Arbitration Agreement prior to submitting your application.',
    'CONFIDENTIALITY AGREEMENT: I understand that I am responsible to maintain all patients’ rights to privacy.',
    'I understand that I will be subject to dismissal if anything is found to be false, and that my personal information is checked.',
  ])
    expect(says(q), q).toBe('unknown');
  expect(says('I have read and agree to the Privacy Policy.')).toBe('option');
});
