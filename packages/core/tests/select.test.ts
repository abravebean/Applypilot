import { describe, expect, it } from 'vitest';
import type { MasterResume } from '../src/config/schema.ts';
import { resumeSkillDefs } from '../src/ranking/skills.ts';
import { coreRoleFor, isCoreRole, selectResume, trimOneBullet } from '../src/tailoring/select.ts';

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

describe('selectResume: which bullets a tailored resume keeps', () => {
  const role = (id: string, title: string, bullets: string[]): MasterResume['experience'][number] => ({
    id,
    title,
    company: 'Hope Hospital',
    location: null,
    start: '2019-01',
    end: 'present',
    bullets: bullets.map((text, i) => ({ id: `${id}-b${i + 1}`, text })),
  });
  const master = (experience: MasterResume['experience']): MasterResume => ({
    contact: { name: 'Maria Lopez', location: 'Dallas, TX', phone: '214-555-0100', email: 'maria@example.com' },
    summaries: [{ id: 's1', approved: true, text: 'Registered nurse with six years in intensive care.' }],
    skills: [{ category: 'Clinical', items: ['BLS', 'ACLS', 'Epic'] }],
    experience,
    projects: [],
    certifications: [],
    education: [{ line: 'Associate Degree in Nursing, Dallas College' }],
  });
  const job = { title: 'ICU Registered Nurse', descriptionText: 'Requirements:\n- BLS and ACLS\n- Epic charting\n- ICU experience' };
  const icu = (n: number) => `Cared for ${n} ICU patients a shift`;
  const opts = { maxBulletsPerRole: 3, coreRole: () => true };

  it('keeps the one bullet that shows a required skill ahead of more lines about a skill already shown', () => {
    const m = master([role('r1', 'Registered Nurse, ICU', [icu(4), icu(5), icu(6), icu(7), 'Charted in Epic for every patient'])]);
    const { resume } = selectResume(m, job, opts);
    expect(resume.experience[0]!.bullets.map((b) => b.text)).toEqual([icu(4), 'Charted in Epic for every patient', icu(5)]);
  });

  it('every kept bullet is a line of the resume, word for word, and none is repeated', () => {
    const lines = [icu(4), icu(5), 'Charted in Epic for every patient', 'Trained 5 new nurses on BLS'];
    const { resume } = selectResume(master([role('r1', 'Registered Nurse, ICU', lines)]), job, { ...opts, maxBulletsPerRole: 10 });
    const kept = resume.experience[0]!.bullets.map((b) => b.text);
    expect([...kept].sort()).toEqual([...lines].sort());
  });

  it('a skill shown in a newer role counts for less in an older one', () => {
    const m = master([role('r1', 'Registered Nurse, ICU', [icu(4)]), role('r2', 'Staff Nurse', [icu(2), 'Charted in Epic on a 30-bed unit'])]);
    const { resume } = selectResume(m, job, { ...opts, maxBulletsPerRole: 1 });
    expect(resume.experience[1]!.bullets.map((b) => b.text)).toEqual(['Charted in Epic on a 30-bed unit']);
  });

  it('when the page is too long, a line about a skill already shown goes before the only line about another', () => {
    const m = master([role('r1', 'Registered Nurse, ICU', [icu(4), icu(5), icu(6), 'Charted in Epic for every patient'])]);
    const picked = selectResume(m, job, { ...opts, maxBulletsPerRole: 4 });
    const trimmed = trimOneBullet(picked.resume, picked.relevance, 1, () => true)!;
    expect(trimmed.experience[0]!.bullets.map((b) => b.text)).toEqual([icu(4), 'Charted in Epic for every patient', icu(5)]);
  });

  it('with nothing asked, resume order is kept', () => {
    const lines = ['Greeted visitors', 'Answered phones', 'Sorted mail'];
    const { resume } = selectResume(master([role('r1', 'Receptionist', lines)]), { title: 'Team Member', descriptionText: '' }, { ...opts, extraSkills: resumeSkillDefs([]) });
    expect(resume.experience[0]!.bullets.map((b) => b.text)).toEqual(lines);
  });
});
