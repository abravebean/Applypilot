/** The saved-jobs page: empty state, the two groups, moving and removing, and the CSV download. */
import { readFile } from 'node:fs/promises';
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { base, launch, open } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

const seed = (page: Page) =>
  page.evaluate(() =>
    localStorage.setItem(
      'ap.tracked.v1',
      JSON.stringify({
        a1b2c3d4e5: { state: 'saved', day: '2026-12-01', job: { id: 'a1b2c3d4e5', title: 'Line Cook, "Nights"', company: 'Diner, Inc', location: 'Austin, TX', url: 'https://jobs.example.com/cook' } },
        f6g7h8i9j0: { state: 'applied', day: '2026-12-05', job: { id: 'f6g7h8i9j0', title: '=HYPERLINK("x")', company: 'Formula Co', location: '', url: 'https://jobs.example.com/f' } },
      }),
    ),
  );

describe('saved jobs', () => {
  it('starts empty with a way back to the jobs', async () => {
    const { page, clean } = await open(browser, '/saved/');
    expect(await page.locator('#saved-root').textContent()).toContain('Nothing saved yet');
    expect(await page.locator('#saved-root a').getAttribute('href')).toBe('/');
    await clean();
  });

  it('groups interview, applied and saved, moves a job along, and removes one', async () => {
    const { page, clean } = await open(browser, '/saved/');
    await seed(page);
    await page.reload();
    expect(await page.locator('h2').allTextContents()).toEqual(['Applied 1', 'Saved 1']);
    await page.click('[data-move="applied"][data-id="a1b2c3d4e5"]');
    expect(await page.locator('h2').allTextContents()).toEqual(['Applied 2']);
    await page.click('[data-move="interview"][data-id="a1b2c3d4e5"]');
    expect(await page.locator('h2').allTextContents()).toEqual(['Interview 1', 'Applied 1']);
    expect(await page.textContent('.stages')).toBe('Saved 0 → Applied 1 → Interview 1');
    await page.click('[data-li="f6g7h8i9j0"] .notes summary');
    await page.click('[data-remove="f6g7h8i9j0"]');
    expect(await page.locator('.tracked li').count()).toBe(1);
    expect(await page.locator('.tracked li a').getAttribute('href')).toBe('/job/?id=a1b2c3d4e5');
    await clean();
  });

  it('downloads a CSV that keeps commas and quotes in one cell and can\'t run spreadsheet formulas', async () => {
    const { page, clean } = await open(browser, '/saved/');
    await seed(page);
    await page.reload();
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-export]')]);
    const csv = await readFile((await download.path())!, 'utf8');
    expect(csv).toContain('"Line Cook, ""Nights"""');
    expect(csv).toContain('"Diner, Inc"');
    expect(csv).not.toMatch(/(^|,)=HYPERLINK/m);
    expect(csv).toContain(`${base()}/job/?id=a1b2c3d4e5`);
    await clean();
  });
});
