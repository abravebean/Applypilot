import { describe, expect, it } from 'vitest';
import { answerField, type AnswerContext, type FormField } from '../src/apply/questions.ts';
import { configFromSetup, type PersonSetup } from '../src/onboard/setup.ts';

// Question wording below is as it appears on live Greenhouse, Lever and Ashby application forms.
const setup: PersonSetup = {
  id: 'brandon',
  managedBy: 'Kevin Tran',
  contact: { firstName: 'Brandon', lastName: 'Example', email: 'brandon@example.com', phone: '555-010-0199' },
  location: { city: 'Houston', state: 'TX' },
  experienceYears: 3.5,
  master: {
    contact: { name: 'Brandon Example', location: 'Houston, TX', phone: '555-010-0199', email: 'brandon@example.com' },
    summaries: [{ id: 's1', approved: true, text: 'QA analyst with 3 years of manual and API testing.' }],
    skills: [{ category: 'Testing', items: ['Postman', 'SQL', 'Jira'] }],
    experience: [
      { id: 'e1', title: 'QA Analyst', company: 'Acme Health', location: 'Houston, TX', start: '2022-06', end: 'present', bullets: [{ id: 'b1', text: 'Tested claims APIs with Postman.' }] },
    ],
    projects: [],
    certifications: [],
    education: [],
  },
  targets: { titles: ['QA Analyst'], nearbyCities: [], remoteUs: true, industries: [] },
  answers: {
    authorizedToWorkInUs: true,
    requiresSponsorship: false,
    salaryUsd: 70000,
    noticeWeeks: 2,
    willingToRelocate: false,
    arrangements: ['remote', 'hybrid'],
    over18: true,
    backgroundCheckOk: true,
    consentDataProcessing: false,
  },
  authorization: null,
};
const ctx: AnswerContext = { config: configFromSetup(setup), resumePath: '/tmp/r.pdf', source: 'greenhouse' };
const radio = (label: string, options = ['Yes', 'No']): FormField => ({ label, type: 'radio', required: true, options });
const num = (label: string): FormField => ({ label, type: 'number', required: true });
const text = (label: string): FormField => ({ label, type: 'text', required: true });

describe('where you live, from a list of wider places', () => {
  const pick = (label: string, options: string[], c = ctx) => answerField({ label, type: 'select', required: true, options }, c);
  it.each([
    ['Where do you currently live?', ['Afghanistan', 'Mexico', 'United States'], 'United States'],
    ['Where are you located?', ['Oregon', 'Texas', 'Utah'], 'Texas'],
    ['Please select your current country of residence. All roles are remote.', ['Mexico', 'United States'], 'United States'],
    ['What country are you based in?', ['Mexico', 'United States'], 'United States'],
  ])('%s', (label, options, value) => {
    expect(pick(label, options)).toMatchObject({ kind: 'option', value });
  });
  it('knows Georgia the state from Georgia the country, and leaves other cities alone', () => {
    const georgian = { ...ctx, config: configFromSetup({ ...setup, location: { city: 'Macon', state: 'GA' } }) };
    expect(pick('Where do you live?', ['France', 'Georgia', 'United States'], georgian)).toMatchObject({ value: 'United States' });
    expect(pick('Where do you live?', ['Florida', 'Georgia', 'Texas'], georgian)).toMatchObject({ value: 'Georgia' });
    expect(pick('Where do you live?', ['France', 'Georgia', 'Ghana'], georgian).kind).not.toBe('option');
    expect(pick('Where do you live?', ['San Francisco', 'Oakland', 'Other']).kind).not.toBe('option');
  });
});

