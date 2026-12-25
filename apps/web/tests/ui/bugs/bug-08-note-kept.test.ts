import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { launch, open } from '../browser.ts';

let browser: Browser;
beforeAll(async () => void (browser = await launch()));
afterAll(() => browser?.close());

const tracked = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('ap.tracked.v1') ?? '{}') as Record<string, { notes?: string }>);
const job = { state: 'applied', day: '2026-12-01', job: { id: 'bug0000001', title: 'Line Cook', company: 'Diner Inc', location: '' } };

it('BUG-8: a note is kept while it is typed, without clicking elsewhere', async () => {
  const { page, clean } = await open(browser, '/saved/');
  await page.evaluate((j) => localStorage.setItem('ap.tracked.v1', JSON.stringify({ bug0000001: j })), job);
  await page.reload();
  await page.locator('.notes summary').first().click();
  await page.locator('[data-notes]').first().pressSequentially('Call Dana on Friday');
  await page.reload();
  expect((await tracked(page))['bug0000001']!.notes).toBe('Call Dana on Friday');
  await clean();
});
