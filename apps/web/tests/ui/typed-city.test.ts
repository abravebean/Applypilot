/** "Security guard atlanta": a city typed with no "in" or "near" is a place, and the towns around it count. */
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decodeIndex, encodeIndex, FLAG, packIndex, type Job } from '../../src/shared.ts';
import { launch, listReady, open } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

const like = (j: Job, n: number, title: string, place: string): Job[] =>
  Array.from({ length: n }, (_, i) => ({ ...j, id: `${place.slice(0, 3)}${title.slice(0, 3)}${String(i).padStart(4, '0')}`.toLowerCase(), title, company: `Guards ${place.slice(0, 3)} ${i}`, field: 'other' as const, workplace: 'onsite' as const, location: place, place, otherPlaces: [], moreLocations: 0, states: [place.slice(-2)] }));

/** Atlanta's jobs are among the newest; those in Marietta, 16 miles away, come with the older ones. Mobile, AL has a few, and "mobile" is mostly a word. */
async function withGuards(page: Page) {
  const add = async (file: string, more: (j: Job) => Job[]) =>
    page.route(`**/data/${file}?*`, async (r) => {
      const list = await (await r.fetch()).json();
      const jobs = decodeIndex(list);
      await r.fulfill({ json: packIndex(encodeIndex([...jobs, ...more(jobs[0]!)], list.day)) });
    });
  await add('list.js', (j) => [...like(j, 2, 'Security Guard', 'Atlanta, GA'), ...like(j, 3, 'Mobile Developer', 'Austin, TX'), ...like(j, 1, 'Security Guard', 'Mobile, AL'), ...like(j, 1, 'Registered Nurse', 'Boise, ID').map((x) => ({ ...x, flags: FLAG.weekends }))]);
  await add('list-older.js', (j) => like(j, 9, 'Security Guard', 'Marietta, GA'));
}
const count = async (page: Page) => Number((await page.locator('#count strong').first().textContent())!.replace(/,/g, ''));

describe('a city typed with the job', () => {
  for (const kind of ['phone', 'desktop'] as const)
    it(`finds the towns around it too, on a first visit (${kind})`, async () => {
      const { page, clean } = await open(browser, '/about/', kind);
      await withGuards(page);
      await page.goto(new URL('/', page.url()).href);
      await listReady(page);
      await page.fill('#q', 'security guard atlanta');
      await page.press('#q', 'Enter');
      await expect.poll(() => count(page), { timeout: 10_000 }).toBe(11);
      expect(await page.locator('[data-words]').textContent()).toBe('Search the words instead');
      expect(await page.locator('#state-pick').isVisible()).toBe(false); // the search said where
      await page.click('[data-words]');
      await expect.poll(() => count(page)).toBe(2);
      await clean();
    });

  it('a search of nothing but filters doesn’t hide the next one', async () => {
    const { page, clean } = await open(browser, '/about/');
    await withGuards(page);
    await page.goto(new URL('/', page.url()).href);
    await listReady(page);
    const search = async (q: string) => {
      await page.fill('#q', q);
      await page.press('#q', 'Enter');
    };
    await search('weekend shift');
    await expect.poll(() => new URL(page.url()).searchParams.get('shift')).toBe('weekend');
    await search('registered nurse');
    await expect.poll(() => count(page)).toBeGreaterThan(20);
    expect(new URL(page.url()).searchParams.get('shift')).toBeNull();
    await clean();
  });

  it('leaves a word that is mostly work as typed', async () => {
    const { page, clean } = await open(browser, '/about/');
    await withGuards(page);
    await page.goto(new URL('/', page.url()).href);
    await listReady(page);
    await page.fill('#q', 'mobile');
    await page.press('#q', 'Enter');
    await expect.poll(() => count(page)).toBe(4);
    expect(new URL(page.url()).searchParams.get('place')).toBeNull();
    await clean();
  });
});
