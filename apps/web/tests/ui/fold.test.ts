/** A job one company posts in many cities takes one row, with the rest one press away. */
import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decodeIndex, encodeIndex, packIndex } from '../../src/shared.ts';
import { a11y, launch, listReady, open, overflowsX } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

const CITIES = ['Austin, TX', 'Boise, ID', 'Chicago, IL', 'Denver, CO'];

describe('the same job in many places', () => {
  for (const phone of [false, true])
    it(`takes one row, opens out and closes, and can be saved from there (${phone ? 'phone' : 'desktop'})`, async () => {
      const { page, clean } = await open(browser, '/about/', phone ? 'phone' : 'desktop');
      // The fixture's jobs, plus one teacher job a company posts in four more cities.
      await page.route('**/data/list.json', async (r) => {
        const file = await (await r.fetch()).json();
        const jobs = decodeIndex(file);
        const teacher = jobs.find((j) => /teacher/i.test(j.title))!;
        const copies = CITIES.map((place, i) => ({ ...teacher, id: `copy00000${i}`, location: place, place, states: [place.slice(-2)], otherPlaces: [] }));
        await r.fulfill({ json: packIndex(encodeIndex([...jobs, ...copies], file.day)) });
      });
      await page.goto(new URL('/?q=teacher&sort=new', page.url()).href);
      const total = await listReady(page);
      expect(total).toBe(5); // every opening still counts
      expect(await page.locator('#rows .row').count()).toBe(1);
      expect(await page.locator('#showing').textContent()).toBe('Showing 1 to 1 of 1 different jobs');
      const more = page.locator('[data-same]');
      expect(await more.textContent()).toContain('Same job in 4 more places');
      expect(await overflowsX(page)).toBe(false);
      await more.click();
      await expect.poll(() => page.locator('#rows .row').count()).toBe(5);
      expect(await more.getAttribute('aria-expanded')).toBe('true');
      expect(await page.evaluate(() => (document.activeElement as HTMLElement).dataset.same)).toBeTruthy();
      expect(await a11y(page)).toEqual([]);
      const last = page.locator('#rows .row').nth(4);
      await last.locator('[data-save]').click();
      await expect.poll(() => last.locator('[data-save]').getAttribute('aria-pressed')).toBe('true');
      await more.click();
      await expect.poll(() => page.locator('#rows .row').count()).toBe(1);
      // A city filter still finds the opening there, on its own.
      await page.goto(new URL('/?q=teacher&place=Boise%2C%20ID', page.url()).href);
      expect(await listReady(page)).toBe(1);
      expect(await page.locator('[data-same]').count()).toBe(0);
      await clean();
    });
});
