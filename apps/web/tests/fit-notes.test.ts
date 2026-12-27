import { describe, expect, it } from 'vitest';
import { isNote, isSkillList } from '../src/fit.ts';

describe('what the fit report offers to add', () => {
  it('leaves out notes about the match and lists of skills shown one by one already', () => {
    for (const g of ['Few skills named, so this is a rough guess', 'Different from your past work', 'In NV, not near Tulsa, OK', 'Location not listed, not near Reno, NV', 'Outside the US', 'Remote, but only in Texas', 'Only the job title was checked', 'In TX, not a state you picked']) expect(isNote(g), g).toBe(true);
    expect(isSkillList('Not on your resume: epic')).toBe(true);
    for (const g of ['License or certification not on your resume: cpr', 'Senior role, you have about 1 years']) expect(isNote(g) || isSkillList(g), g).toBe(false);
  });
});
