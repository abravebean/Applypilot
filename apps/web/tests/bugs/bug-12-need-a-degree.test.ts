import { expect, it } from 'vitest';
import { readPlain } from '../../src/plain-search.ts';

it.each(['jobs that need a degree', 'jobs that require a degree', 'nurse jobs with a degree', 'marketing jobs requiring a college degree'])('BUG-12: "%s" does not ask for jobs without one', (q) => {
  expect(readPlain(q, [])?.noDegree).toBeUndefined();
});
it.each(['nurse jobs that need no degree', 'jobs without a degree', 'no degree jobs', "jobs that don't need a degree", 'jobs that don’t require a college degree', 'jobs that do not require a degree', 'office jobs a degree not required', 'sales jobs no degree needed'])(
  'BUG-12: "%s" does',
  (q) => expect(readPlain(q, [])?.noDegree).toBe(true),
);
