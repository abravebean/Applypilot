import { describe, expect, it } from 'vitest';
import type { MasterResume } from '../src/config/schema.ts';
import { resumeSkillDefs } from '../src/ranking/skills.ts';
import { forAnotherJob, coreRoleFor, isCoreRole, selectResume, trimOneBullet } from '../src/tailoring/select.ts';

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
    // A second "Cared for ..." line is left off: two bullets in one role never start with the same word.
    expect(resume.experience[0]!.bullets.map((b) => b.text)).toEqual([icu(4), 'Charted in Epic for every patient']);
  });

  it('never shows two bullets in one role that start with the same word, and prefers a fresh first word across roles', () => {
    const m = master([
      role('r1', 'Registered Nurse, ICU', [
        'Ran 20 Epic chart audits for BLS and ACLS compliance',
        'Ran 20 Epic chart checks for ICU handoffs',
        'Trained 6 new ICU nurses on Epic charting',
        'Monitored 4 ICU patients a shift',
      ]),
      role('r2', 'Charge Nurse', ['Ran ICU bed huddles with Epic each morning', 'Scheduled 30 nurses across ICU shifts']),
    ]);
    const { resume } = selectResume(m, job, { maxBulletsPerRole: 4, coreRole: () => true });
    const first = resume.experience.map((e) => e.bullets.map((b) => b.text.split(' ')[0]));
    for (const leads of first) expect(new Set(leads).size).toBe(leads.length);
    expect(resume.experience[0]!.bullets).toHaveLength(3);
    // The second role has a line with a fresh first word, so it goes first even though the "Ran" line names Epic.
    expect(first[1]![0]).toBe('Scheduled');
  });

  it('every kept bullet is a line of the resume, word for word, and none is repeated', () => {
    const lines = [icu(4), 'Monitored 5 ICU patients a shift', 'Charted in Epic for every patient', 'Trained 5 new nurses on BLS'];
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
    const monitored = 'Monitored 5 ICU patients a shift';
    const m = master([role('r1', 'Registered Nurse, ICU', [icu(4), monitored, 'Admitted 6 ICU patients a shift', 'Charted in Epic for every patient'])]);
    const picked = selectResume(m, job, { ...opts, maxBulletsPerRole: 4 });
    const trimmed = trimOneBullet(picked.resume, picked.relevance, 1, () => true)!;
    expect(trimmed.experience[0]!.bullets.map((b) => b.text)).toEqual([icu(4), 'Charted in Epic for every patient', monitored]);
  });

  it('with nothing asked, resume order is kept', () => {
    const lines = ['Greeted visitors', 'Answered phones', 'Sorted mail'];
    const { resume } = selectResume(master([role('r1', 'Receptionist', lines)]), { title: 'Team Member', descriptionText: '' }, { ...opts, extraSkills: resumeSkillDefs([]) });
    expect(resume.experience[0]!.bullets.map((b) => b.text)).toEqual(lines);
  });
});

describe('two jobs held now', () => {
  const role = (id: string, end: string, ...texts: string[]) => ({ id, title: id, company: id, location: null, start: '2024-01', end, bullets: texts.map((text, i) => ({ id: `${id}-${i}`, text })) });
  const master = {
    contact: { name: 'Max Hill', email: 'max@example.com', phone: '', location: '' },
    summaries: [{ id: 's', text: 'Student.', approved: true }], skills: [], projects: [], certifications: [], education: [],
    experience: [role('Barista', 'present', 'Made 150 drinks a shift'), role('Research Assistant', 'present', 'Cleaned survey data in Python', 'Built charts in Tableau'), role('Analyst', '2023-12', 'Wrote SQL and Python reports')],
  } as unknown as MasterResume;
  const order = (descriptionText: string) => selectResume(master, { title: 'Analyst Intern', descriptionText }, { maxBulletsPerRole: 4 }).resume.experience.map((e) => e.id);

  it('the one that shows what the posting asks for leads; past jobs stay below in their order', () => {
    expect(order('Requirements: Python and Tableau. SQL is a plus.')).toEqual(['Research Assistant', 'Barista', 'Analyst']);
  });

  it('a posting that asks for neither keeps the resume’s order', () => {
    expect(order('Greet guests and keep the lobby tidy.')).toEqual(['Barista', 'Research Assistant', 'Analyst']);
  });
});

describe('what the posting is really about decides the lines', () => {
  const person = (texts: string[][]): MasterResume => ({
    contact: { name: 'Dana Reyes', location: 'Denver, CO', phone: '303-555-0100', email: 'dana@example.com' },
    summaries: [{ id: 's', approved: true, text: 'Accountant.' }], skills: [], projects: [], certifications: [], education: [],
    experience: texts.map((t, r) => ({ id: `r${r}`, title: 'Accountant', company: `Firm ${r}`, location: null, start: `${2022 - r * 3}-01`, end: r ? `${2024 - r * 3}-12` : 'present', bullets: t.map((text, i) => ({ id: `b${i}`, text })) })),
  });
  const lines = (m: MasterResume, descriptionText: string, max = 2) =>
    selectResume(m, { title: 'Accountant', descriptionText, company: 'Acme' }, { maxBulletsPerRole: max, coreRole: () => true }).resume.experience.map((e) => e.bullets.map((b) => b.text));

  it("a word in the company's story or the perks picks no line", () => {
    const m = person([['Greeted visitors at the volunteer desk', 'Closed the books each month in NetSuite', 'Reconciled 45 accounts']]);
    const posting = 'Acme is a volunteer platform for visitors.\nRequirements\n- NetSuite\n- Reconciled accounts each month\nBenefits\n- Paid volunteer days, visitors desk';
    expect(lines(m, posting)[0]).not.toContain('Greeted visitors at the volunteer desk');
  });

  it('a repeated first word is allowed when only that line shows a skill the job asks for, never side by side', () => {
    const m = person([['Processed payroll in ADP', 'Processed invoices in QuickBooks', 'Greeted visitors', 'Watered plants']]);
    const got = lines(m, 'Requirements\n- Payroll in ADP\n- QuickBooks', 3)[0]!;
    expect(got).toEqual(expect.arrayContaining(['Processed payroll in ADP', 'Processed invoices in QuickBooks']));
    expect(got[1]).not.toMatch(/^Processed/);
  });
});

describe('an objective written for another job', () => {
  it.each([
    ['To obtain a position as a nursing assistant where I can grow.', 'Housekeeper', 'Oak Inn', true],
    ['To obtain a position as a nursing assistant where I can grow.', 'CNA', 'Oak Care', false],
    ['Seeking a cashier position.', 'Head Cashier', 'Oak Mart', false],
    ['Seeking a cashier position.', 'Welder', 'Oak Steel', true],
    ['Seeking a challenging full-time position where I can grow.', 'Welder', 'Oak Steel', false],
    ['Seeking a warehouse position at Target.', 'Warehouse Associate', 'Oak Freight', true],
    ['Seeking a warehouse position at Oak Freight.', 'Warehouse Associate', 'Oak Freight', false],
    ['Nursing assistant with 5 years of experience.', 'Welder', 'Oak Steel', false],
  ])('"%s" for %s at %s: left off %s', (summary, title, company, off) => expect(forAnotherJob(summary, { title, company })).toBe(off));
});
