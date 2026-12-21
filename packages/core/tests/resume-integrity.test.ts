import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { parseResume, pdfLines, textLines, withOwnSections } from '../src/onboard/parse-resume.ts';
import { tailorConfig } from '../src/onboard/setup.ts';
import { selectResume } from '../src/tailoring/select.ts';
import { pageLayout } from '../src/tailoring/layout.ts';
import { validateResume } from '../src/tailoring/validator.ts';

// Made-up people and employers throughout.
const HEAD = `Jordan Vale
Austin, TX | jordan.vale@example.com | 512-555-0101
SUMMARY
Engineer who ships billing software.
SKILLS
Languages: TypeScript, Go
`;
const master = (text: string) => parseResume(textLines(text)).master;
const job = { title: 'Software Engineer', descriptionText: 'TypeScript and Go for billing.' };
const tailored = (text: string) => {
  const m = master(text);
  const r = selectResume(m, job, { maxBulletsPerRole: 4 }).resume;
  expect(validateResume(r, m, tailorConfig(m, ['Software Engineer']).rules.resume_rules)).toEqual([]);
  return r;
};

describe('two roles at one employer, the employer written once', () => {
  const TEXT = `${HEAD}EXPERIENCE
Maplewood Software | Austin, TX
Senior Engineer | Jan 2022 - Present
- Led the billing rewrite
Software Engineer | Jun 2019 - Dec 2021
- Built the invoice API
Juniper Bank | Dallas, TX
Analyst | 2017 - 2019
- Reconciled 400 accounts a month
`;

  it('the second role keeps the employer (and its city) instead of an empty company', () => {
    const d = parseResume(textLines(TEXT));
    expect(d.master.experience.map((e) => [e.title, e.company, e.location, e.start, e.end])).toEqual([
      ['Senior Engineer', 'Maplewood Software', 'Austin, TX', '2022-01', 'present'],
      ['Software Engineer', 'Maplewood Software', 'Austin, TX', '2019-06', '2021-12'],
      ['Analyst', 'Juniper Bank', 'Dallas, TX', '2017', '2019'],
    ]);
    expect(d.warnings.filter((w) => /company/.test(w))).toEqual([]);
  });

  it('the tailored resume prints the employer on both roles', () => {
    expect(tailored(TEXT).experience.map((e) => e.company)).toEqual(['Maplewood Software', 'Maplewood Software', 'Juniper Bank']);
  });

  it('a role whose employer was never named still says so, and borrows nothing', () => {
    const d = parseResume(textLines(`${HEAD}EXPERIENCE\nSoftware Engineer | Jun 2019 - Dec 2021\n- Built the invoice API\n`));
    expect(d.master.experience[0]!.company).toBe('');
    expect(d.warnings.some((w) => /company/.test(w))).toBe(true);
  });
});

describe('bullet glyphs from Word and design templates', () => {
  it('"o", "◆", "➤", "❖", "▸", "✔" and "1." bullets stay bullets of their role', () => {
    const m = master(`${HEAD}EXPERIENCE
Engineer | Pinecone Labs | Jan 2020 - Present
o Cut page load time by 30%
◆ Moved billing to Go
➤ Wrote the release checklist
❖ Ran the on-call rotation
▸ Mentored two interns
✔ Shipped the invoice export
1. Planned the data migration
`);
    expect(m.experience).toHaveLength(1);
    expect(m.experience[0]!.bullets.map((b) => b.text)).toEqual([
      'Cut page load time by 30%',
      'Moved billing to Go',
      'Wrote the release checklist',
      'Ran the on-call rotation',
      'Mentored two interns',
      'Shipped the invoice export',
      'Planned the data migration',
    ]);
  });
});

describe('graduation date, GPA and honors', () => {
  const TEXT = `${HEAD}EXPERIENCE
Engineer | Pinecone Labs | Jan 2020 - Present
- Built the invoice API
EDUCATION
Lakeview University, M.S. Computer Science
May 2019
GPA: 3.9/4.0
Lakeview University, B.S. Mathematics
May 2017
Summa Cum Laude
`;

  it('stay beside their school on a tailored resume, both degrees apart', () => {
    const education = pageLayout(tailored(TEXT)).find((s) => s.kind === 'education')!;
    expect(education.lines!.map((l) => l.text)).toEqual([
      'Lakeview University, M.S. Computer Science | May 2019 | GPA: 3.9/4.0',
      'Lakeview University, B.S. Mathematics | May 2017 | Summa Cum Laude',
    ]);
  });
});

