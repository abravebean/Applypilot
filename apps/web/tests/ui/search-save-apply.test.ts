/** Search, save and track a job, from the list to My jobs. Written by Kevin Tran. */
import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { base, launch, listReady, open } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

describe('search, save and apply', () => {
  it('search ignores capital letters and extra spaces', async () => {
    const { page, clean } = await open(browser, '/');
    await listReady(page);
    await page.locator('#q').fill('  ACCOUNTANT  ');
    await expect.poll(() => page.locator('.row-link .title').allTextContents()).toEqual(['Staff Accountant']);
    await clean();
  });

  it('a job can be found, saved, marked applied, and is still there after a reload', async () => {
    const { page, clean } = await open(browser, '/');
    await listReady(page);
    await page.locator('#q').fill('accountant');
    await expect.poll(() => page.locator('.row-link').count()).toBe(1);
    await page.locator('[data-save]').click();

    await page.goto(`${base()}/saved/`);
    await expect.poll(() => page.locator('h2').allTextContents()).toEqual(['Saved 1']);
    await page.locator('[data-move=applied]').click();
    await page.reload();
    await expect.poll(() => page.locator('h2').allTextContents()).toEqual(['Applied 1']);
    await clean();
  });
});
