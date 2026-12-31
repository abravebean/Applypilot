/** Counting visitors: once per browser, once a day, never a robot, and nothing about the person in it. */
import type { Browser, BrowserContext, Page } from 'playwright';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { base, launch, listReady, open } from './browser.ts';

let browser: Browser;
let context: BrowserContext | undefined;
beforeAll(async () => {
  browser = await launch();
});
afterEach(() => context?.close());
afterAll(() => browser?.close());

/** A person's browser: the test's own says it is driven by a program, and names itself headless. */
async function person(over: { userAgent?: string; robot?: boolean; full?: boolean } = {}) {
  context = await browser.newContext({ userAgent: over.userAgent ?? 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36' });
  await context.addInitScript(({ robot, full }) => {
    if (!robot) Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
    // Says which event did it when somebody is counted with nobody at the page.
    const by: string[] = ((globalThis as { byHand?: string[] }).byHand = []);
    for (const k of ['pointermove', 'pointerdown', 'touchstart', 'wheel', 'keydown']) addEventListener(k, (e) => { if (e.isTrusted) by.push(`${k} ${(e as PointerEvent).clientX},${(e as PointerEvent).clientY}`); }, true);
    if (full) Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
  }, { robot: over.robot ?? false, full: over.full ?? false });
  const page = await context.newPage();
  const asked: string[] = [];
  const answers: number[] = [];
  page.on('request', (r) => { if (r.url().includes('/count/')) asked.push(r.url()); });
  page.on('response', (r) => { if (r.url().includes('/count/')) answers.push(r.status()); });
  return { page, asked, answers };
}
const touch = (page: Page) => page.keyboard.press('Shift');
const NEW = () => `${base()}/count/new.js`;
const DAY = () => `${base()}/count/day.js`;

describe('counting visitors', () => {
  it('counts a new browser once, then once a day, whatever page it opens', async () => {
    const { page, asked, answers } = await person();
    await page.goto(`${base()}/?q=nurse`);
    await listReady(page);
    await page.evaluate(() => dispatchEvent(new Event('pointermove'))); // a script's, not a hand's
    await page.waitForTimeout(300);
    expect(asked, `set off by ${await page.evaluate(() => (globalThis as { byHand?: string[] }).byHand?.join('; '))}`).toEqual([]);
    await touch(page);
    // The whole address: no search, id or anything else in it.
    await expect.poll(() => [...asked].sort()).toEqual([DAY(), NEW()]);
    await expect.poll(() => answers).toEqual([200, 200]);
    await page.goto(`${base()}/about/`, { waitUntil: 'networkidle' });
    await touch(page);
    await page.goto(`${base()}/`, { waitUntil: 'networkidle' });
    await touch(page);
    await page.waitForTimeout(300);
    expect(asked).toHaveLength(2);
    expect(await context!.cookies()).toEqual([]);
    await page.evaluate(() => localStorage.setItem('ap.counted.v1', '"2026-01-01"')); // last here on another day
    await page.goto(`${base()}/privacy/`, { waitUntil: 'networkidle' });
    await touch(page);
    await expect.poll(() => asked.slice(2)).toEqual([DAY()]);
    await touch(page);
    await page.waitForTimeout(300);
    expect(asked).toHaveLength(3);
    expect(await page.locator('#count').textContent()).toBe('How we count visitors');
  });

  it('counts that somebody searched, opened a job and tapped Apply, once a day each, and never which', async () => {
    const { page, asked, answers } = await person();
    const steps = () => asked.filter((x) => !/\/(?:new|day)\.js$/.test(x));
    await page.goto(`${base()}/`);
    await listReady(page);
    for (const q of ['nurse', 'engineer']) {
      await page.fill('#q', q);
      await page.press('#q', 'Enter');
    }
    await expect.poll(steps).toEqual([`${base()}/count/search.js`]);
    await page.fill('#q', '');
    await page.press('#q', 'Enter');
    const href = await page.locator('#rows a[href*="job/?id="]').first().getAttribute('href');
    for (let i = 0; i < 2; i++) {
      await page.goto(new URL(href!, `${base()}/`).href);
      await page.locator('#apply').waitFor();
      // The employer's page isn't opened: only the tap counts.
      await page.evaluate(() => document.querySelector('#apply')!.addEventListener('click', (e) => e.preventDefault()));
      await page.locator('#apply').click();
    }
    await expect.poll(steps).toEqual(['search', 'job', 'apply'].map((x) => `${base()}/count/${x}.js`));
    await expect.poll(() => answers.every((x) => x === 200)).toBe(true);
  });

  it('says which of our posts brought somebody new, once', async () => {
    const { page, asked, answers } = await person();
    await page.goto(`${base()}/ig/`, { waitUntil: 'networkidle' });
    await touch(page);
    await expect.poll(() => [...asked].sort()).toEqual([DAY(), `${base()}/count/new-ig.js`, NEW()].sort());
    await expect.poll(() => answers).toEqual([200, 200, 200]);
    await page.evaluate(() => localStorage.setItem('ap.counted.v1', '"2026-01-01"'));
    await page.reload({ waitUntil: 'networkidle' });
    await touch(page);
    await expect.poll(() => asked.slice(3)).toEqual([DAY()]);
  });

  it.each([
    ['a browser run by a program', { robot: true }],
    ['a search engine', { userAgent: 'Mozilla/5.0 (Linux; Android 6.0.1) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' }],
    ['a browser that keeps nothing, which would be new on every page', { full: true }],
  ])('does not count %s', async (_, over) => {
    const { page, asked } = await person(over);
    await page.goto(`${base()}/about/`, { waitUntil: 'networkidle' });
    await touch(page);
    await page.waitForTimeout(300);
    expect(asked).toEqual([]);
  });

  it('a mouse that only rests is nobody: browsers say it moved when the page is drawn anew under it', async () => {
    const { page, asked } = await person();
    await page.goto(`${base()}/about/`, { waitUntil: 'networkidle' });
    await page.mouse.move(0, 0);
    await page.mouse.move(0, 0);
    await page.waitForTimeout(300);
    expect(asked).toEqual([]);
    await page.mouse.move(40, 60);
    await expect.poll(() => asked.length).toBe(2);
  });

  it('a failed count is never seen', async () => {
    const { page } = await person();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    let tried = 0;
    await page.route('**/count/*', (r) => (tried++, r.abort()));
    await page.goto(`${base()}/about/`, { waitUntil: 'networkidle' });
    await touch(page);
    await expect.poll(() => tried).toBe(2);
    expect(errors).toEqual([]);
  });

  it('the tests that open the site are not counted', async () => {
    const { page, requests, clean } = await open(browser, '/about/');
    await touch(page);
    await page.waitForTimeout(300);
    expect(requests.filter((u) => u.includes('/count/'))).toEqual([]);
    await clean();
  });
});
