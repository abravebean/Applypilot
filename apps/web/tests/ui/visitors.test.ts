/** Easier for visitors: what is new since they were last here, the quick tour, and reporting a wrong job. */
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decodeIndex, encodeIndex, packIndex, type PackedIndex } from '../../src/shared.ts';
import { a11y, base, launch, listReady, open, overflowsX } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

const plain = { openFilters: false };
const count = async (page: Page) => Number((await page.locator('#count strong').textContent())!.replace(/\D/g, ''));
const newCount = async (page: Page) => Number((await page.locator('#new-jobs b').textContent())!.replace(/\D/g, ''));
const lastHere = (page: Page, daysAgo: number) =>
  page.evaluate((d) => {
    const t = Date.now() - d * 86_400_000;
    localStorage.setItem('ap.visit.v1', JSON.stringify({ prev: null, cur: t, seen: t }));
  }, daysAgo);

describe('new since your last visit', () => {
  it('counts only jobs first listed here after the last visit, whatever day they were posted', async () => {
    const { page, clean } = await open(browser, '/', 'desktop', plain);
    const total = await listReady(page);
    expect(await page.locator('#new-jobs').isVisible()).toBe(false); // a first visit has nothing to compare with
    // Every job but the nurses was on the site long before.
    let kept = 0;
    await page.route('**/data/list*.js?*', async (r) => {
      const res = await r.fetch();
      const file = (await res.json()) as PackedIndex;
      const jobs = decodeIndex(file).map((j) => ({ ...j, firstSeen: /Nurse/.test(j.title) ? (kept++, file.day) : '2020-01-01' }));
      await r.fulfill({ response: res, json: packIndex(encodeIndex(jobs, file.day)) });
    });
    await lastHere(page, 3);
    await page.reload();
    await listReady(page);
    expect(kept).toBeGreaterThan(0);
    const fresh = await newCount(page);
    expect(fresh).toBeGreaterThan(0);
    expect(fresh).toBeLessThan(total);
    await page.click('[data-new]');
    await expect.poll(() => count(page)).toBe(fresh);
    for (const t of await page.locator('.row-link .title').allTextContents()) expect(t).toMatch(/Nurse/);
    await page.click('[data-new]');
    await expect.poll(() => count(page)).toBe(total);
    await clean();
  });

  for (const size of ['desktop', 'phone'] as const)
    it(`stands beside the count, and one press shows them all (${size})`, async () => {
      const { page, clean } = await open(browser, '/', size, plain);
      await listReady(page);
      await lastHere(page, 1); // with every job new there would be nothing to pick out
      await page.route('**/data/list*.js?*', async (r) => {
        const res = await r.fetch();
        const file = (await res.json()) as PackedIndex;
        const jobs = decodeIndex(file).map((j, i) => ({ ...j, firstSeen: i % 2 ? file.day : '2020-01-01' }));
        await r.fulfill({ response: res, json: packIndex(encodeIndex(jobs, file.day)) });
      });
      await page.goto(`${base()}/?q=nurse`);
      await listReady(page);
      const box = page.locator('#new-jobs');
      expect(await page.locator('#tour-open').isVisible()).toBe(false); // not new here
      expect(await box.textContent()).toMatch(/\d+ new since your last visit/);
      expect((await box.boundingBox())!.y).toBeLessThan((await page.locator('#rows').boundingBox())!.y);
      expect(await overflowsX(page)).toBe(false);
      expect(await a11y(page)).toEqual([]);
      const n = await newCount(page);
      await page.click('[data-new]');
      expect(await count(page)).toBe(n); // the number promised is the number shown
      expect(await page.locator('[data-new]').textContent()).toBe('Show all jobs');
      expect(await page.evaluate(() => (document.activeElement as HTMLElement).hasAttribute('data-new'))).toBe(true);
      await clean();
    });

  it('leaves little empty space above the jobs for someone who is back', async () => {
    const { page, clean } = await open(browser, '/', 'desktop', plain);
    await listReady(page);
    await lastHere(page, 3);
    await page.goto(`${base()}/?q=nurse`);
    await listReady(page);
    const box = async (s: string) => (await page.locator(s).boundingBox())!;
    expect((await box('#search')).y).toBeLessThan(100); // right under the header
    expect((await box('.results-head')).y).toBeLessThan(290); // the search, the filters, the "where?" question, the jobs
    // Six buttons in all between the search box and the jobs, and one size of text.
    expect(await page.locator('#filters > .fbtn:visible').count()).toBe(6);
    const sizes = await page.locator('.fbtn > summary, #count, #count strong, #new-jobs, #new-jobs button, .sort, #sort, #clear-all').evaluateAll((els) => els.map((e) => getComputedStyle(e).fontSize));
    expect(new Set(sizes)).toEqual(new Set(['14px']));
    await clean();
  });

  it('is quiet when nothing is new', async () => {
    const { page, clean } = await open(browser, '/', 'desktop', plain);
    await listReady(page);
    await page.evaluate(() => localStorage.setItem('ap.visit.v1', JSON.stringify({ prev: Date.now(), cur: Date.now(), seen: Date.now() })));
    await page.reload();
    await listReady(page);
    expect(await page.locator('#new-jobs').isVisible()).toBe(false);
    await clean();
  });
});

