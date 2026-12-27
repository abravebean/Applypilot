/** Company logos: on every list and page, without telling the site which jobs a resume matched or which company was typed. */
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addResume, base, launch, listReady, open } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

const plain = { openFilters: false };
/** Logos really drawn: an image that failed to load has no width. */
const drawn = (page: Page, where: string) => page.locator(`${where} .logo.img img`).evaluateAll((l) => l.filter((i) => (i as HTMLImageElement).naturalWidth > 0).length);

describe('company logos', () => {
  it('a list ranked by a resume shows them from one file, the same for everybody', async () => {
    const { page, requests, clean } = await open(browser, null as unknown as string, 'desktop', plain);
    await addResume(page);
    requests.length = 0;
    await page.goto(`${base()}/?q=accountant`);
    await listReady(page);
    await page.waitForSelector('.row-link .match');
    await expect.poll(() => drawn(page, '#rows')).toBeGreaterThan(0);
    // The page as built shows plain rows first, so only what is asked for after the match counts.
    requests.length = 0;
    await page.fill('#q', 'nurse');
    await page.click('.search button[type=submit]');
    await expect.poll(() => drawn(page, '#rows')).toBeGreaterThan(0);
    expect(requests.filter((u) => /\/logos\//.test(u))).toEqual([]);
    await clean();
  }, 60_000);

  it('a job’s page, its company’s page and the list of companies show it', async () => {
    const { page, requests, clean } = await open(browser, '?q=nurse', 'desktop', plain);
    await page.locator('.row-link').first().click();
    await page.waitForSelector('.job-actions');
    await expect.poll(() => drawn(page, '.job-head')).toBe(1);
    await page.locator('.job-head .lede a').click();
    await expect.poll(() => drawn(page, '.job-head')).toBe(1);
    await page.goto(`${base()}/companies/`);
    await expect.poll(() => drawn(page, '#company-list')).toBe(2);
    // Typing a name tells the site nothing: the logo comes from the one file.
    requests.length = 0;
    await page.fill('#cq', 'ledger');
    await expect.poll(() => page.locator('#company-list a').count()).toBe(1);
    await expect.poll(() => drawn(page, '#company-list')).toBe(1);
    expect(requests.filter((u) => /\/logos\//.test(u))).toEqual([]);
    await clean();
  }, 60_000);
});
