/** Pages for plain searches: a visitor from Google lands on one, sees the jobs, and can go on filtering. */
import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { a11y, launch, listReady, open, overflowsX } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

describe('city and theme pages', () => {
  for (const phone of [false, true])
    it(`are linked from the home page, count what they list, and lead to the filters (${phone ? 'phone' : 'desktop'})`, async () => {
      const { page, clean } = await open(browser, '/', phone ? 'phone' : 'desktop');
      await listReady(page);
      const popular = page.locator('.browse div', { has: page.locator('h3', { hasText: 'Popular' }) }).locator('a');
      expect(await popular.allTextContents()).toContain('Remote jobs');
      await popular.filter({ hasText: 'Remote jobs' }).click();
      await page.waitForURL(/\/jobs\/remote\/$/);
      expect(await page.locator('h1').textContent()).toBe('Remote jobs');
      expect(await a11y(page)).toEqual([]);
      expect(await overflowsX(page)).toBe(false);
      const said = Number((await page.locator('.lede strong').first().textContent())!.replace(/\D/g, ''));
      await page.locator('.hero-links a', { hasText: 'Filter all' }).click();
      expect(await listReady(page)).toBe(said);
      await clean();
    });
});
