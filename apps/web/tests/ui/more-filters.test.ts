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
      ['offers', 'experience', 'offers=experience', /Director of Finance/],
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

  it('a job that takes experience instead of a degree says so on its own page', async () => {
    const { page, clean } = await open(browser, '/?offers=experience');
    await listReady(page);
    await page.goto(await page.locator('#rows .row-link').first().evaluate((a) => (a as HTMLAnchorElement).href));
    await page.locator('.facts > div').first().waitFor();
    expect(await page.locator('.facts').textContent()).toContain('DegreeOr work experience');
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

  it('“Any pay, if it’s listed” leaves only jobs with pay on them, from the menu, the complaints page and the link', async () => {
    const { page, clean } = await open(browser, '/');
    const total = await listReady(page);
    await page.selectOption('select[name=pay]', '1');
    const n = await listReady(page);
    expect(n > 0 && n < total).toBe(true);
    expect(await page.locator('#rows').textContent()).not.toContain('Pay not listed');
    expect(await page.locator('#chips').textContent()).toContain('Lists pay');
    expect(await page.locator('#pay-note').isVisible()).toBe(false);
    await page.goto(new URL('/job-board-complaints/', page.url()).href);
    await page.getByRole('link', { name: 'See only jobs that list pay' }).click();
    expect(await listReady(page)).toBe(n);
    await clean();
  });

  it('jobs applied to leave the list when asked, also on the next visit, and come back', async () => {
    const { page, clean } = await open(browser, '/');
    const total = await listReady(page);
    const first = page.locator('#rows .row-link').first();
    const id = new URL(await first.evaluate((a) => (a as HTMLAnchorElement).href)).searchParams.get('id')!;
    await first.click();
    await page.click('[data-track=applied]');
    await page.goto(new URL('/', page.url()).href);
    expect(await listReady(page)).toBe(total);
    await page.locator('#hide-applied').check();
    expect(await listReady(page)).toBe(total - 1);
    await page.reload();
    expect(await listReady(page)).toBe(total - 1);
    expect(await page.locator('#hide-applied').isChecked()).toBe(true);
    expect(await page.locator(`#rows a[href*="${id}"]`).count()).toBe(0);
    expect(await page.locator('.applied-jobs').textContent()).toContain('1 job you applied to');
    await page.locator('[data-quick=applied]').click();
    expect(await listReady(page)).toBe(total);
    expect(await page.locator('#hide-applied').isChecked()).toBe(false);
    await clean();
  });

  it('a company can be hidden from its own page', async () => {
    const { page, clean } = await open(browser, '/company/?name=Hope+Health');
    await page.getByRole('button', { name: 'Hide company' }).click();
    await page.getByRole('button', { name: 'Show again' }).waitFor();
    await page.goto(new URL('/', page.url()).href);
    await listReady(page);
    expect(await page.locator('#hidden-cos').textContent()).toContain('Hope Health');
    await clean();
  });

  it('a rare filter in the link counts on “More filters” and is open inside it', async () => {
    const { page, clean } = await open(browser, '/?short=1&visa=yes', 'phone', { openFilters: false });
    await listReady(page);
    const more = page.locator('details[data-group=more]');
    expect(await more.getAttribute('open')).toBeNull();
    expect(await more.locator('> summary .picked').textContent()).toContain('2');
    await more.locator('> summary').click();
    expect(await page.locator('input[name=short]').isVisible()).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await clean();
  });
});
