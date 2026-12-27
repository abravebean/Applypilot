/** About, common questions, What's new, the Chrome extension, and the quick question after applying. */
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { a11y, base, launch, listReady, open, overflowsX } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

describe('helpful pages', () => {
  it('are one press away in the footer', async () => {
    const { page, clean } = await open(browser, '/about/', 'phone');
    for (const [name, h1] of [['Common questions', 'Common questions'], ['Chrome extension', 'ApplyPilot for Chrome'], ['What’s new', 'What’s new'], ['About', 'About ApplyPilot']] as const) {
      await page.locator('footer nav[aria-label=Help] a', { hasText: name }).click();
      await expect.poll(() => page.locator('h1').textContent()).toBe(h1);
    }
    await clean();
  });

  it('a question opens its answer, by a press or by its own address', async () => {
    const { page, clean } = await open(browser, '/questions/', 'phone');
    const free = page.locator('details', { has: page.locator('#free') });
    expect(await free.locator('p').isVisible()).toBe(false);
    await free.locator('summary').click();
    expect(await free.locator('p').isVisible()).toBe(true);
    await page.goto('about:blank');
    await page.goto(`${base()}/questions/#score`);
    await expect.poll(() => page.locator('#score').isVisible()).toBe(true);
    await clean();
  });

  it('the extension page never offers a download that is not there', async () => {
    const { page, clean } = await open(browser, '/extension/');
    expect(await page.locator('#not-yet').isVisible()).toBe(true);
    expect(await page.getByText('Add to Chrome').count()).toBe(0);
    await page.locator('.shot img').scrollIntoViewIfNeeded();
    await expect.poll(() => page.locator('.shot img').evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth)).toBe(1280);
    await clean();
  });
});

describe('quick question after applying', () => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  const toJob = async (page: Page) => {
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.waitForSelector('.job-actions');
  };
  for (const size of ['desktop', 'phone'] as const)
    it(`asks once a job is marked applied, sends only on Send, and not again (${size})`, async () => {
      const { page, requests } = await open(browser, '/?q=accountant', size);
      let sent: Record<string, string> | null = null;
      let works = false;
      await page.route('https://formsubmit.co/**', async (r) => {
        if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
        sent = r.request().postDataJSON() as Record<string, string>;
        return r.fulfill({ headers: cors, contentType: 'application/json', body: JSON.stringify({ success: String(works) }) });
      });
      await toJob(page);
      const box = page.locator('.quick-fb');
      expect(await box.count()).toBe(0);
      await page.click('[data-track=saved]');
      expect(await box.count()).toBe(0); // saving is not applying
      await page.click('[data-track=applied]');
      expect(await box.isVisible()).toBe(true);
      expect(await box.locator('[type=submit]').isVisible()).toBe(false);
      await box.locator('.r-tap', { hasText: 'Not yet' }).click();
      expect(await box.locator('.q-quote').isVisible()).toBe(false); // only kind words are asked for
      await box.locator('.r-tap', { hasText: 'Yes' }).click();
      expect(await box.locator('[name=quote]').isChecked()).toBe(false);
      expect(await a11y(page)).toEqual([]);
      expect(await overflowsX(page)).toBe(false);
      await page.fill('#q-words', 'Fast to search');
      expect(requests.some((u) => u.includes('formsubmit'))).toBe(false);
      await box.locator('[type=submit]').click();
      await expect.poll(() => box.locator('.q-said').textContent()).toContain('didn’t send');
      expect(await page.inputValue('#q-words')).toBe('Fast to search');
      works = true;
      await box.locator('[type=submit]').click();
      await expect.poll(() => page.locator('#quick-fb').textContent()).toBe('✓ Sent. Thank you!');
      expect(sent).toMatchObject({ helping: 'Yes', message: 'Fast to search', 'may be shown on the site': 'No' });
      expect(JSON.stringify(sent)).not.toMatch(/accountant|job\/\?id/i); // nothing about the job
      // Not asked again on the next job.
      await page.goto(`${base()}/?q=warehouse`);
      await toJob(page);
      await page.click('[data-track=applied]');
      expect(await box.count()).toBe(0);
    });

  it('asks once at the end of a job page after three jobs were opened, and makes way for the one after applying', async () => {
    const { page, clean } = await open(browser, '/?q=accountant');
    const box = page.locator('.quick-fb');
    const end = () => page.locator('#end-fb').scrollIntoViewIfNeeded().then(() => page.evaluate(() => scrollTo(0, document.body.scrollHeight)));
    const asked = () => page.evaluate(() => localStorage.getItem('ap.asked-feedback.v1'));
    await toJob(page);
    await end();
    await page.waitForTimeout(300);
    expect([await box.count(), await asked()]).toEqual([0, null]); // the first job
    await page.evaluate(() => localStorage.setItem('ap.seen.v1', '["a","b"]'));
    await page.reload();
    await page.waitForSelector('.job-actions');
    await end();
    await expect.poll(() => page.locator('#end-fb .quick-fb').count()).toBe(1);
    expect(await asked()).toBe('1');
    expect(await a11y(page)).toEqual([]);
    await page.click('[data-track=applied]');
    expect([await box.count(), await page.locator('#quick-fb .quick-fb').count()]).toEqual([1, 1]);
    await page.reload();
    await page.waitForSelector('.job-actions');
    await end();
    await page.waitForTimeout(300);
    expect(await box.count()).toBe(0);
    await clean();
  });

  it('"No thanks" ends it, and three unanswered times is the most', async () => {
    const { page, clean } = await open(browser, '/?q=accountant');
    await toJob(page);
    for (let i = 1; i <= 4; i++) {
      await page.click('[data-track=applied]');
      expect(await page.locator('.quick-fb').count()).toBe(i <= 3 ? 1 : 0);
      await page.click('[data-track=applied]'); // off again
      await page.reload();
      await page.waitForSelector('.job-actions');
    }
    await page.evaluate(() => localStorage.removeItem('ap.asked-feedback.v1'));
    await page.click('[data-track=applied]');
    await page.click('[data-no]');
    expect(await page.locator('.quick-fb').count()).toBe(0);
    expect(await page.evaluate(() => localStorage.getItem('ap.asked-feedback.v1'))).toBe('3');
    await clean();
  });
});
