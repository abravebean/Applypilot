import { expect, it } from 'vitest';
import { answerField, type AnswerContext, type FormField } from '../src/apply/questions.ts';

const context = (o: { state?: string; authorized?: boolean } = {}) => ({
  config: {
    answers: { work_authorization: { authorized_to_work_in_us: o.authorized ?? true, requires_sponsorship_now_or_future: false }, legal: { previously_employed_by_company: false } },
    targets: { role_family: 'service' }, master: { experience: [{ title: 'Cook', company: 'Corner Grill', start: '2020', end: 'present', bullets: [] }] },
    profile: { contact: {}, current_location: { city: 'Austin', state: o.state ?? 'TX', country: 'US' } },
  },
  resumePath: 'r.pdf', source: 'greenhouse',
}) as unknown as AnswerContext;
const ask = (label: string, ctx = context(), type = 'select') => {
  const a = answerField({ label, type, required: true, ...(type === 'select' ? { options: ['Yes', 'No'] } : {}) } as FormField, ctx);
  return 'value' in a ? a.value : null;
};

it('proof of eligibility to work follows their own answer, for the US only', () => {
  for (const q of ['Can you furnish proof of your eligibility to work in the United States?', 'If hired, can you provide proof of eligibility to work in the U.S.?']) {
    expect([q, ask(q)]).toEqual([q, 'Yes']);
    expect([q, ask(q, context({ authorized: false }))]).toEqual([q, 'No']);
  }
  for (const q of ['Can you provide proof of your right to work in the UK?', 'Can you provide proof of vaccination?']) expect([q, ask(q)]).toEqual([q, null]);
});

it('the continental US leaves out Alaska and Hawaii', () => {
  const q = 'Do you currently reside within the continental United States?';
  expect(ask(q)).toBe('Yes');
  expect(ask(q, context({ state: 'HI' }))).toBeNull();
});

it('knows "or any of its affiliates", but not a kind of place', () => {
  expect(ask('Have you worked for Globex or any of its affiliates in the past?')).toBe('No');
  for (const q of ['Have you worked at a restaurant or a bar before?', 'Have you worked with customers in the past?']) expect([q, ask(q)]).toEqual([q, null]);
});

it('a non-compete question never gets the name of their employer', () => {
  const q = 'Have you signed a non-compete with your current employer?';
  expect([ask(q), ask(q, context(), 'text')]).toEqual([null, null]);
  expect(ask('Current employer', context(), 'text')).toBe('Corner Grill');
});
