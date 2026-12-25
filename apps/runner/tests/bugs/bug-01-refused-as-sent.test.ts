import { afterAll, beforeAll, expect, it } from 'vitest';
import type { Browser } from 'playwright';
import { launchBrowser } from '../../src/browser.ts';
import { submitMock } from './real-form.ts';

let browser: Browser;
beforeAll(async () => void (browser = await launchBrowser()), 60_000);
afterAll(() => browser?.close());

it('BUG-1: a refusal on a page that already said thank you is not recorded as sent', async () => {
  const { result } = await submitMock(browser, 'refused-with-thanks.html');
  expect(result).toMatchObject({ outcome: 'needs_review', reason: expect.stringMatching(/rejected.*required/i) });
}, 60_000);
