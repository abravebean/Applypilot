/** The lists for new graduates, teens and career changers: each says why a job is on it, and narrows in the browser. */
import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { a11y, launch, open, overflowsX } from './browser.ts';

let browser: Browser;
beforeAll(async () => void (browser = await launch()));
afterAll(() => browser?.close());

describe('people starting out', () => {
  for (const size of ['phone', 'desktop'] as const)
    it(`every page reads well (${size})`, async () => {
      for (const path of ['/new-grads/', '/teens/', '/career-change/', '/career-change/retail/']) {
        const { page, clean } = await open(browser, path, size);
        expect(await page.locator('#start-rows .row').count(), path).toBeGreaterThan(0);
        expect(await a11y(page), path).toEqual([]);
        expect(await overflowsX(page), path).toBe(false);
        await clean();
      }
    });

  it('teens: the age is on the row, and an age and a place narrow the list', async () => {
    const { page, requests, clean } = await open(browser, '/teens/', 'phone');
    expect(await page.locator('#start-rows .row').count()).toBe(2);
    expect(await page.locator('.row', { hasText: 'Warehouse Associate' }).textContent()).toMatch(/Hires at 16\+/);
    expect(requests.some((u) => u.includes('data/start-'))).toBe(false); // nothing more to download until it is used
    await page.selectOption('select[name=age]', '16');
    await expect.poll(() => page.locator('#start-count').textContent()).toBe('1 job');
    expect(await page.locator('#start-rows .title').allTextContents()).toEqual(['Warehouse Associate']);
    expect(page.url()).toMatch(/\?age=16$/);
    await page.reload();
    await expect.poll(() => page.locator('#start-count').textContent()).toBe('1 job');
    await page.selectOption('select[name=age]', '');
    await page.selectOption('select[name=state]', 'remote');
    await expect.poll(() => page.locator('#start-rows .title').allTextContents()).toEqual(['Part-Time Customer Support Specialist']);
    await clean();
  });

  it('career change: past work leads to other work that counts it, from the resume when there is one', async () => {
    const { page, clean } = await open(browser, '/career-change/');
    expect(await page.locator('#from-resume').isHidden()).toBe(true);
    await page.click('.past-list a:has-text("Retail")');
    await page.waitForURL(/career-change\/retail\/$/);
    expect(await page.locator('q.said').first().textContent()).toContain('Experience in retail, restaurants or customer service');
    await page.evaluate(() => localStorage.setItem('ap.profile.v1', JSON.stringify({ v: 1, titles: ['Cashier'], skills: [], skillItems: [], states: [] })));
    await page.goto(page.url().replace('retail/', ''));
    expect(await page.locator('#from-resume').textContent()).toBe('From your resume: Retail');
    await clean();
  });
});
