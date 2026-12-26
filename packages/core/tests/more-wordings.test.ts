import { expect, it } from 'vitest';
import { answerField, type AnswerContext, type FormField } from '../src/apply/questions.ts';

// Wordings from real public forms that Fill left to the person though setup holds the answer.
const ctx = {
  config: {
    answers: {
      compensation: { expected_annual_salary_usd: 70000, answer_only_if_required: false }, work_authorization: { authorized_to_work_in_us: true, requires_sponsorship_now_or_future: false },
      legal: { relative_employed_by_company: false, previously_applied_to_company: false }, education: { degree: "Bachelor's" },
      availability: { notice_period_weeks: 2, start_date_answer: '2 weeks after offer acceptance' }, how_did_you_hear: { default: 'Company website' },
    },
    targets: { role_family: 'service' }, master: { experience: [{ title: 'Cook', company: 'Corner Grill', start: '2020', end: 'present', bullets: [] }] },
    profile: { contact: { linkedin_url: 'https://www.linkedin.com/in/pat-example' }, current_location: { city: 'Austin', state: 'TX', country: 'US', postal_code: '78701' } },
  },
  resumePath: 'r.pdf', source: 'greenhouse',
} as unknown as AnswerContext;
const ask = (label: string, options?: string[]) => {
  const a = answerField({ label, type: options ? 'select' : 'text', required: true, ...(options ? { options } : {}) } as FormField, ctx);
  return 'value' in a ? a.value : null;
};
const yn = ['Yes', 'No'];
const states = ['Alabama', 'Tennessee', 'Texas'];

it('the same questions in other words', () => {
  for (const q of ['Which State do you live in (if living within the United States of America)?', 'Please select your State', 'What US state is your permanent residence in?', 'What is your current legal state of residency?', 'Which state do you permanently reside in?', 'What state do you reside in? USA']) expect([q, ask(q, states)]).toEqual([q, 'Texas']);
  expect(ask('Please select your current state/province.', ['US-TN', 'US-TX', 'CA-ON'])).toBe('US-TX');
  expect(ask('Zip Code (Current Location)')).toBe('78701');
  for (const q of ['What date are you available to begin working?', 'When are you available to begin employment with Globex?']) expect([q, ask(q)]).toEqual([q, '2 weeks after offer acceptance']);
  for (const q of ['Please indicate how you heard about this position.', 'How did you initially hear about this job?']) expect([q, ask(q)]).toEqual([q, 'Company website']);
  for (const q of ['Are you related to any current Globex employees?', 'Are you related to a Globex employee?', 'Do you have any immediate family that work at Globex?', 'Have you applied for a job with us before?']) expect([q, ask(q, yn)]).toEqual([q, 'No']);
  expect(ask('Who is your current (or most recent) employer?')).toBe('Corner Grill');
  expect(ask('What is your current (or most recent) title?')).toBe('Cook');
  for (const q of ['Please indicate your highest completed level of education.', 'What is your most recently completed form of education?']) expect([q, ask(q, ['High School', "Bachelor's Degree", "Master's Degree"])]).toEqual([q, "Bachelor's Degree"]);
  expect(ask('Do you have a LinkedIn profile?', yn)).toBe('Yes');
  expect(ask('What are your current salary requirements?')).toBe('70000');
  const status = ['Candidate is authorized to work in the United States for any employer.', 'Candidate is authorized to work in the United States for present employer only.', 'Candidate requires sponsorship to work in the United States.'];
  expect(ask('Work Authorization', status)).toBe(status[0]);
  const both = ['Yes, and I will not require sponsorship for employment visa status.', 'Yes, but I will require sponsorship in the future.', 'No, and I will require sponsorship.'];
  expect(ask('Are you authorized to work lawfully in the United States?', both)).toBe(both[0]);
});

it('close to them, and still the person’s', () => {
  for (const q of ['Which US state do you plan to work from?', 'Zip code of preferred store', 'Which country are you a citizen of?', 'Are you related to a government employee?', 'Do you have any friends or family who work here?', 'When are you available to begin the assessment?', 'What is your current salary?']) expect([q, ask(q, [...yn, ...states])]).toEqual([q, null]);
});
