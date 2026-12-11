import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { parseResume, pdfLines, textLines } from '../src/onboard/parse-resume.ts';

const HEAD = `Maria Lopez
Dallas, TX | maria@example.com | 214-555-0100
SUMMARY
Registered nurse with six years in intensive care.
EXPERIENCE
`;
const TAIL = `
SKILLS
Clinical: BLS, ACLS, Epic`;

/** [title, company, location, start, end] for each role. */
const roles = (text: string) => parseResume(textLines(HEAD + text + TAIL)).master.experience.map((e) => [e.title, e.company, e.location, e.start, e.end]);
const warnings = (text: string) => parseResume(textLines(HEAD + text + TAIL)).warnings;

describe('employer and location in experience headers', () => {
  it('"Employer, City, ST" on its own line: the employer is not swallowed by the location', () => {
    const text = `Registered Nurse, ICU
Hope Hospital, Dallas, TX | Jan 2019 - Present
- Cared for 4 ICU patients a shift
Barista
Bean Cafe, Austin, TX | Jun 2015 - Dec 2018
- Served 200 customers a day`;
    expect(roles(text)).toEqual([
      ['Registered Nurse, ICU', 'Hope Hospital', 'Dallas, TX', '2019-01', 'present'],
      ['Barista', 'Bean Cafe', 'Austin, TX', '2015-06', '2018-12'],
    ]);
    expect(warnings(text).join(' ')).not.toMatch(/company/);
  });

  it('pasted two-column layout (wide gaps between columns) keeps the columns apart', () => {
    const text = `Software Engineer\t\tJun 2020 – Present
Acme Corp      San Francisco, CA
- Built the billing service
QA Analyst                 2017 – 2020
Blue Bank                  New York, NY
- Wrote 300 automated tests`;
    expect(roles(text)).toEqual([
      ['Software Engineer', 'Acme Corp', 'San Francisco, CA', '2020-06', 'present'],
      ['QA Analyst', 'Blue Bank', 'New York, NY', '2017', '2020'],
    ]);
  });

  it('employer line first, title second: the title is the line that names a job', () => {
    const text = `Front Range Community Hospital — Aurora, CO
Registered Nurse | Aug 2021 – May 2023
- Managed care for 5 patients per shift
Acme Corp, Austin, TX
QA Analyst, Jan 2018 – Jul 2021
- Wrote test plans`;
    expect(roles(text)).toEqual([
      ['Registered Nurse', 'Front Range Community Hospital', 'Aurora, CO', '2021-08', '2023-05'],
      ['QA Analyst', 'Acme Corp', 'Austin, TX', '2018-01', '2021-07'],
    ]);
  });

  it('"Title at Employer", "@", "(Remote)" and ", Remote"', () => {
    const text = `QA Analyst at Acme Corp | Remote | 2019 – 2021
- Wrote test plans
Support Engineer @ Blue Bank (Remote) | 2017 – 2019
- Answered tickets
Data Analyst
Green Grocers, Remote | 2015 – 2017
- Built reports`;
    expect(roles(text)).toEqual([
      ['QA Analyst', 'Acme Corp', 'Remote', '2019', '2021'],
      ['Support Engineer', 'Blue Bank', 'Remote', '2017', '2019'],
      ['Data Analyst', 'Green Grocers', 'Remote', '2015', '2017'],
    ]);
  });

  it('the usual pipe layout is unchanged, and a comma inside the title stays in the title', () => {
    expect(roles(`Registered Nurse, Telemetry | St. Brigid Medical Center | Denver, CO | Jun 2023 – Present\n- Care for 5 patients`)).toEqual([
      ['Registered Nurse, Telemetry', 'St. Brigid Medical Center', 'Denver, CO', '2023-06', 'present'],
    ]);
  });

  it('never guesses where the employer ends when nothing separates it from the city', () => {
    const text = `QA Analyst | Jan 2019 - Present\nAcme Corp Austin, TX\n- Wrote test plans`;
    const [role] = roles(text);
    expect(role![1]).toBe(''); // not "Acme" or "Acme Corp": the parser can't know
    expect(warnings(text).join(' ')).toMatch(/Acme Corp Austin, TX.*employer/);
  });

  it('bullets keep their exact text even with wide gaps inside them', () => {
    const draft = parseResume(textLines(HEAD + `QA Analyst | Acme Corp | 2019 - 2021\n- Cut test time   by 40%` + TAIL));
    expect(draft.master.experience[0]!.bullets[0]!.text).toBe('Cut test time by 40%');
  });
});

describe('PDF columns', () => {
  /** A one-page PDF where each row is a list of [x, text] cells on one baseline (right-aligned columns). */
  async function pdf(rows: Array<Array<[number, string]>>): Promise<Uint8Array> {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([612, 792]);
    let y = 750;
    for (const row of rows) {
      for (const [x, text] of row) page.drawText(text, { x, y, size: 10, font });
      y -= 14;
    }
    return doc.save();
  }

  it('a right-aligned city or date column stays a separate cell, so the employer is found', async () => {
    const lines = await pdfLines(
      await pdf([
        [[43, 'Maria Lopez']],
        [[43, 'Dallas, TX | maria@example.com | 214-555-0100']],
        [[43, 'EXPERIENCE']],
        [[43, 'Software Engineer'], [470, 'Jun 2020 – Present']],
        [[43, 'Acme Corp'], [490, 'San Francisco, CA']],
        [[59, '• Built the billing service used by 2 million customers']],
        [[43, 'SKILLS']],
        [[43, 'Tools: Playwright, Jest']],
      ]),
    );
    expect(lines.find((l) => l.text.startsWith('Acme'))!.text).toBe('Acme Corp San Francisco, CA'); // text unchanged
    const [role] = parseResume(lines).master.experience;
    expect([role!.title, role!.company, role!.location, role!.start, role!.end]).toEqual([
      'Software Engineer',
      'Acme Corp',
      'San Francisco, CA',
      '2020-06',
      'present',
    ]);
  });
});

describe('order of title and employer', () => {
  it('does not swap when the second part is an employer that happens to contain a job word', () => {
    expect(roles(`Crew Member | Tech Corp | Austin, TX | 2019 - 2021\n- Opened the store`)).toEqual([['Crew Member', 'Tech Corp', 'Austin, TX', '2019', '2021']]);
  });
});
