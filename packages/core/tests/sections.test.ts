import { describe, expect, it } from 'vitest';
import { classifyLines, isBoilerplateLine, isCompanyBlurb } from '../src/ranking/sections.ts';

// A whole job page pasted in: the ad, then the pay, legal footer and the apply form.
const PASTED_PAGE = `Mechanical Engineer Intern (Spring 2027)
Role
Design, build, and test satellite hardware.
Requirements
Currently pursuing a B.S. in mechanical, aerospace, or equivalent technical degree
Demonstrated ability to personally design, build, and test hardware from scratch
Don't meet them all? Not a problem, please apply even if you do not meet all these criteria
Bonus
Experience with CAD
Experience with control system modeling and design
The base pay for this position is $29.00 per hour.
Base Hourly Pay
$29 - $29 USD
Astranis SMS Terms of Service
Opt-Out: You can cancel this service at any time by replying STOP.
Create a Job Alert
Apply for this job
First Name*
Email*`;

describe('classifyLines', () => {
  const lines = classifyLines(PASTED_PAGE);
  const of = (c: string) => lines.filter((l) => l.context === c).map((l) => l.text);

  it('keeps only the real requirements as required', () => {
    expect(of('required')).toEqual([
      'Currently pursuing a B.S. in mechanical, aerospace, or equivalent technical degree',
      'Demonstrated ability to personally design, build, and test hardware from scratch',
    ]);
  });

  it('does not mistake a short "Experience with X" bullet for a section header', () => {
    expect(of('preferred')).toEqual(
      expect.arrayContaining(['Experience with CAD', 'Experience with control system modeling and design']),
    );
  });

  it('stops at the apply form and drops pay and SMS terms', () => {
    const all = lines.map((l) => l.text).join('\n');
    expect(all).not.toMatch(/First Name|Email\*/);
    expect(of('required').concat(of('preferred')).join('\n')).not.toMatch(/STOP|\$29/);
  });

  it('still treats a bare "Experience" or "Skills and Experience" line as a header', () => {
    const out = classifyLines('Nice to have\nGo\nSkills and Experience\n5 years of Go');
    expect(out.find((l) => l.text === '5 years of Go')?.context).toBe('required');
  });
});

describe('isBoilerplateLine', () => {
  it.each([
    'We offer medical, dental and vision insurance and a 401(k) match.',
    'Perks: unlimited PTO, a home office stipend and mental health days',
    'Acme is an equal opportunity employer.',
    'We provide reasonable accommodations to applicants with disabilities.',
    'Employment is subject to a background check and drug screen.',
    'We do not accept unsolicited resumes from staffing agencies.',
    'See our candidate privacy notice for how we handle your data.',
    'Follow us on LinkedIn and Instagram.',
  ])('a benefit or a notice: %s', (line) => expect(isBoilerplateLine(line)).toBe(true));

  it.each([
    'Valid driver\'s license and a clean driving record',
    '3+ years of customer service experience',
    'Administer the 401(k) plan and process parental leave requests', // running benefits is the job here
    'Experience in mental health counseling',
    'Applicants must hold an active RN license',
  ])('an ask: %s', (line) => expect(isBoilerplateLine(line)).toBe(false));
});

describe('isCompanyBlurb', () => {
  it.each([
    ['Acme Robotics is a leading maker of warehouse robots.', 'Acme Robotics'],
    ['At Acme, we believe in customer success.', 'Acme Robotics, Inc.'],
    ['Acme Industries is a defense technology company.', 'Acme'],
    ['Our mission is to bring machine learning to every clinic.', ''],
    ['We’re a fast-growing SaaS company.', ''],
  ])('about the employer: %s', (line, company) => expect(isCompanyBlurb(line, company)).toBe(true));

  it.each([
    ['Acme Robotics is seeking a Field Technician with PLC experience.', 'Acme Robotics'],
    ['- Acme is a customer, so experience with their robots helps', 'Acme Robotics'],
    ['Experience with warehouse robots is required.', 'Acme Robotics'],
    ['Advanced Excel skills', 'Advanced Micro Devices'],
    ['Data is cleaned in SQL before each release.', 'IO'],
  ])('about the job: %s', (line, company) => expect(isCompanyBlurb(line, company)).toBe(false));
});

