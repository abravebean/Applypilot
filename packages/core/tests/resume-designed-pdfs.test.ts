import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { parseResume, pdfLines, type ResumeLine } from '../src/onboard/parse-resume.ts';

/** A one-page PDF with each piece of text drawn where a template would put it: [text, x, y from the top, size, bold]. */
type Piece = [text: string, x: number, y: number, size?: number, bold?: boolean];
async function pdfOf(pieces: Piece[]) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  const [plain, bold] = [await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold)];
  for (const [text, x, y, size = 10, heavy] of pieces) page.drawText(text, { x, y: 792 - y, size, font: heavy ? bold : plain });
  return parseResume(await pdfLines(await doc.save())).master;
}
const top: Piece[] = [['Ana Cole', 40, 40, 22, true], ['Tulsa, OK | (555) 555-0101 | ana@example.com', 40, 60]];
const lines = (ls: Array<Partial<ResumeLine> & { text: string }>) => parseResume(ls.map((l) => ({ x: 40, size: 10, style: 'a', ...l }))).master;
const jobs = (m: Awaited<ReturnType<typeof pdfOf>>) => m.experience.map((e) => [e.title, e.company, e.start, e.end, e.bullets.map((b) => b.text)]);

describe('PDF templates that draw no bullet marks', () => {
  it('starts the next job where the lines come back out to the left', async () => {
    const m = await pdfOf([...top, ['EXPERIENCE', 40, 90, 12, true], ['Data Analyst', 40, 110], ['2023-01 - Present', 40, 124], ['Built 20 dashboards used by 300 people in four offices', 70, 138], ['Wrote queries over two billion rows for the sales team', 70, 152], ['Business Intelligence Intern', 40, 166], ['2022-05 - 2022-08', 40, 180], ['Automated a weekly report that took a day by hand', 70, 194]]);
    expect(jobs(m)).toEqual([
      ['Data Analyst', '', '2023-01', 'present', ['Built 20 dashboards used by 300 people in four offices', 'Wrote queries over two billion rows for the sales team']],
      ['Business Intelligence Intern', '', '2022-05', '2022-08', ['Automated a weekly report that took a day by hand']],
    ]);
  });
  it('reads dates set a few points off the job’s own line', async () => {
    const m = await pdfOf([...top, ['EXPERIENCE', 40, 90, 12, true], ['May 2021 - Present', 480, 108, 9], ['Line Cook, Example Grill', 40, 112, 12, true], ['Cooked 180 covers a night', 60, 126], ['Jun 2019 - Apr 2021', 480, 146, 9], ['Dishwasher, Sample Diner', 40, 150, 12, true], ['Washed dishes for 90 seats', 60, 164]]);
    expect(jobs(m).map((j) => j.slice(0, 4))).toEqual([['Line Cook', 'Example Grill', '2021-05', 'present'], ['Dishwasher', 'Sample Diner', '2019-06', '2021-04']]);
  });
  // Every point fits on one line and nearly fills it, so nothing on the page shows where the rest of a point would stand.
  it.each([['a little left of the bullets', 47], ['level with the bullets', 40]])('a title in bold %s is the next job, not the rest of the point above', async (_, bullet) => {
    const long = (s: string) => `• ${s} for the whole office, and wrote down each step so others could do it`;
    const m = await pdfOf([...top, ['EXPERIENCE', 40, 90, 11, true], ['Payroll Clerk', 40, 110, 10, true], ['Blue Harbor Foods | Tulsa, OK | Feb 2022 – Present', 40, 123], [long('Paid 240 people in four towns every two weeks'), bullet, 136], [long('Moved nine years of timesheets to one system'), bullet, 149],
      ['IT Support', 40, 165, 10, true], ['Lakeside Community Services | Reno, NV | Apr 2020 – Jan 2022', 40, 178], [long('Set up laptops and phones for new teachers'), bullet, 191],
      ['Office Assistant', 40, 207, 10, true], ['GreenLeaf | Salem, OR | Jun 2017 – Mar 2020', 40, 220], [long('Booked rooms, travel and lunches for 30 staff'), bullet, 233]]);
    expect(m.experience.map((e) => [e.title, e.company, e.bullets.length])).toEqual([['Payroll Clerk', 'Blue Harbor Foods', 2], ['IT Support', 'Lakeside Community Services', 1], ['Office Assistant', 'GreenLeaf', 1]]);
    expect(m.experience[0]!.bullets.at(-1)!.text).toMatch(/could do it$/);
  });
  it('tells the employer from the title by the change of type', async () => {
    const m = await pdfOf([...top, ['EXPERIENCE', 40, 90, 12, true], ['Senior Accountant', 40, 110, 10, true], [', Peachtree Row', 131, 110], ['Sep 2021 - Present', 40, 124], ['Closed the books in five days', 60, 138]]);
    expect(m.experience[0]).toMatchObject({ title: 'Senior Accountant', company: 'Peachtree Row' });
  });
});

