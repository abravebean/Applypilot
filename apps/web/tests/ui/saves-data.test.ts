/**
 * A phone that saves data (or has little memory, or a slow connection) opens the home page without downloading the
 * older jobs, about ten times the newest. They come at the first search or filter, or when asked for.
 */
import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { base, launch, listReady, open } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

const older = (requests: string[]) => requests.filter((u) => u.includes('list-older.json')).length;
const count = async (page: import('playwright').Page) => Number((await page.locator('#count strong').textContent())!.replace(/\D/g, ''));
const smallPhone = () => Object.defineProperty(navigator, 'deviceMemory', { get: () => 2 });

describe('a phone that saves data', () => {
  it('gets the newest jobs only, then all of them at the first filter', async () => {
    const full = await open(browser, '/');
    const all = await listReady(full.page);
    expect(older(full.requests)).toBe(1);
    await full.page.click('[data-quick=remote]');
    const remote = await count(full.page);
    await full.clean();

    const { page, requests, clean } = await open(browser, '', 'phone');
    await page.addInitScript(smallPhone);
    await page.goto(`${base()}/`);
    const newest = await listReady(page);
    expect(newest).toBeLessThan(all);
    expect(older(requests)).toBe(0);
    expect(await page.locator('#count').textContent()).toContain('newest only');
    await page.click('[data-quick=remote]');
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
