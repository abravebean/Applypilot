import { describe, expect, it } from 'vitest';
import type { MasterResume } from '../src/config/schema.ts';
import { exampleLines, keywordKind } from '../src/tailoring/resume-adds.ts';

const m = {
  experience: [{ id: 'e1', title: 'QA Analyst', company: 'Zoot', bullets: [] }],
  projects: [{ id: 'p1', name: 'ApplyPilot', bullets: [] }],
} as unknown as MasterResume;

const STRONG = /^(Architect|Automat|Overhaul|Scal|Debug|Uncover|Eliminat|Quantif|Synthesiz|Drove|Drive|Secur|Negotiat|Build|Deliver)/;

describe('example lines for an added keyword', () => {
  it('lead with a strong action verb that fits the keyword', () => {
    expect(keywordKind('Selenium')).toBe('test');
    expect(keywordKind('BigQuery')).toBe('data');
    expect(keywordKind('stakeholders')).toBe('people');
    expect(keywordKind('Kafka')).toBe('build');
    for (const kw of ['Kafka', 'Selenium', 'BigQuery', 'stakeholders'])
      for (const where of ['exp:e1', 'proj:p1', 'summary'] as const) {
        const lines = exampleLines(m, kw, where);
        expect(lines).toHaveLength(3);
        for (const l of lines) {
          expect(l).toMatch(STRONG);
          expect(l).toContain(kw);
          expect(l).not.toMatch(/\d/); // no made-up numbers
          expect(l).not.toMatch(/^(Used|Worked|Applied|Experienced)\b/);
        }
      }
    expect(exampleLines(m, 'Selenium', 'exp:e1')[0]).toBe('Automated Selenium checks as QA Analyst.');
    expect(exampleLines(m, 'Kafka', 'skills')).toEqual([]);
  });
});
