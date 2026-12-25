/** The main steps of a visit (search, job page, resume, My jobs) given what no one should type: nothing, junk, too much, twice. */
import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { base, launch, listReady, open, overflowsX, RESUME_TEXT } from './browser.ts';

let browser: Browser;
beforeAll(async () => void (browser = await launch()));
afterAll(() => browser?.close());

describe('bad inputs', () => {
  it('search: very long, malformed, code-like and repeated words find nothing or something, never an error', async () => {
    const { page, clean } = await open(browser, '/');
    const all = await listReady(page);
    for (const q of ['a'.repeat(5000), '%E0%A4%A', '<img src=x onerror="window.__pwned=1">', '((((', '\\', '🚀🚀']) {
      await page.fill('#q', q);
      await expect.poll(() => page.textContent('#count strong')).toBe('0');
      expect(await overflowsX(page)).toBe(false);
    }
    await page.fill('#q', 'nurse '.repeat(40));
    await expect.poll(async () => Number(await page.textContent('#count strong'))).toBeGreaterThan(0);
    await page.fill('#q', '   ');
    await expect.poll(async () => Number((await page.textContent('#count strong'))!.replace(/\D/g, ''))).toBe(all);
    await page.goto(`${base()}/?q=%E0%A4%A&pay=abc&days=-5&sort=zzz&state=%`);
    await listReady(page);
    await clean();
  });

  it('job page: no id, a path for an id and an unknown id all say it was not found', async () => {
    const { page, clean } = await open(browser, '/job/');
    for (const q of ['', '?id=../../x', '?id=zzzzzzzzzz']) {
      await page.goto(`${base()}/job/${q}`);
      await expect.poll(() => page.textContent('main h1')).toBe('Job not found');
    }
    await clean();
  });

  it('resume: nothing and junk are refused with a reason and save nothing; the same resume sixty times over still reads', async () => {
    const { page, clean } = await open(browser, '/resume/');
    const paste = async (text: string) => {
      if (!(await page.locator('#paste').isVisible())) await page.click('summary:has-text("Paste")');
      await page.fill('#paste', text);
      await page.click('#use-text');
    };
    for (const bad of ['', '   ', 'asdf']) {
      await paste(bad);
      await page.waitForSelector('text=Paste the whole resume');
      expect(await page.evaluate(() => localStorage.getItem('ap.profile.v1'))).toBeNull();
    }
    await paste(`${RESUME_TEXT}\n`.repeat(60));
    await page.waitForSelector('#review');
    await clean();
  });

  it('My jobs: an unfinished job is not added, and a file that is not a backup changes nothing', async () => {
    const said: string[] = [];
    const { page, clean } = await open(browser, '/saved/', 'desktop', { manualDialogs: true });
    page.on('dialog', (d) => (said.push(d.message()), void d.accept()));
    await page.click('.add-job summary');
    await page.fill('.add-job [name=title]', '   ');
    await page.fill('.add-job [name=company]', '   ');
    await page.click('.add-job [type=submit]');
    expect(await page.textContent('.add-job [role=status]')).toMatch(/Add the job title/);
    await page.fill('.add-job [name=title]', 'Cook');
    await page.fill('.add-job [name=company]', 'Diner');
    await page.fill('.add-job [name=url]', 'javascript:alert(1)');
    await page.click('.add-job [type=submit]');
    await expect.poll(() => page.textContent('.add-job [role=status]')).toMatch(/link doesn’t look right/);
    for (const text of ['', 'not json', '{}', 'null', '[]', '{"app":"other"}']) {
      const n = said.length;
      await page.locator('[data-restore]').first().setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(text) });
      await expect.poll(() => said.length).toBe(n + 1);
      expect(said.at(-1)).toMatch(/isn’t (a|an ApplyPilot) backup/);
    }
    expect(await page.evaluate(() => localStorage.getItem('ap.tracked.v1'))).toBeNull();
    await clean();
  });
});
