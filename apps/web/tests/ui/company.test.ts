/** A company's page: its facts, its jobs, the note on old postings, and similar companies. */
import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { a11y, launch, listReady, open, overflowsX } from './browser.ts';
import { EVIL } from './fixture.ts';

let browser: Browser;
beforeAll(async () => void (browser = await launch()));
afterAll(() => browser?.close());

const url = (name: string) => `/company/?name=${encodeURIComponent(name)}`;

describe('company page', () => {
  it('shows what the company says it does, its size, pay and newest jobs', async () => {
    const { page, clean } = await open(browser, url('Acme Software'));
    await page.waitForSelector('h1:has-text("Acme Software")');
    expect(await page.locator('.own-words blockquote').textContent()).toBe('Acme Software is a maker of scheduling tools for small clinics.');
    const facts = (await page.locator('.facts').textContent())!;
    expect(facts).toContain('1,200+ people');
    expect(facts).toContain('$140k');
    expect(facts).toMatch(/Open jobs33/);
    expect(await page.locator('.rows .row').count()).toBe(5);
    expect(await page.locator('#age-h').count()).toBe(0);
    await page.click('text=See all 33 jobs');
    expect(await listReady(page)).toBe(33);
    await clean();
  });

  it('counts old postings and says why that can be normal', async () => {
    const { page, clean } = await open(browser, url('Ledger & Co'));
    const box = page.locator('section:has(#age-h)');
    await box.waitFor();
    const text = (await box.textContent())!;
    expect(text).toContain('8 jobs on its own job page were posted over 60 days ago');
    expect(text).toContain('this can be normal');
    expect(await page.locator('.facts').textContent()).toMatch(/Usual pay/);
    await clean();
  });

  it('opens from a job, and a field there opens the list with that filter', async () => {
    const { page, clean } = await open(browser, '/?q=QA+Analyst');
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.click('.job-head .lede a');
    await page.waitForSelector('h1:has-text("Acme Software")');
    await page.locator('.facts a', { hasText: 'Quality' }).or(page.locator('.facts a', { hasText: 'QA' })).first().click();
    expect(await listReady(page)).toBe(1);
    await clean();
  });

  it('a company that is not there says so, and hostile names never run', async () => {
    const gone = await open(browser, url('Nobody Inc'));
    await gone.page.waitForSelector('h1:has-text("No open jobs here now")');
    await gone.clean();
    const proto = await open(browser, url('__proto__'));
    await proto.page.waitForSelector('h1:has-text("No open jobs here now")');
    await proto.clean();
    const evil = await open(browser, '/companies/');
    await evil.page.locator('#company-list a', { hasText: 'Evil' }).click();
    await evil.page.waitForSelector('.facts');
    expect(await evil.page.locator('h1').textContent()).toContain(EVIL.slice(0, 10));
    await evil.clean();
  });

  it('fits a phone and is accessible', async () => {
    for (const name of ['Acme Software', 'Ledger & Co', 'Hope Health']) {
      const { page, clean } = await open(browser, url(name), 'phone');
      await page.waitForSelector('.facts');
      expect(await overflowsX(page)).toBe(false);
      expect(await a11y(page)).toEqual([]);
      await clean();
    }
  });
});
