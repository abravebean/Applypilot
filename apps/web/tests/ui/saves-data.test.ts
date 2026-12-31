/**
 * A phone, or a computer that saves data (or has little memory, or a slow connection), opens the home page without downloading the
 * older jobs, about ten times the newest. They come at the first search or filter, or when asked for.
 */
import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decodeIndex, encodeIndex, packIndex } from '../../src/shared.ts';
import { a11y, base, engine, launch, listReady, open } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

/** The older jobs come in one file, or on a phone in two: the last three weeks, and the rest when those hold few. */
const older = (requests: string[]) => requests.filter((u) => /list-(older|weeks)\.js/.test(u)).length;
const rest = (requests: string[]) => requests.filter((u) => u.includes('list-months.js')).length;
const count = async (page: import('playwright').Page) => Number((await page.locator('#count strong').textContent())!.replace(/\D/g, ''));
const smallPhone = () => Object.defineProperty(navigator, 'deviceMemory', { get: () => 2 });

describe('an iPhone, which says nothing about itself', () => {
  // Playwright's Firefox can't be a touch screen.
  it.skipIf(engine === 'firefox')('opens the home page without the older jobs, says how many there are, and gets them at the first filter', async () => {
    const { page, requests, clean } = await open(browser, '/', 'phone');
    const newest = await listReady(page);
    expect(older(requests)).toBe(0);
    const all = Number((await page.locator('#all-jobs').textContent())!.replace(/\D/g, ''));
    expect(all).toBeGreaterThan(newest);
    // One line, not squeezed into a column beside Filters and Sort.
    expect((await page.locator('#count').boundingBox())!.height).toBeLessThan(50);
    await page.click('#all-jobs');
    await expect.poll(() => count(page)).toBe(all);
    expect(older(requests)).toBe(1);
    await clean();
  });

  it.skipIf(engine === 'firefox')('starts the download at a tap on the search box, shows the newest matches meanwhile, then what a computer shows', async () => {
    const { page, requests, clean } = await open(browser, '/', 'phone');
    await listReady(page);
    let go = () => {};
    const held = new Promise<void>((r) => (go = r));
    await page.route('**/data/list-weeks.js?*', async (r) => (await held, r.continue()));
    const [asked] = await Promise.all([page.waitForRequest('**/data/list-weeks.js?*'), page.tap('#q')]);
    expect(asked.url()).toContain('list-weeks');
    expect(rest(requests)).toBe(0);
    expect(await page.locator('#count').textContent()).toContain('newest only');
    await page.fill('#q', 'engineer');
    await page.press('#q', 'Enter');
    await expect.poll(() => page.locator('#count').textContent()).toContain('so far, loading older ones');
    go();
    await expect.poll(() => page.locator('#count').textContent()).not.toContain('so far');
    expect(older(requests)).toBe(1);
    const rows = (p: typeof page) => p.locator('#rows a[href*="job/?id="]').evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).search));
    const full = await open(browser, '/?q=engineer&sort=rel');
    await listReady(full.page);
    expect(await count(page)).toBe(await count(full.page));
    expect(await rows(page)).toEqual(await rows(full.page));
    // Clearing it goes back to every job, the older ones too, once asked for.
    await page.fill('#q', '');
    await page.press('#q', 'Enter');
    await full.page.goto(`${base()}/`);
    await listReady(full.page);
    if (await page.locator('#all-jobs').count()) await page.click('#all-jobs');
    await expect.poll(() => count(page)).toBe(await count(full.page));
    expect(await rows(page)).toEqual(await rows(full.page));
    await full.clean();
    await clean();
  });

  it('with a saved search, gets everything: its count of new jobs must be right', async () => {
    const { page, requests, clean } = await open(browser, '', 'phone');
    await page.addInitScript(() => localStorage.setItem('ap.searches.v1', JSON.stringify([{ name: 'Nurse', query: '?q=nurse&sort=rel', day: '2026-01-01' }])));
    await page.goto(`${base()}/`);
    await listReady(page);
    expect(older(requests)).toBe(1);
    await clean();
  });

  it.skipIf(engine === 'firefox')('offers the home screen on a later visit, once, and the page shows an iPhone its own steps', async () => {
    const { page, clean } = await open(browser, '/', 'phone');
    await listReady(page);
    expect(await page.locator('#app-tip').isVisible()).toBe(false);
    await page.evaluate(() => {
      const old = Date.now() - 2 * 86_400_000;
      localStorage.setItem('ap.visit.v1', JSON.stringify({ prev: null, cur: old, seen: old }));
      localStorage.setItem('ap.swipe.v1', 'true');
    });
    await page.reload();
    await listReady(page);
    await page.click('#app-tip a');
    await page.waitForURL(/\/app\/$/);
    expect(await page.locator('#app-ios').isVisible()).toBe(true);
    expect(await page.locator('#app-android').isVisible()).toBe(false);
    expect(await a11y(page)).toEqual([]);
    await page.goto(`${base()}/`);
    await listReady(page);
    expect(await page.locator('#app-tip').isVisible()).toBe(false);
    await clean();
  });

  it('where the browser can add it, one button does', async () => {
    const { page, clean } = await open(browser, '/app/', 'desktop');
    await page.evaluate(() => {
      const e = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: async () => {}, userChoice: Promise.resolve({ outcome: 'accepted' }) });
      dispatchEvent(e);
    });
    await page.click('#app-add');
    await expect.poll(() => page.locator('#app-said').textContent()).toContain('Added');
    await clean();
  });
});