describe('headings the resume names its own way', () => {
  const after = (heading: string) =>
    master(`${HEAD}EXPERIENCE
Engineer | Pinecone Labs | Jan 2020 - Present
- Built the invoice API
${heading}
Line under the heading | Cedar Co | 2018 - 2019
- Did the thing
`);

  it.each([
    ['PROJECT EXPERIENCE', 'projects'],
    ['INTERNSHIPS', 'experience'],
    ['MILITARY EXPERIENCE', 'experience'],
    ['KEY ACHIEVEMENTS', 'other'],
    ['HIGHLIGHTS', 'other'],
    ['QUALIFICATIONS', 'other'],
    ['TRAINING', 'other'],
    ['E X P E R I E N C E', 'experience'],
  ])('"%s" starts a section of its own, never a role under the one above', (heading, kind) => {
    const m = after(heading);
    expect(m.sections!.at(-1)).toMatchObject({ heading, kind });
    expect(m.experience[0]!.title).toBe('Engineer');
    expect(m.experience.every((e) => e.title !== heading && !e.title.includes(heading))).toBe(true);
  });
});

describe('a two-column PDF (sidebar beside the main column)', () => {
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

  it('reads the sidebar and the main column apart, so neither is merged into the other', async () => {
    const lines = await pdfLines(
      await pdf([
        [[220, 'Jordan Vale']],
        [[160, 'Austin, TX | jordan.vale@example.com | 512-555-0101']],
        [[40, 'SKILLS'], [220, 'SUMMARY']],
        [[40, 'Languages: TypeScript, Go'], [220, 'Engineer who ships billing software.']],
        [[40, 'Tools: Docker, Git'], [220, 'EXPERIENCE']],
        [[40, 'EDUCATION'], [220, 'Engineer | Pinecone Labs | Jan 2020 - Present']],
        [[40, 'Lakeview University, B.S. Math'], [230, '• Built the invoice API used by 300 shops']],
        [[40, 'CERTIFICATIONS'], [230, '• Cut page load time by 30%']],
        [[40, 'AWS Cloud Practitioner'], [220, 'Analyst | Cedar Co | 2018 - 2019']],
        [[230, '• Reconciled 400 accounts a month']],
      ]),
    );
    const m = parseResume(lines).master;
    expect(m.sections!.map((s) => s.heading)).toEqual(['SKILLS', 'EDUCATION', 'CERTIFICATIONS', 'SUMMARY', 'EXPERIENCE']);
    expect(m.skills).toEqual([
      { category: 'Languages', items: ['TypeScript', 'Go'] },
      { category: 'Tools', items: ['Docker', 'Git'] },
    ]);
    expect(m.education).toEqual([{ line: 'Lakeview University, B.S. Math' }]);
    expect(m.certifications).toEqual(['AWS Cloud Practitioner']);
    expect(m.summaries[0]!.text).toBe('Engineer who ships billing software.');
    expect(m.experience.map((e) => [e.title, e.company, e.bullets.map((b) => b.text)])).toEqual([
      ['Engineer', 'Pinecone Labs', ['Built the invoice API used by 300 shops', 'Cut page load time by 30%']],
      ['Analyst', 'Cedar Co', ['Reconciled 400 accounts a month']],
    ]);
  });

  it('a one-column resume with dates on the right is still read row by row', async () => {
    const lines = await pdfLines(
      await pdf([
        [[40, 'Jordan Vale']],
        [[40, 'Austin, TX | jordan.vale@example.com | 512-555-0101']],
        [[40, 'EXPERIENCE']],
        [[40, 'Engineer | Pinecone Labs'], [470, 'Jan 2020 – Present']],
        [[50, '• Built the invoice API']],
        [[40, 'SKILLS']],
        [[40, 'Languages: TypeScript, Go']],
      ]),
    );
    const [role] = parseResume(lines).master.experience;
    expect([role!.title, role!.company, role!.start, role!.end]).toEqual(['Engineer', 'Pinecone Labs', '2020-01', 'present']);
  });
});

describe('a resume saved before it kept its own sections', () => {
  const TEXT = `${HEAD}EXPERIENCE
Engineer | Pinecone Labs | Jan 2020 - Present
- Built the invoice API
CLUBS
Chess Club, Treasurer
- Ran the club budget
CERTIFICATIONS
AWS Cloud Practitioner
`;

  it('gets its own headings back from the text saved with it', () => {
    const { sections: _, ...old } = master(TEXT);
    const now = withOwnSections(old, TEXT);
    expect(now.sections!.map((s) => s.heading)).toEqual(['SUMMARY', 'SKILLS', 'EXPERIENCE', 'CLUBS', 'CERTIFICATIONS']);
    // Everything else is the resume as it was saved.
    expect({ ...now, sections: undefined }).toEqual({ ...old, sections: undefined });
    const r = selectResume(now, job, { maxBulletsPerRole: 4 }).resume;
    expect(validateResume(r, now, tailorConfig(now, ['Engineer']).rules.resume_rules)).toEqual([]);
    expect(pageLayout(r).map((s) => s.heading)).toEqual(['SUMMARY', 'SKILLS', 'EXPERIENCE', 'CLUBS', 'CERTIFICATIONS']);
  });

  it('a resume that already has its sections, or no saved text, is left as it is', () => {
    const m = master(TEXT);
    expect(withOwnSections(m, 'SUMMARY\nOther words')).toBe(m);
    const { sections: _, ...old } = m;
    expect(withOwnSections(old, '')).toBe(old);
  });
});
