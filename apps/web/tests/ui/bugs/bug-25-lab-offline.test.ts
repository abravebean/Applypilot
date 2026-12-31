import type { Browser } from 'playwright';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { launch, listReady, open } from '../browser.ts';

let browser: Browser;
beforeAll(async () => void (browser = await launch()));
afterAll(() => browser?.close());

it('BUG-25: the fit report says a job couldn’t be loaded when the connection failed, not that it is gone', async () => {
  const { page } = await open(browser, '/');
  await listReady(page);
  const id = new URL((await page.locator('#rows a.row-link').first().getAttribute('href'))!, page.url()).searchParams.get('id');
  await page.goto(new URL('/lab/?pace=0&model=0', page.url()).href);
  await page.check('input[name="src"][value="url"]');
  await page.fill('#lab-url', new URL(`/job/?id=${id}`, page.url()).href);
  await page.route('**/d/*.gz*', (r) => r.abort());
  await page.click('#lab-go');
  await page.waitForSelector('text=Check your connection and try again', { timeout: 20_000 });
  expect(await page.getByText('it may be closed').count()).toBe(0);
});
