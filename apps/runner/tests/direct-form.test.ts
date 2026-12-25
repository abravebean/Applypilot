import { expect, it } from 'vitest';
import { directFormUrl } from '../src/engine.ts';

it('goes straight to the form, and keeps what a page needs to be found', () => {
  const job = 'https://jobs.ashbyhq.com/acme/1daab553-be06-4529-9a6f-85477e8363d4';
  expect(directFormUrl(job)).toBe(`${job}/application`);
  expect(directFormUrl(`${job}?embed=js`)).toBe(`${job}/application?embed=js`);
  expect(directFormUrl(`${job}?utm_source=x`)).toBe(`${job}/application`);
  expect(directFormUrl('https://boards.greenhouse.io/acme/jobs/4412')).toBe('https://job-boards.greenhouse.io/embed/job_app?for=acme&token=4412');
  expect(directFormUrl('https://job-boards.greenhouse.io/embed/job_app?for=acme&token=4412')).toBe('https://job-boards.greenhouse.io/embed/job_app?for=acme&token=4412');
});
