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
  // A phone gets the older jobs in two parts; these are in the last one.
  for (const file of ['list-older.js', 'list-months.js']) await add(file, (j) => like(j, 9, 'Security Guard', 'Marietta, GA'));
}
const count = async (page: Page) => Number((await page.locator('#count strong').first().textContent())!.replace(/,/g, ''));

describe('pay by the hour', () => {
  const paid = (j: Job, max: number): Job[] => like(j, 1, 'Forklift Driver', 'Austin, TX').map((x) => ({ ...x, id: `${x.id.slice(0, -2)}${max}`, company: `Forks ${max}`, pay: { min: max, max, period: 'hour' as const } }));

  it('keeps the amount someone typed, and shows only jobs that pay it', async () => {
    const { page, clean } = await open(browser, '/about/', 'phone');
    await page.route('**/data/list.js?*', async (r) => {
      const list = await (await r.fetch()).json();
      const jobs = decodeIndex(list);
      await r.fulfill({ json: packIndex(encodeIndex([...jobs, ...[17, 20, 23, 26].flatMap((n) => paid(jobs[0]!, n))], list.day)) });
    });
    await page.goto(new URL('/', page.url()).href);
    await listReady(page);
    await page.fill('#q', 'forklift driver $23 an hour');
    await page.press('#q', 'Enter');
    await expect.poll(() => count(page), { timeout: 10_000 }).toBe(2);
    expect(await page.locator('#chips').textContent()).toContain('$23/hr+');
    // Another filter reads them all back from the menus: the amount has to survive that.
    await page.locator('input[name=workplace][value=unstated]').evaluate((x) => (x as HTMLInputElement).click());
    expect(new URL(page.url()).searchParams.get('pay')).toBe('47840');
    expect(await count(page)).toBe(2);
    await page.locator('select[name=pay]').evaluate((x) => { (x as HTMLSelectElement).value = String(18 * 2080); x.dispatchEvent(new Event('change', { bubbles: true })); });
    await expect.poll(() => count(page)).toBe(3);
    expect(await page.locator('select[name=pay] [data-own]').count()).toBe(0);
    await clean();
  });
});

describe('a teenager’s search', () => {
  it('goes to the page of jobs that hire at that age', async () => {
    const { page, clean } = await open(browser, '/', 'phone');
    await listReady(page);
    await page.fill('#q', 'jobs for 16 year olds');
    await page.press('#q', 'Enter');
    await page.waitForURL(/\/teens\/\?age=16/);
    expect(await page.locator('h1').textContent()).toMatch(/teen/i);
    await clean();
  });
});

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

  for (const kind of ['phone', 'desktop'] as const)
    it(`does so for a search sent before any job has arrived (${kind})`, async () => {
      const { page, clean } = await open(browser, '/about/', kind);
      await withGuards(page);
      let arrive = () => {};
      const sent = new Promise<void>((go) => (arrive = go));
      await page.route('**/data/list.js?*', async (r) => {
        await sent;
        await r.fallback();
      });
      await page.goto(new URL('/', page.url()).href, { waitUntil: 'commit' });
      await page.fill('#q', 'security guard atlanta');
      await page.press('#q', 'Enter');
      await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe('security guard atlanta');
      arrive();
      await expect.poll(() => count(page), { timeout: 10_000 }).toBe(11);
      expect(new URL(page.url()).searchParams.get('place')).toBe('Atlanta, GA');
      await clean();
    });

  it('"new york" is the city, though its words find the whole state', async () => {
    const { page, clean } = await open(browser, '/about/');
    await page.route('**/data/list.js?*', async (r) => {
      const list = await (await r.fetch()).json();
      const jobs = decodeIndex(list);
      await r.fulfill({ json: packIndex(encodeIndex([...jobs, ...like(jobs[0]!, 9, 'Dock Worker', 'Rochester, NY'), ...like(jobs[0]!, 6, 'Dock Worker', 'New York, NY')], list.day)) });
    });
    await page.goto(new URL('/', page.url()).href);
    await listReady(page);
    await page.fill('#q', 'dock worker new york');
    await page.press('#q', 'Enter');
    await expect.poll(() => count(page), { timeout: 10_000 }).toBe(6);
    expect(new URL(page.url()).searchParams.get('place')).toBe('New York, NY');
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

  for (const [box, first] of [['#state-pick-in', 'warehouse associate'], ['#city-in', '']] as const)
    it(`a city that several states have is the busiest one, not all of them (${box})`, async () => {
      const { page, clean } = await open(browser, '/about/', box === '#city-in' ? 'desktop' : 'phone');
      await page.route('**/data/list.js?*', async (r) => {
        const list = await (await r.fetch()).json();
        const jobs = decodeIndex(list);
        const j = jobs[0]!;
        await r.fulfill({ json: packIndex(encodeIndex([...jobs, ...like(j, 3, 'Warehouse Associate', 'Memphis, TN'), ...like(j, 1, 'Warehouse Associate', 'Memphis, TX').map((x) => ({ ...x, id: `t${x.id}` })), ...like(j, 1, 'Warehouse Associate', 'Memphis, IN').map((x) => ({ ...x, id: `i${x.id}` })), ...like(j, 2, 'Warehouse Associate', 'Louisville, KY')], list.day)) });
      });
      await page.goto(new URL('/', page.url()).href);
      await listReady(page);
      if (first) {
        await page.fill('#q', first);
        await page.press('#q', 'Enter');
        await page.waitForSelector(`${box}:visible`);
      }
      await page.fill(box, 'Memphis');
      await page.press(box, 'Enter');
      await expect.poll(() => new URL(page.url()).searchParams.get('place'), { timeout: 10_000 }).toBe('Memphis, TN');
      await expect.poll(() => count(page)).toBe(3);
      await clean();
    });
});
