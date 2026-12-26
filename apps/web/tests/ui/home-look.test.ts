/** The home page for someone new: what the site is, one-tap starts, "Start here" with its demo, and dark mode everywhere. */
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { a11y, addResume, base, launch, listReady, open, overflowsX } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

const plain = { openFilters: false };
const shown = (page: Page, sel: string) => page.locator(sel).first().isVisible();
const count = async (page: Page) => Number((await page.locator('#count strong').textContent())!.replace(/\D/g, ''));
const theme = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme ?? 'light');

describe('one-tap starts', () => {
  for (const [name, link] of [['Remote', '?workplace=remote'], ['Entry level', '?level=entry']] as const)
    it(`${name} shows the same jobs as its link, and works before any script`, async () => {
      const { page, clean } = await open(browser, `/${link}`, 'phone', plain);
      const n = await listReady(page);
      await page.goto(`${base()}/`);
      await page.evaluate(() => localStorage.clear()); // the last search would come back
      await page.goto(`${base()}/`);
      const all = await listReady(page);
      const tap = page.locator('.taps').getByText(name, { exact: true });
      expect(await tap.getAttribute('href')).toContain(link);
      await tap.click();
      await expect.poll(() => count(page)).toBe(n);
      expect(n).toBeLessThan(all);
      expect(page.url()).toContain(link.slice(1));
      expect(await shown(page, '.taps')).toBe(false);
      expect(await shown(page, '.begin')).toBe(false);
      expect(await page.locator('#count').evaluate((el) => el === document.activeElement)).toBe(true);
      await clean();
    });

  it('Near me asks for a place, then lists jobs around it', async () => {
    const { page, clean } = await open(browser, '/', 'phone', plain);
    const all = await listReady(page);
    await page.click('[data-tap=near]');
    expect(await page.locator('#state-pick-in').evaluate((el) => el === document.activeElement)).toBe(true);
    await page.keyboard.type('Denver, CO');
    await page.keyboard.press('Enter');
    await expect.poll(() => count(page)).toBeLessThan(all);
    expect(await count(page)).toBeGreaterThan(0);
    expect(new URL(page.url()).searchParams.get('place')).toBe('Denver, CO');
    await clean();
  });
});

describe('Start here', () => {
  it('says in the first line that it is a free job search, and gives three steps', async () => {
    const { page, clean } = await open(browser, '/', 'phone', plain);
    expect(await page.locator('h1').textContent()).toMatch(/^Free job search/);
    expect(await page.locator('.path li').count()).toBe(3);
    expect(await shown(page, '.begin h2')).toBe(true);
    await clean();
  });

  it('the demo plays through once, can be paused and played again, and downloads nothing', async () => {
    const { page, clean, requests } = await open(browser, '', 'desktop', plain);
    await page.clock.install();
    await page.goto(`${base()}/`);
    await listReady(page);
    const show = page.locator('#show');
    const button = show.locator('button');
    const scene = () => show.getAttribute('data-scene');
    await show.scrollIntoViewIfNeeded();
    await expect.poll(() => button.textContent()).toBe('Pause');
    await button.click();
    expect(await button.textContent()).toBe('Play');
    await page.clock.runFor(20_000);
    expect(await scene()).toBe('1');
    await button.click();
    await page.clock.runFor(4_300);
    expect(await scene()).toBe('2');
    expect(await page.locator('.path li.on').count()).toBe(2);
    await page.clock.runFor(9_000);
    expect(await scene()).toBe('3');
    expect(await button.textContent()).toBe('Play again');
    expect(requests.filter((u) => !/icon/.test(u) && /\.(gif|mp4|webm|png|jpe?g)(\?|$)/.test(u))).toEqual([]);
    await clean();
  });

  it('stays still for someone who asked for less motion, until they press Play', async () => {
    const { page, clean } = await open(browser, '', 'desktop', plain);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`${base()}/`);
    await listReady(page);
    await page.locator('#show').scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    expect(await page.locator('#show button').textContent()).toBe('Play');
    await page.click('#show button');
    expect(await page.locator('#show button').textContent()).toBe('Pause');
    await clean();
  });

  it('is only for someone new: not with a resume, and not on a later visit', async () => {
    const { page, clean } = await open(browser, '/', 'desktop', plain);
    await listReady(page);
    await page.evaluate(() => localStorage.setItem('ap.visit.v1', JSON.stringify({ prev: null, cur: Date.now() - 864e5, seen: Date.now() - 864e5 })));
    await page.reload();
    expect(await shown(page, '.path')).toBe(false); // before the page's own script, so nothing jumps
    await listReady(page);
    expect(await shown(page, '.show')).toBe(false);
    expect(await shown(page, '.promo .btn')).toBe(true);
    expect(await shown(page, '.taps')).toBe(true);
    await addResume(page);
    expect(await shown(page, '.path')).toBe(false);
    expect(await page.locator('.promo').textContent()).toContain('Ranked for your resume');
    await clean();
  });
});

describe('dark mode', () => {
  it('follows the device, and the button is kept from page to page', async () => {
    const { page, clean } = await open(browser, '', 'phone', plain);
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto(`${base()}/`);
    expect(await theme(page)).toBe('dark');
    await expect.poll(() => page.locator('#theme').getAttribute('aria-pressed')).toBe('true');
    await page.click('#theme');
    expect(await theme(page)).toBe('light');
    await page.goto(`${base()}/about/`);
    expect(await theme(page)).toBe('light');
    await expect.poll(() => page.locator('#theme').getAttribute('aria-pressed')).toBe('false');
    // Back to what the device has: it follows the device again.
    await page.click('#theme');
    expect(await page.evaluate(() => localStorage.getItem('ap.theme.v1'))).toBeNull();
    await page.emulateMedia({ colorScheme: 'light' });
    await expect.poll(() => theme(page)).toBe('light');
    await clean();
  });

  for (const path of ['/', '/?q=nurse', '/job/?id=JOB', '/resume/', '/saved/', '/answers/', '/companies/', '/company/?name=Hope%20Health', '/lab/', '/about/', '/privacy/', '/phone/', '/phone/try/', '/claude/', '/feedback/', '/states/', '/browse/', '/es/', '/questions/', '/whats-new/', '/why/', '/extension/', '/jobs/', '/app/', '/teens/', '/career-change/'])
    it(`can be read in the dark, with and without a resume: ${path}`, async () => {
      const { page, clean } = await open(browser, '', 'desktop', plain);
      await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
      let to = path;
      if (path.includes('JOB')) {
        await page.goto(`${base()}/`);
        to = path.replace('JOB', new URL((await page.locator('.row-link').first().getAttribute('href'))!, base()).searchParams.get('id')!);
      }
      const problems: string[] = [];
      for (const resume of [false, true]) {
        if (resume) await addResume(page);
        await page.goto(base() + to);
        await page.waitForLoadState('networkidle');
        if (path.startsWith('/?') || path === '/') await listReady(page);
        expect(await theme(page)).toBe('dark');
        for (const v of await a11y(page)) problems.push(`${resume ? 'with resume: ' : ''}${v}`);
      }
      expect(problems).toEqual([]);
      expect(await overflowsX(page)).toBe(false);
      await clean();
    });
});
