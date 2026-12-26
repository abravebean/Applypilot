import { expect, it } from 'vitest';
import { answerField, type AnswerContext, type FormField } from '../src/apply/questions.ts';

const ctx = {
  config: {
    answers: {
      legal: { over_18: true, drivers_license: true, background_check_ok: true, relative_employed_by_company: false, previously_employed_by_company: false, previously_applied_to_company: false },
      compensation: { expected_hourly_usd: 22, answer_only_if_required: false }, availability: { notice_period_weeks: 2, start_date_answer: '2 weeks after offer acceptance' }, how_did_you_hear: { default: 'Company website' },
    },
    targets: { role_family: 'service' }, profile: { contact: { phone: '555-010-0199' } },
  },
  resumePath: 'r.pdf', source: 'greenhouse',
} as unknown as AnswerContext;
const write = (label: string) => {
  const a = answerField({ label, type: 'text', required: true } as FormField, ctx);
  return a.kind === 'text' ? a.value : null;
};

it('a box that asks for a detail never gets a Yes or a No', () => {
  for (const q of ["Driver's license number", "Driver's License #", "Driver's license state", "State of issue of driver's license", "Driver's license expiration date", 'Name of relative employed here', 'Dates previously employed at Globex', 'Reason for leaving if previously employed by us', 'Background check date']) expect([q, write(q)]).toEqual([q, null]);
  for (const q of ["Do you have a valid driver's license?", "Valid driver's license", 'Willing to submit to a background check?', 'Are you 18?']) expect([q, write(q)]).toEqual([q, 'Yes']);
});

it('the usual questions in the words of hourly job forms', () => {
  const same: Array<[string, string[]]> = [
    ['555-010-0199', ['Contact number', 'Best contact number', 'What is the best number to reach you?']],
    ['2 weeks after offer acceptance', ['What date can you start?', 'What is the earliest you can start?', 'When could you begin work?', 'If offered the job, on what date would you be able to begin?']],
    ['$22 per hour', ['Rate of pay desired', 'Pay rate expected', 'Hourly rate requested', 'Expected hourly pay', 'What hourly rate are you looking for?']],
    ['Company website', ['Where did you see this posting?']],
    ['No', ['Have you applied here before?']],
  ];
  for (const [answer, asks] of same) for (const q of asks) expect([q, write(q)]).toEqual([q, answer]);
  for (const q of ['Emergency contact number', 'Contact number of your supervisor', 'Best number to call your references', 'Start date of your last job', 'Starting wage', 'Final rate of pay', 'Have you applied for this job elsewhere?']) expect([q, write(q)]).toEqual([q, null]);
});

it('plain box names of paper forms', () => {
  const named = { ...ctx, jobTitle: 'Line Cook', config: { ...ctx.config, answers: { ...ctx.config.answers, compensation: { expected_annual_salary_usd: 70000, answer_only_if_required: false } }, profile: { contact: { legal_first_name: 'Pat', legal_last_name: 'Example' } } } } as unknown as AnswerContext;
  const box = (label: string) => {
    const a = answerField({ label, type: 'text', required: true } as FormField, named);
    return a.kind === 'text' ? a.value : null;
  };
  for (const q of ['Position desired', 'Position applying for', 'Job applying for', 'Position(s) applied for', 'Title of position applying for', 'Which position are you interested in?']) expect([q, box(q)]).toEqual([q, 'Line Cook']);
  for (const q of ['Applicant name', 'Print name']) expect([q, box(q)]).toEqual([q, 'Pat Example']);
  expect(box('Desired starting salary')).toBe('70000');
  // What a past job paid, or a box in the work history: never the pay they hope for.
  for (const q of ['Starting salary', 'Ending salary', 'Salary history', 'Final salary', 'Position', 'Previous position applied for', 'Applicant signature']) expect([q, box(q)]).toEqual([q, null]);
});

it('3.5 years on a list of whole numbers is the 3 full ones', () => {
  const years = { ...ctx, config: { ...ctx.config, answers: { ...ctx.config.answers, experience: { years_qa_text: '3.5 years', years_qa_for_ranges: 3.5 } } } } as unknown as AnswerContext;
  const pick = (options: string[]) => answerField({ label: 'How many years of relevant work experience do you have?', type: 'select', required: true, options } as FormField, years);
  expect(pick(['0', '1', '2', '3', '4', '5+'])).toMatchObject({ kind: 'option', value: '3' });
  expect(pick(['1', '3', '5']).kind).toBe('unknown');
});
