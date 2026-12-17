/**
 * "Your resume" on the resume page: download the whole resume as a PDF, change it on the same form that starts
 * one, and the checkup's quick fixes. All in the browser; nothing typed is lost, reworded or sent anywhere.
 */
import { parseResume, pdfLines } from '@applypilot/core/onboard/parse-resume.ts';
import { readFile } from 'node:fs/promises';
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { a11y, addResume, base, launch, open, overflowsX } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

const stored = (page: Page) => page.evaluate(() => ({ resume: JSON.parse(localStorage.getItem('ap.resume.v1') ?? 'null'), profile: JSON.parse(localStorage.getItem('ap.profile.v1') ?? 'null') }));
const tips = (page: Page) => page.locator('.tip').allTextContents();

/** Starts a first resume on the short form, with a few things for the checkup to find. */
async function startResume(page: Page) {
  await page.click('#start');
  await page.fill('input[name="name"]', 'Jordan Reyes');
  await page.fill('input[name="phone"]', '555-0100');
  await page.fill('input[name="title-0"]', 'Cashier');
  await page.fill('input[name="company-0"]', 'Corner Mart');
  await page.fill('textarea[name="did-0"]', 'Responsible for the register\nTrained 4 new cashiers\nCounted the drawer at close');
  await page.fill('input[name="start-0"]', '2022-03');
  await page.check('input[name="now-0"]');
  await page.fill('textarea[name="summary"]', 'Friendly cashier who likes busy shifts.');
  await page.fill('input[name="skills"]', 'Cash handling, Microsoft Office (Word, Excel)');
  await page.click('button:has-text("Next: check it")');
  await page.waitForSelector('#review');
}

