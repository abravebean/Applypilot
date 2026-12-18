import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright';
import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { markApplied } from '../src/applications.ts';
import { fillPayload, type FillPayload } from '../src/fill-context.ts';
import { refreshFeed } from './seed-feed.ts';
import { getConfig, saveSetup } from '../src/profile.ts';
import { memoryKV } from '../src/store.ts';
import { boardFetch, nurseSetup } from './helpers.ts';

/**
 * The built form filler (dist/content/filler.js) on the runner's local mock forms, with the extension's
 * messaging stubbed by a payload the real background code built. Never a real employer page.
 */
const FORMS = resolve('../runner/tests/fixtures/forms');
const SCRIPT = resolve('dist/content/filler.js');
const JOB_URL = 'https://job-boards.greenhouse.io/denverhealth/jobs/101';

describe('form filler on mock forms', () => {
  let browser: Browser;
  let ready: Extract<FillPayload, { ok: true }>;
  let applied: FillPayload;

  beforeAll(async () => {
    const kv = memoryKV();
    await saveSetup(kv, await nurseSetup());
    await refreshFeed(kv, (await getConfig(kv))!, new PoliteHttp({ userAgent: 't', minIntervalMs: 0, fetchImpl: boardFetch() }));
    ready = (await fillPayload(kv, JOB_URL)) as typeof ready;
    await markApplied(kv, ready.job!.id);
    applied = await fillPayload(kv, JOB_URL);
    browser = await chromium.launch(process.env['CHROME_PATH'] ? { executablePath: process.env['CHROME_PATH'] } : {});
  });
  afterAll(async () => browser?.close());

  /** Opens a mock form with the filler loaded; `payload` is what the background answers. */
  async function open(form: string, payload: FillPayload): Promise<Page & { sent: unknown[] }> {
    const page = (await browser.newPage()) as Page & { sent: unknown[] };
    page.sent = [];
    await page.exposeFunction('__apSent', (m: unknown) => void page.sent.push(m));
    await page.addInitScript((p) => {
      (window as unknown as { chrome: unknown }).chrome = {
        runtime: {
          sendMessage: async (m: { type: string }) => {
            (window as unknown as { __apSent: (m: unknown) => void }).__apSent(m);
            return m.type === 'ap-fill' ? p : { ok: true };
          },
        },
      };
    }, payload);
    await page.goto(pathToFileURL(resolve(FORMS, form)).href);
    await page.addScriptTag({ path: SCRIPT });
    return page;
  }
  const fillButton = (page: Page) => page.getByRole('button', { name: 'Fill with ApplyPilot' });

  it('fills a Greenhouse form from her answers, attaches her tailored resume, and never submits', async () => {
    const page = await open('greenhouse.html', ready);
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Ready for your review').count()).toBe(1);
    expect(await page.inputValue('#first_name')).toBe('Maria');
    expect(await page.inputValue('#email')).toBe('maria.lopez@example.com');
    expect(await page.$eval('#q_auth', (s: HTMLSelectElement) => s.selectedOptions[0]!.text)).toBe('Yes');
    expect(await page.$eval('#q_spon', (s: HTMLSelectElement) => s.selectedOptions[0]!.text)).toBe('No');
    expect(await page.$eval('#gender', (s: HTMLSelectElement) => s.selectedOptions[0]!.text)).toBe('Decline To Self Identify');
    expect(await page.$eval('#resume', (i: HTMLInputElement) => i.files?.[0]?.name)).toBe('Maria_Lopez_Resume.pdf');
    expect(await page.$eval('#resume', (i: HTMLInputElement) => i.files?.[0]?.size)).toBeGreaterThan(1000);
    expect(await page.evaluate(() => document.body.dataset['submitted'])).toBeUndefined();
    await expect.poll(() => page.getByText(/never submits/).count()).toBe(1);
    await page.close();
  });

  it('picks her "how did you hear" answer on the form, and leaves it when she chose none', async () => {
    const hear = async (howDidYouHear: string | null) => {
      const kv = memoryKV();
      const base = await nurseSetup();
      await saveSetup(kv, { ...base, answers: { ...base.answers, howDidYouHear } });
      return (await fillPayload(kv, JOB_URL)) as typeof ready;
    };
    const chosen = await open('greenhouse.html', await hear('Company website'));
    await fillButton(chosen).click();
    await expect.poll(() => chosen.getByText('Ready for your review').count()).toBe(1);
    expect(await chosen.$eval('#q_hear', (s: HTMLSelectElement) => s.selectedOptions[0]!.text)).toBe('Company Website');
    await chosen.close();
    const none = await open('greenhouse.html', await hear(null));
    await fillButton(none).click();
    await expect.poll(() => none.getByText('Ready for your review').count()).toBe(1);
    expect(await none.$eval('#q_hear', (s: HTMLSelectElement) => s.value)).toBe('');
    await none.close();
  });

  it('records "I submitted it" for this job only when she presses it', async () => {
    const page = await open('greenhouse.html', ready);
    await fillButton(page).click();
    await page.getByRole('button', { name: 'I submitted it' }).click();
    await expect.poll(() => page.getByText('Recorded as applied').count()).toBe(1);
    expect(page.sent).toEqual([{ type: 'ap-fill', url: expect.stringContaining('greenhouse.html') }, { type: 'ap-applied', jobId: ready.job!.id }]);
    await page.close();
  });

  it('leaves a question it cannot answer from her setup empty, outlines it and lists it', async () => {
    const page = await open('unknown-question.html', ready);
    await fillButton(page).click();
    await expect.poll(() => page.getByText(/need(s)? you/).count()).toBe(1);
    expect(await page.inputValue('#bug')).toBe('');
    expect(await page.$eval('#bug', (t) => t.getAttribute('data-applypilot-left'))).toBe('1');
    await expect.poll(() => page.getByText(/Describe a bug you found recently:/).count()).toBe(1);
    expect(await page.inputValue('#fn')).toBe('Maria');
    await page.close();
  });

  it('picks options in type-to-search drop-downs only when one clearly is her answer', async () => {
    const page = await open('greenhouse-remix.html', ready);
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Ready for your review').count(), { timeout: 20_000 }).toBe(1);
    const value = (sel: string) => page.$eval(sel, (i) => (i.closest('.combo') as HTMLElement).dataset['value'] ?? '');
    expect(await value('#country')).toBe('United States +1');
    expect(await value('#q_auth')).toBe('Yes');
    expect(await value('#q_wa')).toBe('No'); // not "I'd prefer not to say"
    expect(await value('#candidate-location')).toBe(''); // no Denver option: hers to answer, not a guess
    expect(await page.evaluate(() => document.body.dataset['submitted'])).toBeUndefined();
    await page.close();
  });

  it('fills a Lever form: radios, consent box, full name', async () => {
    const page = await open('lever.html', ready);
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Ready for your review').count()).toBe(1);
    expect(await page.inputValue('input[name="name"]')).toBe('Maria Lopez');
    expect(await page.isChecked('input[name="cards[relocate]"][value="No"]')).toBe(true);
    expect(await page.isChecked('input[name="consent"]')).toBe(true);
    await page.close();
  });

  it('fills nothing on a job she already applied to', async () => {
    const page = await open('greenhouse.html', applied);
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Already applied').count()).toBe(1);
    expect(await page.inputValue('#first_name')).toBe('');
    await page.close();
  });

  it('stops at a sign-in step and before setup, filling nothing', async () => {
    const page = await open('greenhouse.html', ready);
    await page.evaluate(() => document.querySelector('form')!.insertAdjacentHTML('afterbegin', '<label>Password<input type="password"></label>'));
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Sign-in page').count()).toBe(1);
    expect(await page.inputValue('#first_name')).toBe('');
    await page.close();

    const fresh = await open('greenhouse.html', { ok: false, reason: 'setup' });
    await fillButton(fresh).click();
    await expect.poll(() => fresh.getByText('Set up first').count()).toBe(1);
    expect(await fresh.inputValue('#first_name')).toBe('');
    await fresh.close();
  });

  it('leaves a CAPTCHA to her and says so', async () => {
    const page = await open('captcha.html', ready);
    await fillButton(page).click();
    await expect.poll(() => page.getByText(/Solve it yourself/).count()).toBe(1);
    await page.close();
  });

  it('shows no button on a page that is not an application (a newsletter box)', async () => {
    const page = await open('newsletter-only.html', ready);
    await page.waitForTimeout(800);
    expect(await fillButton(page).count()).toBe(0);
    await page.close();
  });
});
