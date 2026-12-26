import { describe, expect, it } from 'vitest';
import { howToApply } from '../src/discovery/how-to-apply.ts';

// Made-up postings, worded like the public ones this was read against.
const posting = (...end: string[]) => ['We make payroll software.', 'Responsibilities', '- Write short test summaries and share them', ...end].join('\n');

describe('what a posting asks applicants to do besides its form', () => {
  it.each([
    'Email resumes to: jo@acme.example',
    'For immediate consideration, please send your resume to jo@acme.example or call us.',
    'TO APPLY: Email CV to jobs@acme.example with Job Code QA-12 in subject line.',
    'To apply, please submit a cover letter with your application.',
    'Please add your expected salary when applying and a link to your GitHub profile.',
    'Send your CV and a brief note on why this role to the talent team.',
    'In your application, tell us how you would like to fill this position.',
    'Mention the word "otter" in your cover letter.',
    'Applications without a cover letter will not be considered.',
  ])('shows it in its own words: %s', (line) => {
    expect(howToApply(posting('About us', line, 'We are an equal opportunity employer.'))).toBe(line);
  });

  it('reads a list, and an address on its own line, with the sentence before it', () => {
    expect(howToApply(posting('How to Apply', 'When applying, send us:', '- A PDF resume', '- A brief cover letter', 'Benefits', '- Lunch'))).toBe(
      'When applying, send us: A PDF resume; A brief cover letter',
    );
    expect(howToApply(posting('Please submit your resume and a brief summary of a project to', 'jo@acme.example'))).toBe(
      'Please submit your resume and a brief summary of a project to jo@acme.example',
    );
  });

  it.each([
    'If you need an accommodation to apply, please email your request and resume to hr@acme.example.',
    'If there is an error with your submission, please email careers@acme.example with your resume.',
    'Agencies: do not send resumes to jobs@acme.example.',
    'A cover letter is optional when you apply.',
    'We encourage candidates from all backgrounds to apply.',
    'Candidates who do not meet both requirements will not be considered.',
    'You will write brief summaries of each test run and apply what you learn.',
    'Apply now with your resume!',
    'Apply the framework and provide recommendations on portfolio focus.',
    'Applications without this will not be considered.',
    'Applications without relevant gaming experience will not be considered.',
    'Please send any questions about the application process to jo@acme.example.',
    'Received an email asking you to send your resume to jobs@acme-careers.example? It is a scam.',
  ])('says nothing for: %s', (line) => {
    expect(howToApply(posting(line))).toBeNull();
  });

  it('stays short, and quick on a pasted picture', () => {
    expect(howToApply(`Please send your resume and a short note about ${'one thing '.repeat(60)}to us.`.slice(0, 700))!.length).toBeLessThanOrEqual(261);
    const start = performance.now();
    expect(howToApply(`send resume ${'a.b-'.repeat(50_000)}`)).toBeNull();
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
