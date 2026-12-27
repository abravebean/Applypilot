/** Pages don't jump while they load: a list or a button that moves under a thumb gets the wrong tap, and search engines count it. */
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addResume, base, engine, launch, listReady, open } from './browser.ts';

let browser: Browser;
beforeAll(async () => void (browser = await launch()));
afterAll(() => browser.close());

/** How far things on screen moved without a tap (Google's layout shift; 0.1 is the most a good page has). Scripts and lists arrive late, as on a slow phone. */
async function moved(page: Page, path: string, done: () => Promise<unknown>): Promise<number> {
  await page.route('**/*', async (r) => {
    if (/\.js(\?|$)|\.gz/.test(r.request().url())) await new Promise((go) => setTimeout(go, 400));
    await r.fallback();
  });
  await page.addInitScript(() => {
    const w = window as unknown as { moved: number };
    w.moved = 0;
    new PerformanceObserver((l) => l.getEntries().forEach((e) => (w.moved += (e as unknown as { hadRecentInput: boolean }).hadRecentInput ? 0 : (e as unknown as { value: number }).value))).observe({ type: 'layout-shift', buffered: true });
  });
  await page.goto(base() + path);
  await done();
  await page.waitForTimeout(300);
  return page.evaluate(() => (window as unknown as { moved: number }).moved);
}

// Only Chromium measures this.
describe.runIf(engine === 'chromium')('on a phone, nothing jumps while loading', () => {
  it.each(['/?q=nurse', '/?field=healthcare&sort=new', '/'])('%s', async (path) => {
    const { page, clean } = await open(browser, '', 'phone', { openFilters: false });
    expect(await moved(page, path, () => listReady(page))).toBeLessThan(0.1);
    await clean();
  });

  it('the home page of someone with a resume', async () => {
    const { page, clean } = await open(browser, '', 'phone', { openFilters: false });
    await addResume(page);
    expect(await moved(page, '/', () => listReady(page))).toBeLessThan(0.1);
    await clean();
  });

  it('a job, My jobs and the resume page', async () => {
    const { page, clean } = await open(browser, '/', 'phone', { openFilters: false });
    await listReady(page);
    const job = await page.locator('#rows a[href*="/job/?id="]').first().getAttribute('href');
    expect(await moved(page, job!.replace(/^https?:\/\/[^/]+/, ''), () => page.waitForSelector('#job h1'))).toBeLessThan(0.1);
    expect(await moved(page, '/saved/', () => page.waitForSelector('#saved-root:not(:has(> .wait))'))).toBeLessThan(0.1);
    expect(await moved(page, '/resume/', () => page.waitForSelector('#resume-root > *'))).toBeLessThan(0.1);
    await clean();
  });
});
