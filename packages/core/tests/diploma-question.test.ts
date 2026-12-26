import { expect, it } from 'vitest';
import { answerField, type AnswerContext, type FormField } from '../src/apply/questions.ts';

const ask = (label: string, degree?: string) => {
  const ctx = { config: { answers: { education: degree ? { degree } : {} }, targets: { role_family: 'service' }, profile: {} }, resumePath: 'r.pdf', source: 'greenhouse' } as unknown as AnswerContext;
  const a = answerField({ label, type: 'select', required: true, options: ['Yes', 'No'] } as FormField, ctx);
  return a.kind === 'unknown' ? null : (a as { value: string }).value;
};

it('"a high school diploma or equivalent" is a Yes for a diploma, a GED or any degree after them', () => {
  for (const q of ['Do you have a high school diploma or equivalent?', 'Do you have a high school diploma or equivalent (GED)?', 'Do you possess a high school diploma, GED, or equivalent?', 'Did you graduate from high school or obtain a GED?', 'Do you have a High School Diploma/GED?']) {
    expect([q, ask(q, 'High School'), ask(q, 'GED'), ask(q, "Bachelor's"), ask(q)]).toEqual([q, 'Yes', 'Yes', 'Yes', null]);
  }
});

it('a diploma alone is not claimed for a GED, nor a GED for a diploma', () => {
  expect([ask('Do you have a high school diploma?', 'High School'), ask('Do you have a high school diploma?', 'GED'), ask('Do you have a GED?', 'High School')]).toEqual(['Yes', null, null]);
});

it('"a bachelor’s or higher" counts a master’s; nothing is ever a No', () => {
  expect([ask("Do you have a Bachelor's degree or higher?", "Master's"), ask("Do you have a Bachelor's degree or higher?", "Associate's"), ask("Do you have a Bachelor's degree?", 'High School')]).toEqual(['Yes', null, null]);
});

it('a question that asks for more, or the other way round, goes to the person', () => {
  for (const q of ['Do you have a high school diploma and 2 years of experience?', 'Do you have a high school diploma or are you currently enrolled?', 'Do you not have a high school diploma?', 'Do you have a high school diploma in welding?', "Do you have a Bachelor's degree or higher in nursing?"]) expect([q, ask(q, "Bachelor's")]).toEqual([q, null]);
});