describe('quick tour', () => {
  for (const size of ['desktop', 'phone'] as const)
    it(`four short cards, with a way out on each (${size})`, async () => {
      const { page, clean } = await open(browser, '/', size, plain);
      await listReady(page);
      const tour = page.locator('dialog#tour');
      expect(await tour.isVisible()).toBe(false); // never opens by itself
      await page.click('#tour-open');
      for (let i = 1; i <= 4; i++) {
        await expect.poll(() => tour.locator('.g-step').textContent()).toBe(`${i} of 4`);
        expect((await tour.locator('p').textContent())!.split(/\s+/).length).toBeLessThan(20);
        expect(await tour.locator('[data-skip]').isVisible()).toBe(true);
        expect(await a11y(page)).toEqual([]);
        expect(await overflowsX(page)).toBe(false);
        // Every button stays inside the card, whatever the font's width.
        expect(await tour.locator('.g-nav').evaluate((n) => { const box = n.closest('dialog')!.getBoundingClientRect(); return [...n.querySelectorAll('.btn')].every((b) => b.getBoundingClientRect().right <= box.right - 8 && b.getBoundingClientRect().left >= box.left + 8); })).toBe(true);
        if (i < 4) await tour.locator('[data-next]').click();
      }
      expect(await tour.locator('a[href$="/resume/"]').count()).toBe(1);
      await tour.locator('[data-done]').click();
      expect(await tour.isVisible()).toBe(false);
      expect(await page.evaluate(() => document.activeElement?.id)).toBe('q');
      await page.click('#tour-open');
      await tour.locator('[data-skip]').click();
      expect(await tour.isVisible()).toBe(false);
      await clean();
    });

  it('opens from How it works, and not again on a reload', async () => {
    const { page, clean } = await open(browser, '/about/');
    await page.click('a[href$="#tour"]');
    await page.waitForSelector('dialog#tour[open]');
    await page.reload();
    await listReady(page);
    expect(await page.locator('dialog#tour').isVisible()).toBe(false);
    await clean();
  });
});

describe('report a wrong job', () => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  for (const size of ['desktop', 'phone'] as const)
    it(`a tap and Send, on the job's own page; only the job and the reason go (${size})`, async () => {
      const { page, errors, requests } = await open(browser, '/?q=accountant', size);
      await listReady(page);
      await page.locator('.row-link').first().click();
      await page.waitForSelector('.job-actions');
      let sent: Record<string, string> | null = null;
      let works = false;
      await page.route('https://formsubmit.co/**', async (r) => {
        if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
        sent = r.request().postDataJSON() as Record<string, string>;
        return r.fulfill({ headers: cors, contentType: 'application/json', body: JSON.stringify({ success: String(works) }) });
      });
      await page.click('[data-report]'); // from the foot of the page
      expect(await page.locator('.report-in').isVisible()).toBe(true);
      await page.click('.report-in button'); // no reason yet: nothing goes
      await expect.poll(() => page.locator('.report-said').textContent()).toContain('Tap what’s wrong first');
      expect(sent).toBeNull();
      expect(await a11y(page)).toEqual([]);
      expect(await overflowsX(page)).toBe(false);
      await page.locator('.r-tap', { hasText: 'Wrong pay' }).click();
      expect(await page.locator('.r-tap input[value=pay]').isChecked()).toBe(true);
      await page.fill('#report-more', 'It pays $20');
      expect(requests.some((u) => u.includes('formsubmit'))).toBe(false); // nothing before Send
      await page.click('.report-in button');
      // Not sent: says so, keeps what was typed, offers the feedback form.
      await expect.poll(() => page.locator('.report-said').textContent()).toContain('didn’t send');
      expect(await page.locator('.report-said a').getAttribute('href')).toMatch(/feedback\/\?job=\w+&reason=pay$/);
      expect(await page.inputValue('#report-more')).toBe('It pays $20');
      works = true;
      await page.click('.report-in button');
      await expect.poll(() => page.locator('.report-said').textContent()).toContain('✓ Sent');
      expect(await page.locator('.report-in').isVisible()).toBe(false);
      const id = new URL(page.url()).searchParams.get('id');
      expect(sent).toEqual({ about: 'Wrong job', problem: 'Wrong pay', details: 'It pays $20', job: 'Staff Accountant at Ledger & Co', page: `${base()}/job/?id=${id}`, posting: 'https://apply.workable.com/ledger/j/acct', _honey: '', _subject: 'ApplyPilot wrong job: Wrong pay', _captcha: 'false', _template: 'table' });
      expect(errors).toEqual([]);
    });
});
