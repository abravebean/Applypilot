/** My jobs: this week's count and goal, the job search log, and replying to an offer. */
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { a11y, launch, open, overflowsX } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

const today = (page: Page) => page.evaluate(() => JSON.parse(document.getElementById('boot')!.textContent!).day as string);
const ago = (day: string, n: number) => new Date(Date.parse(day) - n * 86_400_000).toISOString().slice(0, 10);
const job = (id: string, company: string) => ({ id, title: 'Line Cook', company, location: '', url: 'https://jobs.example.com/cook' });
async function start(size: 'phone' | 'desktop' = 'phone') {
  const { page, clean } = await open(browser, '/saved/', size);
  const day = await today(page);
  await page.clock.setFixedTime(new Date(`${day}T18:00:00Z`));
  await page.evaluate((v) => localStorage.setItem('ap.tracked.v1', JSON.stringify(v)), {
    now0000001: { state: 'applied', day, job: job('now0000001', 'Diner <b>Inc</b>') },
    old0000001: { state: 'applied', day: ago(day, 14), job: job('old0000001', 'Old Cafe') },
    sav0000001: { state: 'saved', day, job: job('sav0000001', 'Only Saved') },
    off0000001: { state: 'offer', day, applied: ago(day, 14), job: job('off0000001', 'Good Grill') },
  });
  await page.reload();
  return { page, clean };
}

describe('this week', () => {
  it('counts applications, and a goal can be set, met and cleared', async () => {
    const { page, clean } = await start();
    expect(await page.textContent('.week p')).toBe('Applied this week: 1');
    expect(await page.locator('.week progress').count()).toBe(0);
    await page.click('.goal summary');
    await page.fill('[data-goal]', '2');
    await page.press('[data-goal]', 'Tab');
    expect(await page.textContent('.week p')).toBe('Applied this week: 1 of 2');
    await page.click('[data-move="applied"][data-id="sav0000001"]');
    expect(await page.textContent('.week p')).toBe('Applied this week: 2 of 2 ✓ Goal met');
    await page.reload();
    expect(await page.textContent('.week p')).toContain('2 of 2');
    expect(await overflowsX(page)).toBe(false);
    expect(await a11y(page)).toEqual([]);
    await page.click('.goal summary');
    await page.fill('[data-goal]', '');
    await page.press('[data-goal]', 'Tab');
    expect(await page.textContent('.week p')).toBe('Applied this week: 2');
    expect(await page.evaluate(() => localStorage.getItem('ap.goal.v1'))).toBeNull();
    await clean();
  });
});

describe('the job search log', () => {
  it('shows one week at a time and copies it', async () => {
    const { page, clean } = await start();
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t: string) => void ((window as unknown as { copied: string }).copied = t) }, configurable: true }));
    await page.click('.log summary');
    expect(await page.locator('.log-rows li').count()).toBe(1);
    expect(await page.textContent('.log-rows')).toContain('Diner <b>Inc</b>');
    await page.selectOption('[data-log-week]', { index: 1 });
    expect(await page.locator('.log-rows li strong').allTextContents()).toEqual(['Good Grill', 'Old Cafe']);
    expect(await overflowsX(page)).toBe(false);
    expect(await a11y(page)).toEqual([]);
    await page.click('[data-copy-log]');
    const copied = await page.evaluate(() => (window as unknown as { copied: string }).copied);
    expect(copied).toContain('Employer: Old Cafe');
    expect(copied).not.toContain('Diner');
    expect(copied).not.toContain('Only Saved');
    await clean();
  });
});

describe('two offers', () => {
  it('are compared in money a year from what the person types, which is kept', async () => {
    const { page, clean } = await start();
    expect(await page.locator('.offers').count()).toBe(0); // one offer: nothing to compare
    await page.click('[data-move="interview"][data-id="now0000001"]');
    await page.click('[data-move="offer"][data-id="now0000001"]');
    const box = (id: string, k: string) => `[data-offer-of="${id}"] [data-offer-in="${k}"]`;
    await page.fill(box('off0000001', 'pay'), '20');
    await page.fill(box('off0000001', 'health'), '100');
    expect(await page.textContent('[data-offer-of="off0000001"] [data-offer-sum]')).toBe('$41,600 a year, $40,400 after insurance and getting to work.');
    expect(await page.textContent('[data-offers-say]')).toBe('');
    await page.selectOption(box('now0000001', 'per'), 'year');
    await page.fill(box('now0000001', 'pay'), '$42,000');
    expect(await page.textContent('[data-offers-say]')).toBe('Diner <b>Inc</b> leaves $1,600 a year more than Good Grill, before taxes.');
    expect(await overflowsX(page)).toBe(false);
    expect(await a11y(page)).toEqual([]);
    await page.reload();
    expect(await page.inputValue(box('now0000001', 'pay'))).toBe('42000');
    expect(await page.textContent('[data-offers-say]')).toContain('leaves $1,600 a year more');
    // The job list arrives while they type and the page redraws: half a number and the cursor stay.
    let arrive = () => {};
    const held = new Promise<void>((done) => (arrive = done));
    await page.route('**/data/list*', async (route) => {
      await held;
      await route.continue();
    });
    await page.reload();
    await page.fill(box('off0000001', 'commute'), '12.');
    arrive();
    await page.waitForSelector('.gone');
    expect(await page.inputValue(box('off0000001', 'commute'))).toBe('12.');
    expect(await page.evaluate(() => (document.activeElement as HTMLElement).dataset['offerIn'])).toBe('commute');
    await clean();
  });
});

describe('an offer', () => {
  it('has a reply for each answer, and keeps what was typed', async () => {
    const { page, clean } = await start();
    await page.click('[data-offer]');
    const box = '.follow-box textarea';
    expect(await page.inputValue(box)).toContain('my answer by [day]');
    await page.fill(box, 'My own words');
    await page.click('[data-say="no"]');
    expect(await page.inputValue(box)).toContain('decided not to take it');
    await page.click('[data-say="time"]');
    expect(await page.inputValue(box)).toBe('My own words');
    expect(await page.locator('[data-say][aria-pressed="true"]').allTextContents()).toEqual(['Ask for time']);
    expect(await overflowsX(page)).toBe(false);
    expect(await a11y(page)).toEqual([]);
    // Something else done meanwhile leaves it alone.
    await page.click('[data-move="applied"][data-id="sav0000001"]');
    expect(await page.inputValue(box)).toBe('My own words');
    await clean();
  });
});
