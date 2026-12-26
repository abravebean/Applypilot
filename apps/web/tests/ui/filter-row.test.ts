/** The row of filters under the search box: buttons that all look alike, each with a small menu. */
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { a11y, launch, listReady, open, overflowsX } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

const plain = { openFilters: false };
const KEYS = ['where', 'pay', 'kind', 'posted', 'more'];
const button = (page: Page, key: string) => page.locator(`.fbtn[data-group=${key}] > summary`);
const opened = (page: Page) => page.locator('.fbtn[open]').evaluateAll((ds) => ds.map((d) => (d as HTMLElement).dataset.group));
const count = async (page: Page) => Number((await page.locator('#count strong').textContent())!.replace(/\D/g, ''));

describe('row of filters', () => {
  for (const size of ['desktop', 'phone'] as const)
    it(`every filter is the same kind of button on one row, and its menu fits the screen (${size})`, async () => {
      const { page, clean } = await open(browser, '/?q=nurse', size, plain);
      await listReady(page);
      const looks = await page.locator('#filters > *:not(.fshade)').evaluateAll((els) =>
        els.map((e) => {
          const s = e.querySelector(':scope > summary')!;
          const c = getComputedStyle(s);
          return [c.height, c.borderColor, c.borderRadius, c.backgroundColor, c.fontSize, Math.round(s.getBoundingClientRect().top)].join(' ');
        }),
      );
      expect(looks).toHaveLength(KEYS.length + 1); // and "For you"
      expect(new Set(looks).size).toBe(1);
      for (const key of KEYS) {
        await button(page, key).click();
        expect(await opened(page)).toEqual([key]);
        const box = (await page.locator('.fbtn[open] .fmenu').boundingBox())!;
        const view = page.viewportSize()!;
        expect(box.x, key).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, key).toBeLessThanOrEqual(view.width);
        expect(await page.locator('.fbtn[open] [data-done]').isVisible(), key).toBe(true);
        if (key === 'kind') expect(await a11y(page)).toEqual([]);
        await page.click('.fbtn[open] [data-done]');
        expect(await opened(page)).toEqual([]);
      }
      expect(await overflowsX(page)).toBe(false);
      await clean();
    });

  it('says how many options are picked and how many jobs that leaves; Clear takes off only its own', async () => {
    const { page, clean } = await open(browser, '/?workplace=remote', 'desktop', plain);
    const remote = await listReady(page);
    expect(await opened(page)).toEqual([]); // a link with filters covers no jobs
    await button(page, 'kind').click();
    expect(await page.locator('[data-clear=kind]').isDisabled()).toBe(true);
    await page.check('input[name=kind][value=full]');
    await page.check('input[name=kind][value=part]');
    await expect.poll(() => button(page, 'kind').locator('.picked').textContent()).toBe('2 picked');
    const n = await count(page);
    expect(await page.locator('.fbtn[open] [data-done]').textContent()).toBe(`Show ${n} ${n === 1 ? 'job' : 'jobs'}`);
    await page.click('[data-clear=kind]');
    expect(await button(page, 'kind').locator('.picked').textContent()).toBe('');
    expect(await opened(page)).toEqual(['kind']);
    expect(await count(page)).toBe(remote);
    expect(await button(page, 'where').locator('.picked').textContent()).toBe('1 picked');
    await clean();
  });

  it('every Clear empties what its button counts', async () => {
    const { page, clean } = await open(browser, '/', 'desktop');
    const all = await listReady(page);
    for (const key of KEYS) {
      const boxes = page.locator(`.fbtn[data-group=${key}] input[type=checkbox]:not([name^=orRemote]):not([name=degreeunk])`);
      for (const b of await boxes.all()) if (await b.isVisible()) await b.check();
      for (const s of await page.locator(`.fbtn[data-group=${key}] select:not([name=within])`).all()) await s.selectOption({ index: 1 });
      await expect.poll(() => button(page, key).locator('.picked').textContent(), { message: key }).not.toBe('');
      await page.click(`[data-clear=${key}]`);
      await expect.poll(() => button(page, key).locator('.picked').textContent(), { message: key }).toBe('');
      expect(await count(page), key).toBe(all);
    }
    await clean();
  });

  it('closes on Escape, on a press elsewhere and on another button; picking an option keeps it open', async () => {
    const { page, clean } = await open(browser, '/?q=nurse', 'desktop', plain);
    await listReady(page);
    await button(page, 'posted').focus();
    await page.keyboard.press('Enter');
    expect(await opened(page)).toEqual(['posted']);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Escape');
    expect(await opened(page)).toEqual([]);
    expect(await page.evaluate(() => document.activeElement?.parentElement?.dataset.group)).toBe('posted');
    await button(page, 'more').click();
    await page.click('[data-group=role] > summary');
    await page.locator('#role-top input').first().check(); // drawn anew by its own press
    expect(await opened(page)).toEqual(['more']);
    await button(page, 'where').click();
    expect(await opened(page)).toEqual(['where']);
    await page.mouse.click(1272, 500); // the empty edge of the page
    expect(await opened(page)).toEqual([]);
    await clean();
  });

  it('on a phone the shade behind a menu closes it and opens no job', async () => {
    const { page, clean } = await open(browser, '/?q=nurse', 'phone', plain);
    await listReady(page);
    await button(page, 'where').click();
    await page.mouse.click(180, 60);
    expect(await opened(page)).toEqual([]);
    expect(new URL(page.url()).pathname).toBe('/');
    await clean();
  });

  it('hides jobs already opened, from “More filters”', async () => {
    const { page, clean } = await open(browser, '/');
    const all = await listReady(page);
    const id = await page.locator('[data-hide]').first().getAttribute('data-hide');
    await page.evaluate((x) => localStorage.setItem('ap.seen.v1', JSON.stringify([x])), id);
    await page.reload();
    await listReady(page);
    await page.check('#hide-seen');
    await expect.poll(() => count(page)).toBe(all - 1);
    await page.uncheck('#hide-seen');
    await expect.poll(() => count(page)).toBe(all);
    await clean();
  });
});
