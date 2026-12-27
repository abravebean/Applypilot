/** First-time visitors, also with only a keyboard or a screen reader: fewer steps, less text, focus that goes somewhere useful. */
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { a11y, base, launch, listReady, open, overflowsX, RESUME_TEXT } from './browser.ts';

let browser: Browser;
beforeAll(async () => void (browser = await launch()));
afterAll(() => browser.close());

const focused = (page: Page) => page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName);

/** The review screen after pasting a resume, by keyboard. */
async function review(page: Page, text = RESUME_TEXT) {
  await page.click('summary:has-text("Paste")');
  await page.fill('#paste', text);
  await page.focus('#use-text');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#review');
}

describe('someone new', () => {
  it('questions: the job box has the focus, so typing and Enter answer them', async () => {
    const { page, clean } = await open(browser, '/', 'desktop', { openFilters: false });
    await listReady(page);
    await page.focus('#quick-start');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#guide[open]');
    expect(await focused(page)).toBe('g-job');
    await page.keyboard.type('nurse');
    await page.keyboard.press('Enter');
    await expect.poll(() => page.locator('.g-step').textContent()).toBe('2 of 3');
    expect(await focused(page)).toBe('g-place');
    await clean();
  });

  it('after a search, one key press skips the filters to the results', async () => {
    const { page, clean } = await open(browser, '/', 'desktop', { openFilters: false });
    await listReady(page);
    await page.fill('#q', 'nurse');
    await page.keyboard.press('Enter');
    await expect.poll(() => page.title()).toBe('nurse · Jobs · ApplyPilot');
    const skip = page.locator('#to-jobs');
    await skip.focus();
    expect((await skip.boundingBox())!.height).toBeGreaterThan(20);
    const url = page.url();
    await page.keyboard.press('Enter');
    expect(await focused(page)).toBe('count');
    expect(page.url()).toBe(url);
    expect(await page.locator('#count').textContent()).toMatch(/^\d+ jobs/);
    await clean();
  });

  it('after five results of a search, a resume is offered, and saving one comes back to that search', async () => {
    const { page, clean } = await open(browser, '/', 'desktop', { openFilters: false });
    await listReady(page);
    const offer = page.locator('.row-offer');
    expect(await offer.count()).toBe(0); // nothing searched yet
    await page.fill('#q', 'engineer');
    await page.keyboard.press('Enter');
    await offer.waitFor();
    expect(await page.locator('#rows > li').evaluateAll((all) => all.filter((li) => !li.matches('.row-more')).findIndex((li) => li.matches('.row-offer')))).toBe(5);
    expect(await a11y(page)).toEqual([]);
    await offer.locator('a').click();
    await page.waitForURL(/\/resume\//);
    await review(page);
    await page.click('text=Save and see matches');
    await page.waitForURL(/q=engineer/);
    await listReady(page);
    expect(await page.inputValue('#q')).toBe('engineer');
    expect(await page.inputValue('#sort')).toBe('match');
    expect(await offer.count()).toBe(0);
    await clean();
  });

  it('“No thanks” ends the offer for good', async () => {
    const { page, clean } = await open(browser, '/?q=engineer', 'phone', { openFilters: false });
    await listReady(page);
    expect(await overflowsX(page)).toBe(false);
    await page.click('.row-offer button');
    expect(await page.locator('.row-offer').count()).toBe(0);
    await page.reload();
    await listReady(page);
    expect(await page.locator('.row-offer').count()).toBe(0);
    await clean();
  });

  it('resume: the new screen is announced, details are folded, and Save is one short form away', async () => {
    const { page, clean } = await open(browser, '/resume/', 'desktop', { openFilters: false });
    await review(page);
    expect(await focused(page)).toBe('H1');
    expect(await page.locator('#resume-details').getAttribute('open')).toBeNull();
    // The form comes before the resume to download; once saved, that comes first.
    const formFirst = () => page.evaluate(() => Boolean(document.querySelector('#review')!.compareDocumentPosition(document.querySelector('.kit')!) & Node.DOCUMENT_POSITION_FOLLOWING));
    expect(await formFirst()).toBe(true);
    // Taking a skill off keeps the keyboard in the list.
    await page.locator('#skills [data-s]').first().focus();
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => document.activeElement?.hasAttribute('data-s'))).toBe(true);
    expect(await a11y(page)).toEqual([]);
    await page.click('text=Save and see matches');
    await listReady(page);
    await page.goto(`${base()}/resume/`);
    // What was folded was saved too.
    expect(await page.locator('input[name="c-name"]').inputValue()).toBe('Maria Lopez');
    expect(await formFirst()).toBe(false);
    await clean();
  });

  it('resume: the details open by themselves when one is missing', async () => {
    const { page, clean } = await open(browser, '/resume/', 'desktop', { openFilters: false });
    await review(page, RESUME_TEXT.replace(' | maria@example.com', ''));
    expect(await page.locator('#resume-details').getAttribute('open')).not.toBeNull();
    await clean();
  });

  it('the form fills the page, and a job page has its facts beside the posting', async () => {
    const { page, clean } = await open(browser, '/resume/', 'desktop', { openFilters: false });
    await review(page);
    const box = async (s: string) => (await page.locator(s).first().boundingBox())!;
    expect((await box('#review')).width).toBeCloseTo((await box('#resume-root')).width, 0);
    await page.goto(`${base()}/?q=warehouse`);
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.waitForSelector('.job-grid');
    const [body, side] = [await box('.job-body'), await box('.job-side')];
    expect(side.x).toBeGreaterThanOrEqual(body.x + body.width);
    expect(side.y).toBeCloseTo(body.y, 0);
    await clean();
  });

  it('job page: two buttons lead, the facts are plain words, and no row says only "Not stated"', async () => {
    const { page, clean } = await open(browser, '/?q=warehouse');
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.waitForSelector('.job-summary');
    expect(await page.locator('.job-actions .btn').count()).toBe(2);
    expect(await page.locator('.facts dd').allTextContents()).not.toContain('Not stated');
    expect(await page.locator('.job-summary').ariaSnapshot()).not.toMatch(/💰|📍|🎓|🗓|⚡/u);
    await clean();
  });
});
