import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseResume, pdfLines, textLines } from '../src/onboard/parse-resume.ts';

/** The same made-up resume in twenty-four designs (see fixtures/resume-pdfs/designs.cjs; "word-" ones were saved as PDF from Word files): every one must read the same. */
const DIR = new URL('./fixtures/resume-pdfs/', import.meta.url);
const read = async (f: string) => parseResume(await pdfLines(new Uint8Array(readFileSync(new URL(f, DIR)))));

describe('PDF resume designs', () => {
  const files = readdirSync(DIR).filter((f) => f.endsWith('.pdf'));
  it('are all here', () => expect(files).toHaveLength(24));

  it.each(files)('%s', async (f) => {
    const d = await read(f);
    expect([d.name.toLowerCase(), d.email, d.phone.replace(/\D/g, ''), d.location.replace('California', 'CA')]).toEqual(['maya torres', 'maya.torres@example.com', '5105550142', 'Oakland, CA']);
    expect(d.master.experience.slice(0, 2).map((e) => [e.title.toLowerCase(), e.company, e.location, e.start, e.end, e.bullets.map((b) => b.text.split(' ').length)])).toEqual([
      ['shift supervisor', 'Blue Bottle Coffee', 'Oakland, CA', '2021-03', 'present', [18, 7, 9]],
      ['barista', 'Peet’s Coffee', 'Berkeley, CA', '2018-06', '2021-02', [5, 9]],
    ]);
    expect(d.master.experience).toHaveLength(f === 'labels2page.pdf' ? 4 : 2);
    expect(d.master.skills.flatMap((s) => s.items)).toEqual(expect.arrayContaining(['Cash handling', 'Food safety', 'Inventory', 'Spanish']));
    expect(d.master.skills.flatMap((s) => s.items).filter((s) => /%|\//.test(s))).toEqual([]);
    expect(d.master.education.map((e) => `${e.line} ${e.detail ?? ''}`).join(' ')).toMatch(/Associate of Arts, Business.*Laney College|Laney College.*Associate of Arts, Business/);
    // Section names come back as words, not spaced letters or decorations.
    for (const s of d.master.sections!) expect(s.heading).toMatch(/^[A-Za-z]{4,}(?: [A-Za-z]+)*$/);
  });

  it('a slash inside a title is not a separator', () => {
    const m = parseResume(textLines('Sam Lee\nsam@example.com\n\nEXPERIENCE\nServer / Bartender | Corner Grill | Mesa, AZ | 2020 - 2022\n- Served 12 tables a night')).master;
    expect(m.experience.map((e) => [e.title, e.company, e.location])).toEqual([['Server / Bartender', 'Corner Grill', 'Mesa, AZ']]);
  });
});
