/**
 * Each row's Save and "Not for me", the reason beside the match, and a sentence typed in the search box.
 */
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { a11y, addResume, base, launch, listReady, open, overflowsX } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

const count = async (page: Page) => Number((await page.locator('#count strong').textContent())!.replace(/\D/g, ''));

describe('save and hide from the list', () => {
  it('saves a job without opening it, shows it on My jobs, and takes it off again', async () => {
    const { page, clean } = await open(browser, '/');
    await listReady(page);
    const row = page.locator('#rows .row').first();
    const title = (await row.locator('.title').textContent())!;
    await row.locator('[data-save]').click();
    await expect.poll(() => row.locator('[data-save]').getAttribute('aria-pressed')).toBe('true');
    expect(await row.locator('.mark.saved').textContent()).toBe('Saved');
    expect(new URL(page.url()).pathname).toBe('/');
    // The keyboard stays on the button it pressed.
    expect(await page.evaluate(() => document.activeElement?.getAttribute('aria-pressed'))).toBe('true');
    await page.goto(`${base()}/saved/`);
    await expect.poll(() => page.locator('main').textContent()).toContain(title);
    await page.goto(`${base()}/`);
    await listReady(page);
    const saved = page.locator('[data-save][aria-pressed=true]');
    await saved.click();
    await expect.poll(() => saved.count()).toBe(0);
    await clean();
  });

  it('hides one job with Undo in its place, keeps it hidden after a reload, and shows it again', async () => {
    const { page, clean } = await open(browser, '/');
    const total = await listReady(page);
    const id = (await page.locator('[data-hide]').first().getAttribute('data-hide'))!;
    await page.click(`[data-hide="${id}"]`);
    await page.click(`[data-unhide="${id}"]`);
    expect(await page.locator(`[data-hide="${id}"]`).count()).toBe(1);
    await page.click(`[data-hide="${id}"]`);
    expect(await page.locator('.row-hidden').textContent()).toContain('Undo');
    // The next page starts where it would have: nothing is skipped by hiding.
    await page.click('#next');
    expect(await page.textContent('#showing')).toBe(`Showing 51 to 100 of ${total}`);
    await page.goto(`${base()}/`);
    await listReady(page);
    expect(await count(page)).toBe(total - 1);
    expect(await page.locator(`[data-hide="${id}"]`).count()).toBe(0);
    expect(await page.locator('.hidden-jobs').textContent()).toContain('1 job hidden');
    await page.click('[data-quick=unhide-jobs]');
    await expect.poll(() => count(page)).toBe(total);
    await clean();
  });

  it('fits a phone and reads well to a screen reader', async () => {
    const { page, clean } = await open(browser, '/', 'phone');
    await listReady(page);
    expect(await overflowsX(page)).toBe(false);
    expect(await page.locator('[data-hide]').first().getAttribute('aria-label')).toMatch(/^Not for me: hide .+ at .+/);
    expect((await page.locator('[data-hide]').first().boundingBox())!.width).toBeGreaterThanOrEqual(44);
    expect(await a11y(page)).toEqual([]);
    await clean();
  });

  it('says how many of the job’s listed skills the resume has, only with a resume', async () => {
    const { page, clean } = await open(browser, '/');
    await listReady(page);
    expect(await page.locator('.fit').count()).toBe(0);
    await page.goto(`${base()}/resume/`);
    await addResume(page);
    await listReady(page);
    expect(await page.locator('.fit').first().textContent()).toMatch(/^\d+ of \d+ skills$/);
    await clean();
  });
});

describe('a sentence in the search box', () => {
  it('offers the filters it names, and Enter uses them when the words alone find nothing', async () => {
    const { page, clean } = await open(browser, '/');
    await listReady(page);
    await page.fill('#q', 'nurse jobs in Texas over $80k');
    await expect.poll(() => page.locator('[data-plain]').textContent()).toBe('“nurse” · Texas · $80k+');
    expect(await page.inputValue('#q')).toBe('nurse jobs in Texas over $80k'); // never rewritten while typing
    await page.press('#q', 'Enter');
    await expect.poll(() => page.inputValue('#q')).toBe('nurse');
    const p = new URL(page.url()).searchParams;
    expect([p.get('q'), p.get('state'), p.get('pay')]).toEqual(['nurse', 'TX', '80000']);
    expect(await count(page)).toBeGreaterThan(0);
    expect(await page.locator('#chips').textContent()).toContain('Texas');
    expect(await page.locator('[data-plain]').count()).toBe(0);
    await clean();
  });

  it('works the same from a link, without becoming the visitor’s last search', async () => {
    const { page, clean } = await open(browser, '/?q=nurse+jobs+in+Texas+over+%2480k');
    await listReady(page);
    expect(await page.inputValue('#q')).toBe('nurse');
    const p = new URL(page.url()).searchParams;
    expect([p.get('q'), p.get('state'), p.get('pay')]).toEqual(['nurse', 'TX', '80000']);
    expect(await count(page)).toBeGreaterThan(0);
    await page.goto(new URL('/', page.url()).href);
    await listReady(page);
    expect(await page.inputValue('#q')).toBe('');
    await clean();
  });

  it('leaves a link that finds jobs alone', async () => {
    const { page, clean } = await open(browser, '/?q=accountant');
    await listReady(page);
    expect(await page.inputValue('#q')).toBe('accountant');
    expect(await count(page)).toBe(1);
    await clean();
  });

  it('leaves a search that works alone', async () => {
    const { page, clean } = await open(browser, '/');
    await listReady(page);
    await page.fill('#q', 'accountant');
    await page.press('#q', 'Enter');
    await expect.poll(() => count(page)).toBe(1);
    expect(await page.inputValue('#q')).toBe('accountant');
    expect(await page.locator('[data-plain]').count()).toBe(0);
    await clean();
  });
});
