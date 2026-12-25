/** Browsers from before "(?<!…)" in patterns (Safari before iOS 16.4), imitated by taking away what they lack. */
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { a11y, base, launch, open } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

/** `RegExp('(?<!…')` throws and nothing unpacks, as in Safari 15. */
const makeOld = (page: Page) =>
  page.addInitScript(() => {
    const Real = RegExp;
    const Old = function (p: string | RegExp, f?: string) {
      if (/\(\?<[=!]/.test(String(p))) throw new SyntaxError('Invalid regular expression: invalid group specifier name');
      return new Real(p, f);
    };
    Old.prototype = Real.prototype;
    Object.assign(window, { RegExp: Old, DecompressionStream: undefined });
  });

describe('a browser too old for the site', () => {
  it('is told so on every page, at the top', async () => {
    const { page } = await open(browser, '', 'phone');
    await makeOld(page);
    for (const path of ['/', '/resume/', '/saved/', '/job/', '/es/']) {
      await page.goto(base() + path);
      expect(await page.locator('.old-note').isVisible()).toBe(true);
    }
    expect(await page.locator('.old-note').textContent()).toContain('muy antiguo');
    // Also for someone who was here before (their mark on the page must not wipe this one).
    await page.evaluate(() => localStorage.setItem('ap.visit.v1', JSON.stringify({ prev: 1, cur: 2, seen: 2 })));
    await page.goto(base());
    expect(await page.locator('.old-note').isVisible()).toBe(true);
    expect(await a11y(page)).toEqual([]);
  });
  it('a current browser sees nothing of it', async () => {
    const { page, clean } = await open(browser, '/', 'phone');
    expect(await page.locator('.old-note').isVisible()).toBe(false);
    await clean();
  });
});
