/** After a resume is added, the list starts around the place the person wants to work. */
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decodeIndex, encodeIndex, packIndex } from '../../src/shared.ts';
import { a11y, launch, listReady, open, overflowsX, RESUME_TEXT } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

/** The fixture's jobs, plus nurse jobs: some in Muskogee (about 45 miles from Tulsa), some in Ohio, one remote. */
async function withNurses(page: Page, nearby: number) {
  await page.route('**/data/list.json', async (r) => {
    const file = await (await r.fetch()).json();
    const jobs = decodeIndex(file);
    const nurse = { ...jobs[0]!, field: 'healthcare' as const, level: 'mid' as const, workplace: 'onsite' as const, skills: ['epic', 'bls'], otherPlaces: [], yearsMin: null };
    const at = (n: number, place: string, more = {}) => Array.from({ length: n }, (_, i) => ({ ...nurse, id: `n${place.slice(0, 3)}${String(i).padStart(4, '0')}`, title: `Registered Nurse ${place.slice(0, 3)} ${i}`, company: `Clinic ${i}`, location: place, place, states: [place.slice(-2)], ...more }));
    const remote = at(1, 'Remote, US', { workplace: 'remote', place: '', states: [] });
    await r.fulfill({ json: packIndex(encodeIndex([...jobs, ...at(nearby, 'Muskogee, OK'), ...at(30, 'Columbus, OH'), ...remote], file.day)) });
  });
}

async function add(page: Page, before?: () => Promise<void>) {
  await page.evaluate(() => localStorage.clear());
  await page.goto(new URL('/resume/', page.url()).href);
  await page.click('summary:has-text("Paste")');
  await page.fill('#paste', RESUME_TEXT.replace('Dallas, TX |', 'Tulsa, OK |'));
  await page.click('#use-text');
  await page.waitForSelector('#review');
  await before?.();
  const sent: string[] = [];
  page.on('request', (r) => sent.push(r.url()));
  await page.click('text=Save and see matches');
  await page.waitForURL(/sort=match#near$/);
  await listReady(page);
  return sent;
}
const count = async (page: Page) => Number((await page.locator('#count strong').textContent())!.replace(/,/g, ''));
const titles = (page: Page) => page.locator('#rows .row h3, #rows .row .title').allTextContents();

describe('a list that starts near home', () => {
  for (const phone of [false, true])
    it(`uses the resume’s city, widens until there are enough jobs, and can be taken off (${phone ? 'phone' : 'desktop'})`, async () => {
      const { page, clean } = await open(browser, '/about/', phone ? 'phone' : 'desktop');
      await withNurses(page, 25);
      const sent = await add(page, async () => {
        expect(await page.inputValue('input[name="near"]')).toBe('Tulsa, OK');
        expect(await a11y(page)).toEqual([]);
        expect(await overflowsX(page)).toBe(false);
      });
      const near = await count(page);
      const rows = (await titles(page)).join(' ');
      expect(rows).toContain('Mus');
      expect(rows).toContain('Rem'); // remote jobs are fine
      expect(rows).not.toContain('Col');
      // The place is worked out in the page: no address it asks for names it.
      expect(sent.filter((u) => /tulsa|muskogee/i.test(decodeURIComponent(u)))).toEqual([]);
      const chip = page.locator('#chips .chip', { hasText: 'Tulsa' });
      await expect.poll(() => chip.count()).toBe(1);
      await chip.click();
      await expect.poll(() => count(page)).toBeGreaterThan(near + 30); // Ohio and the rest are back
      expect(page.url()).not.toContain('#near');
      await clean();
    });

  it('shows the whole country when few jobs are near, or when the box is emptied', async () => {
    const { page, clean } = await open(browser, '/about/');
    await withNurses(page, 3);
    await add(page);
    const all = await count(page);
    expect(all).toBeGreaterThan(60);
    expect(await page.locator('#chips .chip', { hasText: 'Tulsa' }).count()).toBe(0);
    await withNurses(page, 25);
    await add(page, () => page.fill('input[name="near"]', ''));
    expect(await count(page)).toBe(all + 22);
    expect(await page.locator('#chips .chip', { hasText: 'Tulsa' }).count()).toBe(0);
    await clean();
  });

  it('a state, typed or ticked, lists that state', async () => {
    const { page, clean } = await open(browser, '/about/');
    await withNurses(page, 25);
    await add(page, () => page.fill('input[name="near"]', 'Ohio'));
    const rows = (await titles(page)).join(' ');
    expect(rows).toContain('Col');
    expect(rows).not.toContain('Mus');
    await clean();
  });
});
