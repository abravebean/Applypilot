import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { launch, open } from '../browser.ts';

let browser: Browser;
beforeAll(async () => void (browser = await launch()));
afterAll(() => browser?.close());

const tracked = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('ap.tracked.v1') ?? '{}') as Record<string, { notes?: string }>);

it('BUG-19: the same job added twice by hand stays one entry, unless its link says it is another', async () => {
  const { page, clean } = await open(browser, '/saved/');
  const add = async (title: string, company: string, url = '') => {
    if (!(await page.locator('.add-job form').isVisible())) await page.click('.add-job summary');
    await page.fill('.add-job [name=title]', title);
    await page.fill('.add-job [name=company]', company);
    await page.fill('.add-job [name=url]', url);
    await page.click('.add-job [type=submit]');
  };
  await add('Cook', 'Diner');
  await expect.poll(async () => Object.keys(await tracked(page)).length).toBe(1);
  await add(' cook ', 'DINER');
  await expect.poll(() => page.textContent('.add-job [role=status]')).toMatch(/already on your list/i);
  expect(Object.keys(await tracked(page))).toHaveLength(1);
  await add('Cook', 'Diner', 'https://example.com/jobs/2');
  await expect.poll(async () => Object.keys(await tracked(page)).length).toBe(2);
  await clean();
});
