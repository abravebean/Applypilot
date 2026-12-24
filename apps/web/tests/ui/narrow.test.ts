/** "Which kind?" under a broad search, and "Why not?" on a job just hidden. */
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decodeIndex, encodeIndex, packIndex, type Job } from '../../src/shared.ts';
import { a11y, addResume, base, launch, listReady, open, overflowsX } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

const count = async (page: Page) => Number((await page.locator('#count strong').textContent())!.replace(/\D/g, ''));
/** The fixture's list with 100 driving jobs: 50 delivery, 30 bus, 20 truck (senior). */
async function withDrivers(size: 'desktop' | 'phone' = 'desktop', path = '/?q=driver') {
  const watched = await open(browser, '/about/', size);
  await watched.page.route('**/data/list.json', async (r) => {
    const file = await (await r.fetch()).json();
    const jobs = decodeIndex(file);
    const wh = jobs.find((j) => j.title === 'Warehouse Associate')!;
    const more = Array.from({ length: 100 }, (_, i): Job => ({ ...wh, id: `dr${String(i).padStart(8, '0')}`, title: i < 50 ? 'Delivery Driver' : i < 80 ? 'Bus Driver' : 'Senior Truck Driver', level: i < 80 ? 'mid' : 'senior', company: `Shop ${i % 25}` }));
    await r.fulfill({ json: packIndex(encodeIndex([...jobs, ...more], file.day)) });
  });
  await watched.page.goto(`${base()}${path}`);
  await listReady(watched.page);
  return watched;
}
const hide = async (page: Page, title: string) => {
  const row = page.locator('#rows .row', { hasText: title }).first();
  await row.locator('[data-hide]').click();
  return page.locator('.row-hidden').first();
};

describe('which kind?', () => {
  it('one press goes from a broad search to one kind of job', async () => {
    const { page, clean } = await withDrivers();
    expect(await page.locator('[data-kind]').allTextContents()).toEqual(['Delivery Driver', 'Bus Driver', 'Truck Driver']);
    await page.click('[data-kind]:has-text("Bus Driver")');
    await expect.poll(() => count(page)).toBe(30);
    expect(await page.inputValue('#q')).toBe('Bus Driver');
    expect(await page.locator('[data-kind]').count()).toBe(0);
    await clean();
  });

  it('waits while the page asks where, and fits a phone', async () => {
    const { page, clean } = await withDrivers('phone', '/');
    await page.fill('#q', 'driver');
    await page.press('#q', 'Enter');
    await page.waitForSelector('#state-pick:not([hidden])');
    expect(await page.locator('[data-kind]').count()).toBe(0);
    await page.click('#state-pick-skip');
    await expect.poll(() => page.locator('[data-kind]').count()).toBe(3);
    expect(await overflowsX(page)).toBe(false);
    expect((await page.locator('[data-kind]').first().boundingBox())!.height).toBeGreaterThanOrEqual(40);
    expect(await a11y(page)).toEqual([]);
    await clean();
  });
});

describe('why not?', () => {
  it('“Not this kind of job” takes that kind off, for good, with Undo and a way to bring it back', async () => {
    const { page, clean } = await withDrivers();
    const row = await hide(page, 'Delivery Driver');
    expect(await row.locator('[data-why]').allTextContents()).toEqual(['Not this kind of job', 'Too far', 'Not this company']);
    await row.locator('[data-why=role]').click();
    await expect.poll(() => count(page)).toBe(50);
    const note = page.locator('.step-bar', { hasText: 'No more Delivery Driver jobs' });
    await note.getByText('Undo').click();
    await expect.poll(() => count(page)).toBe(99); // the one job stays hidden
    await (await hide(page, 'Delivery Driver')).locator('[data-why=role]').click();
    await expect.poll(() => count(page)).toBe(50);
    await page.reload();
    await listReady(page);
    expect(await count(page)).toBe(50);
    await page.click('[data-quick=unhide-roles]');
    await expect.poll(() => count(page)).toBe(98);
    await clean();
  });

  it('works on the simple home page, before any search', async () => {
    const { page, clean } = await open(browser, '/', 'phone', { openFilters: false });
    await listReady(page);
    await page.locator('[data-hide]').first().click();
    await page.locator('[data-why=company]').click();
    await expect.poll(() => page.locator('[data-quick=unhide]').isVisible()).toBe(true);
    await clean();
  });

  it('“Too senior” leaves the levels below as filters; “Not this company” hides it', async () => {
    const { page, clean } = await withDrivers();
    await page.click('#next');
    await (await hide(page, 'Senior Truck Driver')).locator('[data-why=senior]').click();
    await expect.poll(() => new URL(page.url()).searchParams.get('level')).toBe('intern,entry,mid');
    expect(await count(page)).toBe(80);
    await (await hide(page, 'Bus Driver')).locator('[data-why=company]').click();
    await expect.poll(() => page.locator('#quick').textContent()).toContain('1 company hidden');
    await clean();
  });

  it('“Too far” asks where when the site doesn’t know, then shows jobs near there', async () => {
    const { page, clean } = await withDrivers('phone');
    const row = await hide(page, 'Delivery Driver');
    expect(await a11y(page)).toEqual([]);
    expect(await overflowsX(page)).toBe(false);
    await row.locator('[data-why=far]').click();
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('state-pick-in');
    await page.fill('#state-pick-in', 'Texas');
    await page.press('#state-pick-in', 'Enter');
    await expect.poll(() => new URL(page.url()).searchParams.get('state')).toBe('TX');
    await clean();
  });
});

describe('which of my job titles', () => {
  it('a press turns one of the resume’s titles off for matching, and it stays off', async () => {
    const { page, clean } = await open(browser, '/', 'phone');
    await addResume(page);
    await page.evaluate(() => {
      const p = JSON.parse(localStorage.getItem('ap.profile.v1')!);
      localStorage.setItem('ap.profile.v1', JSON.stringify({ ...p, titles: ['Registered Nurse', 'Software Engineer'], states: [], near: '' }));
    });
    await page.goto(`${base()}/`);
    await listReady(page);
    const first = page.locator('#rows .title').first();
    expect(await first.textContent()).toContain('Nurse');
    await page.click('[data-title="Registered Nurse"]');
    await expect.poll(() => first.textContent()).toContain('Software Engineer');
    expect(await page.locator('[data-title="Registered Nurse"]').getAttribute('aria-pressed')).toBe('false');
    // The last one can't be turned off.
    await page.click('[data-title="Software Engineer"]');
    expect(await page.locator('[data-title="Software Engineer"]').getAttribute('aria-pressed')).toBe('true');
    expect(await a11y(page)).toEqual([]);
    expect(await overflowsX(page)).toBe(false);
    await page.reload();
    await listReady(page);
    expect(await page.locator('[data-title="Registered Nurse"]').getAttribute('aria-pressed')).toBe('false');
    expect(await first.textContent()).toContain('Software Engineer');
    await clean();
  });
});
