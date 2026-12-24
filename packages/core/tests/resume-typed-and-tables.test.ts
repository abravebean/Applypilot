import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { parseResume, pdfLines, textLines } from '../src/onboard/parse-resume.ts';
import { draftFromEdit, draftFromForm, formFromMaster, type StartResumeInput } from '../src/onboard/start-resume.ts';
import { resumeTips } from '../src/onboard/resume-tips.ts';
import { yearsOfExperience } from '../src/onboard/years.ts';

const form = (over: Partial<StartResumeInput> = {}): StartResumeInput => ({ name: 'Ty Ng', email: 'ty@example.com', phone: '', location: 'Boise, ID', summary: '', jobs: [], education: 'Example High School, 2026', skills: 'babysitting, Word', ...over });
const row = { title: '', company: '', location: '', start: '', end: '', now: false, did: '' };

describe('a resume started on the site', () => {
  it('needs no job from someone looking for a first one', () => {
    expect(draftFromForm(form({ jobs: [row] })).warnings).toEqual([]);
    expect(draftFromForm(form({ education: '', skills: '' })).warnings.join(' ')).toMatch(/at least one job/);
    // A job half filled in is still asked about, not dropped.
    expect(draftFromForm(form({ jobs: [{ ...row, title: 'Server' }] })).warnings.join(' ')).toMatch(/Server: add at least one thing/);
  });
  it('is not taken for an old saved file, and an old one still is after an edit', () => {
    const { master } = draftFromForm(form());
    expect(master.sections).toEqual([]);
    const { sections: _, ...old } = master;
    expect(draftFromEdit(old, formFromMaster(old)).master.sections).toBeUndefined();
  });
});

describe('years at home', () => {
  const now = new Date('2026-12-15');
  it('are not years of work, while jobs with the same words are', () => {
    const years = (title: string) => yearsOfExperience([{ title, start: '2020-01', end: '2021-12' }], now);
    for (const t of ['Stay-at-Home Mom', 'Mom of three', 'Homemaker', 'Career Break', 'Student', 'Full-time parent']) expect(years(t), t).toBe(0);
    for (const t of ['Parent Educator', 'Mother Baby Nurse', 'Student Advisor', 'Homemaker Aide', 'Family Caregiver Coach', 'Cook']) expect(years(t), t).toBe(2);
  });
});

describe('a certificate over the school that gave it', () => {
  const read = (education: string) => parseResume(textLines(`Nina Cole\nTucson, AZ | nina@example.com\nEXPERIENCE\nMedical Assistant, Example Clinic\nMar 2021 - Present\n- Roomed 25 patients a day\nEDUCATION\n${education}`)).master;
  it('stays with the school', () => {
    const m = read('Medical Assisting Certificate\nExample College\n2018');
    expect(m.certifications).toEqual([]);
    expect(m.education.map((e) => e.line)).toEqual(['Medical Assisting Certificate', 'Example College']);
  });
  it('is a certification when the next line is a degree of its own', () => {
    const m = read('Forklift Certificate\nB.S. Biology, Example College');
    expect(m.certifications).toEqual(['Forklift Certificate']);
  });
});

describe('a resume typed all in lowercase', () => {
  it('is asked for capitals, and is never changed', () => {
    const typed = (over: object) => draftFromForm(form({ phone: '555-555-0152', summary: 'Friendly.', jobs: [{ ...row, title: 'cashier', company: 'Example Mart', start: '2022-06', now: true, did: 'rang people up\nStocked shelves' }], ...over })).master;
    const tips = resumeTips(typed({ name: 'mo reed' })).filter((t) => t.rule === 'capitals');
    expect(tips.map((t) => [t.line, t.more, t.field])).toEqual([['mo reed', undefined, 'name'], ['cashier', 1, 'title-0']]);
    expect(typed({ name: 'mo reed' }).contact.name).toBe('mo reed');
    expect(resumeTips(typed({ name: 'Mo Reed', jobs: [{ ...row, title: 'Repair Tech', company: 'x', start: '2022', now: true, did: 'iPhone repair for 20 people a day\nFixed screens' }] })).some((t) => t.rule === 'capitals')).toBe(false);
  });
});

describe('PDFs in columns and tables', () => {
  /** Draws each [x, text] row under the one before. */
  const pdf = async (rows: Array<Array<[number, string, number?]>>) => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([612, 792]);
    rows.forEach((row, n) => row.forEach(([x, text, size = 10]) => page.drawText(text, { x, y: 740 - n * 16, size, font })));
    return parseResume(await pdfLines(await doc.save())).master;
  };
  const top: Array<Array<[number, string, number?]>> = [[[72, 'Nina Cole', 18]], [[72, 'Tucson, AZ | nina@example.com']], [[72, 'EXPERIENCE', 13]]];

  it('keeps the rest of a line set beside its year', async () => {
    const m = await pdf([...top, [[72, 'Medical Assistant, Example Clinic, Tucson, AZ | Mar 2021 - Present']], [[90, '• Roomed 25 patients a day and recorded vital signs for the doctor on shift']], [[72, 'EDUCATION', 13]], [[72, '2018'], [220, 'Medical Assisting Certificate with Honors, Example']], [[220, 'College']]]);
    expect(m.education.map((e) => e.line)).toEqual(['2018 | Medical Assisting Certificate with Honors, Example College']);
    expect(m.certifications).toEqual([]);
  });

  it('reads two points with no drawn mark as two, when the first nearly fills the column', async () => {
    const m = await pdf([...top, [[72, 'Medical Assistant']], [[72, 'Example Clinic, Tucson, AZ']], [[72, 'Mar 2021 - Present']], [[90, 'Roomed 25 patients a day and recorded vital signs']], [[90, 'Gave vaccines and drew blood for all of the lab tests']], [[90, 'Checked in 40 patients a day at the front desk as well']]]);
    expect(m.experience[0]!.bullets.map((b) => b.text.split(' ')[0])).toEqual(['Roomed', 'Gave', 'Checked']);
  });
});
