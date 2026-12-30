import { describe, expect, it } from 'vitest';
import { answerField, type AnswerContext, type FormField } from '../src/apply/questions.ts';
import { configFromSetup, type PersonSetup } from '../src/onboard/setup.ts';

/** A lender's application questions (Dec 30 2026, names changed): Fill wrote the person's own name as their relative's. */
const setup = (answers: Record<string, unknown>) => ({
  id: 'ana',
  contact: { firstName: 'Ana', lastName: 'Example', email: 'ana@example.com', phone: '555-010-0111' },
  location: { city: 'Denver', state: 'CO' },
  experienceYears: 3,
  master: {
    contact: { name: 'Ana Example', location: 'Denver, CO', phone: '555-010-0111', email: 'ana@example.com' },
    summaries: [{ id: 's1', approved: true, text: 'Tester.' }],
    skills: [{ category: 'Testing', items: ['Postman'] }],
    experience: [{ id: 'e1', title: 'Tester', company: 'Pine Software', location: 'Denver, CO', start: '2023-06', end: 'present', bullets: [{ id: 'e1-1', text: 'Tested forms.' }] }],
    projects: [], certifications: [], education: [],
  },
  targets: { titles: ['Tester'], nearbyCities: [], remoteUs: false, industries: [] },
  answers: { authorizedToWorkInUs: true, requiresSponsorship: false, noticeWeeks: 2, arrangements: ['onsite'], over18: true, consentDataProcessing: true, ...answers },
  authorization: null,
}) as unknown as PersonSetup;
const ask = (answers: Record<string, unknown>, label: string, type: FormField['type'] = 'textarea', required = true) => {
  const ctx: AnswerContext = { config: configFromSetup(setup(answers)), resumePath: '/tmp/r.pdf', source: 'greenhouse', page: 'Tester - Northwind Financial Careers' };
  const a = answerField({ label, type, required, ...(type === 'radio' ? { options: ['Yes', 'No'] } : {}) }, ctx);
  return 'value' in a ? a.value : a.kind;
};
const NONE = { relativeAtCompany: false, workedForThemBefore: false };
const RELATIVES = 'Do you have any relatives that currently work for Northwind Financial and/or OldCredit? If yes, please provide full name and relationship for all relatives. If no, please type N/A.';

describe('questions about relatives never get the person’s own details', () => {
  it('writes what the form says to write when there are none', () => {
    expect(ask(NONE, RELATIVES)).toBe('N/A');
    expect(ask(NONE, RELATIVES.replace('type N/A', 'enter "None"'))).toBe('None');
    expect(ask(NONE, 'Do you have any relatives who work here? If yes, please provide their full name.')).toBe('No');
  });
  it('leaves it to someone who has one, or who has not said', () => {
    expect(ask({ relativeAtCompany: true }, RELATIVES)).toBe('unknown');
    expect(ask({}, RELATIVES)).toBe('unknown');
  });
  it('leaves a relative’s name, phone or email to them', () => {
    for (const label of ['Full name of your relative', 'First name of family member', 'Relative phone number', 'Family member email address', 'If a relative referred you, what is their full name?'])
      expect(ask(NONE, label, 'text'), label).toBe('unknown');
    expect(ask(NONE, 'Family name', 'text')).toBe('Example');
    expect(ask(NONE, 'Full name', 'text')).toBe('Ana Example');
  });
});

describe('questions that hang on the one before', () => {
  const TYPE = 'If your response above is “Yes”, what type of sponsorship do you require? If no, please type N/A.';
  it('says N/A to the kind of sponsorship only when none is needed and the form asks for it', () => {
    expect(ask({}, TYPE)).toBe('N/A');
    expect(ask({ requiresSponsorship: true }, TYPE)).toBe('unknown');
    expect(ask({}, 'If your response above is “Yes”, what type of sponsorship do you require?')).toBe('unknown');
    expect(ask({}, 'If your answer to the question above is Yes, please provide your full name.')).toBe('unknown');
  });
});

describe('a separation package from an earlier employer', () => {
  const VSP = 'Did you participate in the Northwind Motors 2023 Voluntary Separation Package (VSP)?';
  it('is No only for someone who never worked for them', () => {
    expect(ask(NONE, VSP, 'radio')).toBe('No');
    expect(ask({}, VSP, 'radio')).toBe('unknown');
    expect(ask({ workedForThemBefore: true }, VSP, 'radio')).toBe('unknown');
    expect(ask(NONE, VSP.replace('Northwind Motors', 'Pine Software'), 'radio')).toBe('unknown');
  });
  it('leaves an auditor’s family question to them', () => {
    expect(ask(NONE, 'Within the last five years, has an immediate family member been a member of the audit team for Audit & Sons LLP?', 'radio')).toBe('unknown');
  });
});
