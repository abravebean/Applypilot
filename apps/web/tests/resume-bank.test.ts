/**
 * The made-up people of ./resume-bank in 560 more formats, as Word files and pasted text, read without a browser. The 60 put
 * through the site itself, PDFs too, are in ui/resume-bank.
 */
import { docxLines } from '../src/docx.ts';
import { parseResume, textLines } from '@applypilot/core/onboard/parse-resume.ts';
import { expect, it } from 'vitest';
import { combinations } from './resume-bank/bank.ts';
import { mistakes } from './resume-bank/check.ts';
import { asText, asWord } from './resume-bank/formats.ts';

it.each(['word', 'text'] as const)('reads every fact of 280 resumes: %s', async (as) => {
  const wrong: string[] = [];
  const all = combinations(0).filter((c) => c.format.as === as);
  for (const { person, format } of all) {
    const lines = as === 'word' ? await docxLines(asWord(person, format)) : textLines(asText(person, format));
    const found = mistakes(person, parseResume(lines));
    if (found.length) wrong.push(`${person.name} ${JSON.stringify(format)}: ${found.join('; ')}`);
  }
  expect(all).toHaveLength(280);
  expect(wrong).toEqual([]);
});
