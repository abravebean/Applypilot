import { expect, it } from 'vitest';
import { formUrl } from '../src/apply/form-url.ts';

it('opens the application form, not the posting, where they are separate pages', () => {
  expect(formUrl('https://jobs.lever.co/pointclickcare/1a2b-3c')).toBe('https://jobs.lever.co/pointclickcare/1a2b-3c/apply');
  expect(formUrl('https://jobs.lever.co/pointclickcare/1a2b-3c/apply')).toBe('https://jobs.lever.co/pointclickcare/1a2b-3c/apply');
  expect(formUrl('https://jobs.ashbyhq.com/ramp/9f8e')).toBe('https://jobs.ashbyhq.com/ramp/9f8e/application');
  expect(formUrl('https://job-boards.greenhouse.io/xebiausa/jobs/6133167004')).toBe('https://job-boards.greenhouse.io/xebiausa/jobs/6133167004');
  expect(formUrl('https://acme.breezy.hr/p/a71c-line-cook')).toBe('https://acme.breezy.hr/p/a71c-line-cook/apply');
  expect(formUrl('not a url')).toBe('not a url');
});
