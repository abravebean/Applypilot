import { afterAll, beforeAll, expect, it } from 'vitest';
import type { Browser } from 'playwright';
import { launchBrowser } from '../../src/browser.ts';
import { submitMock } from './real-form.ts';

let browser: Browser;
beforeAll(async () => void (browser = await launchBrowser()), 60_000);
afterAll(() => browser?.close());

it('BUG-30: a form that refuses the application as possible spam is not recorded as sent, and is pressed once', async () => {
  const { result, pressed } = await submitMock(browser, 'refused-as-spam.html');
  expect(result).toMatchObject({ outcome: 'refused', reason: expect.stringMatching(/not sent.*spam.*your usual browser/i) });
  expect(pressed.pressed).toBe('1');
}, 60_000);
