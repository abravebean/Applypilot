import { parseResume } from '@applypilot/core/onboard/parse-resume.ts';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { docxLines } from '../src/docx.ts';
import { docx } from './make-docx.ts';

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

it('a bold title and a plain employer after a comma are told apart', async () => {
  const p = (t: string) => `<w:p><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
  const job = (title: string, rest: string) => `<w:p><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">${title}</w:t></w:r><w:r><w:t xml:space="preserve">${rest}</w:t></w:r></w:p>`;
  const d = parseResume(await docxLines(docx(`<w:document><w:body>${p('Rosa Diaz')}${p('rosa@example.com')}${p('EXPERIENCE')}${job('Manager, Night Shift', ', Bluebird Foods, Tulsa, OK')}${p('Mar 2020 - Present')}${p('• Led a crew of nine packers on the night line')}${p('SKILLS')}${p('Forklift, Scheduling')}</w:body></w:document>`)));
  expect(d.master.experience.map((e) => [e.title, e.company, e.location])).toEqual([['Manager, Night Shift', 'Bluebird Foods', 'Tulsa, OK']]);
});

it('a word that links to a profile, an email or a site is read as its address; a link in the work stays a word', async () => {
  const t = (text: string) => `<w:r><w:t xml:space="preserve">${text}</w:t></w:r>`;
  const link = (id: string, text: string) => `<w:hyperlink r:id="${id}" w:history="1">${t(text)}</w:hyperlink>`;
  const field = `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> HYPERLINK "https://github.com/rosad" </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${t('GitHub')}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
  const p = (inner: string) => `<w:p>${inner}</w:p>`;
  const target = (id: string, to: string) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${to}" TargetMode="External"/>`;
  const rels = `<Relationships>${target('rId4', 'mailto:rosa@example.com')}${target('rId5', 'https://www.linkedin.com/in/rosa-diaz-99/')}${target('rId6', 'https://rosadiaz.dev')}${target('rId7', 'https://shop.example.com')}</Relationships>`;
  const xml = `<w:document><w:body>${p(t('Rosa Diaz'))}${p(`${t('Tulsa, OK | ')}${link('rId4', 'Email')}${t(' | ')}${link('rId5', 'LinkedIn')}${t(' | ')}${field}${t(' | ')}${link('rId6', 'Portfolio')}`)}${p(t('EXPERIENCE'))}${p(t('Tester, Bluebird Foods, Tulsa, OK'))}${p(t('Mar 2020 - Present'))}${p(`${t('• Tested the shop')}${t(' ')}${link('rId7', 'website')}${t(' each week')}`)}</w:body></w:document>`;
  const { master } = parseResume(await docxLines(docx(xml, { 'word/_rels/document.xml.rels': rels })));
  expect(master.contact).toMatchObject({ name: 'Rosa Diaz', email: 'rosa@example.com', linkedin: 'linkedin.com/in/rosa-diaz-99', github: 'github.com/rosad', website: 'rosadiaz.dev' });
  expect(master.experience[0]!.bullets[0]!.text).toBe('Tested the shop website each week');
});
