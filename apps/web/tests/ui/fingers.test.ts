/**
 * The site on a phone, used with a finger: buttons are tall enough to press, typing never makes an iPhone zoom in,
 * a search that finds nothing offers a way out, and only the menu row stays on screen while reading down.
 */
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addResume, base, engine, launch, listReady, open, overflowsX } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

/** Buttons under 40 pixels tall and boxes whose text is under 16 pixels, on the page as it is now. */
const tooSmall = (page: Page) =>
  page.evaluate(() => {
    const seen = (e: Element) => e.getBoundingClientRect().width > 1 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    const name = (e: Element) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}.${e.className} "${((e as HTMLElement).innerText || '').slice(0, 30)}"`;
    const out: string[] = [];
    for (const e of document.querySelectorAll('.btn, button.chip, .tag.removable, .job-actions-2 .linkish')) {
      const h = Math.round(e.getBoundingClientRect().height);
      if (seen(e) && h < 40) out.push(`${h}px tall: ${name(e)}`);
    }
    for (const e of document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=file]), select, textarea:not([readonly])')) if (seen(e) && parseFloat(getComputedStyle(e).fontSize) < 16) out.push(`text under 16px: ${name(e)}`);
    return out;
  });

describe('with a finger', () => {
  it('every page has buttons big enough to press and boxes that do not zoom the page', async () => {
    const { page, clean } = await open(browser, '/?q=accountant', 'phone');
    await listReady(page);
    const job = (await page.locator('.row-link').first().getAttribute('href'))!;
    await addResume(page);
    const small: Record<string, string[]> = {};
    const check = async (path: string) => {
      const found = await tooSmall(page);
      if (found.length) small[path] = found;
      expect(await overflowsX(page), path).toBe(false);
    };
    await check('matches');
    for (const path of ['/?q=nurse', '/companies/', '/company/?name=Acme%20Software', '/resume/', '/saved/', '/answers/', '/phone/', '/app/', '/ig/', '/jobs/', '/feedback/', '/questions/', '/whats-new/', '/why/', '/job-board-complaints/', '/extension/', '/claude/', '/lab/', '/jobs/remote/', '/es/']) {
      await page.goto(base() + path);
      if (path.startsWith('/?')) await listReady(page);
      if (path === '/resume/') await page.waitForSelector('#resume-root > *');
      if (path === '/phone/') await page.waitForSelector('#phone-form');
      await check(path);
    }
    await page.goto(new URL(job, base()).href);
    await page.click('text=Get my apply kit');
    await page.waitForSelector('#resume-pdf');
    await page.click('text=Mark as applied');
    await check('job page with the apply kit');
    await page.goto(`${base()}/saved/`);
    await page.waitForSelector('.tracked li');
    await check('my jobs');
    expect(small).toEqual({});
    await clean();
  });

  it('a search that finds nothing says which filter to take off, and what that shows', async () => {
    const { page, clean } = await open(browser, '/?q=accountant&workplace=remote', 'phone');
    await listReady(page);
    expect(await page.locator('.empty').innerText()).toContain('Take one filter off');
    const out = page.locator('[data-without]', { hasText: 'Without Remote' });
    const n = Number((await out.locator('.muted').textContent())!.replace(/\D/g, ''));
    expect(n).toBeGreaterThan(0);
    await out.click();
    await expect.poll(async () => Number((await page.locator('#count strong').textContent())!.replace(/\D/g, ''))).toBe(n);
    expect(page.url()).not.toContain('remote');
    // Words nothing answers to: straight to all jobs.
    await page.fill('#q', 'zzzxq');
    await page.keyboard.press('Enter');
    await page.click('[data-start-over]');
    await expect.poll(() => page.locator('.row-link').count()).toBeGreaterThan(10);
    expect(await page.locator('#q').inputValue()).toBe('');
    await clean();
  });

  // Firefox has no phone mode here, so the page can't tell it is on a phone.
  it.skipIf(engine === 'firefox')('a job page on a phone offers the Fill bookmark, not a Chrome extension it can’t add', async () => {
    const { page, clean } = await open(browser, '/?q=accountant', 'phone');
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.waitForSelector('[data-ext=phone]');
    expect(await page.locator('[data-ext=off]').count()).toBe(0);
    expect(await page.locator('[data-ext=phone] a').getAttribute('href')).toMatch(/\/phone\/$/);
    await clean();
  });

  it('reading down a page keeps the menu row and gives the rest of the header back to the page', async () => {
    const { page, clean } = await open(browser, '/?q=nurse', 'phone');
    await listReady(page);
    await page.evaluate(() => window.scrollTo(0, 900));
    await expect.poll(async () => Math.round((await page.locator('header.top').boundingBox())!.y)).toBe(-56);
    const menu = (await page.locator('header.top nav a', { hasText: 'My jobs' }).boundingBox())!;
    expect(menu.y).toBeGreaterThanOrEqual(0);
    expect(menu.y + menu.height).toBeLessThan(60);
    await clean();
  });

  it('someone with a resume or a saved search is not called new', async () => {
    const { page, clean } = await open(browser, '/', 'phone', { openFilters: false });
    await listReady(page);
    expect(await page.locator('.tour-line').isVisible()).toBe(true);
    await addResume(page);
    await page.goto(`${base()}/`);
    await listReady(page);
    expect(await page.locator('.tour-line').isVisible()).toBe(false);
    await clean();
  });
});
