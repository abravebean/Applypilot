/** Saved on the phone, applied to on the computer: the link that carries the list between them. */
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { a11y, base, launch, listReady, open, overflowsX } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

type Share = 'share' | 'cancel' | 'copy';
/** Stands in for the phone's share sheet (or for a browser without one) and keeps the link it was given. */
const fakeShare = (page: Page, how: Share) =>
  page.addInitScript((how) => {
    const keep = async (url: string) => void ((window as unknown as { __sent: string }).__sent = url);
    const share = how === 'copy' ? undefined : (d: { url: string }) => (how === 'cancel' ? Promise.reject(new DOMException('', 'AbortError')) : keep(d.url));
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: keep }, configurable: true });
  }, how);
const sent = (page: Page) => page.evaluate(() => (window as unknown as { __sent?: string }).__sent);
const tracked = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('ap.tracked.v1') ?? '{}') as Record<string, { state: string; day: string; job: { title: string } }>);

/** Saves the first `n` jobs on a phone and presses "Send to computer" on the jobs list. */
async function fromPhone(n: number, how: Share = 'share') {
  const { page, clean } = await open(browser, '', 'phone');
  await fakeShare(page, how);
  await page.goto(`${base()}/`);
  await listReady(page);
  for (let i = 0; i < n; i++) await page.locator('[data-save]').nth(i).click();
  // One line: the bar covers the list, so it stays small.
  expect((await page.locator('.step-bar.picked').boundingBox())!.height).toBeLessThan(70);
  await page.click('.step-bar [data-send-list]');
  return { page, clean };
}

describe('phone to computer', () => {
  it('carries the saved jobs over, asks first, and goes on to apply one by one', async () => {
    const phone = await fromPhone(3);
    await phone.page.locator('[data-sent]', { hasText: 'open the link on your computer' }).waitFor();
    expect(await overflowsX(phone.page)).toBe(false);
    const link = (await sent(phone.page))!;
    const saved = await tracked(phone.page);
    expect(link.startsWith(`${base()}/saved/#jobs=`)).toBe(true);

    const { page, clean, requests } = await open(browser, link.slice(base().length));
    await page.locator('[data-add-sent]', { hasText: 'Add 3 jobs' }).waitFor();
    expect(await tracked(page)).toEqual({});
    expect(await a11y(page)).toEqual([]);
    // Which jobs were sent must not show in anything asked of the host.
    for (const id of Object.keys(saved)) expect(requests.filter((u) => !u.includes('#') && u.includes(id))).toEqual([]);
    expect(requests.filter((u) => u.includes('/d/'))).toEqual([]);
    await page.click('[data-add-sent]');
    expect(await page.textContent('.moved')).toBe('Added 3 jobs.');
    expect(Object.fromEntries(Object.entries(await tracked(page)).map(([id, t]) => [id, t.job.title]))).toEqual(Object.fromEntries(Object.entries(saved).map(([id, t]) => [id, t.job.title])));
    expect(new URL(page.url()).hash).toBe('');
    expect(await page.locator('[data-send-list]').isVisible()).toBe(false);
    await page.click('[data-start-list]');
    await page.locator('.step-bar', { hasText: 'Job 1 of 3' }).waitFor();
    await clean();
    await phone.clean();
  });

  it('leaves jobs already here as they are, and says when all of them are', async () => {
    const phone = await fromPhone(2);
    const link = (await sent(phone.page))!;
    const [first] = Object.entries(await tracked(phone.page));
    const { page, clean } = await open(browser, '/saved/');
    await page.evaluate(([id, t]) => localStorage.setItem('ap.tracked.v1', JSON.stringify({ [id]: { ...t, state: 'applied', day: '2026-12-05' } })), first!);
    await page.reload();
    // Pasted into the tab that is already on My jobs.
    await page.evaluate((h) => void (location.hash = h), new URL(link).hash);
    await page.locator('[data-add-sent]', { hasText: 'Add 1 job' }).click();
    expect((await tracked(page))[first![0]]).toMatchObject({ state: 'applied', day: '2026-12-05' });
    expect(Object.keys(await tracked(page))).toHaveLength(2);
    await page.evaluate((h) => void (location.hash = h), new URL(link).hash);
    await page.locator('.moved', { hasText: 'already on this list' }).waitFor();
    await clean();
  });

  it('says a closed job is no longer listed, and "No thanks" adds nothing', async () => {
    const { page, clean } = await open(browser, '/saved/#jobs=zzzzzzzzzz');
    await page.locator('.moved', { hasText: 'no longer listed' }).waitFor();
    expect(await tracked(page)).toEqual({});
    const phone = await fromPhone(1);
    await page.goto(`${(await sent(phone.page))!}-zzzzzzzzzz`);
    await page.locator('.incoming', { hasText: '1 no longer listed' }).waitFor();
    await page.click('[data-no-sent]');
    expect(await page.locator('.incoming').isVisible()).toBe(false);
    expect(await tracked(page)).toEqual({});
    await clean();
  });

  it('can be tried again when the job list did not load', async () => {
    const phone = await fromPhone(1);
    const { page } = await open(browser, '');
    await page.route('**/data/list*.json', (r) => r.abort());
    await page.goto((await sent(phone.page))!);
    await page.locator('[data-again]').waitFor();
    await page.unroute('**/data/list*.json');
    await page.click('[data-again]');
    await page.locator('[data-add-sent]').waitFor();
  });

  it('copies the link where there is no share sheet, and says nothing when the sheet is closed', async () => {
    const copied = await fromPhone(1, 'copy');
    await copied.page.locator('[data-sent]', { hasText: 'Link copied' }).waitFor();
    expect(await sent(copied.page)).toContain('/saved/#jobs=');
    const cancelled = await fromPhone(1, 'cancel');
    expect(await cancelled.page.textContent('[data-sent]')).toBe('');
    // The same button is on My jobs.
    await copied.page.goto(`${base()}/saved/`);
    await copied.page.click('[data-send-list]');
    await copied.page.locator('.moved', { hasText: 'Link copied' }).waitFor();
    expect(await overflowsX(copied.page)).toBe(false);
    expect(await a11y(copied.page)).toEqual([]);
    await copied.clean();
  });
});
