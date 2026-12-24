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

  it('dates in brackets leave no empty brackets behind in the title or employer', () => {
    const text = `Summer Intern | Pine Co. (Jun 2017 - Aug 2017)
- Filed reports
Cashier, Corner Mart [2015 - 2016]
- Ran the register`;
    const got = roles(text);
    expect(got[0]).toEqual(['Summer Intern', 'Pine Co.', null, '2017-06', '2017-08']);
    expect(got[1]!.slice(0, 2)).toEqual(['Cashier', 'Corner Mart']);
    expect(got.flat().join(' ')).not.toMatch(/[([]\s*[)\]]/);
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

const body = (loc: string) => `${loc}
SUMMARY
Tester.
WORK EXPERIENCE
QA Analyst | Acme Corp | Vancouver, BC | 2020 - 2022
- Wrote tests
`;
const parse = (t: string) => parseResume(textLines(t));

describe('header location', () => {
  it('uses the header line, never a job location', () => {
    expect(parse(body('Maria Lopez\nDallas, TX | maria@example.com')).location).toBe('Dallas, TX');
  });
  it('keeps a Canadian province as given', () => {
    expect(parse(body('Maria Lopez\nToronto, ON | maria@example.com | 416-555-0100')).location).toBe('Toronto, ON');
    expect(parse(body('Maria Lopez\nVancouver, British Columbia | maria@example.com')).location).toBe('Vancouver, British Columbia');
    expect(parse(body('Maria Lopez\nmaria@example.com | Toronto, Ontario, Canada')).location).toBe('Toronto, Ontario, Canada');
  });
  it('is empty (with a warning) when the header has none, even though a job lists a city', () => {
    const d = parse(body('Maria Lopez\nmaria@example.com | 416-555-0100'));
    expect(d.location).toBe('');
    expect(d.master.experience[0]!.location).toBe('Vancouver, BC');
    expect(d.warnings.join(' ')).toMatch(/location/);
  });
});

describe('CV-style resumes', () => {
  const cv = `CURRICULUM VITAE
Dr. Priya Nair
Montreal, Quebec | priya@example.com | 514-555-0101
PROFILE:
Researcher in software testing.
Professional Experience:
Research Engineer | Uni Labs | Boston, MA | 2019 - 2023
- Built a test harness
Academic Projects
Flaky Test Finder
- Wrote a detector in Python
Core Competencies
Languages: Python, Java
Education and Training
University of Montreal, PhD Computer Science
2015 - 2019
GPA: 3.9
McGill University, BSc Computer Science
Awards
Best paper 2020`;
  it('does not take the title line as the name, and reads the variant headers', () => {
    const d = parse(cv);
    expect(d.name).toBe('Dr. Priya Nair');
    expect(d.location).toBe('Montreal, Quebec');
    expect(d.master.experience.map((e) => e.company)).toEqual(['Uni Labs']);
    expect(d.master.projects.map((p) => p.name)).toEqual(['Flaky Test Finder']);
    expect(d.master.skills).toEqual([{ category: 'Languages', items: ['Python', 'Java'] }]);
    expect(d.master.summaries[0]!.text).toBe('Researcher in software testing.');
  });
  it('keeps education lines word for word, with dates and GPA attached to their school', () => {
    expect(parse(cv).master.education).toEqual([
      { line: 'University of Montreal, PhD Computer Science', detail: '2015 - 2019 | GPA: 3.9' },
      { line: 'McGill University, BSc Computer Science' },
    ]);
  });
  it.each(['Employment History', 'Work History', 'Experience', 'WORK EXPERIENCE:', '2. Professional Experience'])('"%s" is the experience heading', (h) => {
    const d = parse(`Sam Lee\nsam@example.com\n${h}\nQA Analyst | Acme Corp | 2020 - 2022\n- Wrote tests`);
    expect(d.master.experience).toHaveLength(1);
  });
  it.each(['Technical Skills', 'Core Competencies', 'SKILLS:'])('"%s" is the skills heading', (h) => {
    expect(parse(`Sam Lee\nsam@example.com\n${h}\nTesting: Selenium, Postman`).master.skills[0]!.items).toEqual(['Selenium', 'Postman']);
  });
  it.each(['Education', 'Education and Training', 'Academic Background', 'EDUCATION:'])('"%s" is the education heading', (h) => {
    expect(parse(`Sam Lee\nsam@example.com\n${h}\nState University, BS Biology, 2019`).master.education).toEqual([{ line: 'State University, BS Biology, 2019' }]);
  });
});

describe('licenses and certifications', () => {
  it('under a certifications heading every line is one, with or without the word "certified"', () => {
    const d = parse('Dana Cruz\ndana@example.com\nCertifications\nBLS\nACLS (American Heart Association)\nCDL Class A\nCertificate in Phlebotomy, Lakeside Community College');
    expect(d.master.certifications).toEqual(['BLS', 'ACLS (American Heart Association)', 'CDL Class A']);
    expect(d.master.education.map((e) => e.line)).toEqual(['Certificate in Phlebotomy, Lakeside Community College']);
  });

  it('under education, a line that names a license and no degree is a certification', () => {
    const d = parse('Dana Cruz\ndana@example.com\nEducation\nB.S. Accounting, State University\nCPA, State of Ohio\nB.S. Nursing with RN preparation');
    expect(d.master.certifications).toEqual(['CPA, State of Ohio']);
    expect(d.master.education.map((e) => e.line)).toEqual(['B.S. Accounting, State University', 'B.S. Nursing with RN preparation']);
  });
});

describe('small slips found in Word resumes', () => {
  it('a zip code above the phone is not its first digit', () => {
    expect(parseResume(textLines('Sam Rivera\nPortland, OR 97201\n503-555-0161\nsam@example.com\nSKILLS\nExcel')).phone).toBe('503-555-0161');
    expect(parseResume(textLines('Sam Rivera\n1 503-555-0161 | sam@example.com\nSKILLS\nExcel')).phone).toBe('1 503-555-0161');
  });

  it('"Title, Employer" with no city: only a name that is plainly a business', () => {
    const at = (header: string) => roles(`${header}\nMar 2021 - Present\n- Led a team of 24`)[0]!.slice(0, 2);
    expect(at('Operations Manager, Bright Harbor Foods')).toEqual(['Operations Manager', 'Bright Harbor Foods']);
    expect(at('Director, Human Services')[1]).toBe('');
    expect(at('Barista, Boston')[1]).toBe('');
  });
});

it('two roles on one line are two jobs at that employer, with the points under the later one', () => {
  const text = 'Target — San Jose, CA — Team Lead (Nov 2021–Present); Cashier (Sep 2019–Nov 2021)\n- Lead 12 team members on closing shifts\n- Count tills and make deposits\nBoba Bliss — San Jose, CA — Barista (Summer 2018)\n- Made drinks and handled cash';
  expect(roles(text)).toEqual([
    ['Team Lead', 'Target', 'San Jose, CA', '2021-11', 'present'],
    ['Cashier', 'Target', 'San Jose, CA', '2019-09', '2021-11'],
    ['Barista', 'Boba Bliss', 'San Jose, CA', '2018', '2018'],
  ]);
  expect(parseResume(textLines(HEAD + text + TAIL)).master.experience.map((e) => e.bullets.length)).toEqual([2, 0, 1]);
});

describe('skills as people write them', () => {
  const skills = (text: string) => parseResume(textLines(`${HEAD}Nurse\nHope Hospital, Dallas, TX\n2020 - Present\n- Cared for 4 patients a shift\nSKILLS\n${text}`)).master.skills.map((s) => [s.category, s.items]);

  it('years or a level after a colon belong to the skill', () => {
    expect(skills('Excel - 8 years\nNetSuite: 5 years\nSpanish: Fluent')).toEqual([['Skills', ['Excel - 8 years', 'NetSuite: 5 years', 'Spanish: Fluent']]]);
    expect(skills('Tools: Excel, NetSuite\nLanguages: Spanish')).toEqual([['Tools', ['Excel', 'NetSuite']], ['Languages', ['Spanish']]]);
  });

  it('a sentence with a list in it stays whole, and a list loses its last "and"', () => {
    expect(skills('Proficient in Microsoft Excel, Word, and PowerPoint; experienced with NetSuite.\nAble to lift 50 pounds.')).toEqual([['Skills', ['Proficient in Microsoft Excel, Word, and PowerPoint', 'experienced with NetSuite', 'Able to lift 50 pounds']]]);
    expect(skills('Inventory, scheduling, Office (Word, Excel), and customer service.')).toEqual([['Skills', ['Inventory', 'scheduling', 'Office (Word, Excel)', 'customer service']]]);
  });
});
