/**
 * The resume flow: add by PDF or paste, review and correct, match, tailor a one-page resume, delete.
 * Everything stays in the browser: each test also checks that nothing was sent anywhere.
 */
import { parseResume, textLines } from '@applypilot/core/onboard/parse-resume.ts';
import { fromMaster } from '@applypilot/core/tailoring/validator.ts';
import { renderResumePdf } from '@applypilot/core/tailoring/resume-pdf.ts';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addResume, base, launch, listReady, open, RESUME_TEXT } from './browser.ts';

let browser: Browser;
let resumePdf: Buffer;
beforeAll(async () => {
  browser = await launch();
  // A real resume PDF, made the way a person's word processor would: selectable text, one column.
  resumePdf = Buffer.from((await renderResumePdf(fromMaster(parseResume(textLines(RESUME_TEXT)).master))).pdf);
});
afterAll(() => browser?.close());

describe('resume', () => {
  it('reads a PDF in the browser and shows what it found for review', async () => {
    const { page, requests, clean } = await open(browser, '/resume/');
    const before = requests.length;
    await page.setInputFiles('#pdf', { name: 'resume.pdf', mimeType: 'application/pdf', buffer: resumePdf });
    await page.waitForSelector('#review');
    expect(await page.locator('textarea[name="titles"]').inputValue()).toContain('Registered Nurse, ICU');
    expect(await page.locator('#skills .tag').allTextContents()).toEqual(expect.arrayContaining([expect.stringContaining('BLS'), expect.stringContaining('Epic')]));
    expect(await page.locator('input[name="c-name"]').inputValue()).toBe('Maria Lopez');
    expect(await page.locator('input[name="c-email"]').inputValue()).toBe('maria@example.com');
    expect(await page.locator('textarea[name="summary"]').inputValue()).toContain('ICU nurse');
    // Reading the PDF fetched only the site's own code, never sent the file anywhere.
    expect(requests.slice(before).every((u) => u.startsWith(base()) && !/upload|resume\.pdf/.test(u))).toBe(true);
    await clean();
  });

  it('turns away a PDF that isn\'t one, a scanned image, a huge file and a too-short paste, with a reason', async () => {
    const { page, clean } = await open(browser, '/resume/');
    await page.setInputFiles('#pdf', { name: 'x.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a pdf at all') });
    await expect.poll(() => page.locator('.error').textContent()).toMatch(/couldn.t be read/);
    const blank = await PDFDocument.create();
    blank.addPage();
    await page.setInputFiles('#pdf', { name: 'scan.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await blank.save()) });
    await expect.poll(() => page.locator('.error').textContent()).toMatch(/No text found/);
    await page.setInputFiles('#pdf', { name: 'big.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(11 * 1024 * 1024, 32) });
    await expect.poll(() => page.locator('.error').textContent()).toMatch(/over 10 MB/);
    await page.click('summary:has-text("Paste")');
    await page.fill('#paste', 'Nurse');
    await page.click('#use-text');
    await expect.poll(() => page.locator('.error').textContent()).toMatch(/whole resume/);
    await clean();
  });

  it('lets the person fix titles, skills, years, states and remote before saving', async () => {
    const { page, clean } = await open(browser, '/resume/');
    await page.click('summary:has-text("Paste")');
    await page.fill('#paste', RESUME_TEXT);
    await page.click('#use-text');
    await page.waitForSelector('#review');
    await page.locator('#skills [data-s="epic"]').click();
    expect(await page.locator('#skills [data-s="epic"]').count()).toBe(0);
    await page.fill('#add-skill', 'Telemetry');
    await page.press('#add-skill', 'Enter');
    expect(await page.locator('#skills [data-s="telemetry"]').count()).toBe(1);
    await page.fill('input[name="years"]', '6');
    // States are a grid of checkboxes with full names; the stored value stays two-letter codes.
    await page.click('summary:has-text("whole states")');
    await page.getByLabel('Texas', { exact: true }).check();
    await page.getByLabel('Colorado', { exact: true }).check();
    await page.getByLabel('Ohio', { exact: true }).check();
    await page.getByLabel('Ohio', { exact: true }).uncheck();
    expect(await page.locator('#states-count').textContent()).toBe('2 selected.');
    await page.locator('input[name="remote"]').uncheck();
    await page.click('text=Save and see matches');
    await page.waitForURL(/\/\?sort=match#near$/);
    const profile = await page.evaluate(() => JSON.parse(localStorage.getItem('ap.profile.v1')!));
    expect(profile).toMatchObject({ years: 6, states: ['CO', 'TX'], remoteOk: false });
    expect(profile.skills).toContain('telemetry');
    expect(profile.skills).not.toContain('epic');
    await clean();
  });

  it('shows the header location and an editable Education section, and saves both', async () => {
    const { page, clean } = await open(browser, '/resume/');
    await page.click('summary:has-text("Paste")');
    await page.fill(
      '#paste',
      `CURRICULUM VITAE
Priya Nair
Toronto, ON | priya@example.com | 416-555-0100
SUMMARY
QA analyst who tests lending software.
PROFESSIONAL EXPERIENCE
QA Analyst | Acme Corp | Vancouver, BC | 2020 - 2022
- Wrote Playwright tests for login flows
ACADEMIC PROJECTS
Flaky Test Finder
- Built a detector in Python
TECHNICAL SKILLS
Testing: Selenium, Postman
EDUCATION AND TRAINING
State University, B.S. Biology
2012 - 2016`,
    );
    await page.click('#use-text');
    await page.waitForSelector('#review');
    expect(await page.locator('input[name="c-name"]').inputValue()).toBe('Priya Nair');
    expect(await page.locator('input[name="c-location"]').inputValue()).toBe('Toronto, ON');
    expect(await page.locator('textarea[name="education"]').inputValue()).toBe('State University, B.S. Biology | 2012 - 2016');
    // Skills are grouped by where they appear on the resume.
    expect(await page.locator('#skills .skill-group h3').allTextContents()).toEqual(expect.arrayContaining(['In your Skills section', 'Used in your projects']));
    await page.click('#resume-details > summary');
    await page.fill('textarea[name="education"]', 'State University, B.S. Biology | 2012 - 2016\nColumbia College, A.A.');
    await page.click('text=Save and see matches');
    await page.waitForURL(/\/\?sort=match#near$/);
    const master = await page.evaluate(() => JSON.parse(localStorage.getItem('ap.resume.v1')!).master);
    expect(master.contact.location).toBe('Toronto, ON');
    expect(master.education).toEqual([{ line: 'State University, B.S. Biology', detail: '2012 - 2016' }, { line: 'Columbia College, A.A.' }]);
    await clean();
  });

  it('ranks the list for the resume and explains the fit on a job page', async () => {
    const { page, clean } = await open(browser, '');
    await addResume(page);
    await page.goto(`${base()}/?sort=rel`);
    await listReady(page);
    await expect.poll(() => page.locator('#count').textContent()).toContain('ranked for your resume');
    expect(await page.locator('.row-link .title').first().textContent()).toMatch(/Nurse/);
    expect(await page.locator('.row-link .match').count()).toBeGreaterThan(0);
    expect(await page.locator('.promo strong').textContent()).toBe('Ranked for your resume');
    await page.locator('.row-link').first().click();
    await page.waitForSelector('.match-box');
    const fit = await page.locator('#fit-h').textContent();
    expect(fit).toMatch(/\d+%/);
    expect((await page.locator('.ok-list').textContent())!.toLowerCase()).toContain('bls');
    await clean();
  });

  it('is called "My resume" once there is one', async () => {
    const { page, clean } = await open(browser, '/resume/');
    expect(await page.locator('h1').textContent()).toBe('Add my resume');
    await addResume(page);
    await page.goto(`${base()}/resume/`);
    await page.waitForSelector('#review');
    expect(await page.locator('h1').textContent()).toBe('My resume');
    expect(await page.locator('#resume-app > .lede').isHidden()).toBe(true);
    await clean();
  });

  it('offers a "Best match" sort once a resume is saved, and orders by the match score', async () => {
    const { page, clean } = await open(browser, '');
    await page.goto(`${base()}/`);
    await listReady(page);
    expect(await page.locator('#sort option[value="match"]').count()).toBe(0);
    await addResume(page); // lands on ?sort=match
    await listReady(page);
    expect(await page.locator('#sort').inputValue()).toBe('match');
    await expect.poll(() => page.locator('#count').textContent()).toContain('best matches for your resume first');
    const scores = (await page.locator('.row-link .match').allTextContents()).map((t) => Number(t.replace(/\D/g, '')));
    expect(scores.length).toBeGreaterThan(1);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    await clean();
  });

  it('someone who has not worked yet taps a first job, sees matches and gets a resume', async () => {
    const { page, clean } = await open(browser, '/resume/', 'phone');
    await page.click('summary:has-text("Paste")');
    await page.fill('#paste', 'Sam Lee\nsam@example.com\n555-555-0113\nBoise, ID\n\nEducation\nExample High School, Class of 2026\n\nSkills\nTeamwork, Microsoft Word, babysitting');
    await page.click('#use-text');
    const titles = page.locator('textarea[name="titles"]');
    await page.click('[data-first-job="Cashier"]');
    await page.click('[data-first-job="Server"]');
    expect(await titles.inputValue()).toBe('Cashier\nServer');
    await page.click('[data-first-job="Server"]');
    expect(await titles.inputValue()).toBe('Cashier');
    expect(await page.locator('[data-first-job][aria-pressed="true"]').allTextContents()).toEqual(['Cashier']);
    await page.click('#review button[type=submit]');
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.click('#tailor');
    await page.locator('#resume-pdf').waitFor();
    expect(await page.locator('#tailor-out [role=status]').textContent()).toBe('Ready: one page, with your education and skills.');
    await clean();
  });

  it('reads a resume in Spanish, matches it by English titles and says the PDF stays in Spanish', async () => {
    const { page, clean } = await open(browser, '/resume/', 'phone');
    await page.click('summary:has-text("Paste")');
    await page.fill('#paste', 'Rosa Méndez\nHouston, TX | 555-555-0130 | rosa@example.com\n\nExperiencia laboral\nAyudante de cocina, Restaurante Ejemplo, Houston, TX\nenero 2021 - presente\n- Preparé verduras para 200 platos al día\n\nHabilidades\nTrabajo en equipo\n\nIdiomas\nEspañol, inglés');
    await page.click('#use-text');
    expect(await page.locator('textarea[name="titles"]').inputValue()).toBe('Kitchen Helper');
    expect(await page.locator('#review').innerText()).toMatch(/Tu currículum está en español/);
    await clean();
  });

  it('tailors a one-page PDF from the resume\'s own lines', async () => {
    const { page, clean } = await open(browser, '');
    await addResume(page);
    await page.goto(`${base()}/?q=icu`);
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.click('#tailor');
    const link = page.locator('#resume-pdf');
    await link.waitFor();
    expect(await link.getAttribute('download')).toBe('Maria_Lopez_Resume.pdf');
    expect(await page.locator('#tailor-out [role=status]').textContent()).toMatch(/one page, \d+ of your 14 bullet points/);
    const [download] = await Promise.all([page.waitForEvent('download'), link.click()]);
    const pdf = await PDFDocument.load(await readFile((await download.path())!));
    expect(pdf.getPageCount()).toBe(1);
    const lines = await page.locator('.tailored li').allTextContents();
    expect(lines.length).toBeGreaterThan(3);
    for (const line of lines) expect(RESUME_TEXT).toContain(line);
    // Saving the job keeps the tailored resume on screen.
    await page.click('[data-track=saved]');
    expect(await page.locator('#resume-pdf').count()).toBe(1);
    await clean();
  });

  it('writes a cover letter beside it from the same resume lines, and nothing else', async () => {
    const { page, clean } = await open(browser, '');
    await addResume(page);
    await page.goto(`${base()}/?q=icu`);
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.click('#tailor');
    const link = page.locator('#letter-pdf');
    await link.waitFor();
    expect(await link.getAttribute('download')).toBe('Maria-Lopez-Cover-Letter-Hope-Health.pdf');
    const text = await page.locator('#letter-text').inputValue();
    expect(text).toMatch(/^Dear Hope Health Hiring Team,/);
    expect(text).toContain('Sincerely,\nMaria Lopez');
    // Each "At Hope Hospital, I ..." is a resume line, its own words kept.
    const told = [...text.matchAll(/(?:^At [^,]+, I |, where I |\. I also )(.+?)\.(?= |$)/gm)].map((m) => m[1]!);
    expect(told.length).toBeGreaterThan(0);
    expect(told.length).toBeLessThanOrEqual(2);
    for (const line of told) expect(RESUME_TEXT.toLowerCase()).toContain(line.toLowerCase());
    const [download] = await Promise.all([page.waitForEvent('download'), link.click()]);
    const pdf = await PDFDocument.load(await readFile((await download.path())!));
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getTitle()).toBe('Maria Lopez - Cover Letter');
    // The person's own edits go into the PDF they download.
    const first = await readFile((await download.path())!);
    await page.click('#letter-fold summary');
    await page.fill('#letter-text', `${text}\nP.S. I can start in January.`);
    const [edited] = await Promise.all([page.waitForEvent('download'), link.click()]);
    expect(Buffer.compare(first, await readFile((await edited.path())!))).not.toBe(0);
    await clean();
  });

  it('says what the resume is missing instead of making it up', async () => {
    const { page, clean } = await open(browser, '');
    await addResume(page, RESUME_TEXT.replace(/SUMMARY\n.*\n/, '').replace(' | 2015 - 2018', ''));
    // The review page asks for the missing dates. A missing summary is only a tip.
    await page.goto(`${base()}/resume/`);
    expect(await page.locator('input[name="start-1"]').count()).toBe(1);
    expect(await page.locator('.note, .error').first().textContent()).toMatch(/Barista.*start and end dates/);
    await page.goto(`${base()}/?q=icu`);
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.click('#tailor');
    await expect.poll(() => page.locator('#tailor-out [role=alert]').textContent()).toMatch(/start and end dates/);
    expect(await page.locator('#tailor-out a[download]').count()).toBe(0);
    // Fill them in on the resume page and tailoring works.
    await page.goto(`${base()}/resume/`);
    await page.fill('textarea[name="summary"]', 'Nurse who loves ICU work.');
    await page.fill('input[name="start-1"]', 'Jun 2015');
    await page.fill('input[name="end-1"]', '2018');
    await page.click('text=Save and see matches');
    await page.waitForURL(/\/\?sort=match#near$/);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ap.resume.v1')!).master.experience[1])).toMatchObject({ start: '2015-06', end: '2018' });
    await clean();
  });

  it('"Delete my data" removes the resume, profile and saved jobs', async () => {
    const { page, clean } = await open(browser, '');
    await addResume(page);
    await page.goto(`${base()}/?q=teacher`);
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.click('[data-track=saved]');
    await page.goto(`${base()}/resume/`);
    await page.click('#delete');
    await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('ap.')))).toEqual([]);
    await page.goto(`${base()}/?sort=rel`);
    await listReady(page);
    expect(await page.locator('.row-link .match').count()).toBe(0);
    await clean();
  });
});
