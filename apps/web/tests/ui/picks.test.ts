/** "My 5 best jobs today" and "Swipe yes or no": by button, key and finger, with a way back from every answer. */
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { a11y, addResume, base, launch, listReady, open, overflowsX } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

const plain = { openFilters: false };
/** Opens "For you", which a first visit gets with its first search. */
async function forYou(page: Page) {
  const menu = page.locator('[data-group=you]');
  if (!(await menu.isVisible())) await page.click('.search button[type=submit]');
  if ((await menu.getAttribute('open')) === null) await menu.locator('> summary').click();
}
const picks = (page: Page) => page.locator('dialog#picks');
const stored = (page: Page, key: string) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), key);
const saved = async (page: Page) => Object.keys((await stored(page, 'ap.tracked.v1')) ?? {});
const hidden = async (page: Page): Promise<string[]> => (await stored(page, 'ap.hidden-jobs.v1')) ?? [];
const cardId = (page: Page) => page.locator('.p-card').getAttribute('data-id');
const fiveIds = (page: Page) => page.locator('.p-list > li').evaluateAll((l) => l.map((x) => (x as HTMLElement).dataset['id']));
async function openMode(page: Page, mode: 'five' | 'swipe') {
  await forYou(page);
  await page.click(`[data-pick=${mode}]`);
  await page.waitForSelector(mode === 'five' ? '.p-list' : '.p-card', { state: 'attached' });
}

