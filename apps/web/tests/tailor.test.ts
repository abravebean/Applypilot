import { parseResume, textLines, toYearMonth } from '@applypilot/core/onboard/parse-resume.ts';
import { formatMonth } from '@applypilot/core/onboard/dates.ts';
import { renderResumePdf } from '@applypilot/core/tailoring/resume-pdf.ts';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { isStoredResume } from '../src/client/local.ts';
import { explainViolation, resumeProblems, tailorResume, type StoredResume } from '../src/tailor.ts';
import { headingsNote } from '../src/resume-checks.ts';

const bullets = (n: number, word: string) => Array.from({ length: n }, (_, i) => `- ${word} task ${i + 1}: handled ${10 + i} cases a week with care and accurate records for every patient visit`).join('\n');
const RESUME = `Maria Lopez
Dallas, TX | maria@example.com | 214-555-0100
SUMMARY
Registered nurse with six years in intensive care and emergency departments.
EXPERIENCE
Registered Nurse, ICU
Hope Hospital, Dallas, TX | Jan 2019 - Present
${bullets(9, 'ICU telemetry')}
- Charted in Epic for every patient and trained 5 new nurses on BLS
Barista
Bean Cafe, Austin, TX | Jun 2015 - Dec 2018
${bullets(8, 'Espresso')}
SKILLS
Clinical: BLS, ACLS, Epic, telemetry
EDUCATION
Associate Degree in Nursing, Dallas College`;

const stored = (text = RESUME): StoredResume => ({ v: 1, master: parseResume(textLines(text)).master });
const allBullets = (s: StoredResume) => new Set([...s.master.experience, ...s.master.projects].flatMap((x) => x.bullets.map((b) => b.text)));

describe('tailored resume on the website', () => {
  it('builds a one-page PDF where every line is copied from the resume', async () => {
    const s = stored();
    expect(resumeProblems(s.master)).toEqual([]);
    const out = await tailorResume(s, ['Registered Nurse, ICU'], { title: 'ICU Registered Nurse', description: 'Requirements:\n- BLS and ACLS\n- Epic charting\n- ICU telemetry experience' }, renderResumePdf);
    expect(out.violations).toEqual([]);
    expect(out.ok).toBe(true);
    const pdf = await PDFDocument.load(out.pdf!);
    expect(pdf.getPageCount()).toBe(1);
    const mine = allBullets(s);
    for (const e of out.resume.experience) for (const b of e.bullets) expect(mine.has(b.text)).toBe(true);
    expect(out.resume.summary.text).toBe(s.master.summaries[0]!.text);
    expect(out.resume.experience.map((e) => e.title)).toEqual(['Registered Nurse, ICU', 'Barista']);
    expect(out.resume.contact.name).toBe('Maria Lopez');
    // All 18 fit on the page, so none is left off, although they open with the same word.
    expect(out.used).toBe(out.total);
    expect(out.resume.experience[0]!.bullets.some((b) => b.text.includes('Epic'))).toBe(true);
  });

  it('drops the least relevant lines when the page is full, and rewords none', async () => {
    const s = stored(RESUME.replace(bullets(8, 'Espresso'), bullets(60, 'Espresso')));
    const out = await tailorResume(s, ['Registered Nurse, ICU'], { title: 'ICU Registered Nurse', description: 'Requirements:\n- BLS and ACLS\n- Epic charting' }, renderResumePdf);
    expect(out).toMatchObject({ ok: true, pages: 1 });
    expect(out.used).toBeLessThan(out.total);
    expect(out.resume.experience[0]!.bullets.some((b) => b.text.includes('Epic'))).toBe(true);
  });

  it('says what is missing instead of guessing it', () => {
    const noSummary = stored(RESUME.replace(/SUMMARY\n.*\n/, ''));
    // Many resumes have no summary: that is a tip, never a reason to make no tailored page.
    expect(resumeProblems(noSummary.master)).toEqual([]);
    const noDates = stored(RESUME.replace(' | Jun 2015 - Dec 2018', ''));
    expect(resumeProblems(noDates.master).join(' ')).toMatch(/Barista.*start and end dates/);
  });

  it('refuses a resume that would not validate rather than drawing a broken PDF', async () => {
    const s = stored();
    s.master.experience[1]!.start = '14/2020';
    await expect(tailorResume(s, [], { title: 'Nurse', description: '' }, renderResumePdf)).rejects.toThrow();
  });

  it('reads only well-formed stored resumes and explains the page limit plainly', () => {
    expect(isStoredResume(stored())).toBe(true);
    expect(isStoredResume({ v: 2 })).toBe(false);
    expect(isStoredResume(null)).toBe(false);
    expect(explainViolation({ rule: 'page_limit', detail: '3 pages' })).toMatch(/two pages/);
  });

  it('never makes up a month: a year alone stays a year on the page', async () => {
    expect(['2019', 'Spring 2020', '06/2015', '2015-6', '13/2015'].map(toYearMonth)).toEqual(['2019', '2020', '2015-06', '2015-06', '13/2015']);
    const s = stored(RESUME.replace('Jun 2015 - Dec 2018', '2015 - 2018'));
    expect(s.master.experience[1]).toMatchObject({ start: '2015', end: '2018' });
    expect(resumeProblems(s.master)).toEqual([]);
    expect(formatMonth('2015')).toBe('2015');
    const out = await tailorResume(s, [], { title: 'Registered Nurse', description: '' }, renderResumePdf);
    expect(out.ok).toBe(true);
  });
});

describe('a resume saved before it kept its own headings', () => {
  it('asks once, in one line, for the file again; a resume with its headings gets no such line', () => {
    const now = stored().master;
    expect(headingsNote(now)).toBe('');
    const { sections: _, ...old } = now;
    expect(headingsNote(old)).toBe('Added your resume from a file before December 21, 2026? Choose the file again so tailored resumes keep your own section headings, like Clubs or Volunteering.');
  });
});

describe('a resume with no jobs', () => {
  const master = (body: string) => parseResume(textLines(`Sam Lee\nsam@example.com\n555-555-0113\nBoise, ID\n\n${body}`)).master;
  it('is ready when it lists none, and asks when a heading for jobs is there with none read under it', () => {
    expect(resumeProblems(master('Education\nExample High School, 2026\n\nSkills\nTeamwork, Word'))).toEqual([]);
    expect(resumeProblems({ ...master('Education\nExample High School, 2026'), sections: [{ heading: 'Experience', kind: 'experience', items: [] }] }).join(' ')).toMatch(/No jobs or projects were found/);
    expect(resumeProblems(master('Hello')).join(' ')).toMatch(/No jobs or projects were found/);
  });
});
