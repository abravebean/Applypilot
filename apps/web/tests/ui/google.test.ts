/**
 * Optional "Continue with Google" on Add my resume. Google is faked here (the test never reaches Google): the
 * page must load Google's script only after the press, read the name and email from the token in the browser,
 * and fill only what the resume leaves blank. Without a client ID there is no Google anywhere.
 */
import type { Server } from 'node:http';
import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { base, launch, open } from './browser.ts';
import { buildFixtureSite, serve } from './fixture.ts';

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const TOKEN = `${b64({ alg: 'RS256' })}.${b64({ iss: 'https://accounts.google.com', name: 'Ana Díaz', email: 'ana@example.com', email_verified: true })}.sig`;
const FAKE_GSI = `window.google={accounts:{id:{initialize(o){window.__cb=o.callback},renderButton(el){const b=document.createElement('button');b.id='fake-g';b.textContent='Google';b.onclick=()=>window.__cb({credential:${JSON.stringify(TOKEN)}});el.append(b)}}}};`;
const RESUME = `Ana Diaz
Denver, CO
Experience
Registered Nurse, Denver Health, Jan 2019 - Present
- Cared for 6 telemetry patients per shift using Epic charting
Skills
Epic, BLS, ACLS, telemetry`;

let browser: Browser;
let server: Server;
let site = '';
beforeAll(async () => {
  browser = await launch();
  ({ server, url: site } = await serve(await buildFixtureSite(undefined, { GOOGLE_CLIENT_ID: '123456789012-abcdef123456.apps.googleusercontent.com' })));
}, 120_000);
afterAll(async () => {
  await browser?.close();
  server?.close();
});

describe('Continue with Google', () => {
  it('without a client ID: no button, and no Google in the page policy or privacy text', async () => {
    const { page, clean } = await open(browser, '/resume/');
    expect(await page.locator('#g-start').count()).toBe(0);
    expect(await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')).not.toContain('google');
    await page.goto(`${base()}/privacy/`);
    expect(await page.locator('#google').count()).toBe(0);
    await clean();
  });

  it('loads Google only after the press, then fills the email the resume left blank', async () => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const google: string[] = [];
    await ctx.route('https://accounts.google.com/**', (r) => {
      google.push(r.request().url());
      return r.fulfill({ contentType: 'text/javascript', body: FAKE_GSI });
    });
    await page.goto(`${site}/resume/`);
    // Only Add my resume may load Google's sign-in, and only its sign-in paths.
    expect(await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')).toContain('script-src \'self\' https://accounts.google.com/gsi/client');
    await page.waitForSelector('#g-start');
    // The resume first: Google's button is an extra.
    expect(await page.evaluate(() => Boolean(document.querySelector('#pdf')!.compareDocumentPosition(document.querySelector('#g-start')!) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
    expect(google).toEqual([]);
    await page.click('#g-start');
    await page.click('#fake-g');
    expect(google).toEqual(['https://accounts.google.com/gsi/client']);
    expect(await page.locator('.g-setup').textContent()).toContain('Using Ana Díaz (ana@example.com) from Google');
    expect(await page.evaluate(() => localStorage.getItem('ap.google.v1'))).toBe(JSON.stringify({ name: 'Ana Díaz', email: 'ana@example.com' }));
    await page.locator('details summary').first().click();
    await page.fill('#paste', RESUME);
    await page.click('#use-text');
    // The resume has a name but no email: its name stays, Google's email fills the blank.
    expect(await page.inputValue('input[name="c-name"]')).toBe('Ana Diaz');
    expect(await page.inputValue('input[name="c-email"]')).toBe('ana@example.com');
    await page.goto(`${site}/`);
    expect(await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')).not.toContain('google');
    await page.goto(`${site}/privacy/`);
    expect(await page.locator('#google').textContent()).toContain('Continue with Google');
    await ctx.close();
  });
});
