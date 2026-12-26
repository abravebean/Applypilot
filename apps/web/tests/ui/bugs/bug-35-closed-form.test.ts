import type { Browser } from 'playwright';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { launch, open } from '../browser.ts';

let browser: Browser;
beforeAll(async () => void (browser = await launch()));
afterAll(() => browser?.close());

it('BUG-35: "Add a job" sent empty says what is missing and logs no error, even while it is folded', async () => {
  const { page, clean } = await open(browser, '/saved/');
  const errors: string[] = [];
  page.on('console', (m) => void (m.type() === 'error' && errors.push(m.text())));
  page.on('pageerror', (e) => void errors.push(e.message));
  const said = () => page.textContent('.add-job [role=status]');
  const focused = () => page.evaluate(() => document.activeElement?.getAttribute('name'));

  // What a site checker does: press the button without opening the fold first.
  await page.waitForSelector('.add-job', { state: 'attached' });
  await page.$eval('.add-job [type=submit]', (b) => (b as HTMLButtonElement).click());
  await expect.poll(said).toBe('Add the job title and company.');
  expect(await page.locator('.add-job form').isVisible()).toBe(true);
  expect(await focused()).toBe('title');

  await page.fill('.add-job [name=title]', 'Cook');
  await page.click('.add-job [type=submit]');
  expect(await focused()).toBe('company');

  await page.fill('.add-job [name=company]', 'Diner');
  await page.fill('.add-job [name=day]', '');
  await page.click('.add-job [type=submit]');
  await expect.poll(said).toBe('Add the day you applied.');
  expect(await focused()).toBe('day');
  expect(await page.evaluate(() => localStorage.getItem('ap.tracked.v1'))).toBeNull();
  expect(errors).toEqual([]);
  await clean();
});
