import { expect, it } from 'vitest';
import { answerField, type AnswerContext } from '../../src/apply/questions.ts';

const ctx = { config: { profile: { contact: { phone: '555-010-0199' } }, answers: {} }, resumePath: '', source: 'greenhouse' } as unknown as AnswerContext;
const answer = (label: string) => answerField({ label, type: 'text', required: true }, ctx);

it.each([
  'What does excellent service mean to you?',
  'What makes customer service excellent?',
  'Which mobile platforms have you worked on?',
  'Excellence award received',
  'Phone interview availability',
  'Cellular biology coursework',
  'How many phone calls did you take a day?',
  'Describe a mobile app you built',
  'What cell phone brands have you sold?',
  'Phone type',
])('BUG-4: "%s" is not answered with the phone number', (label) => expect(answer(label)).toMatchObject({ kind: 'unknown' }));

it.each([
  'Phone', 'Phone *', 'Phone number', 'Phone Number (required)', 'Mobile', 'Mobile phone', 'Mobile number', 'Cell', 'Cell #', 'Cell phone', 'Cellphone', 'Cellular phone', 'Telephone', 'Telephone No.', 'Your phone',
  'Home phone', 'Primary phone number', 'Primary phone', 'Best phone number to reach you', 'What is your phone number?', 'What is the best phone number to reach you at?', 'Please enter your phone number', 'Phone (with area code)',
  'Phone: include area code', 'Contact phone', 'Daytime phone', 'Mobile/Cell Phone', 'Phone/Mobile', 'Home or cell phone', 'Contact number (mobile)', 'Candidate phone', 'Phone Number (xxx-xxx-xxxx)', 'phone_number', 'phoneNumber', 'Preferred contact phone',
  'What number can we reach you at by phone?',
])('BUG-4: "%s" still is', (label) => expect(answer(label)).toMatchObject({ kind: 'text', value: '555-010-0199' }));
