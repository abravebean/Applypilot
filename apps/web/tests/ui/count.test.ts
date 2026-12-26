/** Counting visitors: once per browser, once a day, never a robot, and nothing about the person in it. */
import type { Browser, BrowserContext } from 'playwright';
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
    if (full) Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
  }, { robot: over.robot ?? false, full: over.full ?? false });
  const page = await context.newPage();
  const asked: string[] = [];
  const answers: number[] = [];
  page.on('request', (r) => { if (r.url().includes('/count/')) asked.push(r.url()); });
  page.on('response', (r) => { if (r.url().includes('/count/')) answers.push(r.status()); });
  return { page, asked, answers };
}
const NEW = () => `${base()}/count/new.js`;
const DAY = () => `${base()}/count/day.js`;

describe('counting visitors', () => {
  it('counts a new browser once, then once a day, whatever page it opens', async () => {
    const { page, asked, answers } = await person();
    await page.goto(`${base()}/?q=nurse`);
    await listReady(page);
    // The whole address: no search, id or anything else in it.
    await expect.poll(() => [...asked].sort()).toEqual([DAY(), NEW()]);
    await expect.poll(() => answers).toEqual([200, 200]);
    await page.goto(`${base()}/about/`, { waitUntil: 'networkidle' });
    await page.goto(`${base()}/`, { waitUntil: 'networkidle' });
    expect(asked).toHaveLength(2);
    expect(await context!.cookies()).toEqual([]);
    await page.evaluate(() => localStorage.setItem('ap.counted.v1', '"2026-01-01"')); // last here on another day
    await page.goto(`${base()}/privacy/`, { waitUntil: 'networkidle' });
    expect(asked.slice(2)).toEqual([DAY()]);
    expect(await page.locator('#count').textContent()).toBe('How we count visitors');
  });

  it.each([
    ['a browser run by a program', { robot: true }],
    ['a search engine', { userAgent: 'Mozilla/5.0 (Linux; Android 6.0.1) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' }],
    ['a browser that keeps nothing, which would be new on every page', { full: true }],
  ])('does not count %s', async (_, over) => {
    const { page, asked } = await person(over);
    await page.goto(`${base()}/about/`, { waitUntil: 'networkidle' });
    expect(asked).toEqual([]);
  });

  it('a failed count is never seen', async () => {
    const { page } = await person();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/count/*', (r) => r.abort());
    await page.goto(`${base()}/about/`, { waitUntil: 'networkidle' });
    expect(errors).toEqual([]);
  });

  it('the tests that open the site are not counted', async () => {
    const { requests, clean } = await open(browser, '/about/');
    expect(requests.filter((u) => u.includes('/count/'))).toEqual([]);
    await clean();
  });
});
