import { describe, expect, it } from 'vitest';
import { parseResume, pdfLines, textLines } from '../src/onboard/parse-resume.ts';
import { draftFromForm } from '../src/onboard/start-resume.ts';
import { renderResumePdf } from '../src/tailoring/resume-pdf.ts';
import { fullResume } from '../src/tailoring/validator.ts';

// The PDF reader takes over the bytes it is given, so each read gets its own copy.
const text = async (pdf: Uint8Array) => (await pdfLines(pdf.slice())).map((l) => l.text);

describe('the whole resume as a PDF', () => {
  it('prints every line of a resume read from a file, and reads back as the same resume', async () => {
    const m = parseResume(
      textLines(`Sam Park
Austin, TX | sam@example.com | 512-555-0101
SUMMARY
Support engineer who likes hard tickets.
SKILLS
Languages: Python, SQL
EXPERIENCE
Support Engineer
Helpdesk Co, Austin, TX | Jan 2021 - Present
- Closed 40 tickets a week
- Wrote 12 help articles
Barista
Bean Cafe | 2018 - 2020
- Served 200 customers a day
PROJECTS
Status page
- Built a status page in Python
EDUCATION
State University, B.S. Biology
2019
CERTIFICATIONS
ITIL Foundation Certificate`),
    ).master;
    const full = fullResume(m);
    // Nothing is picked or dropped: every line, and the school's date beside it.
    expect(full.experience.map((e) => e.bullets.length)).toEqual([2, 1]);
    expect(full.education).toEqual(['State University, B.S. Biology | 2019']);
    const { pdf, pages } = await renderResumePdf(full);
    expect(pages).toBe(1);
    const lines = await text(pdf);
    // The resume's own headings, each section apart (Education and Certifications are not merged).
    expect(lines.filter((l) => /^[A-Z ]+$/.test(l))).toEqual(['SUMMARY', 'SKILLS', 'EXPERIENCE', 'PROJECTS', 'EDUCATION', 'CERTIFICATIONS']);
    for (const want of ['Sam Park', 'Languages: Python, SQL', 'Bean Cafe | 2018 – 2020', 'ITIL Foundation Certificate', 'State University, B.S. Biology | 2019']) expect(lines).toContain(want);
    for (const b of m.experience.flatMap((e) => e.bullets)) expect(lines.some((l) => l.endsWith(b.text))).toBe(true);
    // The file is one a resume reader (ours, like an employer's) can read back.
    const back = parseResume(await pdfLines(pdf.slice())).master;
    expect(back.contact).toMatchObject({ name: 'Sam Park', email: 'sam@example.com', phone: '512-555-0101' });
    expect(back.experience.map((e) => [e.title, e.start, e.end, e.bullets.map((b) => b.text)])).toEqual(m.experience.map((e) => [e.title, e.start, e.end, e.bullets.map((b) => b.text)]));
  });

  it('leaves out the parts a first resume does not have yet, with no empty heading or stray dash', async () => {
    const m = draftFromForm({ name: 'Jordan Reyes', email: '', phone: '', location: '', summary: '', jobs: [{ title: 'Cashier', company: 'Corner Mart', location: '', start: '', end: '', now: false, did: 'Ran the register' }, { title: 'Volunteer', company: '', location: '', start: '2020', end: '', now: false, did: 'Sorted donations' }], education: '', skills: '' }).master;
    const lines = await text((await renderResumePdf(fullResume(m))).pdf);
    expect(lines).toEqual(['Jordan Reyes', 'WORK EXPERIENCE', 'Cashier', 'Corner Mart', '• Ran the register', 'Volunteer', '2020', '• Sorted donations']);
  });

  it('keeps every contact link from the top of the resume, once each', async () => {
    const m = parseResume(
      textLines(`Riley Quinn
Denver, CO | riley.quinn@example.com | 303-555-0142 | linkedin.com/in/rileyquinn | github.com/rquinn | https://rileyquinn.dev
SUMMARY
QA analyst who writes clear bug reports.
EXPERIENCE
QA Analyst | Bluebird Labs | Mar 2021 - Present
- Wrote 300 test cases for bluebird.io`),
    ).master;
    expect(m.contact).toMatchObject({ linkedin: 'linkedin.com/in/rileyquinn', github: 'github.com/rquinn', website: 'rileyquinn.dev' });
    const lines = await text((await renderResumePdf(fullResume(m))).pdf);
    expect(lines[1]).toBe('Denver, CO | 303-555-0142 | riley.quinn@example.com | linkedin.com/in/rileyquinn | github.com/rquinn | rileyquinn.dev');
  });

  it('never fails on a resume with no summary entry at all', () => {
    const m = draftFromForm({ name: 'A B', email: '', phone: '', location: '', summary: '', jobs: [], education: '', skills: '' }).master;
    expect(fullResume({ ...m, summaries: [] }).summary).toEqual({ id: '', text: '' });
  });
});
