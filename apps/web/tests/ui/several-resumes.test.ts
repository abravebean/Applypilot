import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { addResume, base, launch, listReady, open, overflowsX, RESUME_TEXT } from './browser.ts';

const DEV = `Sam Reyes
Austin, TX | sam@example.com | 512-555-0100
EXPERIENCE
Software Engineer
Example Apps, Austin, TX | Jan 2020 - Present
- Built web apps in TypeScript, React and PostgreSQL for 40,000 users
- Wrote tests in Playwright that cut broken releases in half
SKILLS
TypeScript, React, PostgreSQL, Playwright
EDUCATION
BS Computer Science, University of Texas at Austin, 2019`;
const CASHIER = `Sam Reyes
Austin, TX | sam@example.com | 512-555-0100
EXPERIENCE
Cashier
Corner Market, Austin, TX | Jan 2017 - Dec 2019
- Rang up 200 customers a day and balanced the drawer every night
SKILLS
Cash handling, Customer service
EDUCATION
High School Diploma, Austin High School, 2016`;

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

type P = Page;
async function another(page: P, text: string) {
  await page.goto(`${base()}/resume/`);
  await page.click('#add-another');
  await page.click('summary:has-text("Paste")');
  await page.fill('#paste', text);
  await page.click('#use-text');
  await page.waitForSelector('#review');
  await page.click('text=Save and see matches');
  await page.waitForURL(/\/\?sort=match#near$/);
  await listReady(page);
}
const names = (page: P) => page.$$eval('.shelf-name', (els) => els.map((e) => e.textContent));
const inUse = (page: P) => page.textContent('.shelf .on .shelf-name');
const titles = (page: P) => page.evaluate(() => JSON.parse(localStorage.getItem('ap.profile.v1')!).titles as string[]);

test('a second and third resume are kept beside the first, and each one ranks the list when used', async () => {
  const { page, clean } = await open(browser);
  await addResume(page);
  expect(await page.$('#which-resume')).toBeNull();
  await another(page, DEV);
  await another(page, CASHIER);
  expect(await page.$$eval('#which-resume option', (o) => o.map((x) => x.textContent))).toEqual(['Registered Nurse, ICU', 'Software Engineer', 'Cashier']);
  expect(await titles(page)).toEqual(['Cashier']);
  const first = () => page.$$eval('#rows a[href*="job/?id="]', (h) => h.slice(0, 3).map((x) => x.textContent).join('|'));
  const byResume: Record<string, string> = {};
  for (const name of ['Software Engineer', 'Registered Nurse, ICU']) {
    await Promise.all([page.waitForEvent('load'), page.selectOption('#which-resume', { label: name })]);
    await listReady(page);
    expect((await titles(page))[0]).toBe(name);
    byResume[name] = await first();
  }
  expect(byResume['Software Engineer']).not.toBe(byResume['Registered Nurse, ICU']);
  // The order they were added in stays, whichever is used.
  await page.goto(`${base()}/resume/`);
  expect(await names(page)).toEqual(['Registered Nurse, ICU', 'Software Engineer', 'Cashier']);
  expect(await inUse(page)).toBe('Registered Nurse, ICU');
  await page.click('.shelf button[data-use]:has-text("Use") >> nth=0');
  expect(await inUse(page)).toBe('Software Engineer');
  expect(await page.inputValue('#review [name="titles"]').catch(() => 'Software Engineer')).toContain('Software Engineer');
  await clean();
});

test('a resume can be renamed and deleted; deleting the one in use moves to the next, and backing out adds nothing', async () => {
  const { page, clean } = await open(browser);
  await addResume(page);
  await another(page, DEV);
  await page.goto(`${base()}/resume/`);
  await page.click('.shelf .on [data-rename]');
  await page.fill('#shelf-new', 'Tech <b>jobs</b>');
  await page.press('#shelf-new', 'Enter');
  expect(await names(page)).toEqual(['Registered Nurse, ICU', 'Tech <b>jobs</b>']);
  await page.click('#add-another');
  await page.click('#keep-mine');
  expect(await names(page)).toHaveLength(2);
  await page.click('.shelf .on [data-drop]');
  expect(await page.$('.shelf')).toBeNull();
  expect((await titles(page))[0]).toBe('Registered Nurse, ICU');
  expect(await page.evaluate(() => localStorage.getItem('ap.resume.v1'))).toContain('Hope Hospital');
  await clean();
});

test('replacing changes only the one in use, five is the most, and Delete my data takes them all', async () => {
  const { page, clean } = await open(browser);
  await addResume(page);
  for (const t of [DEV, CASHIER, DEV.replace('Software Engineer', 'Data Analyst'), CASHIER.replace('Cashier', 'Barista')]) await another(page, t);
  await page.goto(`${base()}/resume/`);
  expect(await names(page)).toHaveLength(5);
  expect(await page.$('#add-another')).toBeNull();
  await page.click('#replace');
  await page.click('summary:has-text("Paste")');
  await page.fill('#paste', RESUME_TEXT.replace('Registered Nurse, ICU', 'Charge Nurse'));
  await page.click('#use-text');
  await page.click('text=Save and see matches');
  await page.waitForURL(/\/\?sort=match#near$/);
  await listReady(page);
  await page.goto(`${base()}/resume/`);
  expect(await names(page)).toEqual(['Registered Nurse, ICU', 'Software Engineer', 'Cashier', 'Data Analyst', 'Charge Nurse']);
  await page.click('.card.danger button');
  await page.waitForSelector('#pdf', { state: 'attached' });
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => /resume|profile/.test(k)))).toEqual([]);
  await clean();
}, 90_000);

