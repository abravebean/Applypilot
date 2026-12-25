import { expect, it } from 'vitest';
import { answerField, parseRange, type AnswerContext } from '../../src/apply/questions.ts';

it.each([
  ['80-100k', [80000, 100000]],
  ['$80-100K', [80000, 100000]],
  ['$60 to $80K', [60000, 80000]],
  ['$97.5-105k', [97500, 105000]],
  ['80k-100k', [80000, 100000]],
  ['$80,000 - $100,000', [80000, 100000]],
  ['$100K+', [100000, Infinity]],
  ['2-3', [2, 3]],
] as const)('BUG-5: "%s" is read as one range', (option, range) => expect(parseRange(option)).toEqual(range));

const salary = (expected: number, options: string[]) =>
  answerField({ label: 'What is your expected annual salary?', type: 'select', required: true, options }, {
    config: { profile: { contact: {} }, answers: { compensation: { expected_annual_salary_usd: expected } } }, resumePath: '', source: 'greenhouse',
  } as unknown as AnswerContext);

it('BUG-5: picks the range that holds their salary, and none when none does', () => {
  const options = ['$60-80K', '$80-100K', '$100K+'];
  expect(salary(90000, options)).toMatchObject({ kind: 'option', value: '$80-100K' });
  expect(salary(70000, [...options].reverse())).toMatchObject({ kind: 'option', value: '$60-80K' });
  expect(salary(45000, options)).toMatchObject({ kind: 'unknown' });
});
