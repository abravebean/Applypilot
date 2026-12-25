import { describe, expect, it } from 'vitest';
import { askedIn } from '../src/tailoring/asked-for.ts';

describe('how firmly a posting asks', () => {
  it.each([
    ['Requirements\n- Strong SQL and Jira', 'sql', 'firm'],
    ['Requirements\n- Selenium, Cypress or Playwright', 'playwright', 'listed'],
    ['Requirements\n- Tools such as Jira', 'jira', 'listed'],
    ['Requirements\n- SQL is a plus', 'sql', 'listed'],
    ['Responsibilities\n- This is not manual testing', 'manual testing', 'no'],
    ['Responsibilities\n- Not only manual testing. You write code', 'manual testing', 'firm'],
    ['Requirements\n- SQL is not required', 'sql', 'no'],
  ])('%j: %s is %s', (text, term, asked) => expect(askedIn('Analyst', text)({ term })).toBe(asked));
  it('what the title names is asked for', () => expect(askedIn('SQL Developer', 'SQL or Python')({ term: 'sql' })).toBe('firm'));
});
