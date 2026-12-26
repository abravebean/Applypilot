/** The application tracker on My jobs: what to do now, jobs added from other sites, and "Did you apply?" on a job page. */
import { readFile } from 'node:fs/promises';
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { a11y, base, launch, listReady, open, overflowsX } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

const tracked = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('ap.tracked.v1') ?? '{}'));
const today = (page: Page) => page.evaluate(() => JSON.parse(document.getElementById('boot')!.textContent!).day as string);
const ago = (day: string, n: number) => new Date(Date.parse(day) - n * 86_400_000).toISOString().slice(0, 10);
const store = (page: Page, v: unknown) => page.evaluate((v) => localStorage.setItem('ap.tracked.v1', JSON.stringify(v)), v);
const job = (id: string, title: string) => ({ id, title, company: 'Diner Inc', location: '' });

describe('to do now', () => {
  it('goes by the person’s own date when the site was built days ago', async () => {
    const { page, clean } = await open(browser, '/saved/', 'phone');
    const day = await today(page);
    await store(page, { due0000001: { state: 'applied', day, job: job('due0000001', 'Line Cook') } });
    await page.clock.setFixedTime(new Date(Date.parse(`${day}T18:00:00Z`) + 8 * 86_400_000));
    await page.reload();
    expect(await page.textContent('#todo-h')).toBe('To do now 1');
    expect(await page.textContent('header nav .due')).toBe('1 to do now');
    await clean();
  }, 30_000);

  it('lists due follow-ups and next steps on top, counts them in the menu, and Done clears one', async () => {
    const { page, clean } = await open(browser, '/saved/', 'phone');
    const day = await today(page);
    await store(page, {
      due0000001: { state: 'applied', day: ago(day, 9), job: job('due0000001', 'Line Cook') },
      new0000001: { state: 'applied', day: ago(day, 2), job: job('new0000001', 'Server') },
      old0000001: { state: 'applied', day: ago(day, 45), job: job('old0000001', 'Baker') },
      step000001: { state: 'interview', day: ago(day, 3), next: day, notes: 'Call <b>Dana</b>', job: job('step000001', 'Host') },
    });
    await page.reload();
    expect(await page.textContent('#todo-h')).toBe('To do now 2');
    // The date they set comes first; the month-old application is not nagged about.
    expect(await page.locator('[data-todo]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.todo))).toEqual(['step000001', 'due0000001']);
    expect(await page.textContent('[data-todo="step000001"]')).toContain('Call <b>Dana</b>');
    expect(await page.textContent('header nav .due')).toBe('2 to do now');
    expect(await page.textContent('[data-li="new0000001"] .muted.small')).toMatch(/^Applied \w+ \d+(, \d+)? · follow up \w+ \d+(, \d+)?$/);
    expect(await overflowsX(page)).toBe(false);
    expect(await a11y(page)).toEqual([]);
    await page.click('[data-todo="due0000001"] [data-follow]');
    await page.fill('[data-todo="due0000001"] .follow-box textarea', 'My own words');
    // Another step done meanwhile leaves the note being written alone.
    await page.click('[data-done="step000001"]');
    expect(await page.inputValue('[data-todo="due0000001"] .follow-box textarea')).toBe('My own words');
    expect((await tracked(page)).step000001).toMatchObject({ state: 'interview', notes: 'Call <b>Dana</b>' });
    expect((await tracked(page)).step000001.next).toBeUndefined();
    await page.click('[data-done="due0000001"]');
    expect(await page.locator('.todo').count()).toBe(0);
    expect(await page.locator('header nav .due').count()).toBe(0);
    expect((await tracked(page)).due0000001.followed).toBe(day);
    expect(await page.textContent('[data-li="due0000001"] .muted.small')).toContain('followed up');
    await page.click('[data-undo]');
    expect(await page.textContent('#todo-h')).toBe('To do now 1');
    // The count follows them to the jobs list.
    await page.goto(`${base()}/`);
    expect(await page.textContent('header nav .due')).toBe('1 to do now');
    expect(await overflowsX(page)).toBe(false);
    await clean();
  });

  it('ten days after an interview with no word, opens the note that asks for news', async () => {
    const { page, clean } = await open(browser, '/saved/', 'phone');
    const day = await today(page);
    await store(page, { talk000001: { state: 'interview', day: ago(day, 11), job: job('talk000001', 'Host') } });
    await page.reload();
    expect(await page.textContent('[data-todo="talk000001"]')).toMatch(/Interview since \w+ \d+(, \d+)?, no word yet/);
    await page.click('[data-todo="talk000001"] [data-thanks]');
    expect(await page.inputValue('.follow-box textarea')).toContain('Is there any news about the next steps?');
    expect(await page.textContent('.follow-box [aria-pressed="true"]')).toBe('Ask for news');
    expect(await overflowsX(page)).toBe(false);
    expect(await a11y(page)).toEqual([]);
    await page.click('[data-done="talk000001"]');
    expect(await page.locator('.todo').count()).toBe(0);
    await clean();
  });

  it('shows five and folds the rest', async () => {
    const { page, clean } = await open(browser, '/saved/');
    const day = await today(page);
    await store(page, Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`due000000${i}`, { state: 'applied', day: ago(day, 8 + i), job: job(`due000000${i}`, `Cook ${i}`) }])));
    await page.reload();
    expect(await page.locator('.todo > ul > li').count()).toBe(5);
    await page.click('.todo-more summary');
    await page.click('.todo-more [data-done] >> nth=0');
    expect(await page.textContent('.todo-more summary')).toBe('1 more');
    expect(await page.locator('.todo-more').getAttribute('open')).not.toBeNull();
    await clean();
  });
});

