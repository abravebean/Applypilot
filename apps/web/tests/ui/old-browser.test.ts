/**
 * Browsers from before 2023, imitated by taking away what they lack (`makeOld`). They get one more file (client/old.ts) and
 * then work like any other. `UI_OLD=1 npx vitest run --project ui` runs the whole suite as such a browser.
 */
import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { a11y, base, launch, listReady, makeOld, open } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

describe('Safari from before iOS 16.4', () => {
  it('finds jobs, opens one and saves it', async () => {
    const { page, clean, requests } = await open(browser, '', 'phone');
    await makeOld(page);
    await page.goto(base() + '/?q=engineer');
    await listReady(page);
    expect(await page.locator('.old-note').isVisible()).toBe(false);
    expect(requests.filter((r) => r.includes('assets/old.js'))).toHaveLength(1);
    const title = (await page.locator('.row-link .title').first().textContent())!;
    await page.locator('.row-link').first().click();
    await page.getByText('About the role').waitFor();
    await page.getByRole('button', { name: /Save for later/ }).click();
    await page.goto(base() + '/saved/');
    await expect.poll(() => page.locator('main').textContent()).toContain(title);
    await page.goto(base() + '/resume/');
    await page.locator('#pdf').setInputFiles(new URL('../fixtures/resume-people/nurse.pdf', import.meta.url).pathname);
    await page.getByText('Check what was found').waitFor();
    await clean();
  });
  it('is told it is too old where nothing can be added: before iOS 15.4, and for filling forms on a phone', async () => {
    const { page } = await open(browser, '', 'phone');
    await makeOld(page);
    await page.goto(base() + '/phone/');
    expect(await page.locator('.old-note').isVisible()).toBe(true);
    await page.addInitScript(() => {
      delete (Array.prototype as { at?: unknown }).at;
    });
    // Also for someone who was here before (their mark on the page must not wipe this one).
    await page.evaluate(() => localStorage.setItem('ap.visit.v1', JSON.stringify({ prev: 1, cur: 2, seen: 2 })));
    for (const path of ['/', '/resume/', '/saved/', '/job/', '/es/']) {
      await page.goto(base() + path);
      expect(await page.locator('.old-note').isVisible()).toBe(true);
    }
    expect(await page.locator('.old-note').textContent()).toContain('muy antiguo');
    await page.goto(base());
    expect(await a11y(page)).toEqual([]);
  });
  it.skipIf(process.env.UI_OLD)('a current browser gets nothing of it', async () => {
    const { page, clean, requests } = await open(browser, '/', 'phone');
    await listReady(page);
    expect(await page.locator('.old-note').isVisible()).toBe(false);
    expect(requests.filter((r) => r.includes('assets/old.js'))).toEqual([]);
    await clean();
  });
});
