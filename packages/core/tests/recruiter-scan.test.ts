import { describe, expect, it } from 'vitest';
import { recruiterScan } from '../src/ranking/recruiter-scan.ts';

const JOB = `What you bring
- 3+ years of QA with test automation using Playwright and TypeScript
- Experience with AWS is a plus
- Strong communication skills`;

describe('recruiterScan', () => {
  it('matches phrases word for word and lists the rest as missing', () => {
    const r = recruiterScan('QA Engineer II - Payments', JOB, 'QA Engineer. Playwright, TypeScript, test automation. Strong communication skills.', '');
    expect(r.matched).toEqual(expect.arrayContaining(['playwright', 'typescript']));
    expect(r.missing.map((m) => m.term)).toContain('aws');
    expect(r.title).toEqual({ posting: 'qa engineer', found: true });
    expect(r.score).toBeGreaterThan(50);
  });

  it('gives no synonym credit', () => {
    const r = recruiterScan('', 'Required: test automation. Test automation frameworks.', 'Wrote UI automation scripts.', '');
    expect(r.matched).not.toContain('test automation');
  });
});
