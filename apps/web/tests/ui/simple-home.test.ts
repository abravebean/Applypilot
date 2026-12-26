/** The simple home page, swiping a job on a phone, and picking up where the visitor left off. */
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { a11y, addResume, base, engine, launch, listReady, open, overflowsX } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

const plain = { openFilters: false };
const shown = (page: Page, sel: string) => page.locator(sel).first().isVisible();
const count = async (page: Page) => Number((await page.locator('#count strong').textContent())!.replace(/\D/g, ''));

describe('simple home page', () => {
  for (const size of ['desktop', 'phone'] as const)
    it(`starts with one search box and one “Add my resume”; the rest comes with a search (${size})`, async () => {
      const { page, clean } = await open(browser, '/', size, plain);
      await listReady(page);
      expect(await page.locator('main input:visible').count()).toBe(1);
      expect(await page.getByRole('link', { name: 'Add my resume' }).filter({ visible: true }).count()).toBe(1);
      for (const sel of ['.filters', '#state-pick', '#left-off']) expect(await shown(page, sel), sel).toBe(false);
      expect(await shown(page, '.row-link')).toBe(true);
      expect(await overflowsX(page)).toBe(false);
      expect(await a11y(page)).toEqual([]);
      // Typing changes nothing: the box stays put and the filters wait for Search.
      const y = (await page.locator('#q').boundingBox())!.y;
      const all = await count(page);
      await page.fill('#q', 'nurse');
      await page.waitForTimeout(500);
      expect((await page.locator('#q').boundingBox())!.y).toBeCloseTo(y, 0);
      expect(await shown(page, '.filters')).toBe(false);
      expect(await count(page)).toBe(all);
      await page.click('.search button[type=submit]');
      await expect.poll(() => shown(page, '.filters')).toBe(true);
      await expect.poll(() => count(page)).not.toBe(all); // on a phone the older jobs come with the search
      expect(await page.inputValue('#q')).toBe('nurse');
      expect(await shown(page, '#quick-start')).toBe(false);
      expect(await overflowsX(page)).toBe(false);
      await clean();
    });

  it('stays simple on a link that only says where it came from, and not on one with a search', async () => {
    const { page, clean } = await open(browser, '/?utm_source=reddit', 'desktop', plain);
    await listReady(page);
    expect(await shown(page, '#quick-start')).toBe(true);
    await page.goto(`${base()}/?workplace=remote`);
    await listReady(page);
    expect(await shown(page, '#quick-start')).toBe(false);
    expect(await shown(page, '.filters')).toBe(true);
    await clean();
  });

  it('Search with nothing typed brings the filters out too, and the questions open from the link', async () => {
    for (const size of ['desktop', 'phone'] as const) {
      const { page, clean } = await open(browser, '/', size, plain);
      await listReady(page);
      await page.click('#quick-start');
      await expect.poll(() => page.locator('dialog#guide').evaluate((d: HTMLDialogElement) => d.open)).toBe(true);
      await page.keyboard.press('Escape');
      await page.click('.search button[type=submit]');
      expect(await shown(page, '.filters')).toBe(true);
      await clean();
    }
  });

  it('asks where only for a search that names no place', async () => {
    const { page, clean } = await open(browser, '/', 'desktop', plain);
    await listReady(page);
    for (const q of ['nurse jobs in Texas', 'Dallas', 'remote software engineer']) {
      await page.fill('#q', q);
      await page.press('#q', 'Enter');
      await page.waitForTimeout(400);
      expect(await shown(page, '#state-pick'), q).toBe(false);
    }
    await page.fill('#q', 'nurse');
    await page.press('#q', 'Enter');
    await expect.poll(() => shown(page, '#state-pick')).toBe(true);
    await clean();
  });

  it('with a resume, says the list is ranked for it instead of asking for one', async () => {
    const { page, clean } = await open(browser, '/', 'desktop', plain);
    await addResume(page);
    expect(await shown(page, '.promo')).toBe(false);
    await page.click('[data-group=you] > summary');
    expect(await page.locator('#mine').innerText()).toContain('Ranked for your resume');
    expect(await shown(page, '.filters')).toBe(true);
    await clean();
  });
});

/** A finger drawn across (or down) an element, as the browser reports one. */
async function drag(page: Page, sel: string, dx: number, dy = 0, from = 0.5) {
  await page.locator(sel).first().evaluate(
    (el, [dx, dy, from]) => {
      const r = el.closest('li')!.getBoundingClientRect(); // the row: the link itself may still be sliding back
      const at = (type: string, k: number) =>
        el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: 'touch', isPrimary: true, pointerId: 7, clientX: r.left + r.width * from! + dx! * k, clientY: r.top + 20 + dy! * k }));
      at('pointerdown', 0);
      for (let i = 1; i <= 10; i++) at('pointermove', i / 10);
      at('pointerup', 1);
    },
    [dx, dy, from],
  );
}
const tracked = (page: Page) => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('ap.tracked.v1') ?? '{}') as Record<string, { state: string }>).map((t) => t.state));

