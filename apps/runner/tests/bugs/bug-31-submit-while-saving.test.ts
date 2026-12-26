import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { Browser, Page } from 'playwright';
import { launchBrowser } from '../../src/browser.ts';
import { submitMock } from './real-form.ts';

let browser: Browser;
beforeAll(async () => void (browser = await launchBrowser()), 60_000);
afterAll(() => browser?.close());

/** A made-up site whose server takes `ms` to save an answer. */
const site = (ms: number) => async (page: Page) => {
  await page.route('https://jobs.example.com/**', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ contentType: 'text/html', body: readFileSync('tests/fixtures/forms/saves-as-you-type.html', 'utf8') });
    await new Promise((r) => setTimeout(r, ms));
    await route.fulfill({ status: 200, body: 'ok' }).catch(() => {});
  });
  return 'https://jobs.example.com/cook';
};

it('BUG-31: waits for the form to finish saving the answers, then presses submit once', async () => {
  const { result, pressed } = await submitMock(browser, '', site(1500));
  expect(result).toMatchObject({ outcome: 'submitted' });
  expect(pressed.pressed).toBe('1');
}, 60_000);

it('BUG-31: a form that never finishes saving is not pressed, and goes back to the person', async () => {
  const { result, pressed } = await submitMock(browser, '', site(30_000));
  expect(result).toMatchObject({ outcome: 'needs_review', reason: expect.stringMatching(/^Not submitted: .*still saving/) });
  expect(pressed.pressed).toBeUndefined();
}, 60_000);
