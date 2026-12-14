import { describe, expect, it } from 'vitest';
import type { MasterResume } from '@applypilot/core/config/schema.ts';
import { applyAdds, exampleLines, placesFor, suggestLine } from '../src/resume-adds.ts';

const master = {
  contact: { name: 'Jordan Rivera', location: 'Austin, TX', phone: '', email: '' },
  summaries: [{ id: 's1', approved: true, text: 'QA engineer.' }],
  skills: [{ category: 'Tools', items: ['Playwright'] }],
  experience: [{ id: 'e1', title: 'QA Engineer', company: 'Acme', location: null, start: '2022-01', end: 'present', bullets: [{ id: 'b1', text: 'Built tests.' }] }],
  projects: [{ id: 'p1', name: 'Robot lab', bullets: [] }],
  certifications: [],
  education: [],
} as MasterResume;

describe('resume adds', () => {
  it('offers example lines with the keyword and the chosen role or project, none for the skills list', () => {
    expect(exampleLines(master, 'Docker', 'skills')).toEqual([]);
    const role = exampleLines(master, 'Docker', 'exp:e1');
    expect(role.length).toBe(3);
    expect(role.every((l) => l.includes('Docker'))).toBe(true);
    expect(role.join(' ')).toContain('QA Engineer');
    expect(exampleLines(master, 'Docker', 'proj:p1')[0]).toBe('Architected Robot lab with Docker.');
  });
  it('lists every place the person can pick', () => {
    expect(placesFor(master).map((p) => p.value)).toEqual(['skills', 'summary', 'exp:e1', 'proj:p1']);
  });
  it('puts each keyword where the person said, in their words', () => {
    const m = applyAdds(master, [
      { kw: 'AWS', where: 'skills' },
      { kw: 'playwright', where: 'skills' },
      { kw: 'Docker', where: 'summary', line: 'Experienced with Docker.' },
      { kw: 'Kubernetes', where: 'exp:e1', line: 'Used Kubernetes to run test clusters.' },
      { kw: 'Go', where: 'proj:p1', line: 'Wrote the robot driver in Go.' },
      { kw: 'Rust', where: 'exp:gone', line: 'Used Rust.' },
    ]);
    expect(m.skills[0]!.items).toEqual(['Playwright', 'AWS']);
    expect(m.summaries[0]!.text).toBe('QA engineer. Experienced with Docker.');
    expect(m.experience[0]!.bullets.map((b) => b.text)).toEqual(['Built tests.', 'Used Kubernetes to run test clusters.']);
    expect(m.projects[0]!.bullets.map((b) => b.text)).toEqual(['Wrote the robot driver in Go.']);
    expect(master.skills[0]!.items).toEqual(['Playwright']);
  });
  it('suggests a line to finish, never for skills', () => {
    expect(suggestLine('AWS', 'skills')).toBe('');
    expect(suggestLine('AWS', 'exp:e1')).toBe('Used AWS to ');
  });
});
