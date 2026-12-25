import type { Browser } from 'playwright';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { base, launch, listReady, open } from '../browser.ts';

let browser: Browser;
beforeAll(async () => void (browser = await launch()));
afterAll(() => browser?.close());

it('BUG-16: clearing a search works with storage turned off', async () => {
  const { page, clean } = await open(browser, '');
  await page.addInitScript(() => {
    for (const k of ['getItem', 'setItem', 'removeItem'] as const) Storage.prototype[k] = () => { throw new DOMException('denied', 'SecurityError'); };
  });
  await page.goto(`${base()}/`);
  const all = await listReady(page);
  await page.fill('#q', 'nurse');
  await expect.poll(() => page.textContent('#count strong')).not.toBe(String(all));
  await page.fill('#q', '');
  await expect.poll(async () => Number((await page.textContent('#count strong'))!.replace(/\D/g, ''))).toBe(all);
  await clean();
});