describe('sponsorship questions asked either way round', () => {
  it('"require sponsorship?" → No for someone who needs none', () => {
    expect(answerField(radio('Will you now or in the future require sponsorship for employment visa status (e.g., H-1B visa status)?'), ctx)).toMatchObject({ value: 'No' });
  });

  it('"able to work WITHOUT sponsorship?" → Yes for the same person (No would read as needing a visa)', () => {
    expect(answerField(radio('Are you able to work in the United States without visa sponsorship?'), ctx)).toMatchObject({ value: 'Yes' });
    expect(answerField(radio('Are you legally authorized to work in the US without sponsorship?'), ctx)).toMatchObject({ value: 'Yes' });
    expect(answerField(radio('Can you work for any employer in the U.S. without requiring visa sponsorship now or in the future?'), ctx)).toMatchObject({ value: 'Yes' });
  });

  it('the usual question with "without sponsorship" in its help text is still the usual question', () => {
    const needs = configFromSetup({ ...setup, answers: { ...setup.answers, requiresSponsorship: true } });
    expect(answerField(radio('Will you now or in the future require visa sponsorship? (Select No if you can work without sponsorship)'), { ...ctx, config: needs })).toMatchObject({ value: 'Yes' });
  });

  it('someone who needs sponsorship gets the opposite answers', () => {
    const needs = configFromSetup({ ...setup, answers: { ...setup.answers, requiresSponsorship: true } });
    const c = { ...ctx, config: needs };
    expect(answerField(radio('Will you now or in the future require visa sponsorship?'), c)).toMatchObject({ value: 'Yes' });
    expect(answerField(radio('Are you able to work in the United States without visa sponsorship?'), c)).toMatchObject({ value: 'No' });
  });
});

describe('age questions asked either way round', () => {
  it('"18 or older?" → Yes; "under 18?" → No', () => {
    expect(answerField(radio('Are you at least 18 years of age?'), ctx)).toMatchObject({ value: 'Yes' });
    expect(answerField(radio('Are you under 18 years of age?'), ctx)).toMatchObject({ value: 'No' });
  });

  it('help text about minors does not flip the usual question, and other "under 18" questions go to the person', () => {
    expect(answerField(radio('Are you at least 18 years of age? (Applicants under 18 cannot be considered)'), ctx)).toMatchObject({ value: 'Yes' });
    expect(answerField(radio('Do you have dependents under 18?'), ctx).kind).toBe('unknown');
  });
});

describe('"Years of experience?" turns into the right number', () => {
  it('a number box asking total years gets the years they gave, rounded down (never overstated)', () => {
    expect(answerField(num('Years of experience'), ctx)).toMatchObject({ kind: 'text', value: '3' });
    expect(answerField(num('How many years of professional experience do you have?'), ctx)).toMatchObject({ kind: 'text', value: '3' });
    expect(answerField(num('How many years of QA experience do you have?'), ctx)).toMatchObject({ kind: 'text', value: '3' });
  });

  it('a range picker gets the range holding their years', () => {
    expect(answerField(radio('Years of relevant experience', ['0-1 years', '1-3 years', '3-5 years', '5+ years']), ctx)).toMatchObject({ value: '3-5 years' });
  });

  it('years with one named skill or tool is not their total: it goes to the person', () => {
    for (const label of [
      'How many years of experience do you have with Python?',
      'Years of experience using Salesforce',
      'How many years of Kubernetes experience do you have?',
      'How many years of Java do you have?',
      'How many years have you managed people?',
      'How many years have you lived at your current address?',
    ]) {
      expect(answerField(num(label), ctx), label).toMatchObject({ kind: 'unknown' });
      expect(answerField(text(label), ctx), label).toMatchObject({ kind: 'unknown' });
    }
  });

  it('nobody but a QA profile has "QA years": a nurse asked for QA years goes to the person', () => {
    const nurse = configFromSetup({ ...setup, targets: { ...setup.targets, titles: ['Registered Nurse'], qaPreset: false } });
    expect(answerField(num('How many years of QA experience do you have?'), { ...ctx, config: nurse })).toMatchObject({ kind: 'unknown' });
    expect(answerField(num('How many years of nursing experience do you have?'), { ...ctx, config: nurse })).toMatchObject({ kind: 'unknown' });
    expect(answerField(num('Total years of work experience'), { ...ctx, config: nurse })).toMatchObject({ kind: 'text', value: '3' });
  });
});

