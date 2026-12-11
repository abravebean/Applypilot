import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { parseResume, textLines } from '../src/onboard/parse-resume.ts';
import { coverLetterFileName, writeCoverLetter } from '../src/tailoring/cover-letter.ts';
import { renderCoverLetterPdf } from '../src/tailoring/resume-pdf.ts';
import { toneFindings } from '../src/tailoring/tone.ts';
import { fromMaster, resumeText } from '../src/tailoring/validator.ts';

const master = parseResume(
  textLines(`Maria Lopez
Dallas, TX | maria@example.com | 214-555-0100
SUMMARY
Registered nurse with six years in intensive care and emergency departments.
EXPERIENCE
Registered Nurse, ICU
Hope Hospital, Dallas, TX | Jan 2019 - Present
- Cared for 4 ICU patients a shift on telemetry
- Charted in Epic for every patient and trained 5 new nurses on BLS
Barista
Bean Cafe, Austin, TX | Jun 2015 - Dec 2018
- Served 200 customers a day
SKILLS
Clinical: BLS, ACLS, Epic
EDUCATION
Associate Degree in Nursing, Dallas College`),
).master;
// The person names each employer on the resume page; the parser can't always split it from the city.
master.experience[0]!.company = 'Hope Hospital';
const resume = fromMaster(master);
const letter = writeCoverLetter(resume, { company: 'Hope  Health', title: 'ICU  Nurse' });

describe('cover letter', () => {
  it('uses only lines from the resume, plus the job title and company', () => {
    const allowed = resumeText(resume);
    const framing = [
      /^Dear Hope Health Hiring Team,$/,
      /^I am applying for the ICU Nurse position at Hope Health\.$/,
      /^Highlights from my experience:$/,
      /^My resume is attached\. Thank you for your time and consideration\.$/,
      /^Sincerely,$/,
    ];
    for (const line of letter.text.split('\n').filter(Boolean)) {
      if (framing.some((re) => re.test(line))) continue;
      const core = line.replace(/^- /, '').replace(/ \([^()]+\)$/, '').split(' · ')[0]!;
      expect(allowed, `"${line}" is not from the resume`).toContain(core);
    }
  });

  it('at most three highlights, one per role before a second from any role, each naming its role', () => {
    const points = letter.body.split('\n').filter((l) => l.startsWith('- '));
    expect(points).toEqual([
      '- Cared for 4 ICU patients a shift on telemetry (Registered Nurse, ICU, Hope Hospital)',
      '- Served 200 customers a day (Barista)', // no employer on file: none is made up
      '- Charted in Epic for every patient and trained 5 new nurses on BLS (Registered Nurse, ICU, Hope Hospital)',
    ]);
  });

  it('signs with the resume’s own name and contact details; the body has no greeting or sign-off', () => {
    expect(letter.text).toContain('Sincerely,\nMaria Lopez\nmaria@example.com · 214-555-0100');
    expect(letter.body).not.toMatch(/Dear|Sincerely/);
  });

  it('with no bullets, it leaves out the highlights instead of making some up', () => {
    const bare = writeCoverLetter({ ...resume, experience: resume.experience.map((e) => ({ ...e, bullets: [] })), projects: [] }, { company: 'A', title: 'B' });
    expect(bare.body).not.toContain('Highlights');
  });

  it('its own wording passes the tone check', () => {
    expect(toneFindings(letter.text)).toEqual([]);
  });

  it('renders a one-page PDF with real text and a recruiter-friendly file name', async () => {
    const { pdf, pages } = await renderCoverLetterPdf(letter, 'Maria Lopez');
    expect(pages).toBe(1);
    expect((await PDFDocument.load(pdf)).getTitle()).toBe('Maria Lopez - Cover Letter');
    expect(coverLetterFileName('María López', 'Hope & Health')).toBe('Maria-Lopez-Cover-Letter-Hope-Health.pdf');
  });
});
