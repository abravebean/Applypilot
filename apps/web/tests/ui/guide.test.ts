/** Quick start: three taps (job, place, pay) that set the list's filters. */
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { launch, listReady, open } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

const isOpen = (page: Page) => page.locator('dialog#guide').evaluate((d: HTMLDialogElement) => d.open);
const step = (page: Page) => page.locator('dialog#guide .g-step').textContent();

describe('Quick start', () => {
  it('three taps: a job, anywhere, any pay, and the jobs show', async () => {
    const { page, clean } = await open(browser, '/');
    await listReady(page);
    await page.click('#guide-open');
    const dialog = page.locator('dialog#guide');
    await expect.poll(() => isOpen(page)).toBe(true);
    expect(await step(page)).toBe('1 of 3');
    expect(await dialog.locator('[data-back]').isDisabled()).toBe(true);
    await dialog.locator('[data-job="Nurse"]').click();
    expect(await step(page)).toBe('2 of 3');
    // Back keeps the answer.
    await dialog.locator('[data-back]').click();
    expect(await dialog.locator('[data-job="Nurse"]').getAttribute('aria-pressed')).toBe('true');
    await dialog.locator('[data-next]').click();
    await expect.poll(() => dialog.locator('.g-count').textContent()).toMatch(/\d+ jobs? so far/);
    await dialog.locator('[data-where="any"]').click();
    // Each pay says how many jobs it leaves; one that leaves none can't be picked.
    await expect.poll(() => dialog.locator('[data-pay="150000"]').textContent()).toMatch(/\d+ jobs?$/);
    for (const b of await dialog.locator('[data-pay]').all()) expect(await b.isDisabled()).toBe(/· 0 jobs$/.test((await b.textContent())!));
    await dialog.locator('[data-pay="0"]').click();
    await expect.poll(() => isOpen(page)).toBe(false);
    expect(await listReady(page)).toBeGreaterThan(0);
    expect(new URL(page.url()).searchParams.get('q')).toBe('Nurse');
    expect(await page.locator('.row-link .title').first().textContent()).toMatch(/nurse|\bRN\b/i);
    await clean();
  });

  it('a typed job and city; explains a place it can\'t find; “Not sure?” picks a kind of work', async () => {
    const { page, clean } = await open(browser, '/');
    await listReady(page);
    await page.click('#guide-open');
    const dialog = page.locator('dialog#guide');
    await dialog.locator('.g-unsure summary').click();
    await dialog.locator('[data-field="healthcare"]').click();
    await dialog.locator('#g-place').fill('Nowhereville');
    await dialog.locator('#g-place').press('Enter');
    await expect.poll(() => dialog.locator('#g-place-msg').textContent()).toMatch(/couldn.t find/);
    await dialog.locator('#g-place').fill('denver colorado');
    await dialog.locator('#g-place').press('Enter');
    await expect.poll(() => step(page)).toBe('3 of 3');
    await dialog.locator('[data-next]').click();
    await expect.poll(() => isOpen(page)).toBe(false);
    const q = new URL(page.url()).searchParams;
    expect([q.get('field'), q.get('place'), q.get('within')]).toEqual(['healthcare', 'Denver, CO', '25']);
    await clean();
  });

  it('says so at once when a typed job finds nothing, and counts words that are really filters', async () => {
    const { page, clean } = await open(browser, '/');
    await listReady(page);
    await page.click('#guide-open');
    await page.fill('#g-job', 'zeppelin pilot');
    await page.click('[data-next]');
    expect(await page.textContent('#g-job-msg')).toContain('No “zeppelin pilot” jobs right now');
    expect(await step(page)).toBe('1 of 3');
    await page.fill('#g-job', 'work from home');
    await page.click('[data-next]');
    expect(await step(page)).toBe('2 of 3');
    await expect.poll(() => page.textContent('.g-count')).toMatch(/^[1-9]\d* jobs? so far$/);
    await clean();
  });

  it('× and Escape close it without changing anything, and it fits a phone', async () => {
    const { page, clean } = await open(browser, '/');
    const total = await listReady(page);
    await page.setViewportSize({ width: 375, height: 667 });
    await page.locator('#guide-open').evaluate((b: HTMLElement) => b.click());
    const dialog = page.locator('dialog#guide');
    await dialog.locator('[data-job="Cook"]').click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    await dialog.locator('[data-close]').click();
    await expect.poll(() => isOpen(page)).toBe(false);
    expect(await listReady(page)).toBe(total);
    await page.locator('#guide-open').evaluate((b: HTMLElement) => b.click());
    await page.keyboard.press('Escape');
    await expect.poll(() => isOpen(page)).toBe(false);
    expect(await listReady(page)).toBe(total);
    await clean();
  });

  it('“anything” near a ZIP code: every job around its city', async () => {
    const { page, clean } = await open(browser, '/');
    await listReady(page);
    await page.click('#guide-open');
    await page.fill('#g-job', 'anything');
    await page.keyboard.press('Enter');
    await page.fill('#g-place', '75201');
    await page.keyboard.press('Enter');
    await expect.poll(() => step(page)).toBe('3 of 3');
    await page.locator('dialog#guide [data-pay="0"]').click();
    await expect.poll(() => isOpen(page)).toBe(false);
    const at = new URL(page.url()).searchParams;
    expect([at.get('q'), at.get('place'), at.get('within')]).toEqual([null, 'Dallas, TX', '25']);
    // The same in the search box, with the job before it.
    await page.goto(new URL('/', page.url()).href);
    await listReady(page);
    await page.fill('#search input[name=q]', 'nurse near 75201');
    await page.keyboard.press('Enter');
    await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe('nurse');
    expect(new URL(page.url()).searchParams.get('place')).toBe('Dallas, TX');
    await clean();
  });
});
