import { expect, it } from 'vitest';
import { sameApplication, sameForm } from '../../src/filler/steps.ts';

it.each([
  ['https://acme.bamboohr.com/careers/45', 'https://acme.bamboohr.com/careers/46'],
  ['https://apply.workable.com/acme/j/A1B2C3D4E5/apply/', 'https://apply.workable.com/acme/j/F6A7B8C9D0/apply/'],
  ['https://jobs.example.com/jobs/7/apply', 'https://jobs.example.com/jobs/8/apply'],
])('BUG-20: %s and %s are two applications', (a, b) => {
  expect(sameApplication(a, b)).toBe(false);
  expect(sameForm(a, b)).toBe(false);
});
it.each([
  ['https://acme.bamboohr.com/careers/45', 'https://acme.bamboohr.com/careers/45/apply'],
  ['https://jobs.example.com/apply/step/1', 'https://jobs.example.com/apply/step/2'],
  ['https://jobs.example.com/jobs/7/apply/1', 'https://jobs.example.com/jobs/7/apply/2'],
  ['https://acme.wd5.myworkdayjobs.com/en-US/careers/job/Houston-TX/Nurse_R12345/apply', 'https://acme.wd5.myworkdayjobs.com/en-US/careers/job/Houston-TX/Nurse_R12345/apply/applyManually'],
])('BUG-20: %s and %s are still one', (a, b) => expect(sameApplication(a, b)).toBe(true));
