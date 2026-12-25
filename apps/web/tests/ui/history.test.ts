/** What My jobs knows, shown where it helps: applied before (job page), jobs no longer listed and what gets interviews (My jobs). */
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { a11y, base, launch, listReady, open, overflowsX } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

const store = (page: Page, tracked: unknown) => page.evaluate((v) => localStorage.setItem('ap.tracked.v1', JSON.stringify(v)), tracked);
const jobId = async (page: Page, q: string) => {
  await page.goto(`${base()}/?q=${q}`);
  await listReady(page);
  return new URL((await page.locator('.row-link').first().getAttribute('href'))!, base()).searchParams.get('id')!;
};

describe('job page', () => {
  it('warns before Apply when the same title at the company is in My jobs as applied, and links to it', async () => {
    const { page, clean } = await open(browser, '/', 'phone');
    const id = await jobId(page, 'accountant');
    await page.goto(`${base()}/job/?id=${id}`);
    await page.waitForSelector('.job-actions');
    expect(await page.locator('.before').count()).toBe(0);
    await store(page, { oldlisting1: { state: 'applied', day: '2026-12-05', job: { id: 'oldlisting1', title: 'Staff Accountant', company: 'Ledger & Company', location: 'Tucson, AZ' } } });
    await page.reload();
    await page.waitForSelector('.before + .job-actions');
    expect(await page.textContent('.before')).toBe('You may have applied to this already. My jobs has the same title at Ledger & Co: Staff Accountant, Tucson, AZ (Dec 5). Check that it’s a different opening before you apply again.');
    expect(await page.locator('.before a').getAttribute('href')).toBe('/job/?id=oldlisting1');
    // It informs; applying stays one tap away.
    expect(await page.locator('.job-actions a.btn.solid').isVisible()).toBe(true);
    expect(await overflowsX(page)).toBe(false);
    expect(await a11y(page)).toEqual([]);
    await clean();
  });

  it('mentions other applications at the company quietly, and links to who you know there on LinkedIn without opening it', async () => {
    const { page, clean } = await open(browser, '/');
    const id = await jobId(page, 'accountant');
    await store(page, { oldlisting1: { state: 'closed', day: '2026-12-09', applied: '2026-12-01', job: { id: 'oldlisting1', title: '<b>Teacher</b>', company: 'Ledger & Co', location: '' } } });
    await page.goto(`${base()}/job/?id=${id}`);
    await page.waitForSelector('.before');
    expect(await page.textContent('.before')).toBe('You’ve applied at Ledger & Co before: <b>Teacher</b> (Dec 1).');
    await page.click('#refer summary');
    await page.click('[data-reader="friend"]');
    const link = page.locator('#refer a:visible');
    expect(await link.textContent()).toBe('See who you know at Ledger & Co on LinkedIn');
    expect(new URL((await link.getAttribute('href'))!).searchParams.get('keywords')).toBe('Ledger & Co');
    expect(await link.getAttribute('rel')).toBe('noopener noreferrer');
    await clean(); // nothing was requested from LinkedIn
  });
});

describe('My jobs', () => {
  it('marks a saved job that is no longer listed, never an open one, one outside the US or one already applied to', async () => {
    const { page, clean, requests } = await open(browser, '/');
    const openId = await jobId(page, 'accountant');
    const intlId = await jobId(page, 'data+analyst&region=any');
    const saved = (id: string, state = 'saved') => ({ state, day: '2026-12-01', job: { id, title: 'Line Cook', company: 'Diner Inc', location: '', url: 'https://jobs.example.com/cook' } });
    await store(page, { [openId]: saved(openId), [intlId]: saved(intlId), closed0001: saved('closed0001'), applied001: saved('applied001', 'applied') });
    await page.goto(`${base()}/saved/`);
    await page.waitForSelector('.gone');
    expect(await page.locator('.gone').count()).toBe(1);
    expect(await page.textContent('[data-li="closed0001"] .gone')).toBe('No longer listed: closed, or posted over 60 days ago. Check the company’s page · Similar jobs');
    // The host never learns which jobs are saved here.
    expect(requests.filter((u) => u.includes('/d/'))).toEqual([]);
    expect(await a11y(page)).toEqual([]);
    await clean();
  });

  it('marks nothing when the rest of the job list can’t be loaded', async () => {
    const { page } = await open(browser, '/saved/');
    await store(page, { closed0001: { state: 'saved', day: '2026-12-01', job: { id: 'closed0001', title: 'Line Cook', company: 'Diner Inc', location: '' } } });
    await page.route('**/data/index-intl.js?*', (r) => r.fulfill({ status: 404, body: '' }));
    await Promise.all([page.waitForResponse('**/data/index-intl.js?*'), page.reload()]);
    await page.waitForTimeout(100);
    expect(await page.locator('[data-li]').count()).toBe(1);
    expect(await page.locator('.gone').count()).toBe(0);
  });

  it('a note being typed when the job list arrives is kept, with the keyboard still in it', async () => {
    const { page, clean } = await open(browser, '/saved/');
    await store(page, { closed0001: { state: 'saved', day: '2026-12-01', job: { id: 'closed0001', title: 'Line Cook', company: 'Diner Inc', location: '' } } });
    let go = () => {};
    const held = new Promise<void>((r) => (go = r));
    await page.route('**/data/list.js?*', async (r) => (await held, r.continue()));
    await page.reload();
    await page.click('.notes summary');
    await page.locator('[data-notes]').pressSequentially('Call Da');
    go();
    await page.waitForSelector('.gone');
    await page.keyboard.type('na');
    expect(await page.locator('[data-notes]').inputValue()).toBe('Call Dana');
    await clean();
  });

  it('after ten applications, shows how many led to an interview and which role does best; an interview still counts after a no', async () => {
    const { page, clean } = await open(browser, '/saved/', 'phone');
    const list: Record<string, unknown> = {};
    for (let i = 0; i < 10; i++) list[`listing${i}00`] = { state: 'applied', day: '2026-12-01', job: { id: `listing${i}00`, title: i < 5 ? 'Line Cook' : 'Baker', company: `Diner ${i}`, location: '' } };
    await store(page, list);
    await page.reload();
    expect(await page.textContent('.results')).toContain('0 of 10 applications led to an interview (0%). Recent ones may still be waiting for a reply.');
    await page.click('[data-move="interview"][data-id="listing700"]');
    await page.click('[data-move="closed"][data-id="listing700"]');
    expect(await page.textContent('.results')).toContain('1 of 10 applications led to an interview (10%).');
    expect(await page.locator('.results-list li').allTextContents()).toEqual(['Baker: 1 of 5 (20%)', 'Line Cook: 0 of 5 (0%)']);
    expect(await overflowsX(page)).toBe(false);
    expect(await a11y(page)).toEqual([]);
    await clean();
  });
});
