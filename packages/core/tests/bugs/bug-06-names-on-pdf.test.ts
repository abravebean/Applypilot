import { expect, it } from 'vitest';
import { parseResume, pdfLines, textLines } from '../../src/onboard/parse-resume.ts';
import { tailorForJob } from '../../src/tailoring/fit.ts';
import { renderCoverLetterPdf, resumeFileName } from '../../src/tailoring/resume-pdf.ts';
import { tailorConfig } from '../../src/onboard/setup.ts';

const printed = async (name: string) => (await pdfLines((await renderCoverLetterPdf({ text: name }, name)).pdf)).map((l) => l.text).join(' ');

it.each([
  ['José Núñez'.normalize('NFD'), 'José Núñez'],
  ['José Núñez', 'José Núñez'],
  ['Łukasz Żak', 'Lukasz Zak'],
  ['Đặng Văn Đức', 'Dang Van Duc'],
  ['Işık Yıldız', 'Isik Yildiz'],
  ['Zoë Šimić', 'Zoë Šimic'],
])('BUG-6: "%s" prints with no question marks', async (name, shown) => expect(await printed(name)).toBe(shown));

it('BUG-6: the file name keeps those letters too', () => {
  expect(resumeFileName('Łukasz Żak')).toBe('Lukasz_Zak_Resume.pdf');
  expect(resumeFileName('José Núñez')).toBe('Jose_Nunez_Resume.pdf');
});

const setup = (name: string) =>
  tailorConfig(parseResume(textLines(`${name}\n555-010-0199 | a@example.com\n\nSummary\nQA analyst.\n\nSkills\nSQL\n\nExperience\nQA Analyst, Acme Health\n2022 - Present\n- Tested claims APIs with SQL\n`)).master, ['QA Analyst']);
const render = async () => ({ pdf: new Uint8Array([1]), pages: 1 });

it('BUG-6: a name the PDF can’t print makes no resume and says so, instead of question marks', async () => {
  const job = { title: 'QA Analyst', descriptionText: 'Test APIs with SQL.' };
  expect(await tailorForJob(setup('Анна Петрова'), job, render)).toMatchObject({ ok: false, pdf: null, violations: [{ rule: 'name_letters' }] });
  expect((await tailorForJob(setup('Łukasz Żak'), job, render)).violations).toEqual([]);
});
