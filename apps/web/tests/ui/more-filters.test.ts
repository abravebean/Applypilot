/** Filters by what a posting says (shift, training, degree, benefits, a record, hiring now, a short form), remote from my state, hidden companies. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Browser, Page } from 'playwright';
import { launch, listReady, open } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

const titles = (page: Page) => page.locator('#rows .row-link').allTextContents();

describe('more filters', () => {
  it('each box keeps only the jobs that say so, counts them, goes in the link and leaves by its chip', async () => {
    const { page, clean } = await open(browser, '/');
    const total = await listReady(page);
    const cases: Array<[name: string, value: string, link: string, title: RegExp]> = [
      ['train', '1', 'train=1', /Warehouse Associate/],
      ['nodegree', '1', 'nodegree=1', /Warehouse Associate/],
      ['now', '1', 'now=1', /Warehouse Associate/],
      ['shift', 'night', 'shift=night', /Charge Nurse/],
      ['shift', 'weekend', 'shift=weekend', /Customer Support/],
      ['offers', 'health', 'offers=health', /Warehouse Associate/],
      ['offers', 'retirement', 'offers=retirement', /Warehouse Associate/],
      ['offers', 'record', 'offers=record', /Warehouse Associate/],
      ['offers', 'weekendsoff', 'offers=weekendsoff', /Warehouse Associate/],
      ['short', '1', 'short=1', /About [1-5] min to apply/],
    ];
    for (const [name, value, link, title] of cases) {
      const box = page.locator(`input[name="${name}"][value="${value}"]`);
      await box.check();
      const n = await listReady(page);
      const shown = await titles(page);
      expect(shown.length > 0 && shown.every((t) => title.test(t)), `${link}: ${shown.join(' / ')}`).toBe(true);
      expect(page.url()).toContain(link);
      expect(await page.locator(`label.opt:has(input[name="${name}"][value="${value}"]) .n`).textContent()).toBe(String(n));
      await page.locator('#chips .chip').first().click();
      expect(await listReady(page)).toBe(total);
      expect(await box.isChecked()).toBe(false);
    }
    await clean();
  });

  it('“Remote jobs I can do from” turns Remote on, and leaves with it', async () => {
    const { page, clean } = await open(browser, '/');
    const total = await listReady(page);
    await page.selectOption('select[name=livein]', 'TX');
    expect(await listReady(page)).toBeLessThan(total);
    expect(page.url()).toContain('livein=TX');
    expect(await page.locator('#chips').textContent()).toContain('Open to Texas');
    const remote = page.locator('input[name=workplace][value=remote]');
    expect(await remote.isChecked()).toBe(true);
    await remote.uncheck();
    expect(await listReady(page)).toBe(total);
    expect(await page.locator('select[name=livein]').inputValue()).toBe('');
    await clean();
  });

  it('hides a company typed in the filters, keeps it hidden after a reload, and shows it again', async () => {
    const { page, clean } = await open(browser, '/');
    const total = await listReady(page);
    await page.fill('#hide-in', 'nobody at all');
    await page.click('#hide-btn');
    expect(await page.locator('#hide-msg').textContent()).toContain('No company here');
    await page.fill('#hide-in', 'hope');
    await page.press('#hide-in', 'Enter');
    const left = await listReady(page);
    expect(left).toBeLessThan(total);
    expect((await page.locator('#rows').textContent())!).not.toContain('Hope Health');
    await page.reload();
    expect(await listReady(page)).toBe(left);
    await page.click('#hidden-cos [data-show="Hope Health"]');
    expect(await listReady(page)).toBe(total);
    await clean();
  });

  it('a company can be hidden from its own page', async () => {
    const { page, clean } = await open(browser, '/company/?name=Hope+Health');
    await page.getByRole('button', { name: 'Hide this company' }).click();
    await page.getByRole('button', { name: 'Show its jobs again' }).waitFor();
    await page.goto(new URL('/', page.url()).href);
    await listReady(page);
    expect(await page.locator('#hidden-cos').textContent()).toContain('Hope Health');
    await clean();
  });

  it('folded: only Workplace and Posted open, the rest under More filters, which opens for a filter in the link', async () => {
    const { page, clean } = await open(browser, '/', 'phone', { openFilters: false });
    await listReady(page);
    await page.click('#show-filters');
    const seen = await page.locator('#filters > details.fgroup > summary').allTextContents();
    expect(seen.length).toBe(9);
    await page.locator('#filters').screenshot({ path: '/tmp/filters-phone.png' });
    await page.goto(new URL('/?short=1&visa=yes', page.url()).href);
    await listReady(page);
    expect(await page.locator('details[data-group=more]').getAttribute('open')).not.toBeNull();
    expect(await page.locator('details[data-group=more] > summary .picked').textContent()).toContain('2');
    await page.click('#toggle-filters');
    await page.evaluate(() => document.querySelectorAll('details.fgroup').forEach((d) => ((d as HTMLDetailsElement).open = true)));
    await page.locator('#filters').screenshot({ path: '/tmp/filters-phone-open.png' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await clean();
  });
});
