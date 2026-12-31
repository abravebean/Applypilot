/**
 * Each row's Save and "Not for me", the reason beside the match, and a sentence typed in the search box.
 */
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decodeIndex, encodeIndex, FLAG, packIndex } from '../../src/shared.ts';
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

  it('says in one short line why each job fits, only with a resume', async () => {
    const { page, clean } = await open(browser, '/');
    await listReady(page);
    expect(await page.locator('.fit').count()).toBe(0);
    await page.goto(`${base()}/resume/`);
    await addResume(page);
    await listReady(page);
    const why = await page.locator('.fit').allTextContents();
    expect(why.length).toBeGreaterThan(0);
    expect(why[0]).toMatch(/^Your kind of job/);
    for (const w of why) expect(w).toMatch(/^(Your kind of job|In what you study|\d+ of \d+ skills?|wants \d+\+ years)/);
    expect(why.some((w) => /\d+ of \d+ skills: \w/.test(w))).toBe(true);
    await page.setViewportSize({ width: 375, height: 800 });
    expect(await overflowsX(page)).toBe(false);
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
    expect(await page.locator('.elsewhere a').count()).toBe(0);
    await clean();
  });

  it('a big employer whose jobs aren’t here gets its own careers page', async () => {
    const { page, clean } = await open(browser, '/', 'phone');
    await listReady(page);
    await page.fill('#q', 'walmart cashier');
    await page.press('#q', 'Enter');
    const note = page.locator('.elsewhere');
    await expect.poll(() => note.textContent()).toBe('Jobs at Walmart aren’t listed here. See its careers page ↗');
    expect(await note.locator('a').getAttribute('href')).toBe('https://careers.walmart.com/');
    expect(await overflowsX(page)).toBe(false);
    expect(await a11y(page)).toEqual([]);
    await page.fill('#q', '');
    await page.press('#q', 'Enter');
    await expect.poll(() => note.textContent()).toBe('');
    await clean();
  });
});

/** The fixture's list with forty part-time warehouse jobs in Reno, a few of which say so in the title. */
async function withPartTime(page: Page) {
  await page.route('**/data/list.js?*', async (r) => {
    const file = await (await r.fetch()).json();
    const jobs = decodeIndex(file);
    const wh = jobs.find((j) => j.title === 'Warehouse Associate')!;
    const more = Array.from({ length: 40 }, (_, i) => ({ ...wh, id: `pt${String(i).padStart(8, '0')}`, title: i < 5 ? `Part Time Stocker ${i}` : `Stocker ${i}`, flags: FLAG.partTime, company: `Shop ${i}` }));
    await r.fulfill({ json: packIndex(encodeIndex([...jobs, ...more], file.day)) });
  });
}

describe('a search that says its filters plainly', () => {
  it('Enter uses the filters when they find more than the words, and the words are one press away', async () => {
    const { page, clean } = await open(browser, '/about/');
    await withPartTime(page);
    await page.goto(`${base()}/`);
    await listReady(page);
    await page.fill('#q', 'part time stocker');
    await expect.poll(() => count(page)).toBe(5);
    await page.press('#q', 'Enter');
    await expect.poll(() => page.inputValue('#q')).toBe('stocker');
    expect(await count(page)).toBe(40);
    expect(await page.locator('.plain').textContent()).toContain('Reading “part time stocker” as filters');
    expect(await a11y(page)).toEqual([]);
    await page.click('[data-words]');
    await expect.poll(() => page.inputValue('#q')).toBe('part time stocker');
    expect(await count(page)).toBe(5);
    await page.press('#q', 'Enter'); // asked for the words: Enter keeps them
    await page.waitForTimeout(300);
    expect(await page.inputValue('#q')).toBe('part time stocker');
    await clean();
  });

  for (const phone of [false, true])
    it(`“near me” asks where, and looks around it (${phone ? 'phone' : 'desktop'})`, async () => {
      const { page, clean } = await open(browser, '/', phone ? 'phone' : 'desktop');
      await listReady(page);
      await page.fill('#q', 'warehouse jobs near me');
      await page.press('#q', 'Enter');
      await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('near-me-in');
      expect(await page.locator('#state-pick').isVisible()).toBe(false); // one question, not two
      expect(await page.locator('#rows').isVisible()).toBe(false); // jobs from all over come only when asked for
      await page.click('[data-everywhere]');
      await expect.poll(() => page.locator('#rows').isVisible()).toBe(true);
      expect(await page.inputValue('#q')).toBe('warehouse');
      await page.fill('#q', 'warehouse jobs near me');
      await page.press('#q', 'Enter');
      await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('near-me-in');
      expect(await overflowsX(page)).toBe(false);
      expect(await a11y(page)).toEqual([]);
      await page.fill('#near-me-in', 'Nowhereville');
      await page.click('#near-me button');
      await expect.poll(() => page.locator('#near-me-msg').textContent()).toContain('couldn’t find “Nowhereville”');
      await page.fill('#near-me-in', 'Reno');
      await page.click('#near-me button');
      await expect.poll(() => page.inputValue('#q')).toBe('warehouse');
      const p = new URL(page.url()).searchParams;
      expect([p.get('place'), p.get('within')]).toEqual(['Reno, NV', '25']);
      expect(await count(page)).toBe(1);
      expect(await page.locator('#near-me').count()).toBe(0);
      await clean();
    });
});
