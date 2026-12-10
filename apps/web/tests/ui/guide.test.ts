/** "Help me search": the step-by-step questions that set the list's filters. */
import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { launch, listReady, open } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

describe('Help me search', () => {
  it('walks through the questions, shows a live count, and sets the filters', async () => {
    const { page, clean } = await open(browser, '/');
    await listReady(page);
    await page.click('#guide-open');
    const dialog = page.locator('dialog#guide');
    await expect.poll(() => dialog.evaluate((d: HTMLDialogElement) => d.open)).toBe(true);
    expect(await dialog.locator('.g-step').textContent()).toMatch(/Question 1 of \d+/);
    expect(await dialog.locator('[data-back]').isDisabled()).toBe(true);
    await dialog.locator('input[name="g-field"][value="healthcare"]').check();
    await expect.poll(() => dialog.locator('.g-count').textContent()).toMatch(/\d+ jobs match/);
    await dialog.locator('[data-next]').click();
    // Back keeps the answer.
    await dialog.locator('[data-back]').click();
    expect(await dialog.locator('input[name="g-field"][value="healthcare"]').isChecked()).toBe(true);
    await dialog.locator('[data-next]').click();
    // Skip every other question to the end.
    for (let i = 0; i < 10 && (await dialog.evaluate((d: HTMLDialogElement) => d.open)); i++) {
      const next = dialog.locator('[data-next]');
      if ((await next.textContent())?.includes('Show jobs')) await next.click();
      else await dialog.locator('[data-skip]').click();
    }
    await expect.poll(() => dialog.evaluate((d: HTMLDialogElement) => d.open)).toBe(false);
    const n = await listReady(page);
    expect(n).toBeGreaterThan(0);
    expect(new URL(page.url()).searchParams.get('field')).toBe('healthcare');
    expect((await page.locator('.row-link .sub').allTextContents()).every((s) => s.startsWith('Healthcare'))).toBe(true);
    await clean();
  });

  it('adds a city by typing, explains one it can\'t find, and closes with × or Escape without changing filters', async () => {
    const { page, clean } = await open(browser, '/');
    const total = await listReady(page);
    await page.click('#guide-open');
    const dialog = page.locator('dialog#guide');
    for (let i = 0; i < 6 && !(await dialog.locator('#g-city').count()); i++) await dialog.locator('[data-skip]').click();
    await dialog.locator('#g-city').fill('Nowhereville');
    await dialog.locator('[data-add-city]').click();
    await expect.poll(() => dialog.locator('#g-city-msg').textContent()).toMatch(/couldn.t find/);
    await dialog.locator('#g-city').fill('denver colorado');
    await dialog.locator('#g-city').press('Enter');
    await expect.poll(() => dialog.locator('.g-cities .chip').allTextContents()).toEqual([expect.stringContaining('Denver, CO')]);
    await dialog.locator('[data-close]').click();
    await expect.poll(() => dialog.evaluate((d: HTMLDialogElement) => d.open)).toBe(false);
    expect(await listReady(page)).toBe(total);
    await page.click('#guide-open');
    await page.keyboard.press('Escape');
    await expect.poll(() => dialog.evaluate((d: HTMLDialogElement) => d.open)).toBe(false);
    expect(await listReady(page)).toBe(total);
    await clean();
  });
});
