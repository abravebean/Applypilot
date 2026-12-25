import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { launch, open } from '../browser.ts';

let browser: Browser;
beforeAll(async () => void (browser = await launch()));
afterAll(() => browser?.close());

const tracked = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('ap.tracked.v1') ?? '{}') as Record<string, { notes?: string }>);
const job = { state: 'applied', day: '2026-12-01', job: { id: 'bug0000001', title: 'Line Cook', company: 'Diner Inc', location: '' } };

it('BUG-7: restoring a backup into a full browser says nothing was kept', async () => {
  const { page, clean } = await open(browser, '/saved/', 'desktop', { manualDialogs: true });
  const said: string[] = [];
  page.on('dialog', (d) => (said.push(d.message()), void d.accept()));
  await page.evaluate(() => {
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (k.startsWith('ap.')) throw new DOMException('full', 'QuotaExceededError');
      real.call(this, k, v);
    };
  });
  const file = { name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'applypilot', tracked: { bug0000001: job } })) };
  await page.locator('[data-restore]').first().setInputFiles(file);
  await expect.poll(() => said.length).toBe(1);
  expect(said[0]).toMatch(/no room|isn’t letting/i);
  expect(said[0]).not.toMatch(/^Restored/);
  expect(await tracked(page)).toEqual({});
  await clean();
});
