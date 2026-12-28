import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { parseResume, pdfLines, textLines } from '../src/onboard/parse-resume.ts';
import { findSkills } from '../src/ranking/skills.ts';

/** Four things real one-page resumes do that were read wrong. Everyone and everything here is made up. */
type Piece = [text: string, x: number, y: number, size?: number, bold?: boolean];
async function pdfOf(pieces: Piece[]) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  const [plain, bold] = [await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold)];
  for (const [text, x, y, size = 10, heavy] of pieces) page.drawText(text, { x, y: 792 - y, size, font: heavy ? bold : plain });
  return parseResume(await pdfLines(await doc.save()));
}
const top: Piece[] = [['Nadia Brooks', 40, 40, 22, true], ['Omaha, NE | (555) 555-0144 | nadia@example.com', 40, 60]];

describe('work for clients under one employer', () => {
  const consulting = (second: number): Piece[] => [
    ...top,
    ['EXPERIENCE', 40, 90, 12, true],
    ['Senior Data Analyst', 40, 110, 11, true], ['May 2021 – Present', 470, 110],
    ['Northwind Consulting | Omaha, NE', 40, 124],
    ['Program Manager — Large Grocery Chain', second, 140, 10, true], ['Jul 2023 – Present', 470, 140],
    ['• Tracked a budget for 200 people', second, 154],
    ['Reporting Analyst— Regional Bank', second, 170, 10, true], ['May 2021 – Jul 2023', 470, 170],
    ['• Built dashboards for the loan team', second, 184],
    ['Teaching Assistant', 40, 200, 11, true], ['Jan 2020 – May 2021', 470, 200],
    ['Example University | Lincoln, NE', 40, 214],
    ['• Graded homework for 90 students', second, 228],
  ];
  it('stays at the employer, with the client beside it', async () => {
    const d = await pdfOf(consulting(56));
    expect(d.master.experience.map((e) => [e.title, e.company, e.detail ?? '', e.bullets.length])).toEqual([
      ['Senior Data Analyst', 'Northwind Consulting', '', 0],
      ['Program Manager', 'Northwind Consulting', 'Large Grocery Chain', 1],
      ['Reporting Analyst', 'Northwind Consulting', 'Regional Bank', 1],
      ['Teaching Assistant', 'Example University', '', 1],
    ]);
    expect(d.warnings.filter((w) => /no points/.test(w))).toEqual([]);
  });
  it('a second job at the same edge keeps its own employer', async () => {
    const d = await pdfOf(consulting(40));
    expect(d.master.experience.map((e) => e.company)).toEqual(['Northwind Consulting', 'Large Grocery Chain', 'Regional Bank', 'Example University']);
  });
});

describe('a point that wraps right before its own dash', () => {
  it('is one point in a PDF', async () => {
    const d = await pdfOf([
      ...top, ['EXPERIENCE', 40, 90, 12, true], ['Office Manager, Example Dental Clinic', 40, 110, 10, true], ['Mar 2020 – Present', 410, 110],
      ['• Built the monthly report that the owners and both dentists read before they plan staff and orders', 50, 124],
      ['— cut the time to make it from two days to one hour', 61, 137],
      ['• Ordered supplies for three rooms', 50, 150],
    ]);
    expect(d.master.experience[0]!.bullets.map((b) => b.text)).toEqual([
      'Built the monthly report that the owners and both dentists read before they plan staff and orders — cut the time to make it from two days to one hour',
      'Ordered supplies for three rooms',
    ]);
  });
  it('is one point when pasted, and short points marked with dashes stay apart', () => {
    const points = (text: string) => parseResume(textLines(`Nadia Brooks\nnadia@example.com\nEXPERIENCE\nOffice Manager, Example Dental Clinic\nMar 2020 - Present\n${text}`)).master.experience[0]!.bullets.map((b) => b.text);
    expect(points('• Built the monthly report that both dentists read before they plan\n— cut the time to make it to one hour')).toHaveLength(1);
    expect(points('• Ran the front desk\n— answered phones\n— booked visits')).toHaveLength(3);
    expect(points('— answered phones and wrote down each message for the two dentists on site\n— booked visits')).toHaveLength(2);
  });
});

it('two groups of skills side by side on one line are two groups', async () => {
  const d = await pdfOf([...top, ['SKILLS', 40, 90, 12, true], ['Design: Figma, SolidWorks', 40, 110], ['Shop: Arduino, 3D Printing', 260, 110], ['Office: Excel, Word', 40, 124]]);
  expect(d.master.skills).toEqual([
    { category: 'Design', items: ['Figma', 'SolidWorks'] },
    { category: 'Shop', items: ['Arduino', '3D Printing'] },
    { category: 'Office', items: ['Excel', 'Word'] },
  ]);
});

it('a product or course that shares a name is not the better known one', () => {
  expect([...findSkills('Microsoft Copilot')]).not.toContain('github copilot');
  expect([...findSkills('GitHub Copilot, Copilot')]).toContain('github copilot');
  expect([...findSkills('CFA Institute Investment Foundations Certificate')]).not.toContain('cfa');
  expect([...findSkills('CFA charterholder')]).toContain('cfa');
});
