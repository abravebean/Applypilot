import { describe, expect, it } from 'vitest';
import type { MasterResume } from '../src/config/schema.ts';
import { exampleLines, keywordKind } from '../src/tailoring/resume-adds.ts';

const m = {
  experience: [{ id: 'e1', title: 'QA Analyst', company: 'Zoot', bullets: [] }],
  projects: [{ id: 'p1', name: 'ApplyPilot', bullets: [] }],
} as unknown as MasterResume;

const STRONG = /^(Architect|Automat|Overhaul|Scal|Engineer|Spearhead|Debug|Uncover|Eliminat|Resolv|Expedit|Quantif|Synthesiz|Transform|Model|Streamlin|Drove|Drive|Secur|Negotiat|Champion|Align|Mobiliz)/;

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
    const verb = (l: string) => l.split(' ')[0];
    for (const kw of ['Kafka', 'Selenium', 'BigQuery', 'stakeholders', 'Docker', 'Go'])
      expect(new Set(exampleLines(m, kw, 'exp:e1').map(verb)).size).toBe(3); // three different verbs
    const firsts = ['Kafka', 'Docker', 'Redis', 'GraphQL', 'Rust', 'Terraform'].map((k) => verb(exampleLines(m, k, 'proj:p1')[0]!));
    expect(new Set(firsts).size).toBeGreaterThan(2); // different keywords don't all start the same way
    expect(exampleLines(m, 'Kafka', 'skills')).toEqual([]);
    // A verb already opening a resume line (or an earlier added line) isn't suggested again.
    const before = exampleLines(m, 'Kafka', 'exp:e1').map(verb);
    const withUsed = { ...m, experience: [{ ...m.experience[0]!, bullets: [{ id: 'b', text: `${before[0]} the platform.` }] }] } as unknown as MasterResume;
    expect(exampleLines(withUsed, 'Kafka', 'exp:e1').map(verb)).not.toContain(before[0]);
  });
});
