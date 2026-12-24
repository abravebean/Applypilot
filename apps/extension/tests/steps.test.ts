import { describe, expect, it } from 'vitest';
import { sameApplication } from '../src/filler/steps.ts';

describe('the same application', () => {
  const job = 'https://acme.wd1.myworkdayjobs.com/en-US/Careers/job/Denver-CO/Nurse_R14800-4/apply/applyManually';
  it.each([
    [job, job, true],
    [job, 'https://acme.wd1.myworkdayjobs.com/en-US/Careers/job/Denver-CO/Nurse_R14800-4/apply', true],
    [job, 'https://acme.wd1.myworkdayjobs.com/en-US/Careers/job/Denver-CO/Aide_R15911/apply/applyManually', false],
    [job, 'https://other.wd1.myworkdayjobs.com/en-US/Careers/job/Denver-CO/Nurse_R14800-4/apply', false],
    ['https://jobs.example.com/apply/12345?step=1', 'https://jobs.example.com/apply?step=2', true],
    ['not an address', job, false],
  ])('%s then %s: %s', (a, b, same) => expect(sameApplication(a, b)).toBe(same));
});
