/** The home page for someone new: the kinds of work, one-tap starts, and dark mode everywhere. */
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { a11y, addResume, base, engine, launch, listReady, open, overflowsX } from './browser.ts';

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
      expect(await shown(page, '.kinds')).toBe(false);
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

describe('Kinds of work', () => {
  for (const size of ['desktop', 'phone'] as const)
    it(`one tap on a kind lists its jobs, the same as its link, and the counts are true (${size})`, async () => {
      const inParts = size === 'phone' && engine !== 'firefox'; // Playwright's Firefox can't be a touch screen
      const { page, clean, requests } = await open(browser, '/', size, plain);
      await listReady(page);
      expect(await page.locator('h1').textContent()).toBe('What kind of work do you want?');
      expect(await page.locator('.kinds a').count()).toBe(8);
      expect(await overflowsX(page)).toBe(false);
      const tile = page.locator('.kinds [data-work=healthcare]');
      const link = (await tile.getAttribute('href'))!;
      const says = Number((await tile.locator('span').textContent())!.replace(/\D/g, ''));
      expect(says).toBeGreaterThan(0);
      expect(requests.filter((u) => !/icon|\/logos\//.test(u) && /\.(gif|mp4|webm|png|jpe?g)(\?|$)/.test(u))).toEqual([]); // the pictures are drawn in the page; company logos are files
      await tile.click();
      if (inParts) {
        // The last three weeks first, and the count says so.
        await expect.poll(() => page.locator('#count').textContent()).toContain('from the last 3 weeks');
        await page.click('#all-jobs');
      }
      await expect.poll(() => count(page)).toBe(says);
      expect(page.url()).toContain('field=healthcare');
      expect(await shown(page, '.kinds')).toBe(false);
      expect(await page.locator('#count').evaluate((el) => el === document.activeElement)).toBe(true);
      await page.goto(new URL(link, `${base()}/`).href); // before any script, the link does the same
      await listReady(page);
      if (inParts) await page.click('#all-jobs');
      await expect.poll(() => count(page)).toBe(says);
      await clean();
    });

  it('stay on a later visit, and make way for the list once there is a resume', async () => {
    const { page, clean } = await open(browser, '/', 'desktop', plain);
    await listReady(page);
    await page.evaluate(() => localStorage.setItem('ap.visit.v1', JSON.stringify({ prev: null, cur: Date.now() - 864e5, seen: Date.now() - 864e5 })));
    await page.reload();
    await listReady(page);
    expect(await shown(page, '.kinds')).toBe(true);
    expect(await shown(page, '#tour-open')).toBe(false);
    await addResume(page);
    expect(await shown(page, '.kinds')).toBe(false);
    expect(await page.locator('#mine').textContent()).toContain('Ranked for your resume');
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

  for (const path of ['/', '/?q=nurse', '/job/?id=JOB', '/resume/', '/saved/', '/answers/', '/companies/', '/company/?name=Hope%20Health', '/lab/', '/about/', '/privacy/', '/phone/', '/phone/try/', '/claude/', '/feedback/', '/states/', '/browse/', '/es/', '/questions/', '/whats-new/', '/why/', '/job-board-complaints/', '/extension/', '/jobs/', '/app/', '/ig/', '/teens/', '/career-change/'])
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
