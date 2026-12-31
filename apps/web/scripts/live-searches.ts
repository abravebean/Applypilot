/**
 * Types searches on the live site, on a phone screen and a first visit each, and prints what a visitor gets: the count, the
 * address, the notes, the first ten jobs and how much was downloaded. Runs in Actions (reading-report.yml, check
 * "live-searches"); it only reads, and is left out of the visitor count.
 *
 *   node apps/web/scripts/live-searches.ts "cashier memphis; jobs near me"
 */
import { chromium, devices } from 'playwright';

const SITE = process.env.LIVE_URL ?? 'https://applypilot.kevinvtran.dev/';
const searches = (process.argv[2] ?? '').split(';').map((s) => s.trim()).filter(Boolean);
if (!searches.length) throw new Error('Name the searches, separated by ";"');
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
let failed = 0;
for (const q of searches) {
  const context = await browser.newContext({ ...devices['Pixel 7'] });
  try {
    const page = await context.newPage();
    // The site counts no robots. Here it may try to: the requests are only written down, never sent.
    await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
    const counted: string[] = [];
    await page.route('**/count/*', (r) => (counted.push(new URL(r.request().url()).pathname), r.abort()));
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const sizes: Array<Promise<[string, number]>> = [];
    page.on('requestfinished', (r) => void (/\/data\//.test(r.url()) && sizes.push(r.sizes().then((s) => [new URL(r.url()).pathname.split('/').pop()!, s.responseBodySize]))));
    await page.goto(SITE);
    await page.waitForSelector('body[data-ready="1"]', { timeout: 60_000 });
    const from = Date.now();
    await page.fill('#q', q);
    await page.press('#q', 'Enter');
    await page.waitForTimeout(1500);
    const onList = await page.locator('#count').count();
    if (onList) await page.waitForFunction(() => !/loading/.test(document.querySelector('#count')!.textContent ?? ''), null, { timeout: 60_000 });
    const took = Date.now() - from;
    await page.waitForTimeout(2500); // a search is read again once every job is in
    const said = await page.evaluate(() => {
      const seen = (s: string) => [...document.querySelectorAll<HTMLElement>(s)].filter((e) => e.offsetParent !== null).map((e) => e.innerText.replace(/\s+/g, ' ').trim()).filter(Boolean);
      return { h1: seen('h1'), count: seen('#count'), notes: seen('.plain, .elsewhere, #near-me, #state-pick'), rows: seen('main li.row').slice(0, 10) };
    });
    const got = await Promise.all(sizes);
    console.log(`## "${q}" ${decodeURIComponent(page.url().replace(SITE, '/'))}\n${[...said.h1.slice(0, 1), ...said.count, ...said.notes].join(' | ')}\n${took} ms; ${got.map(([f, n]) => `${f} ${(n / 1e6).toFixed(1)} MB`).join(', ')}; counted ${counted.join(' ') || 'nothing'}${errors.length ? `; ERRORS ${errors.join(' / ')}` : ''}`);
    said.rows.forEach((r, i) => console.log(`${i + 1}. ${r.slice(0, 220)}`));
    if (errors.length) failed++;
  } catch (e) {
    failed++;
    console.log(`## "${q}" could not be read: ${String(e).slice(0, 200)}`);
  } finally {
    await context.close();
  }
}
await browser.close();
if (failed) process.exitCode = 1;
