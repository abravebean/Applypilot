import type { Browser } from 'playwright';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { launch, listReady, open } from '../browser.ts';

let browser: Browser;
beforeAll(async () => void (browser = await launch()));
afterAll(() => browser?.close());

it('BUG-26: two saved searches never carry the same name', async () => {
  const { page, clean } = await open(browser, '/about/');
  const save = async (query: string) => {
    await page.goto(new URL(`/${query}`, page.url()).href);
    await listReady(page);
    await page.locator('[data-quick=save]').first().click();
  };
  for (const q of ['?q=nurse', '?q=nurse&company=Hope+Health', '?q=nurse&visa=ok', '?q=nurse&posted=7', '?q=nurse&type=full&region=any']) await save(q);
  const names = await page.evaluate(() => (JSON.parse(localStorage.getItem('ap.searches.v1') ?? '[]') as Array<{ name: string }>).map((s) => s.name));
  expect(names).toHaveLength(5);
  expect(new Set(names).size).toBe(5);
  expect(names).toContain('“nurse” · Hope Health');
  await clean();
});