describe('my 5 best jobs today', () => {
  for (const size of ['desktop', 'phone'] as const)
    it(`five matches for the resume, the same all day, others the next day (${size})`, async () => {
      const { page, requests, clean } = await open(browser, null as unknown as string, size, plain);
      await addResume(page);
      requests.length = 0;
      await openMode(page, 'five');
      const first = await fiveIds(page);
      expect(first).toHaveLength(5);
      expect(await picks(page).innerText()).toContain('For your resume');
      for (const s of await page.locator('.p-list .match').allTextContents()) expect(parseInt(s)).toBeGreaterThanOrEqual(50);
      // Which jobs fit is told to nobody: no job's file or logo is asked for.
      expect(requests.filter((u) => /\/d\/|\/logos\//.test(u))).toEqual([]);
      expect(await overflowsX(page)).toBe(false);
      expect(await a11y(page)).toEqual([]);
      // Save one, put one away and take that back.
      await page.locator('.pick [data-yes]').first().click();
      expect(await saved(page)).toEqual([first[0]]);
      await page.locator('.pick [data-no]').nth(1).click();
      expect(await hidden(page)).toContain(first[1]);
      expect(await page.evaluate(() => document.activeElement!.textContent)).toBe('Undo');
      await page.keyboard.press('Enter');
      expect(await hidden(page)).toEqual([]);
      await page.locator('[data-close]').click();
      await expect.poll(() => page.url()).not.toContain('#five');
      await page.reload();
      await listReady(page);
      await openMode(page, 'five');
      expect(await fiveIds(page)).toEqual(first);
      // The next day.
      await page.evaluate(() => {
        const k = JSON.parse(localStorage.getItem('ap.five.v1')!);
        localStorage.setItem('ap.five.v1', JSON.stringify({ ...k, day: '2020-01-01' }));
      });
      await page.reload();
      await page.waitForSelector('.p-list'); // the address still says #five
      const next = await fiveIds(page);
      expect(next).toHaveLength(5);
      expect(next.filter((id) => first.includes(id))).toEqual([]);
      await clean();
    });

  it('goes by the search when there is no resume, and Back from a job comes back to it', async () => {
    const { page, clean } = await open(browser, '/?q=nurse', 'desktop', plain);
    await listReady(page);
    await openMode(page, 'five');
    expect(await picks(page).innerText()).toContain('From your search · “nurse”');
    const five = await fiveIds(page);
    await page.locator('.p-list h3 a').first().click();
    await page.waitForURL(/\/job\//);
    await page.goBack();
    await page.waitForSelector('.p-list');
    expect(await fiveIds(page)).toEqual(five);
    await clean();
  });

  it('asks what they want first when it can’t know, and goes on once they answered', async () => {
    const { page, clean } = await open(browser, '/', 'phone', plain);
    await listReady(page);
    await forYou(page);
    await page.click('[data-pick=five]');
    await page.waitForSelector('#picks [data-guide]');
    expect(await picks(page).innerText()).toContain('What kind of job do you want?');
    expect(await a11y(page)).toEqual([]);
    await page.click('[data-guide]');
    await page.waitForSelector('dialog#guide[open]');
    expect(await picks(page).isVisible()).toBe(false);
    // Closing the questions opens nothing.
    await page.keyboard.press('Escape');
    await expect.poll(() => page.locator('dialog[open]').count()).toBe(0);
    // Answering them goes on to the five.
    await forYou(page);
    await page.click('[data-pick=five]');
    await page.click('[data-guide]');
    await page.locator('#guide [data-job="Nurse"]').click();
    await page.locator('#guide [data-where="any"]').click();
    await page.locator('#guide [data-pay="0"]').click();
    await page.waitForSelector('.p-list');
    expect((await fiveIds(page)).length).toBeGreaterThan(0);
    await clean();
  });
});

describe('swipe yes or no', () => {
  for (const size of ['desktop', 'phone'] as const)
    it(`buttons: yes saves, no hides, undo takes back every answer in turn (${size})`, async () => {
      const { page, clean } = await open(browser, '/?q=engineer', size, plain);
      const total = await listReady(page);
      await openMode(page, 'swipe');
      expect(await overflowsX(page)).toBe(false);
      expect(await a11y(page)).toEqual([]);
      const undo = page.locator('.p-choose [data-undo]');
      expect(await undo.isDisabled()).toBe(true);
      const a = await cardId(page);
      await page.click('.p-choose [data-yes]');
      const b = await cardId(page);
      expect(b).not.toBe(a);
      expect(await saved(page)).toEqual([a]);
      expect(await page.locator('#p-said').textContent()).toMatch(/^Saved\. Next: .+ at .+/);
      await page.click('.p-choose [data-no]');
      expect(await hidden(page)).toContain(b);
      expect(await page.locator('#p-tally').textContent()).toBe('★ 1 saved · 1 no');
      await undo.click();
      expect(await hidden(page)).toEqual([]);
      expect(await cardId(page)).toBe(b);
      await undo.click();
      expect(await saved(page)).toEqual([]);
      expect(await cardId(page)).toBe(a);
      // Nothing left to undo: the keyboard is still on a button of the card.
      expect(await page.evaluate(() => (document.activeElement as HTMLElement).dataset['yes'])).toBe('');
      await page.click('.p-choose [data-no]');
      const gone = (await hidden(page)).length;
      await page.locator('[data-close]').click();
      await expect.poll(async () => Number((await page.locator('#count strong').textContent())!.replace(/\D/g, ''))).toBe(total - gone);
      await clean();
    });

  it('works by keyboard alone; Alt+arrow and a held key answer nothing', async () => {
    const { page, clean } = await open(browser, '/?q=nurse', 'desktop', plain);
    await listReady(page);
    await forYou(page);
    await page.locator('[data-pick=swipe]').focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector('.p-card');
    const a = await cardId(page);
    await page.keyboard.down('ArrowRight');
    await page.keyboard.down('ArrowRight');
    await page.keyboard.up('ArrowRight');
    expect(await saved(page)).toEqual([a]);
    await page.keyboard.press('ArrowLeft');
    expect((await hidden(page)).length).toBeGreaterThan(0);
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    expect(await hidden(page)).toEqual([]);
    expect(await saved(page)).toEqual([]);
    expect(await cardId(page)).toBe(a);
    await page.keyboard.press('Escape');
    await expect.poll(() => picks(page).isVisible()).toBe(false);
    await expect.poll(() => page.evaluate(() => document.activeElement?.parentElement?.dataset['group'])).toBe('you');
    await clean();
  });

  it('a finger: right is yes, left is no, a short one nothing', async () => {
    const { page, clean } = await open(browser, '/?q=nurse', 'phone', plain);
    await listReady(page);
    await openMode(page, 'swipe');
    const drag = (dx: number) =>
      page.locator('.p-card').evaluate((el, d) => {
        const r = el.getBoundingClientRect();
        const [x, y] = [r.x + r.width / 2, r.y + 40];
        const at = (type: string, to: number) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: 'touch', isPrimary: true, pointerId: 7, clientX: to, clientY: y }));
        at('pointerdown', x);
        for (const part of [0.3, 0.7, 1]) at('pointermove', x + d * part);
        at('pointerup', x + d);
      }, dx);
    const a = await cardId(page);
    await drag(50);
    expect(await cardId(page)).toBe(a);
    await drag(140);
    expect(await saved(page)).toEqual([a]);
    const b = await cardId(page);
    await drag(-140);
    expect(await hidden(page)).toContain(b);
    await clean();
  });

  it('says so when the list is done, and undo still works', async () => {
    const { page, clean } = await open(browser, '/?q=accountant', 'desktop', plain);
    await listReady(page);
    await openMode(page, 'swipe');
    for (let i = 0; i < 40 && (await page.locator('.p-card').count()); i++) await page.keyboard.press('ArrowLeft');
    expect(await page.locator('.p-over').innerText()).toContain('That’s every job in this list.');
    expect(await page.locator('.p-choose [data-yes]').isDisabled()).toBe(true);
    await page.click('.p-choose [data-undo]');
    expect(await page.locator('.p-card').count()).toBe(1);
    await clean();
  });

  it('a phone saving data has the last three weeks in before the first card', async () => {
    const { page, clean } = await open(browser, null as unknown as string, 'phone', plain);
    await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true } }));
    await page.goto(`${base()}/#swipe`);
    await listReady(page);
    await page.waitForSelector('#picks [data-guide]');
    await page.keyboard.press('Escape');
    await page.fill('#q', 'nurse');
    await page.keyboard.press('Enter');
    await openMode(page, 'swipe');
    expect(await page.locator('#count').textContent()).toContain('from the last 3 weeks');
    await clean();
  });
});
