import { chromium, type Browser } from 'playwright';

/**
 * Uses the installed Google Chrome when available (no browser download needed),
 * otherwise Playwright's bundled Chromium (`npx playwright install chromium`).
 */
export async function launchBrowser(opts: { headless?: boolean } = {}): Promise<Browser> {
  const headless = opts.headless ?? true;
  try {
    return await chromium.launch({ channel: 'chrome', headless });
  } catch {
    return chromium.launch({ headless });
  }
}