describe('questions that must go to the person', () => {
  it.each([
    'Have you ever been convicted of a felony?',
    'Do you have a current, unrestricted RN license in Texas?',
    'Do you hold an active Secret clearance?',
    'Please describe a time you found a critical bug.',
  ])('%s', (label) => {
    expect(answerField(radio(label), ctx).kind).toBe('unknown');
  });
});

describe('expected salary', () => {
  const optional = (label: string): FormField => ({ label, type: 'text', required: false });

  it('answers a yearly expected salary with her own number, even on an optional field', () => {
    expect(answerField(optional('Desired base salary (USD)'), ctx)).toMatchObject({ kind: 'text', value: '70000' });
    expect(answerField(text('Expected salary'), ctx)).toMatchObject({ kind: 'text', value: '70000' });
  });

  it('picks the range that holds her number', () => {
    expect(answerField(radio('Salary expectations', ['$50,000-$60,000', '$60,000-$80,000', '$80,000+']), ctx)).toMatchObject({ kind: 'option', value: '$60,000-$80,000' });
    expect(answerField(radio('Salary expectations', ['$10,000-$20,000']), ctx)).toMatchObject({ kind: 'unknown' });
  });

  it('leaves hourly pay, a range to type, and what she earns now', () => {
    for (const label of ['Desired hourly rate', 'Expected monthly salary', 'Salary range', 'Minimum salary expectation', 'Current salary', 'What was your previous compensation?']) {
      expect(answerField(text(label), ctx), label).toMatchObject({ kind: 'unknown' });
    }
  });

  it('answers nothing when she entered no salary', () => {
    const none = configFromSetup({ ...setup, answers: { ...setup.answers, salaryUsd: null } });
    expect(answerField(text('Expected salary'), { ...ctx, config: none })).toMatchObject({ kind: 'unknown' });
    expect(answerField(optional('Expected salary'), { ...ctx, config: none }).kind).toBe('skip');
  });
});

describe('LinkedIn profile', () => {
  const withLinkedin = configFromSetup({ ...setup, contact: { ...setup.contact, linkedin: 'https://www.linkedin.com/in/jane-doe' } });
  it('fills her URL, and leaves the field when she gave none', () => {
    expect(answerField(text('LinkedIn Profile'), { ...ctx, config: withLinkedin })).toMatchObject({ kind: 'text', value: 'https://www.linkedin.com/in/jane-doe' });
    expect(answerField(text('LinkedIn Profile'), ctx)).toMatchObject({ kind: 'unknown' });
  });
});

describe('how did you hear about this job', () => {
  const hear = (howDidYouHear: string | null) => ({ ...ctx, config: configFromSetup({ ...setup, answers: { ...setup.answers, howDidYouHear } }) });
  const q = (options: string[]): FormField => ({ label: 'How did you hear about this job?', type: 'select', required: true, options });

  it('writes her answer into a text box', () => {
    expect(answerField(text('How did you hear about us?'), hear('Job board'))).toMatchObject({ kind: 'text', value: 'Job board' });
  });

  it('picks the option that means what she chose', () => {
    expect(answerField(q(['LinkedIn', 'Online job board', 'Referral']), hear('Job board'))).toMatchObject({ value: 'Online job board' });
    // "Job board" never becomes a named site: which one it was is the person's to say.
    expect(answerField(q(['Indeed', 'Glassdoor', 'Company website']), hear('Job board'))).toMatchObject({ kind: 'unknown' });
    expect(answerField(q(['LinkedIn', 'Careers page', 'Referral']), hear('Company website'))).toMatchObject({ value: 'Careers page' });
    expect(answerField(q(['Company Website', 'Other']), hear('company website'))).toMatchObject({ value: 'Company Website' });
  });

  it('leaves the field when no option fits, and never picks "Other" for her', () => {
    expect(answerField(q(['LinkedIn', 'Referral', 'Other']), hear('Job board'))).toMatchObject({ kind: 'unknown' });
  });

  it('leaves the field when she chose nothing', () => {
    expect(answerField(q(['Company Website']), hear(null))).toMatchObject({ kind: 'unknown' });
    expect(answerField(q(['Company Website']), hear('  '))).toMatchObject({ kind: 'unknown' });
  });
});

