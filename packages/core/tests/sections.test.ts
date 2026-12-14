import { describe, expect, it } from 'vitest';
import { classifyLines } from '../src/ranking/sections.ts';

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