describe('swiping a job on a phone', () => {
  it('right saves it, left hides it with Undo, and the tip goes away for good', async () => {
    const { page, clean } = await open(browser, '/', 'phone', plain);
    const total = await listReady(page);
    // Firefox has no phone emulation, so there the page sees a mouse and keeps the tip away.
    expect(await shown(page, '#swipe-tip')).toBe(engine !== 'firefox');
    const link = '#rows .row .row-link';
    await drag(page, link, 160, 0, 0.2);
    expect(await tracked(page)).toEqual(['saved']);
    expect(await page.locator('#rows .row').first().locator('.mark.saved').count()).toBe(1);
    expect(await shown(page, '#swipe-tip')).toBe(false);
    await drag(page, link, 160, 0, 0.2); // again: still saved, never taken off by a swipe
    expect(await tracked(page)).toEqual(['saved']);
    await drag(page, link, -160, 0, 0.8);
    expect(await page.locator('.row-hidden').textContent()).toContain('Undo');
    expect(new URL(page.url()).pathname).toBe('/');
    await page.click('[data-unhide]');
    expect(await page.locator('.row-hidden').count()).toBe(0);
    await page.reload();
    expect(await listReady(page)).toBe(total);
    expect(await shown(page, '#swipe-tip')).toBe(false);
    await clean();
  });

  it('leaves scrolling, short moves and swipes from the screen’s edge alone, and a tap opens the job', async () => {
    const { page, clean } = await open(browser, '/', 'phone', plain);
    await listReady(page);
    const link = '#rows .row .row-link';
    await drag(page, link, 40);
    await drag(page, link, 60, 200);
    await drag(page, link, 200, 0, -0.01);
    expect(await tracked(page)).toEqual([]);
    expect(await page.locator('.row-hidden, .swiping').count()).toBe(0);
    await page.waitForTimeout(450);
    const job = page.locator(link).first();
    await (engine === 'firefox' ? job.click() : job.tap());
    await page.waitForSelector('.job-actions');
    await clean();
  });

  it('no tip with a mouse', async () => {
    const { page, clean } = await open(browser, '/', 'desktop', plain);
    await listReady(page);
    expect(await shown(page, '#swipe-tip')).toBe(false);
    await clean();
  });
});

describe('pick up where you left off', () => {
  it('lists the jobs opened last, newest first, without ones hidden or applied to', async () => {
    const { page, clean } = await open(browser, '/', 'phone', plain);
    await listReady(page);
    const ids = await page.locator('[data-hide]').evaluateAll((bs) => bs.slice(0, 5).map((b) => (b as HTMLElement).dataset.hide!));
    await page.evaluate(([a, b, c, d, e]) => {
      localStorage.setItem('ap.seen.v1', JSON.stringify(['gone00000000', a, b, c, d, e]));
      localStorage.setItem('ap.hidden-jobs.v1', JSON.stringify([e]));
      localStorage.setItem('ap.tracked.v1', JSON.stringify({ [d!]: { state: 'applied', day: '2026-12-01', job: { id: d, title: 'x', company: 'y', location: '' } } }));
    }, ids);
    await page.reload();
    await listReady(page);
    const back = await page.locator('#left-off a').evaluateAll((as) => as.map((a) => new URL((a as HTMLAnchorElement).href).searchParams.get('id')));
    expect(back).toEqual([ids[2], ids[1], ids[0]]);
    expect(await overflowsX(page)).toBe(false);
    expect(await a11y(page)).toEqual([]);
    // Under "For you" until it is pressed.
    expect(await shown(page, '#left-off a')).toBe(false);
    await page.click('[data-group=you] > summary');
    await page.locator('#left-off a').first().click();
    await page.waitForSelector('.job-actions');
    await clean();
  });

  it('comes back to the same page of the last search that day, and starts at the top the next', async () => {
    const { page, clean } = await open(browser, '/', 'desktop', plain);
    await listReady(page);
    await page.fill('#q', 'nurse');
    await page.press('#q', 'Enter');
    await expect.poll(() => count(page)).toBeLessThan(100);
    await page.click('#next');
    await page.goto(`${base()}/`);
    await listReady(page);
    expect(await page.inputValue('#q')).toBe('nurse');
    await expect.poll(() => page.locator('#page-no').textContent()).toBe('Page 2 of 2');
    await page.evaluate(() => localStorage.setItem('ap.page.v1', JSON.stringify({ day: '2020-01-01', page: 1 })));
    await page.goto(`${base()}/`);
    await listReady(page);
    expect(await page.locator('#page-no').textContent()).toBe('Page 1 of 2');
    await clean();
  });
});
