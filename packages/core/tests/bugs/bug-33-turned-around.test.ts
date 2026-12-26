import { describe, expect, it } from 'vitest';
import { answerField, type AnswerContext, type FormField } from '../../src/apply/questions.ts';

const context = {
  config: {
    profile: { contact: { legal_first_name: 'Ana', legal_last_name: 'Example', email: 'ana@example.com', phone: '(555) 010-0100' }, current_location: { city: 'Austin', state: 'TX', country: 'US' } },
    answers: {
      work_authorization: { authorized_to_work_in_us: true, requires_sponsorship_now_or_future: false, us_status: 'citizen' },
      compensation: { expected_annual_salary_usd: 90_000 },
      availability: { start_date_answer: 'Two weeks' },
      relocation: { willing_to_relocate: true },
      travel: { willing: true },
      work_arrangement: { preferred: 'remote', accepts: ['remote', 'hybrid', 'onsite'] },
      legal: { over_18: true, background_check_ok: true, drug_screen_ok: true, bound_by_non_compete_or_non_solicit: false, relative_employed_by_company: false, drivers_license: true, active_security_clearance: false },
      standing: { essential_duties_ok: true, reliable_transportation: true },
      consent: { data_processing: true, text_messages: true },
    },
    targets: { role_family: 'qa', locations: { metro: { cities: ['Austin'] } } },
  },
  resumePath: 'r.pdf',
  source: 'greenhouse',
} as unknown as AnswerContext;
const said = (label: string, field: Partial<FormField>) => {
  const a = answerField({ label, type: 'text', required: true, ...field }, context);
  return 'value' in a ? a.value : a.kind;
};
const radio: Partial<FormField> = { type: 'radio', options: ['Yes', 'No'] };

describe('BUG-33: a question turned around gets the answer to the plain one', () => {
  it.each([
    'Are you ineligible to work in the United States?',
    'Are you unauthorized to work in the US?',
    'Are you unable to show that you are eligible to work in the U.S.?',
    'Have you been denied the right to work in the United States?',
    'Do you lack authorization to work in the United States?',
    'Do you no longer have authorization to work in the US?',
    'Is your work authorization in the United States limited?',
    'Would you accept the job without visa sponsorship?',
    'Are you okay with no visa sponsorship?',
    'If we cannot offer visa sponsorship, would you still be interested?',
    'Do you require the company to sponsor a visa, or are you a US citizen?',
    'Are you unwilling to relocate?',
    'Is relocation a problem for you?',
    'Do you decline to consent to a background check?',
    'Do you oppose drug screening?',
    "Do you lack a valid driver's license?",
    'Would you decline a hybrid schedule?',
    'Do you prefer not to receive text messages?',
    'Do you withdraw your consent to data processing?',
    'Do you have a relative who works for a competitor?',
    'Do you have no non-compete agreement?',
  ])('is left for the person: %s', (label) => {
    expect(said(label, radio)).toBe('unknown');
    expect(said(label, { type: 'checkbox' })).toBe('unknown');
    expect(said(label, {})).toBe('unknown');
  });

  it.each(['I do not wish to receive text messages', 'Opt out of SMS updates'])('is not ticked: %s', (label) => expect(said(label, { type: 'checkbox' })).toBe('unknown'));

  it.each([
    'Name a book you like', 'Name one tool you use for test automation', 'Please name three of your strengths', 'What does your name mean?', 'Is your name spelled correctly?', 'Do you check your email daily?', 'What email client do you prefer?',
    'Can we email you?', 'Is this your mobile phone number?', 'What salary did you make last year?', 'What is the lowest salary you would take?', 'Is your salary negotiable?',
  ])('gets none of their details: %s', (label) => expect(said(label, {})).toBe('unknown'));

  it.each([
    ['Are you legally eligible to work in the United States?', 'Yes'],
    ['Will you now or in the future require sponsorship? Note that we are unable to sponsor visas.', 'No'],
    ['Are you able to work in the U.S. without sponsorship?', 'Yes'],
    ['Are you willing to relocate? We are unable to pay for the move.', 'Yes'],
    ['Are you prohibited by a non-compete agreement from working for us?', 'No'],
  ])('still answers the plain question: %s', (label, want) => expect(said(label, radio)).toBe(want));
  it.each([
    ['Name', 'Ana Example'],
    ['Please print your name', 'Ana Example'],
    ['Can you provide your email address?', 'ana@example.com'],
    ['Do you have a phone number? If so, please provide it', '(555) 010-0100'],
    ['What are your salary expectations?', '90000'],
  ])('still fills in: %s', (label, want) => expect(said(label, {})).toBe(want));
});