describe('dates as templates print them', () => {
  const read = (...dates: string[]) => lines([{ text: 'Ana Cole', size: 20 }, { text: 'ana@example.com' }, { text: 'Experience', size: 14 }, { text: 'Cook' }, ...dates.map((text) => ({ text })), { text: '• Cooked for 200 guests a night' }]).experience[0]!;
  it('an open range is a job still held, and a range may have no dash or be on two lines', () => {
    expect(read('2021-09 —')).toMatchObject({ start: '2021-09', end: 'present' });
    expect(read('September 2021 Present')).toMatchObject({ start: '2021-09', end: 'present' });
    expect(read('2017', '2019')).toMatchObject({ start: '2017', end: '2019' });
  });
  it('a range cut by a narrow column is put back together', () => {
    const m = lines([{ text: 'Ana Cole', size: 20 }, { text: 'Experience', size: 14 }, { text: 'Example Grill — Tulsa, OK' }, { text: 'Line Cook (March 2017 – September' }, { text: '2020)' }, { text: '• Cooked for 200 guests a night' }]);
    expect(m.experience).toHaveLength(1);
    expect(m.experience[0]).toMatchObject({ title: 'Line Cook', company: 'Example Grill', start: '2017-03', end: '2020-09' });
  });
  it('dates over each school go with that school', () => {
    const m = lines([{ text: 'Ana Cole', size: 20 }, { text: 'Education', size: 14 }, { text: '08/2017 - 05/2018' }, { text: 'Example State University' }, { text: 'Master of Accountancy' }, { text: '08/2013 - 05/2017' }, { text: 'Sample College' }, { text: 'BBA Accounting' }]);
    expect(m.education.map((e) => [e.line, e.detail])).toEqual([['Example State University', '08/2017 - 05/2018'], ['Master of Accountancy', undefined], ['Sample College', '08/2013 - 05/2017'], ['BBA Accounting', undefined]]);
  });
});

describe('sections and contact details', () => {
  it('an empty section before the jobs does not stop the reading', () => {
    expect(() => lines([{ text: 'Ana Cole', size: 20 }, { text: 'Work Experience', size: 14 }, { text: 'Projects', size: 14 }, { text: 'Trail Finder' }])).not.toThrow();
  });
  it('a skill in capitals, or named like a section, is a skill', () => {
    const m = lines([{ text: 'Ana Cole', size: 20 }, { text: 'SKILLS' }, { text: 'GAAP' }, { text: 'knife skills' }, { text: 'Excel' }, { text: 'EXPERIENCE' }, { text: 'Accountant, Jan 2020 - Present' }, { text: '• Closed the books' }]);
    expect(m.skills.flatMap((s) => s.items)).toEqual(['GAAP', 'knife skills', 'Excel']);
  });
  it('a city, phone and email under "About" are the person’s own', () => {
    const m = lines([{ text: 'Ana Cole', size: 20 }, { text: 'About', size: 14 }, { text: 'ATLANTA, GA' }, { text: 'ana@example.co' }, { text: 'm' }, { text: 'Summary', size: 14 }, { text: 'Cook with ten years on the grill.' }]);
    expect(m.contact).toMatchObject({ location: 'ATLANTA, GA', email: 'ana@example.com' });
    expect(m.summaries[0]!.text).toBe('Cook with ten years on the grill.');
  });
  it('a name with the job beside it is the name alone', () => {
    expect(lines([{ text: 'Mei Chen, Data Analyst', size: 20 }, { text: 'mei@example.com' }]).contact).toMatchObject({ name: 'Mei Chen', headline: 'Data Analyst' });
  });
});
