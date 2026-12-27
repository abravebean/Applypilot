import { expect, it } from 'vitest';
import { answerField, type AnswerContext, type FormField } from '../src/apply/questions.ts';

const ask = (label: string, needsSponsorship: boolean) => {
  const work_authorization = { authorized_to_work_in_us: true, requires_sponsorship_now_or_future: needsSponsorship };
  const ctx = { config: { answers: { work_authorization }, targets: { role_family: 'service' }, profile: {} }, resumePath: 'r.pdf', source: 'greenhouse' } as unknown as AnswerContext;
  const a = answerField({ label, type: 'select', required: true, options: ['Yes', 'No'] } as FormField, ctx);
  return a.kind === 'unknown' ? null : (a as { value: string }).value;
};

it('"may you work here?" beside "we do not sponsor" is a Yes for someone who needs no sponsorship, and theirs to answer otherwise', () => {
  for (const q of [
    'Do you have unrestricted authorization to work in the United States? Acme does not provide visa sponsorship, nor do we support transferring visas.',
    'We do not offer visa sponsorship. Do you have permanent work authorization?',
    'Do you have permanent authorization to work in the US that will not require sponsorship?',
  ])
    expect([q, ask(q, false), ask(q, true)]).toEqual([q, 'Yes', null]);
});

it('still answers whether sponsorship is needed', () => {
  for (const q of ['Will you require visa sponsorship for work authorization?', 'Does your work authorization require visa sponsorship?', 'Is visa sponsorship required for you to be authorized to work?'])
    expect([q, ask(q, false), ask(q, true)]).toEqual([q, 'No', 'Yes']);
});

it('leaves a temporary permit to the person', () => {
  expect(ask('Is your work authorization temporary? We offer no visa sponsorship.', false)).toBe(null);
});
