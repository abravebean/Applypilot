import { describe, expect, it } from 'vitest';
import { isNote, isSkillList } from '../src/fit.ts';

describe('what the fit report offers to add', () => {
  it('leaves out notes about the match and lists of skills shown one by one already', () => {
    for (const g of ['The posting names only a few skills, so skill fit is a rough guess', 'A different line of work from the roles on your resume', 'In NV; you want to work near Tulsa, OK', 'Location not listed; you want to work near Reno, NV', 'Outside the US', 'Remote, but only for people living in Texas']) expect(isNote(g), g).toBe(true);
    expect(isSkillList('Asks for skills your resume doesn’t name: epic')).toBe(true);
    for (const g of ['Asks for a license or certification your resume doesn’t name: cpr', 'Senior-level role; your resume shows about 1 years']) expect(isNote(g) || isSkillList(g), g).toBe(false);
  });
});
