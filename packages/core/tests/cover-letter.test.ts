import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { parseResume, textLines } from '../src/onboard/parse-resume.ts';
import { coverLetterFileName, saidTitle, writeCoverLetter } from '../src/tailoring/cover-letter.ts';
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
// The parser splits "Hope Hospital, Dallas, TX"; a role with no employer on file must still read right.
master.experience[1]!.company = '';
const resume = fromMaster(master);
const letter = writeCoverLetter(resume, { company: 'Hope  Health', title: 'ICU  Nurse' });

describe('cover letter', () => {
  it.each([
    ['Registered Nurse (RN) - Full-Time - Days', 'Registered Nurse (RN)'],
    ['Cook - $500 Sign-On Bonus!', 'Cook'],
    ['Mapping Driver (Company Car Provided)', 'Mapping Driver'],
    ['Engineer, Payments - Remote', 'Engineer, Payments'],
    ['Account Executive - Mid-Market', 'Account Executive - Mid-Market'],
    ['Remote', 'Remote'],
  ])('says "%s" as "%s"', (title, said) => expect(saidTitle(title)).toBe(said));

  it('ends its first sentence once for "Acme, Inc."', () => {
    expect(writeCoverLetter(resume, { company: 'Acme, Inc.', title: 'Nurse' }).body).toContain('role at Acme, Inc. From my resume:');
  });

  it('leads with lines that show what the posting asks for, not one from an unrelated job', () => {
    const description = 'Requirements\n- Telemetry experience\n- Epic charting\n- BLS';
    const points = (l: { body: string }) => l.body.split('\n').filter((x) => x.startsWith('- '));
    expect(points(letter).join()).toContain('Served 200 customers');
    const asked = points(writeCoverLetter(resume, { company: 'Hope Health', title: 'ICU Nurse', description }));
    expect(asked).toHaveLength(2);
    expect(asked.join()).toContain('Epic');
    expect(asked.join()).not.toContain('Served 200 customers');
  });

  const said = (text: string, job: { company: string; title: string; description?: string }) =>
    writeCoverLetter(fromMaster(parseResume(textLines(text)).master), job).body.split('\n').filter((l) => l.startsWith('- '));

  it('fills up from the job most like this one, not from an old one', () => {
    const text = `Sam Lee\nMesa, AZ | sam@example.com\nEXPERIENCE\nMaintenance Technician | Carolina Beverage | Mesa, AZ | 2020 - Present\n- Repair conveyors and fillers on 4 lines\n- Cut unplanned downtime 18% with a weekly plan\nApprentice Electrician | Piedmont Electric Co. | Mesa, AZ | 2017 - 2020\n- Bent conduit and pulled wire on commercial sites`;
    expect(said(text, { company: 'Oak Homes', title: 'Maintenance Technician III', description: 'Requirements\n- HVAC certification\n- Boilers' })).toEqual([
      '- Repair conveyors and fillers on 4 lines (Carolina Beverage)',
      '- Cut unplanned downtime 18% with a weekly plan (Carolina Beverage)',
    ]);
  });

  it('a skills-first resume is told of by the points under its skills', () => {
    const text = `Rosa Jimenez\nEl Paso, TX | rosa@example.com\nRELEVANT SKILLS\nCustomer Service\n• Answered 60 calls a day for a utility company\nOffice Work\n• Kept paper files for 400 clients\nWORK HISTORY\nReceptionist, Hill Dental Clinic, El Paso, TX, 2009 – 2012\nEDUCATION\nGED, 2008`;
    expect(said(text, { company: 'Oak Homes', title: 'Office Clerk' })).toEqual(['- Answered 60 calls a day for a utility company', '- Kept paper files for 400 clients']);
  });

  it('uses only lines from the resume, plus the job title and company', () => {
    const allowed = resumeText(resume);
    const framing = [
      /^Dear Hope Health Hiring Team,$/,
      /^I am applying for the ICU Nurse role at Hope Health\. From my resume:$/,
      /^My resume is attached\. Thank you for your time\.$/,
      /^Sincerely,$/,
    ];
    for (const line of letter.text.split('\n').filter(Boolean)) {
      if (framing.some((re) => re.test(line))) continue;
      const core = line.replace(/^- /, '').replace(/ \([^()]+\)$/, '').split(' · ')[0]!;
      expect(allowed, `"${line}" is not from the resume`).toContain(core);
    }
  });

  it('short: at most two highlights, one per role first, each naming where it was done', () => {
    const points = letter.body.split('\n').filter((l) => l.startsWith('- '));
    expect(points).toEqual([
      '- Cared for 4 ICU patients a shift on telemetry (Hope Hospital)',
      '- Served 200 customers a day (Barista)', // no employer on file: the role names it, nothing is made up
    ]);
    expect(letter.text.split(/\s+/).length).toBeLessThan(70);
  });

  it('a fuller line goes before one of three or four words, and a role with only short lines keeps its first', () => {
    const [nurse, barista] = resume.experience;
    const role = (r: typeof nurse, texts: string[]) => ({ ...r!, bullets: texts.map((text, i) => ({ ...r!.bullets[0]!, id: `x${i}`, text })) });
    const made = writeCoverLetter({ ...resume, experience: [role(nurse, ['Chart in Epic', 'Triage 40 patients a shift', 'Train 10 new nurses a year']), role(barista, ['Loaded trucks', 'Made coffee'])] }, { company: 'Hope Health', title: 'Nurse' });
    expect(made.body.split('\n').filter((l) => l.startsWith('- '))).toEqual(['- Triage 40 patients a shift (Hope Hospital)', '- Loaded trucks (Barista)']);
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