describe('a search the last three weeks answer', () => {
  it.skipIf(engine === 'firefox')('leaves the months before them until asked, and says so', async () => {
    const { page, requests, clean } = await open(browser, '/about/', 'phone');
    const add = (file: string, n: number) =>
      page.route(`**/data/${file}?*`, async (r) => {
        const list = await (await r.fetch()).json();
        const jobs = decodeIndex(list);
        const like = Array.from({ length: n }, (_, i) => ({ ...jobs[0]!, id: `${file.slice(5, 9)}${String(i).padStart(6, '0')}`, title: 'Welder', company: `Welds ${file} ${i}` }));
        await r.fulfill({ json: packIndex(encodeIndex([...jobs, ...like], list.day)) });
      });
    await add('list-weeks.js', 30);
    await add('list-months.js', 7);
    await page.goto(`${base()}/`);
    await listReady(page);
    await page.fill('#q', 'welder');
    await page.press('#q', 'Enter');
    await expect.poll(() => page.locator('#count').textContent()).toContain('from the last 3 weeks. Add older ones');
    const recent = await count(page);
    expect(recent).toBeGreaterThanOrEqual(30);
    expect([older(requests), rest(requests)]).toEqual([1, 0]);
    expect(await a11y(page)).toEqual([]);
    await page.click('#all-jobs');
    await expect.poll(() => count(page)).toBeGreaterThanOrEqual(recent + 7);
    await expect.poll(() => page.locator('#count').textContent()).not.toMatch(/weeks|loading/);
    expect(rest(requests)).toBe(1);
    await clean();
  });

  it.skipIf(engine === 'firefox')('fetches them too when what it found is mostly ads for insurance sales', async () => {
    const { page, requests, clean } = await open(browser, '/about/', 'phone');
    await page.route('**/data/list-weeks.js?*', async (r) => {
      const list = await (await r.fetch()).json();
      const jobs = decodeIndex(list);
      const like = Array.from({ length: 30 }, (_, i) => ({ ...jobs[0]!, id: `ad${String(i).padStart(8, '0')}`, title: 'Welder', company: 'Globe Life AO' }));
      await r.fulfill({ json: packIndex(encodeIndex([...jobs, ...like], list.day)) });
    });
    await page.goto(`${base()}/`);
    await listReady(page);
    await page.fill('#q', 'welder');
    await page.press('#q', 'Enter');
    await expect.poll(() => rest(requests)).toBe(1);
    await expect.poll(() => page.locator('#count').textContent()).not.toMatch(/weeks|loading/);
    await clean();
  });

  it.skipIf(engine === 'firefox')('says it when the months before can’t load', async () => {
    const { page, clean } = await open(browser, '/about/', 'phone');
    await page.route('**/data/list-months.js?*', (r) => r.fulfill({ status: 404, body: '' }));
    await page.goto(`${base()}/`);
    await listReady(page);
    await page.click('#all-jobs');
    await expect.poll(() => page.locator('#count').textContent(), { timeout: 15_000 }).toContain('Refresh to load older ones');
    await clean();
  });
});

describe('a phone that saves data', () => {
  it('gets the newest jobs only, then all of them at the first filter', async () => {
    const full = await open(browser, '/');
    const all = await listReady(full.page);
    expect(older(full.requests)).toBe(1);
    await full.page.click('input[name=workplace][value=remote]');
    const remote = await count(full.page);
    await full.clean();

    const { page, requests, clean } = await open(browser, '', 'phone');
    await page.addInitScript(smallPhone);
    await page.goto(`${base()}/`);
    const newest = await listReady(page);
    expect(newest).toBeLessThan(all);
    expect(older(requests)).toBe(0);
    expect(await page.locator('#count').textContent()).toContain('newest only');
    await page.click('input[name=workplace][value=remote]');
    // The same answer a full list gives, once the older jobs are in.
    await expect.poll(() => count(page)).toBe(remote);
    await expect.poll(() => page.locator('#count').textContent()).not.toMatch(/newest|loading/);
    expect(older(requests)).toBe(1);
    expect(new URL(page.url()).searchParams.get('workplace')).toBe('remote');
    await clean();
  });

  it('gets all of them when asked, and at once when the link already holds a search', async () => {
    const { page, requests, clean } = await open(browser, '', 'phone');
    await page.addInitScript(smallPhone);
    await page.goto(`${base()}/`);
    const newest = await listReady(page);
    await page.click('#all-jobs');
    await expect.poll(() => count(page)).toBeGreaterThan(newest);
    expect(older(requests)).toBe(1);
    await expect.poll(() => page.locator('#all-jobs').count()).toBe(0);
    await clean();

    const linked = await open(browser, '', 'phone');
    await linked.page.addInitScript(smallPhone);
    await linked.page.goto(`${base()}/?workplace=remote`);
    await listReady(linked.page);
    expect(older(linked.requests)).toBe(1);
    expect(await linked.page.locator('#count').textContent()).not.toContain('newest');
    await linked.clean();
  });
});
