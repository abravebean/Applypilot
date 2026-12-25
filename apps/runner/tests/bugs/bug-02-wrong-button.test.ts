import { afterAll, beforeAll, expect, it } from 'vitest';
import type { Browser } from 'playwright';
import { launchBrowser } from '../../src/browser.ts';
import { submitMock } from './real-form.ts';

let browser: Browser;
beforeAll(async () => void (browser = await launchBrowser()), 60_000);
afterAll(() => browser?.close());

it('BUG-2: the application is sent, not the newsletter in the footer', async () => {
  const { result, pressed } = await submitMock(browser, 'subscribe-footer.html');
  expect(pressed).toEqual({ submitted: 'true' });
  expect(result.outcome).toBe('submitted');
}, 60_000);

it('BUG-2: with no button of its own, the application waits for the person', async () => {
  const { result, pressed } = await submitMock(browser, 'subscribe-only.html');
  expect(pressed).toEqual({});
  expect(result).toMatchObject({ outcome: 'needs_review', reason: expect.stringMatching(/no submit button/i) });
}, 60_000);
