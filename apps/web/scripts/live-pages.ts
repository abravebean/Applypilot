/**
 * Opens job pages of the live site on a phone screen and prints each one whole, to be read as a visitor reads it.
 * Runs in Actions (reading-report.yml, check "live-pages"); it only reads. See .claude/skills/read-as-visitor.
 *
 *   node apps/web/scripts/live-pages.ts [--seed 1] [--pages 40] [--find "federal jobs"]
 */
import { chromium, devices } from 'playwright';
import { decodeIndex, filtersFromQuery, LIST_FILES, matches, readList } from '../src/shared.ts';

const args = process.argv.slice(2);
const flag = (name: string, fallback: number) => Number(args[args.indexOf(`--${name}`) + 1 || args.length] ?? fallback) || fallback;
const [seed, pages] = [flag('seed', 1), flag('pages', 40)];
const find = args.includes('--find') ? args[args.indexOf('--find') + 1] ?? '' : '';
const SITE = 'https://applypilot.kevinvtran.dev/';

/** The same jobs for the same seed, others for another. */
const order = (id: string) => [...id].reduce((x, c) => (Math.imul(x, 31) + c.charCodeAt(0)) >>> 0, seed * 7919);
const lists = await Promise.all(LIST_FILES.map((file) => readList(SITE, file)));
const all = lists.flatMap((file) => decodeIndex(file)).filter((j) => j.country !== 'intl');
const today = new Date().toISOString().slice(0, 10);
const wanted = filtersFromQuery(`q=${encodeURIComponent(find)}`);
const found = find ? all.filter((j) => matches(j, wanted, today)) : all;
if (find) console.log(`## "${find}": ${found.length} jobs of ${all.length}`);
const jobs = found.sort((a, b) => order(a.id) - order(b.id));

const browser = await chromium.launch({ channel: 'chrome' });
const page = await (await browser.newContext({ ...devices['Pixel 7'] })).newPage();
let failed = 0;
for (const job of jobs.slice(0, pages)) {
  try {
    await page.goto(`${SITE}job/?id=${job.id}`);
    await page.waitForFunction(() => (document.querySelector('h1')?.textContent ?? '').length > 2 && document.body.innerText.length > 1200, null, { timeout: 15_000 });
    await page.waitForTimeout(700); // the pay check and similar jobs come last
    const text = await page.evaluate(() => (document.querySelector('main') as HTMLElement).innerText);
    console.log(`## ${job.id} ${text.slice(0, 5000).replace(/\s*\n\s*/g, ' ¶ ').replace(/\s+/g, ' ')}`);
  } catch (e) {
    failed++;
    console.log(`## could not open ${job.id} (${job.title}): ${String(e).slice(0, 120)}`);
  }
}
await browser.close();
// A page or two may be slow; most of them failing means the site is broken.
if (failed > pages / 2) process.exitCode = 1;
