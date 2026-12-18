/**
 * Searching the jobs list by a skill: jobs whose posting asks for it are found even when their title doesn't
 * say so, the row says what it asks for, and jobs found by their title come first.
 */
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { launch, listReady, open, overflowsX } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

const titles = (page: Page) => page.locator('.row-link .title').allTextContents();
const notes = (page: Page) => page.locator('.row-link .asks').allTextContents();

describe('search by skill', () => {
  it('finds a job by a skill its posting asks for, and the row says which', async () => {
    const { page, clean } = await open(browser, '/');
    await listReady(page);
    expect(await page.getAttribute('#q', 'placeholder')).toBe('Job title, skill, company or city');
    // No title says "forklift"; the Warehouse Associate posting does.
    await page.fill('#q', 'forklift');
    await expect.poll(() => titles(page)).toEqual(['Warehouse Associate']);
    expect(await notes(page)).toEqual(['Asks for forklift']);
    // Another spelling of a skill finds the same jobs as its short name.
    await page.fill('#q', 'basic life support');
    await expect.poll(async () => (await notes(page)).every((n) => n === 'Asks for bls') && (await notes(page)).length > 0).toBe(true);
    const spelledOut = await page.locator('#showing').textContent();
    await page.fill('#q', 'bls');
    await expect.poll(async () => (await notes(page))[0]).toBe('Asks for bls');
    expect(await page.locator('#showing').textContent()).toBe(spelledOut);
    await clean();
  });

  it('a search the title already answers shows no note, and a word that names no skill finds nothing new', async () => {
    const { page, clean } = await open(browser, '/');
    await listReady(page);
    await page.fill('#q', 'accountant');
    await expect.poll(() => titles(page)).toEqual(['Staff Accountant']);
    expect(await notes(page)).toEqual([]);
    // "Staff" names no skill: only the title holds it.
    await page.fill('#q', 'staff');
    await expect.poll(() => titles(page)).toEqual(['Staff Accountant']);
    await clean();
  });

  it('jobs found by their title come before jobs found by a skill', async () => {
    // 70 titles say "ICU". The charge nurse posting asks for ICU experience without saying so in its title.
    const { page, clean } = await open(browser, '/?q=icu&page=2');
    expect(await listReady(page)).toBe(71);
    expect(await page.textContent('#showing')).toBe('Showing 51 to 71 of 71');
    const shown = await titles(page);
    expect(shown.slice(0, -1).every((t) => t.startsWith('Registered Nurse - ICU'))).toBe(true);
    expect(shown.at(-1)).toBe('Charge Nurse (Night Shift)');
    expect(await notes(page)).toEqual(['Asks for icu']);
    await clean();
  });

  it('the note fits on a phone', async () => {
    const { page, clean } = await open(browser, '/?q=forklift', 'phone');
    await listReady(page);
    await expect.poll(() => notes(page)).toEqual(['Asks for forklift']);
    expect(await overflowsX(page)).toBe(false);
    await clean();
  });
});
