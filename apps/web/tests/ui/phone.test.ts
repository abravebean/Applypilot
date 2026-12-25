/** Fill on a phone: the page that makes the Fill bookmark, and the bookmark at work on mock application forms. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { a11y, addResume, base, launch, open, overflowsX } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

const FORMS = fileURLToPath(new URL('../../../runner/tests/fixtures/forms/', import.meta.url));
const form = (name: string) => readFileSync(`${FORMS}${name}`, 'utf8');
/** A mock employer's form at an address of its own, as a company's page would be. */
async function mockForm(page: Page, url: string, html: string, headers: Record<string, string> = {}) {
  await page.route(`${new URL(url).origin}/**`, (r) => (r.request().url() === url ? r.fulfill({ status: 200, contentType: 'text/html', headers, body: html }) : r.fulfill({ status: 204, body: '' })));
  await page.goto(url);
}
/** Pressing a bookmark: the browser goes to its address. */
const press = (page: Page, link: string) => page.evaluate((u) => void (location.href = u), link);
const sheet = (page: Page) => page.locator('applypilot-phone .sheet');

async function makeBookmark(page: Page): Promise<string> {
  await page.goto(`${base()}/phone/`);
  await page.check('input[name="authorized"][value="yes"]');
  await page.check('input[name="sponsorship"][value="no"]');
  await page.click('#phone-form button[type="submit"]');
  await page.waitForSelector('#phone-made:not([hidden])');
  return page.inputValue('#phone-code');
}
const fakeClipboard = (page: Page) =>
  page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t: string) => void ((window as unknown as { copied: string }).copied = t) } });
  });
const step = (page: Page) => page.locator('#phone-card h2').textContent();
const shot = async (page: Page, name: string) => {
  if (process.env.PHONE_SHOTS) await page.screenshot({ path: `${process.env.PHONE_SHOTS}/${name}.png` });
};

