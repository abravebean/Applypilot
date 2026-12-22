import { describe, expect, it } from 'vitest';
import { MasterResumeSchema } from '../src/config/schema.ts';
import { parseResume, pdfLines, textLines } from '../src/onboard/parse-resume.ts';
import { tailorConfig } from '../src/onboard/setup.ts';
import { draftFromEdit, draftFromForm, formFromMaster } from '../src/onboard/start-resume.ts';
import { tailorForJob } from '../src/tailoring/fit.ts';
import { renderResumePdf } from '../src/tailoring/resume-pdf.ts';
import { fullResume, validateResume } from '../src/tailoring/validator.ts';
import { resumeRulesFor } from '../src/onboard/setup.ts';

// A made-up student resume with every kind of section a job seeker uses, each under its own heading.
const RESUME = `Riley Quinn
Denver, CO | riley.quinn@example.com | 303-555-0142 | linkedin.com/in/rileyquinn
SUMMARY
QA analyst who writes clear bug reports.
SKILLS
Testing: Selenium, Postman, JavaScript
EXPERIENCE
QA Analyst | Bluebird Labs | Denver, CO | Mar 2021 - Present
- Wrote 300 test cases for the checkout page
- Cut release bugs by 20% with Selenium checks
Support Specialist | Granite Help Desk | Boulder, CO | Jun 2018 - Feb 2021
- Answered 50 tickets a day
EDUCATION
Front Range College, A.S. Computer Science
May 2018
CLUBS
Chess Club, Treasurer
- Ran the club budget
EXTRACURRICULARS
Intramural soccer captain
VOLUNTEERING
Food Bank of the Rockies | 2019 - 2022
- Sorted donations on weekends
CERTIFICATIONS
ISTQB Foundation Level
PROJECTS
Bug Tracker
- Built a bug tracker in JavaScript
`;

const HEADINGS = ['SUMMARY', 'SKILLS', 'EXPERIENCE', 'EDUCATION', 'CLUBS', 'EXTRACURRICULARS', 'VOLUNTEERING', 'CERTIFICATIONS', 'PROJECTS'];
const pdfText = async (pdf: Uint8Array) => (await pdfLines(pdf.slice())).map((l) => l.text);
/** The lines of a rendered page between one heading and the next. */
const under = (lines: string[], heading: string) => {
  const at = lines.indexOf(heading);
  const next = lines.findIndex((l, i) => i > at && HEADINGS.includes(l));
  return lines.slice(at + 1, next < 0 ? undefined : next);
};

describe('a resume keeps its own sections', () => {
  it('reads each heading as its own section, in the resume\'s order and words', () => {
    const m = parseResume(textLines(RESUME)).master;
    expect(m.sections?.map((s) => s.heading)).toEqual(HEADINGS);
    // Clubs and activities are not schools: Education holds the school only.
    expect(m.education).toEqual([{ line: 'Front Range College, A.S. Computer Science', detail: 'May 2018' }]);
    expect(m.certifications).toEqual(['ISTQB Foundation Level']);
    const clubs = m.sections!.find((s) => s.heading === 'CLUBS')!;
    expect(clubs.lines).toEqual([{ text: 'Chess Club, Treasurer' }, { text: 'Ran the club budget', bullet: true }]);
    expect(m.sections!.find((s) => s.heading === 'VOLUNTEERING')!.lines).toEqual([
      { text: 'Food Bank of the Rockies | 2019 - 2022' },
      { text: 'Sorted donations on weekends', bullet: true },
    ]);
    expect(MasterResumeSchema.safeParse(m).success).toBe(true);
  });

  it('the whole resume as a PDF prints every section under its own heading, in order', async () => {
    const m = parseResume(textLines(RESUME)).master;
    const lines = await pdfText((await renderResumePdf(fullResume(m))).pdf);
    expect(lines.filter((l) => HEADINGS.includes(l))).toEqual(HEADINGS);
    expect(under(lines, 'EDUCATION')).toEqual(['Front Range College, A.S. Computer Science | May 2018']);
    expect(under(lines, 'CLUBS')).toEqual(['Chess Club, Treasurer', '• Ran the club budget']);
    expect(under(lines, 'EXTRACURRICULARS')).toEqual(['Intramural soccer captain']);
    expect(under(lines, 'VOLUNTEERING')).toEqual(['Food Bank of the Rockies | 2019 - 2022', '• Sorted donations on weekends']);
    expect(under(lines, 'CERTIFICATIONS')).toEqual(['ISTQB Foundation Level']);
  });

  it('a tailored resume for a job keeps the same sections apart, and passes the no-invention check', async () => {
    const m = parseResume(textLines(RESUME)).master;
    const config = tailorConfig(m, ['QA Analyst']);
    const fit = await tailorForJob(config, { title: 'QA Analyst', descriptionText: 'Requirements\n- Selenium and JavaScript test automation' }, renderResumePdf);
    expect(fit.violations).toEqual([]);
    expect(fit.ok).toBe(true);
    const lines = await pdfText(fit.pdf!);
    expect(lines.filter((l) => HEADINGS.includes(l))).toEqual(HEADINGS);
    expect(under(lines, 'EDUCATION')).toEqual(['Front Range College, A.S. Computer Science | May 2018']);
    expect(under(lines, 'CLUBS')).toEqual(['Chess Club, Treasurer', '• Ran the club budget']);
    expect(under(lines, 'CERTIFICATIONS')).toEqual(['ISTQB Foundation Level']);
  });

  it('a section line that is not on the resume is refused', () => {
    const m = parseResume(textLines(RESUME)).master;
    const r = fullResume(m);
    const bad = { ...r, sections: r.sections!.map((s) => (s.heading === 'CLUBS' ? { ...s, lines: [...s.lines!, { text: 'President of the Robotics Club' }] } : s)) };
    expect(validateResume(bad, m, resumeRulesFor(m)).map((v) => v.rule)).toContain('untraceable_section');
  });

  it('editing the resume keeps the sections, and a new school goes under Education', () => {
    const m = parseResume(textLines(RESUME)).master;
    const form = formFromMaster(m);
    const edited = draftFromEdit(m, { ...form, education: `${form.education}\nDenver Code School, certificate, 2019` }, new Date('2026-12-01')).master;
    expect(edited.sections?.map((s) => s.heading)).toEqual(HEADINGS);
    const r = fullResume(edited);
    expect(r.sections!.find((s) => s.heading === 'EDUCATION')!.lines!.map((l) => l.text)).toEqual(['Front Range College, A.S. Computer Science | May 2018', 'Denver Code School, certificate, 2019']);
    expect(r.sections!.find((s) => s.heading === 'CLUBS')!.lines!.map((l) => l.text)).toEqual(['Chess Club, Treasurer', 'Ran the club budget']);
  });

  it('a resume saved before sections existed prints Certifications and Education apart', async () => {
    const m = draftFromForm({ name: 'Sam Park', email: '', phone: '', location: '', summary: '', jobs: [{ title: 'Cashier', company: 'Corner Mart', location: '', start: '2020', end: '2021', now: false, did: 'Ran the register' }], education: 'State University, B.S. Biology, 2019', skills: '' }).master;
    const lines = await pdfText((await renderResumePdf(fullResume({ ...m, certifications: ['ITIL Foundation Certificate'] }))).pdf);
    expect(lines).not.toContain('CERTIFICATIONS & EDUCATION');
    expect(lines.slice(lines.indexOf('CERTIFICATIONS'))).toEqual(['CERTIFICATIONS', 'ITIL Foundation Certificate', 'EDUCATION', 'State University, B.S. Biology, 2019']);
  });
});
