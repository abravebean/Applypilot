import { describe, expect, it } from 'vitest';
import { answerField, type AnswerContext, type FormField } from '../../src/apply/questions.ts';

const contact = { legal_first_name: 'Ana', legal_last_name: 'Example', email: 'ana@example.com', phone: '(555) 010-0100' };
const contextFor = (needsSponsorship: boolean) =>
  ({
    config: {
      profile: { contact, current_location: { city: 'Austin', state: 'TX', country: 'US' } },
      answers: { work_authorization: { authorized_to_work_in_us: true, requires_sponsorship_now_or_future: needsSponsorship } },
      targets: { role_family: 'qa' },
    },
    resumePath: 'r.pdf',
    source: 'greenhouse',
  }) as unknown as AnswerContext;
const said = (label: string, field: Partial<FormField> = {}, needsSponsorship = false) => {
  const a = answerField({ label, type: field.options ? 'select' : 'text', required: true, ...field }, contextFor(needsSponsorship));
  return 'value' in a ? a.value : a.kind;
};
const yesNo = { options: ['Yes', 'No'] };

describe('BUG-28: a visa question that never says "sponsor"', () => {
  it.each([
    'Will you, now or in the future, require Oakline to file a petition or application on your behalf for an employment-based visa to begin or continue employment with our company? If you do not have permanent work authorization (for example, if you are on F-1, OPT, CPT or H-1 visas), your answer to this question should be “yes.”',
    'Will you now or in the future require Oakline to participate in any employment-based visa and/or a work authorization benefit in order to employ you (for example, H-1B or OPT)?',
  ])('follows the sponsorship answer: %s', (label) => {
    expect(said(label, yesNo)).toBe('No');
    expect(said(label, yesNo, true)).toBe('Yes');
  });
  it.each([
    'Do you require work authorization?',
    'Will you need any kind of work authorization to work here?',
    'In which state are you authorized to work?',
    'Are you a U.S. Person (U.S. Citizen, National, Lawful Permanent Resident), and can you provide documentation upon hire? Please note: candidates who require visa sponsorship are not U.S. Persons.',
  ])('is left for the person: %s', (label) => expect(said(label, yesNo)).toBe('unknown'));
  it.each([
    'Are you legally authorized to work in the United States?',
    'This role requires work authorization. Are you authorized to work in the United States?',
    'Are you legally authorized to work in the United States? (Proof of identity will be required upon employment.)',
    'Can you provide verification of both your identity and authorization to work in the United States, to the extent required by law?',
  ])('still says Yes to the plain question: %s', (label) => expect(said(label, yesNo)).toBe('Yes'));
});

describe('BUG-29: an email box that asks for somebody else’s, or for the phone number too', () => {
  it.each(['Oakline employee email address', "Employee's email", 'If someone referred you, enter their email', "Employee's phone number", 'Employee phone and email'])('%s is not the person’s own', (label) => expect(said(label)).toBe('unknown'));
  it.each(['What is the best phone number and email to reach you?', 'Email address & phone', 'Phone / email'])('%s gets both', (label) => expect(said(label)).toBe('(555) 010-0100, ana@example.com'));
  it.each(['Name, phone and email', 'Please list your address, phone number and email'])('%s is left for the person', (label) => expect(said(label)).toBe('unknown'));
  it('one of the two is still one of the two', () => {
    expect(said('Email')).toBe('ana@example.com');
    expect(said('Email or phone number')).toBe('ana@example.com');
    expect(said('Phone')).toBe('(555) 010-0100');
  });
});