describe('the usual yes/no screening block', () => {
  // Word for word from a live application form.
  const block = [
    'Are you legally authorized to work in the country where this position is located?',
    'Do you now or in the future require sponsorship for employment visa status (e.g. work permit or visa) to legally work for our company in the country of where this position is located?',
    'Are you at least 18 years of age or older?',
    'Do you currently have a relative employed by our company?',
  ];

  it('answers all four from the person\'s own answers', () => {
    const c = { ...ctx, config: configFromSetup({ ...setup, answers: { ...setup.answers, relativeAtCompany: false } }) };
    expect(block.map((q) => (answerField(radio(q), c) as { value?: string }).value)).toEqual(['Yes', 'No', 'Yes', 'No']);
    expect(answerField(radio('Are any of your family members currently employed by Acme?'), c)).toMatchObject({ value: 'No' });
    expect(answerField(radio('Are you related to anyone who works at Acme?'), c)).toMatchObject({ value: 'No' });
  });

  it('does not take "related to" in an experience question for a relative question', () => {
    const c = { ...ctx, config: configFromSetup({ ...setup, answers: { ...setup.answers, relativeAtCompany: false } }) };
    expect(answerField(text('Describe your experience related to test automation work'), c)).not.toMatchObject({ key: 'relative_at_company' });
  });

  it('leaves the relative question for the person when they haven\'t answered it', () => {
    expect(answerField(radio(block[3]!), ctx)).toMatchObject({ kind: 'unknown' });
  });

  it('a relative question is not read as "previously employed here"', () => {
    const c = { ...ctx, config: configFromSetup({ ...setup, answers: { ...setup.answers, relativeAtCompany: true } }) };
    expect(answerField(radio(block[3]!), c)).toMatchObject({ value: 'Yes', key: 'relative_at_company' });
  });
});

describe('more common screening questions', () => {
  const set = (a: Partial<PersonSetup['answers']>) => ({ ...ctx, config: configFromSetup({ ...setup, answers: { ...setup.answers, ...a } }) });
  const all = set({ drugScreenOk: true, boundByNonCompete: false, driversLicense: true, activeClearance: false, willingToTravel: true });
  const value = (q: string, c = all) => (answerField(radio(q), c) as { value?: string }).value;

  it('answers each from the person\'s own answers', () => {
    expect(value('Are you willing to submit to a pre-employment drug screen?')).toBe('Yes');
    expect(value('Are you currently bound by a non-compete or non-solicitation agreement?')).toBe('No');
    expect(value('Do you have a valid driver\'s license?')).toBe('Yes');
    expect(value('Do you currently hold an active security clearance?')).toBe('No');
    expect(value('Are you willing to travel up to 25% of the time?')).toBe('Yes');
    expect(value('This role requires travel up to 10%. Are you able to travel?')).toBe('Yes');
  });

  it('leaves each for the person when they haven\'t answered it', () => {
    for (const q of ['Do you have a valid driver\'s license?', 'Do you currently hold an active security clearance?', 'Are you willing to travel up to 25% of the time?', 'Are you willing to submit to a pre-employment drug screen?'])
      expect(answerField(radio(q), ctx)).toMatchObject({ kind: 'unknown' });
  });

  it('"able to obtain a clearance" is a different question: never answered from "have one"', () => {
    expect(answerField(radio('Are you able to obtain a U.S. security clearance?'), all)).toMatchObject({ kind: 'unknown' });
    expect(answerField(radio('Are you eligible for a security clearance?'), all)).toMatchObject({ kind: 'unknown' });
  });
});