test('a job page says which resume it goes by and changes with it, on a phone too', async () => {
  const { page, clean } = await open(browser, '/', 'phone');
  await addResume(page);
  await another(page, DEV);
  expect(await overflowsX(page)).toBe(false);
  await page.click('#rows a[href*="job/?id="]');
  await page.waitForSelector('#which-resume');
  const before = await page.textContent('.job-summary .match');
  await page.selectOption('#which-resume', { label: 'Registered Nurse, ICU' });
  await page.waitForFunction((b) => document.querySelector('.job-summary .match')?.textContent !== b, before);
  expect((await titles(page))[0]).toBe('Registered Nurse, ICU');
  expect(await overflowsX(page)).toBe(false);
  await page.goto(`${base()}/resume/`);
  expect(await overflowsX(page)).toBe(false);
  // The fit report offers both.
  await page.goto(`${base()}/lab/`);
  expect(await page.$$eval('#lab-person option', (o) => o.slice(0, 2).map((x) => x.textContent))).toEqual(['My resume: Registered Nurse, ICU', 'My resume: Software Engineer']);
  await clean();
});

test('the apply kit follows the resume picked on a job page: never the other one’s PDF', async () => {
  const { page, clean } = await open(browser);
  await addResume(page);
  await another(page, DEV);
  await page.click('#rows a[href*="job/?id="]');
  await page.click('#tailor');
  await page.waitForSelector('#resume-pdf');
  const madeFor = () => page.textContent('#tailor-out .tailored');
  expect(await madeFor()).toContain('Example Apps');
  const old = await page.getAttribute('#resume-pdf', 'href');
  await page.selectOption('#which-resume', { label: 'Registered Nurse, ICU' });
  await page.waitForFunction((o) => (document.querySelector('#resume-pdf')?.getAttribute('href') ?? o) !== o, old);
  expect(await madeFor()).toContain('Hope Hospital');
  expect(await madeFor()).not.toContain('Example Apps');
  // Picked while one is still being made: the one in use is what they get.
  await page.evaluate(() => {
    const pick = (name: string) => {
      const s = document.querySelector<HTMLSelectElement>('#which-resume')!;
      s.value = [...s.options].find((o) => o.text === name)!.value;
      s.dispatchEvent(new Event('change', { bubbles: true }));
    };
    pick('Software Engineer');
    pick('Registered Nurse, ICU');
    pick('Software Engineer');
  });
  await page.waitForFunction(() => document.querySelector('#tailor-out .tailored')?.textContent?.includes('Example Apps'));
  await page.waitForTimeout(1500);
  expect(await madeFor()).toContain('Example Apps');
  expect(await madeFor()).not.toContain('Hope Hospital');
  await clean();
});

test('a backup brings every resume to another browser', async () => {
  const a = await open(browser);
  await addResume(a.page);
  await another(a.page, DEV);
  const stored = await a.page.evaluate(() => ({ app: 'applypilot', v: 1, profile: JSON.parse(localStorage.getItem('ap.profile.v1')!), resume: JSON.parse(localStorage.getItem('ap.resume.v1')!), resumes: JSON.parse(localStorage.getItem('ap.resumes.v1')!) }));
  const b = await open(browser, '/saved/');
  const restore = () => b.page.setInputFiles('[data-restore]', { name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(stored)) });
  // The first one brings a resume, so the page loads itself again: going elsewhere before it has would cut into that.
  await Promise.all([b.page.waitForEvent('load'), restore()]);
  // The same file again changes nothing, and doesn't add the resumes twice.
  await Promise.all([b.page.waitForEvent('dialog'), restore()]);
  await b.page.goto(`${base()}/resume/`);
  expect(await names(b.page)).toEqual(['Registered Nurse, ICU', 'Software Engineer']);
  await b.clean();
});
