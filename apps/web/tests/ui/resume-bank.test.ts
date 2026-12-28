/**
 * 60 made-up resumes, no two laid out alike, each put into the real site the way a person would: as a PDF, as a Word file or
 * pasted. The resume the site then saves is compared with the person's own facts: name, contact, every job with its employer,
 * place, dates and points, every skill, school and certificate. A new resume is a line in ../resume-bank/bank.ts.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright';
import { BANK } from '../resume-bank/bank.ts';
import { mistakes } from '../resume-bank/check.ts';
import { asHtml, asText, asWord } from '../resume-bank/formats.ts';
import { launch, listReady, open } from './browser.ts';

let browser: Browser;
/** Only Chromium can print a PDF, whichever browser the site is tested in. */
let printer: Browser;
beforeAll(async () => {
  [browser, printer] = await Promise.all([launch(), chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})]);
});
afterAll(async () => {
  await Promise.all([browser?.close(), printer?.close()]);
});

const KINDS = { pdf: 'a PDF', word: 'a Word file', text: 'pasted' } as const;

const PDF = 'application/pdf';
const printed = async (html: string) => {
  const sheet = await printer.newPage();
  await sheet.setContent(html);
  const file = Buffer.from(await sheet.pdf({ preferCSSPageSize: true }));
  await sheet.close();
  return file;
};

describe('60 resumes in 60 formats', () => {
  it('has at least 50 of them, and no two alike', () => {
    expect(BANK.length).toBeGreaterThanOrEqual(50);
    expect(new Set(BANK.map((b) => JSON.stringify(b.format))).size).toBe(BANK.length);
  });

  it.each(BANK.map((b, i) => ({ ...b, title: `${i + 1}. ${b.person.name}, ${KINDS[b.format.as]}: ${b.format.entry}, ${b.format.page} column, ${b.format.skills} skills` })))('$title', async ({ person, format }) => {
    const { page, clean } = await open(browser, '/resume/');
    try {
      if (format.as === 'text') {
        await page.click('summary:has-text("Paste")');
        await page.fill('#paste', asText(person, format));
        await page.click('#use-text');
      } else {
        const file = format.as === 'pdf' ? { name: 'resume.pdf', mimeType: PDF, buffer: await printed(asHtml(person, format)) } : { name: 'resume.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from(asWord(person, format)) };
        await page.setInputFiles('#pdf', file);
      }
      await page.waitForSelector('#review');
      // What the person sees first, then everything that is saved when they press the button.
      expect(await page.inputValue('input[name="c-name"]')).toBe(person.name);
      await page.click('text=Save and see matches');
      await page.waitForURL(/\/\?sort=match#near$/);
      const master = await page.evaluate(() => JSON.parse(localStorage.getItem('ap.resume.v1')!).master);
      expect(mistakes(person, { ...master.contact, master })).toEqual([]);
      await listReady(page);
      await clean();
    } finally {
      await page.context().close();
    }
  });

  // A section name nobody lists, centered under a point that fills its line: it was read as the end of that point, and what stood under it as jobs.
  it('keeps a centered section name apart from a point that fills its line', async () => {
    const { page, clean } = await open(browser, '/resume/');
    const point = 'Sorted, washed and shelved the glassware of nine classrooms before the first bell of every single school day, all through the year.';
    const html = `<style>@page { size: Letter; margin: 40px 52px } body { font: 13.3px "Liberation Serif", serif; margin: 0 } p, ul, h2 { margin: 0 } h1, h2 { text-align: center; font-size: 13.3px } ul { padding-left: 18px } div { display: flex; justify-content: space-between }</style>
<h1>Olive Tanaka</h1><p style="text-align:center">olive.tanaka@example.com | (503) 555-0144 | Salem, OR</p>
<h2>WORK EXPERIENCE</h2><div><b>Example Valley School</b><span>Salem, OR</span></div><div><i>Lab Assistant</i><span>March 2023 - Present</span></div>
<p style="white-space:nowrap">• Set out the week’s experiments for four teachers, and washed, dried and counted every beaker and flask again by the time they left.</p><p style="white-space:nowrap">• ${point.replace('nine classrooms', '<b>nine classrooms</b>')}</p>
<h2>BAKING CONTESTS</h2><div><b>Example County Fair, Home Baking and Preserves Pavilion</b><span>Salem, Oregon</span></div><div><i>Second place, rye bread</i><span>August 2024</span></div>
<h2>EDUCATION</h2><div><b>Example City College</b><span>Salem, OR</span></div><div><i>Associate of Science</i><span>June 2022</span></div>`;
    await page.setInputFiles('#pdf', { name: 'resume.pdf', mimeType: PDF, buffer: await printed(html) });
    await page.waitForSelector('#review');
    await page.click('text=Save and see matches');
    await page.waitForURL(/\/\?sort=match#near$/);
    const { experience } = (await page.evaluate(() => JSON.parse(localStorage.getItem('ap.resume.v1')!).master)) as Parameters<typeof mistakes>[1]['master'];
    expect(experience.map((e) => [e.title, e.company, e.bullets.at(-1)?.text])).toEqual([['Lab Assistant', 'Example Valley School', point]]);
    await listReady(page);
    await clean();
    await page.context().close();
  });
});
