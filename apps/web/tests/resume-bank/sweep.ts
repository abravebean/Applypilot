/**
 * Reads every person in every way of writing a job, as a PDF, a Word file and pasted text (840 resumes, a few seconds), and
 * prints what came back wrong. Run it after a change to how resumes are read; another number gives other combinations:
 *   node apps/web/tests/resume-bank/sweep.ts 1000
 */
import { docxLines } from '../../src/docx.ts';
import { parseResume, pdfLines, textLines } from '@applypilot/core/onboard/parse-resume.ts';
import { chromium } from 'playwright';
import { combinations } from './bank.ts';
import { mistakes } from './check.ts';
import { asHtml, asText, asWord } from './formats.ts';

const all = combinations(Number(process.argv[2] ?? 0));
const todo = [...all];
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
let wrong = 0;
await Promise.all(
  Array.from({ length: 5 }, async () => {
    const page = await browser.newPage();
    for (let next = todo.pop(); next; next = todo.pop()) {
      const { person, format } = next;
      let lines;
      if (format.as === 'pdf') {
        await page.setContent(asHtml(person, format));
        lines = await pdfLines(new Uint8Array(await page.pdf({ preferCSSPageSize: true })));
      } else lines = format.as === 'word' ? await docxLines(asWord(person, format)) : textLines(asText(person, format));
      const found = mistakes(person, parseResume(lines));
      if (found.length) console.log(`${person.name} ${JSON.stringify(format)}\n  ${found.join('\n  ')}`);
      wrong += Number(found.length > 0);
    }
  }),
);
await browser.close();
console.log(`${all.length} resumes read, ${wrong} with a mistake.`);