describe('your resume: quick fixes, edit, download', () => {
  it('a first resume gets quick fixes; each one opens the form at the right box, already filled in', async () => {
    const { page, requests, clean } = await open(browser, '/resume/');
    const before = requests.length;
    await startResume(page);
    // The new screen starts at the top, where the resume card is.
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    expect(await tips(page)).toEqual([
      'Add your email so employers can reply.',
      'Responsible for the registerStart with what you did, not with your duties.',
      'Add your city and state.',
    ]);
    // The line is theirs, word for word (shown as a quote), and the tip opens that job's box.
    expect(await page.locator('.tip q').allTextContents()).toEqual(['Responsible for the register']);
    await page.click('.tip:has-text("Responsible for")');
    await page.waitForSelector('#start-form');
    expect(await page.evaluate(() => document.activeElement?.getAttribute('name'))).toBe('did-0');
    expect(await page.locator('textarea[name="did-0"]').inputValue()).toBe('Responsible for the register\nTrained 4 new cashiers\nCounted the drawer at close');
    expect(await page.locator('input[name="start-0"]').inputValue()).toBe('2022-03');
    expect(await page.locator('input[name="now-0"]').isChecked()).toBe(true);
    expect(await page.locator('input[name="skills"]').inputValue()).toBe('Cash handling, Microsoft Office (Word, Excel)');
    await page.fill('textarea[name="did-0"]', 'Ran the register for 300 customers a day\nTrained 4 new cashiers\nCounted the drawer at close');
    await page.fill('input[name="email"]', 'jordan@example.com');
    await page.fill('input[name="location"]', 'Tulsa, OK');
    await page.click('button:has-text("Done")');
    await page.waitForSelector('#review');
    expect(await tips(page)).toEqual([]);
    expect(await page.locator('#kit-ok').textContent()).toBe('✓ Looks good. Nothing to fix.');
    // Not saved until they say so: a first resume still goes through "Save and see matches".
    expect((await stored(page)).resume).toBeNull();
    await page.click('text=Save and see matches');
    await page.waitForURL(/\/\?sort=match$/);
    const { resume, profile } = await stored(page);
    expect(resume.master.experience[0].bullets.map((b: { text: string }) => b.text)).toEqual(['Ran the register for 300 customers a day', 'Trained 4 new cashiers', 'Counted the drawer at close']);
    expect(resume.master.contact).toMatchObject({ name: 'Jordan Reyes', email: 'jordan@example.com', phone: '555-0100', location: 'Tulsa, OK' });
    expect(resume.master.skills).toEqual([{ category: 'Skills', items: ['Cash handling', 'Microsoft Office (Word, Excel)'] }]);
    expect(profile.titles).toEqual(['Cashier']);
    expect(requests.slice(before).every((u) => u.startsWith(base()))).toBe(true);
    await clean();
  });

  it('downloads the whole resume as a PDF that a resume reader can read back, made in the browser', async () => {
    const { page, requests, clean } = await open(browser, '/resume/');
    await startResume(page);
    const before = requests.length;
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#kit-pdf')]);
    expect(download.suggestedFilename()).toBe('Jordan_Reyes_Resume.pdf');
    expect(await page.locator('#kit-note').textContent()).toBe('Downloaded. Get it again');
    const lines = await pdfLines(new Uint8Array(await readFile((await download.path())!)));
    const text = lines.map((l) => l.text);
    // Their words only: the three lines as typed, no heading for a part they don't have, nothing added.
    expect(text).toEqual([
      'Jordan Reyes',
      '555-0100',
      'PROFESSIONAL SUMMARY',
      'Friendly cashier who likes busy shifts.',
      'SKILLS',
      'Skills: Cash handling, Microsoft Office (Word, Excel)',
      'WORK EXPERIENCE',
      'Cashier',
      'Corner Mart | Mar 2022 – Present',
      '• Responsible for the register',
      '• Trained 4 new cashiers',
      '• Counted the drawer at close',
    ]);
    const back = parseResume(lines).master;
    expect(back.experience.map((e) => [e.title, e.company, e.start, e.end, e.bullets.length])).toEqual([['Cashier', 'Corner Mart', '2022-03', 'present', 3]]);
    // The link stays for browsers that don't start a download by themselves, and nothing left the site.
    expect(await page.locator('#kit-note a').getAttribute('download')).toBe('Jordan_Reyes_Resume.pdf');
    expect(requests.slice(before).every((u) => u.startsWith(base()) || u.startsWith('blob:'))).toBe(true);
    await clean();
  });

  it('a saved resume read from a file is changed in place: saved right away, nothing else lost, choices kept', async () => {
    const { page, clean } = await open(browser, '');
    await addResume(page);
    await page.goto(`${base()}/resume/`);
    await page.waitForSelector('#review');
    // What they chose on this screen (not yet saved) goes along with the edit.
    await page.check('input[name="state"][value="TX"]');
    await page.fill('textarea[name="titles"]', 'Registered Nurse, ICU\nCharge Nurse');
    await page.click('#kit-edit');
    await page.waitForSelector('#start-form');
    expect(await page.locator('.start-job summary').allTextContents()).toEqual(['Registered Nurse, ICU at Hope Hospital', 'Barista at Bean Cafe', 'Another job (3)', 'Another job (4)', 'Another job (5)']);
    // A year alone stays a year: it is shown as typed, never turned into a month.
    expect(await page.locator('input[name="start-1"]').inputValue()).toBe('2015');
    expect(await page.locator('input[name="start-1"]').getAttribute('type')).toBeNull();
    expect((await page.locator('textarea[name="did-0"]').inputValue()).split('\n').length).toBe(9);
    expect(await a11y(page)).toEqual([]);
    const first = (await page.locator('textarea[name="did-0"]').inputValue()).split('\n');
    await page.fill('textarea[name="did-0"]', [...first.slice(0, 8), 'Kept BLS and ACLS current, charted in Epic and trained 6 new nurses'].join('\n'));
    await page.click('.start-job:nth-of-type(3) summary');
    await page.fill('input[name="title-2"]', 'Volunteer');
    await page.fill('input[name="company-2"]', 'Food Bank');
    await page.fill('textarea[name="did-2"]', 'Sorted donations for 80 families a week');
    await page.fill('input[name="skills"]', 'BLS, Epic, ACLS, Spanish');
    await page.click('button:has-text("Save changes")');
    await page.waitForSelector('#review');
    expect(await page.locator('[role="status"]').first().textContent()).toContain('Saved in this browser.');
    const { resume, profile } = await stored(page);
    const m = resume.master;
    expect(m.experience.map((e: { title: string }) => e.title)).toEqual(['Registered Nurse, ICU', 'Barista', 'Volunteer']);
    expect(m.experience[0].bullets.at(-1).text).toBe('Kept BLS and ACLS current, charted in Epic and trained 6 new nurses');
    expect(m.experience[0].bullets.length).toBe(9);
    expect(m.experience[1]).toMatchObject({ start: '2015', end: '2018' });
    expect(m.experience[2]).toMatchObject({ start: '', end: '' });
    expect(m.skills).toEqual([{ category: 'Skills', items: ['BLS', 'Epic', 'ACLS', 'Spanish'] }]);
    expect(m.education).toEqual([{ line: 'Associate Degree in Nursing, Dallas College' }]);
    expect(m.contact).toMatchObject({ name: 'Maria Lopez', email: 'maria@example.com', phone: '214-555-0100', location: 'Dallas, TX' });
    // The profile follows the new job and skill, and keeps their state and the title they want.
    expect(profile.titles).toEqual(['Volunteer', 'Registered Nurse, ICU', 'Charge Nurse']);
    expect(profile.states).toEqual(['TX']);
    expect(profile.skillItems).toContain('Spanish');
    // The new job has no dates yet, so the checkup asks for them and opens that job.
    expect(await tips(page)).toContain('Volunteer at Food Bank: add when you worked there.');
    await page.click('.tip:has-text("Volunteer at Food Bank")');
    await page.waitForSelector('#start-form');
    expect(await page.evaluate(() => document.activeElement?.getAttribute('name'))).toBe('start-2');
    // Cancel changes nothing.
    await page.click('#back');
    await page.waitForSelector('#review');
    expect((await stored(page)).resume.master).toEqual(m);
    // After a reload it is all still there.
    await page.reload();
    await page.waitForSelector('#review');
    expect(await tips(page)).toContain('Volunteer at Food Bank: add when you worked there.');
    await clean();
  });

  it('keeps the form and says why when an edit is unfinished, and fits a phone', async () => {
    const { page, clean } = await open(browser, '', 'phone');
    await addResume(page);
    await page.goto(`${base()}/resume/`);
    await page.waitForSelector('.kit');
    expect(await overflowsX(page)).toBe(false);
    const before = (await stored(page)).resume;
    await page.click('#kit-edit');
    await page.click('.start-job:nth-of-type(2) summary');
    await page.fill('textarea[name="did-1"]', '');
    await page.click('button:has-text("Save changes")');
    expect(await page.locator('#start-err').textContent()).toMatch(/Barista: add at least one thing you did/);
    expect(await page.locator('input[name="title-1"]').inputValue()).toBe('Barista');
    expect((await stored(page)).resume).toEqual(before);
    expect(await overflowsX(page)).toBe(false);
    await clean();
  });
});