describe('a job from another site', () => {
  it('is added to the list, survives a backup, and never links to a page that doesn’t exist', async () => {
    const { page, clean } = await open(browser, '/saved/', 'phone');
    const day = await today(page);
    await page.click('.add-job summary');
    expect(await a11y(page)).toEqual([]);
    expect(await overflowsX(page)).toBe(false);
    await page.fill('.add-job [name=title]', 'Barista <i>');
    await page.fill('.add-job [name=company]', 'Bean Cafe');
    await page.fill('.add-job [name=url]', 'javascript://x');
    await page.fill('.add-job [name=day]', ago(day, 8));
    await page.click('.add-job [type=submit]');
    expect(await page.textContent('.add-job [role=status]')).toBe('That link doesn’t look right.');
    await page.fill('.add-job [name=url]', 'bean.example.com/jobs/1');
    await page.click('.add-job [type=submit]');
    expect(await page.textContent('.moved')).toBe('Added Barista <i>.');
    // Applied over a week ago, so it is already time to follow up.
    expect(await page.textContent('#todo-h')).toBe('To do now 1');
    expect(await page.locator('.tracked li > a').getAttribute('href')).toBe('https://bean.example.com/jobs/1');
    // One with no link is plain text.
    await page.click('.add-job summary');
    await page.fill('.add-job [name=title]', 'Cashier');
    await page.fill('.add-job [name=company]', 'Shop Co');
    await page.click('.add-job [type=submit]');
    expect(await page.locator('.tracked li a').count()).toBe(1);
    const [csv] = await Promise.all([page.waitForEvent('download'), page.click('[data-export]')]);
    expect(await readFile((await csv.path())!, 'utf8')).not.toContain('/job/?id=');
    const [bak] = await Promise.all([page.waitForEvent('download'), page.locator('[data-backup]').last().click()]);
    const path = (await bak.path())!;
    const before = await tracked(page);
    await page.evaluate(() => localStorage.removeItem('ap.tracked.v1'));
    await page.reload();
    await page.setInputFiles('[data-restore]', path);
    await page.waitForSelector('.tracked li');
    expect(await tracked(page)).toEqual(before);
    await clean();
  });
});

describe('job page', () => {
  const visit = async (page: Page) => {
    await page.goto(`${base()}/?q=charge+nurse`);
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.waitForSelector('#apply');
    // The company's site stays closed in tests: only the press and the coming back matter.
    await page.evaluate(() => document.getElementById('apply')!.addEventListener('click', (e) => e.preventDefault()));
    return new URL(page.url()).searchParams.get('id')!;
  };
  const back = (page: Page) => page.evaluate(() => void dispatchEvent(new Event('focus')));

  it('asks "Did you apply?" on the way back from the company’s site; Yes tracks it, Not yet doesn’t', async () => {
    const { page, clean } = await open(browser, '/', 'phone');
    const id = await visit(page);
    await back(page);
    expect(await page.locator('[data-asked]').count()).toBe(0);
    await page.click('#apply');
    await back(page);
    expect(await page.textContent('#asked')).toBe('Did you apply? Yes Not yet');
    expect(await a11y(page)).toEqual([]);
    await page.click('[data-asked=no]');
    expect(await tracked(page)).toEqual({});
    await page.click('#apply');
    await back(page);
    await page.click('[data-asked=yes]');
    expect((await tracked(page))[id].state).toBe('applied');
    expect(await page.textContent('#asked')).toBe('Added to My jobs. Follow up in a week.');
    // Already applied: nothing to ask.
    await page.reload();
    await page.waitForSelector('#apply');
    await page.evaluate(() => document.getElementById('apply')!.addEventListener('click', (e) => e.preventDefault()));
    await page.click('#apply');
    await back(page);
    expect(await page.textContent('#asked')).toBe('');
    await clean();
  });
});
