/** Long words (a pasted link, a job's 150-letter title) stay inside the page, wherever they show up. */
import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { changeJobs, launch, listReady, open, overflowsX, base } from './browser.ts';

let browser: Browser;
beforeAll(async () => void (browser = await launch()));
afterAll(() => browser?.close());

const LONG = `https://jobs.example.com/${'a'.repeat(280)}`;

describe.each(['desktop', 'phone'] as const)('long words, %s', (size) => {
  it('typed in a search box', async () => {
    const { page, clean } = await open(browser, '/', size);
    await listReady(page);
    await page.fill('#q', LONG);
    await page.press('#q', 'Enter');
    await expect.poll(() => page.locator('#chips').textContent()).toContain('aaaa');
    expect(await overflowsX(page)).toBe(false);
    await page.goto(`${base()}/companies/`);
    await page.fill('#cq', LONG);
    await expect.poll(() => page.locator('#cq-said').textContent()).toContain('No company called');
    expect(await overflowsX(page)).toBe(false);
    await page.goto(`${base()}/es/`);
    const box = page.locator('main input').first();
    await box.fill(LONG);
    await box.press('Enter');
    await listReady(page);
    expect(await overflowsX(page)).toBe(false);
    await clean();
  });

  it('in the title of a saved job, on its page, in My jobs and in the job fit report', async () => {
    const { page, clean } = await open(browser, '', size);
    await changeJobs(page, () => ({ title: `Registered Nurse ${'Intensive Care Unit Nights '.repeat(8)}${'x'.repeat(120)}` }));
    await page.goto(`${base()}/?q=nurse`);
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.click('[data-track=saved]');
    await expect.poll(() => page.locator('[data-track=saved]').getAttribute('aria-pressed')).toBe('true');
    expect(await overflowsX(page)).toBe(false);
    await page.goto(`${base()}/saved/`);
    await page.waitForSelector('text=Intensive Care');
    expect(await overflowsX(page)).toBe(false);
    await page.goto(`${base()}/lab/`);
    await page.locator('label', { hasText: 'My saved jobs' }).click();
    await expect.poll(() => page.locator('.lab').textContent()).toContain('Intensive Care');
    expect(await overflowsX(page)).toBe(false);
    await clean();
  });
});
