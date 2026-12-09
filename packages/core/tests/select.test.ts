import { describe, expect, it } from 'vitest';
import { coreRoleFor, isCoreRole } from '../src/tailoring/select.ts';

describe('coreRoleFor: which roles get full bullets', () => {
  it('QA profiles keep the built-in QA rule, unchanged', () => {
    expect(coreRoleFor({ role_family: 'qa', search_terms: ['QA Analyst'] }, ['QA Analyst'])).toBe(isCoreRole);
  });

  it('any other field: roles sharing a real word with the target titles', () => {
    const f = coreRoleFor({ role_family: 'custom', search_terms: ['Registered Nurse', 'RN'] }, ['Registered Nurse, Telemetry', 'Barista']);
    expect(f('Registered Nurse, Telemetry')).toBe(true);
    expect(f('Charge Nurse')).toBe(true);
    expect(f('Barista')).toBe(false);
    // "Senior" alone is not a kind of work.
    expect(coreRoleFor({ role_family: 'custom', search_terms: ['Senior Accountant'] }, ['Accountant'])('Senior Barista')).toBe(false);
  });

  it('"Assistant" names the job in many fields, so a Dental Assistant counts for a Medical Assistant search', () => {
    expect(coreRoleFor({ role_family: 'custom', search_terms: ['Medical Assistant'] }, ['Dental Assistant'])('Dental Assistant')).toBe(true);
  });

  it('a career changer whose roles match none of the targets keeps full bullets everywhere', () => {
    const f = coreRoleFor({ role_family: 'custom', search_terms: ['Data Analyst'] }, ['Teacher', 'Tutor']);
    expect(f('Teacher')).toBe(true);
    expect(f('Tutor')).toBe(true);
  });
});
