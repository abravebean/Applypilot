import type { Browser } from 'playwright';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { addResume, base, launch, listReady, open } from '../browser.ts';

let browser: Browser;
beforeAll(async () => void (browser = await launch()));
afterAll(() => browser?.close());

it('BUG-11: adding a keyword makes the open kit’s resume again, with it', async () => {
  const { page, clean } = await open(browser, '');
  await addResume(page);
  await page.goto(`${base()}/?q=software`);
  await listReady(page);
  await page.locator('.row-link').first().click();
  await page.locator('#tailor, #kit-open').first().click();
  await page.waitForSelector('#resume-pdf');
  const before = await page.getAttribute('#resume-pdf', 'href');
  await page.locator('[data-kw]').first().click();
  await page.locator('[data-kw-save], #kw-form button[type=submit]').first().click();
  await expect.poll(() => page.textContent('#kw-note')).toMatch(/^Added/);
  await page.waitForFunction((was) => { const a = document.querySelector('#resume-pdf'); return a && a.getAttribute('href') !== was; }, before);
  expect((await page.locator('#kit-story').innerHTML()).length).toBeGreaterThan(0);
  await clean();
});
