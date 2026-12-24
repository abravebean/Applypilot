import { parseResume } from '@applypilot/core/onboard/parse-resume.ts';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { docxLines } from '../src/docx.ts';

/** One made-up resume in twelve Word layouts: tabs, sidebars and labels in tables, columns, line breaks, hidden text, and contact details in the page header or footer. */
const DIR = new URL('./fixtures/resume-docx/', import.meta.url);

describe('Word resume layouts', () => {
  it.each(readdirSync(DIR))('%s', async (f) => {
    const d = parseResume(await docxLines(new Uint8Array(readFileSync(new URL(f, DIR)))));
    expect([d.name.toLowerCase(), d.email, d.phone, d.location]).toEqual(['maya torres', 'maya.torres@example.com', '(510) 555-0142', 'Oakland, CA']);
    expect(d.master.experience.map((e) => [e.title, e.company, e.location, e.start, e.end, e.bullets.map((b) => b.text.split(' ').length)])).toEqual([
      ['Shift Supervisor', 'Blue Bottle Coffee', 'Oakland, CA', '2021-03', 'present', [18, 7, 9]],
      ['Barista', 'Peet’s Coffee', 'Berkeley, CA', '2018-06', '2021-02', [5, 9]],
    ]);
    expect(d.master.skills.flatMap((s) => s.items)).toEqual(['Cash handling', 'Team leadership', 'Food safety', 'Inventory', 'Spanish']);
    expect(d.master.education.map((e) => e.line)).toEqual(['Associate of Arts, Business', 'Laney College']);
  });
});