// The bookmark runs on employers' pages, where nothing can be added for an old browser.
describe.skipIf(process.env.UI_OLD)('fill on a phone', () => {
  it('asks only what the resume can’t say, then shows one short step at a time', async () => {
    const { page, clean } = await open(browser, '', 'phone');
    await fakeClipboard(page);
    await addResume(page);
    await page.goto(`${base()}/phone/`);
    // Name, email, phone and city come from the resume: folded into one line.
    expect(await page.locator('#phone-known summary').textContent()).toContain('Maria Lopez, Dallas, TX');
    expect(await page.locator('input[name="first"]').isVisible()).toBe(false);
    await shot(page, '0');
    // Nothing is assumed about the right to work: both questions must be answered.
    await page.click('#phone-form button[type="submit"]');
    expect(await page.textContent('#phone-status')).toContain('whether you can work in the US');
    expect(await page.locator('#phone-made').isHidden()).toBe(true);
    const link = await makeBookmark(page);
    expect(link.startsWith('javascript:')).toBe(true);
    // Bookmarks sync between devices: keep it far from sizes that could trouble that.
    expect(link.length).toBeLessThan(200_000);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ap.phone.v1')!).authorized)).toBe(true);
    // Copying moves on by itself; the page's title is the name the bookmark gets.
    await shot(page, '1');
    await page.click('#phone-copy');
    await expect.poll(() => step(page)).toBe('Bookmark this page');
    expect(await page.evaluate(() => (window as unknown as { copied?: string }).copied)).toBe(link);
    expect(await page.title()).toBe('Fill');
    for (const [head, next] of [['Bookmark this page', 'I saved it'], ['Swap its address', 'I pasted it'], ['Try it', '']] as const) {
      expect(await step(page)).toBe(head);
      expect((await page.locator('#phone-card').innerText()).split(/\s+/).length).toBeLessThan(55);
      expect(await overflowsX(page)).toBe(false);
      expect(await a11y(page)).toEqual([]);
      await shot(page, head);
      if (next) await page.click(`text=${next}`);
    }
    await clean();
  });

  it('keeps the step after a reload, goes back, and has Android’s own steps', async () => {
    const { page, clean } = await open(browser, '', 'phone');
    await fakeClipboard(page);
    await addResume(page);
    await makeBookmark(page);
    await page.click('#phone-copy');
    await page.click('text=I saved it');
    await page.reload();
    await expect.poll(() => step(page)).toBe('Swap its address');
    expect((await page.inputValue('#phone-code')).startsWith('javascript:')).toBe(true);
    await page.click('#phone-other');
    expect(await page.locator('#phone-card').textContent()).toContain('Clear the URL');
    await page.click('text=I pasted it');
    // A Fill bookmark that still has this page's address opens this page: say what to do.
    await page.goto(`${base()}/phone/`);
    await expect.poll(() => step(page)).toBe('Swap its address');
    expect(await page.locator('.phone-warn').textContent()).toContain('isn’t swapped yet');
    for (let i = 0; i < 3; i++) await page.click('#phone-card button:text-is("Back")');
    expect(await page.locator('#phone-form').isVisible()).toBe(true);
    await clean();
  });

  it('without a resume asks for the details, and shows the text when copying is blocked', async () => {
    const { page, clean } = await open(browser, '', 'phone');
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('blocked')) } }));
    await page.goto(`${base()}/phone/`);
    for (const [k, v] of Object.entries({ first: 'Sam', last: 'Reed', email: 'sam@example.com', phone: '214-555-0111', city: 'Plano', state: 'tx' })) await page.fill(`input[name="${k}"]`, v);
    await page.check('input[name="authorized"][value="yes"]');
    await page.check('input[name="sponsorship"][value="no"]');
    await page.click('#phone-form button[type="submit"]');
    await page.click('#phone-copy');
    await page.locator('#phone-code').waitFor();
    await page.click('text=I copied it');
    expect(await step(page)).toBe('Bookmark this page');
    await clean();
  });

  it('says so on a phone too old to run it', async () => {
    const { page } = await open(browser, '', 'phone');
    // Safari before iOS 16.4 can't read "(?<!…)" in a pattern, which the form rules use.
    await page.addInitScript(() => {
      const Real = RegExp;
      const Old = function (p: string | RegExp, f?: string) {
        if (/\(\?<[=!]/.test(String(p))) throw new SyntaxError('Invalid regular expression: invalid group specifier name');
        return new Real(p, f);
      };
      Old.prototype = Real.prototype;
      (window as unknown as { RegExp: unknown }).RegExp = Old;
    });
    await page.goto(`${base()}/phone/`);
    await expect.poll(() => page.locator('.phone-old').evaluate((e) => getComputedStyle(e).visibility), { timeout: 10_000 }).toBe('visible');
    expect(await page.locator('.phone-old').textContent()).toContain('too old');
    expect(await page.locator('main').textContent()).toContain('iOS 16.4');
    expect(await page.locator('#phone-form').count()).toBe(0);
    await shot(page, 'old');
  });

  it('fills the practice form and says it works', async () => {
    const { page, clean } = await open(browser, '', 'phone');
    await addResume(page);
    const link = await makeBookmark(page);
    await page.goto(`${base()}/phone/try/`);
    expect(await a11y(page)).toEqual([]);
    await press(page, link);
    await sheet(page).locator('text=It works!').waitFor();
    expect(await page.inputValue('input[name="first_name"]')).toBe('Maria');
    expect(await page.inputValue('select[name="auth"]')).toBe('Yes');
    await shot(page, 'practice');
    await clean();
  });

  it('the bookmark fills a form from those details, leaves the rest, submits nothing and asks no one', async () => {
    const { page, errors } = await open(browser, '', 'phone');
    await addResume(page);
    const link = await makeBookmark(page);
    const asked: string[] = [];
    page.on('request', (r) => asked.push(r.url()));
    await mockForm(page, 'https://jobs.example.test/acme/apply', form('unknown-question.html'));
    asked.length = 0;
    await press(page, link);
    await sheet(page).locator('text=Check it over').waitFor();
    expect(await page.inputValue('#fn')).toBe('Maria');
    expect(await page.inputValue('#ln')).toBe('Lopez');
    expect(await page.inputValue('#em')).toBe('maria@example.com');
    // Only the person can answer these: never guessed.
    expect(await page.inputValue('#bug')).toBe('');
    expect(await sheet(page).textContent()).toContain('Describe a bug you found recently');
    expect(await sheet(page).textContent()).toContain('never submits');
    expect(await page.evaluate(() => document.body.dataset['submitted'])).toBeUndefined();
    expect(asked).toEqual([]);
    expect(await overflowsX(page)).toBe(false);
    // A question in the list takes the person to its box, with the list out of the way.
    await sheet(page).locator('button.jump').first().click();
    expect(await page.locator('applypilot-phone .pill').textContent()).toMatch(/left for you/);
    // What they typed stays when the bookmark is pressed again.
    await page.fill('#fn', 'Mari');
    await press(page, link);
    await sheet(page).locator('text=Check it over').waitFor();
    expect(await page.inputValue('#fn')).toBe('Mari');
    expect(errors).toEqual([]);
  });

  // A bookmark pressed from the browser's own list is the person's act; here it is pressed from inside the page, which a
  // page's rules for scripts also cover. So the mock page forbids inline styles (the sheet must still look right) but not that.
  it('keeps its look on a page that forbids inline styles, and picks from lists', async () => {
    const { page } = await open(browser, '', 'phone');
    await addResume(page);
    const link = await makeBookmark(page);
    await mockForm(page, 'https://job-boards.example.test/acme/jobs/1', form('greenhouse.html').replace(/<script[^>]*src=[^>]*><\/script>/g, ''), { 'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-inline'" });
    await press(page, link);
    await sheet(page).locator('text=Check it over').waitFor();
    expect(await page.inputValue('#first_name')).toBe('Maria');
    expect(await sheet(page).evaluate((e) => getComputedStyle(e).position)).toBe('fixed');
    if (process.env.PHONE_SHOTS) await page.screenshot({ path: `${process.env.PHONE_SHOTS}/sheet.png` });
    expect(await page.locator('#q_auth option:checked').textContent()).toBe('Yes');
    expect(await page.locator('#q_spon option:checked').textContent()).toBe('No');
    // No file is attached: the resume is theirs to add.
    expect(await page.evaluate(() => document.querySelector<HTMLInputElement>('#resume')!.files!.length)).toBe(0);
  });

  it('stops at a sign-in page, finds no form on a plain page, and never touches LinkedIn', async () => {
    const { page } = await open(browser, '', 'phone', { manualDialogs: true });
    await addResume(page);
    const link = await makeBookmark(page);
    await mockForm(page, 'https://careers.example.test/login', '<!doctype html><title>Sign in</title><form><label>Email <input type="email" required></label><label>Password <input type="password" required></label></form>');
    await press(page, link);
    await sheet(page).locator('text=Sign-in page').waitFor();
    expect(await page.inputValue('input[type="email"]')).toBe('');
    await mockForm(page, 'https://www.example.test/about', '<!doctype html><title>About</title><h1>About us</h1><form role="search"><input type="search" aria-label="Search"></form>');
    await press(page, link);
    await sheet(page).locator('text=No application form here').waitFor();
    await mockForm(page, 'https://www.linkedin.com/jobs/view/1', form('unknown-question.html'));
    const said = new Promise<string>((done) => page.once('dialog', (d) => (done(d.message()), void d.accept())));
    await press(page, link);
    expect(await said).toContain('LinkedIn');
    expect(await page.inputValue('#fn')).toBe('');
    expect(await page.locator('applypilot-phone').count()).toBe(0);
  });
});
