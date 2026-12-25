import { describe, expect, it } from 'vitest';
import { answerField, type FormField } from '../src/apply/questions.ts';
import { configFromSetup, type PersonSetup } from '../src/onboard/setup.ts';

/** Wordings from public application forms: 97 of 462 for testing jobs required one of these. */
const setup = {
  id: 'pat',
  managedBy: 'Sam Example',
  contact: { firstName: 'Pat', lastName: 'Example', email: 'pat@example.com', phone: '555-010-0199' },
  location: { city: 'Houston', state: 'TX' },
  experienceYears: 3.5,
  master: { contact: { name: 'Pat Example', location: 'Houston, TX', phone: '555-010-0199', email: 'pat@example.com' }, summaries: [{ id: 's1', approved: true, text: 'QA analyst.' }], skills: [{ category: 'Testing', items: ['SQL'] }], experience: [{ id: 'e1', title: 'QA Analyst', company: 'Acme Health', location: 'Houston, TX', start: '2022-06', end: 'present', bullets: [{ id: 'b1', text: 'Tested claims APIs.' }] }], projects: [], certifications: [], education: [] },
  targets: { titles: ['QA Analyst'], nearbyCities: [], remoteUs: true, industries: [] },
  answers: { authorizedToWorkInUs: true, requiresSponsorship: false, salaryUsd: 70000, arrangements: ['remote'], consentDataProcessing: true },
  authorization: null,
} as unknown as PersonSetup;
type Status = 'citizen' | 'permanent_resident' | undefined;
const ctxFor = (status: Status, both = false) => ({
  config: configFromSetup({ ...setup, answers: { ...setup.answers, ...(status === 'citizen' || both ? { usCitizen: true } : {}), ...(status === 'permanent_resident' || both ? { greenCard: true, ...(both ? {} : { usCitizen: false }) } : {}) } } as PersonSetup),
  resumePath: '/tmp/r.pdf',
  source: 'greenhouse' as const,
});
const ask = (label: string, status?: 'citizen' | 'permanent_resident', options = ['Yes', 'No']) => {
  const field: FormField = { label, type: 'select', required: true, options };
  const a = answerField(field, ctxFor(status));
  return a.kind === 'option' ? a.value : a.kind;
};
const PERSON = 'Are you a U.S. person, defined as a U.S. citizen or national, lawful permanent resident (Green Card holder), refugee or asylee?';
const LIST = ['(a) U.S. citizen or national of the United States', '(b) U.S. lawful permanent resident', '(c) Refugee under 8 U.S.C. 1157', '(f) Other'];

describe('citizenship and US person questions', () => {
  it('stay with the person until they say their status', () => {
    expect(answerField({ label: 'Are you a U.S. citizen?', type: 'select', required: true, options: ['Yes', 'No'] }, ctxFor(undefined, true)).kind).toBe('unknown');
    expect(ask('Are you a U.S. citizen?')).toBe('unknown');
    expect(ask(PERSON)).toBe('unknown');
    expect(ask('Citizenship Status', undefined, LIST)).toBe('unknown');
  });

  it.each([
    'Are you a U.S. citizen?',
    'Do you hold US Citizenship?',
    'This position requires U.S. citizenship pursuant to a government contract. Are you a U.S. citizen?',
  ])('%s → Yes only for a citizen', (label) => {
    expect(ask(label, 'citizen')).toBe('Yes');
    expect(ask(label, 'permanent_resident')).toBe('No');
  });

  it.each([
    PERSON,
    'All applicants must be U.S. persons within the meaning of U.S. regulations. Do you meet this requirement?',
    'I am a U.S. Person (U.S. citizen, lawful U.S. permanent resident (Green Card holder), or a protected person).',
  ])('%s → Yes for both', (label) => {
    expect(ask(label, 'citizen')).toBe('Yes');
    expect(ask(label, 'permanent_resident')).toBe('Yes');
  });

  it('picks the one true line of a list of statuses', () => {
    expect(ask('Citizenship Status', 'citizen', LIST)).toBe(LIST[0]);
    expect(ask('Citizenship Status', 'permanent_resident', LIST)).toBe(LIST[1]);
    expect(ask('Citizenship Status', 'permanent_resident', ['Yes, I am currently a US Citizen', 'No, I am not a US Citizen'])).toBe(
      'No, I am not a US Citizen',
    );
    expect(ask('EXPORT COMPLIANCE', 'citizen', ['I am currently a “U.S. Person”', 'I am not a “U.S. Person"'])).toBe('I am currently a “U.S. Person”');
  });

  it.each([
    'Are you a Dual citizen?',
    'Have you ever renounced your United States citizenship?',
    'Are you a third-country national? (i.e., not a citizen or permanent resident of the country where this position is located)',
    'Are you eligible to obtain and maintain a U.S. Government Clearance (Requires U.S Citizenship)?',
    'Are you a citizen or dual citizen of any of the following countries?',
    'Are you not a U.S. citizen?',
    'Are you a U.S. Person who can obtain and maintain a Security Clearance?',
  ])('%s → still left for the person', (label) => {
    expect(ask(label, 'citizen')).toBe('unknown');
    expect(ask(label, 'permanent_resident')).toBe('unknown');
  });

  it('says nothing about other countries', () => {
    expect(ask('Are you a citizen of any country that is NOT on this list: Canada, France?', 'citizen', ['Yes', 'No', 'U.S. Citizen only'])).toBe('unknown');
  });
});
