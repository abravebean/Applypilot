/** The apply kit, saved answers, the quick apply filter and going through saved jobs one by one. */
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addResume, base, launch, listReady, open, overflowsX, a11y } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

const answers = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('ap.answers.v1') ?? '[]') as Array<{ q: string; a: string }>);
const states = (page: Page) => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('ap.tracked.v1') ?? '{}') as Record<string, { state: string }>).map((t) => t.state).sort());
/** What the page tried to copy: real clipboards differ between browsers. */
const fakeClipboard = (page: Page) =>
  page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t: string) => void ((window as unknown as { copied: string }).copied = t) } });
  });
const copied = (page: Page) => page.evaluate(() => (window as unknown as { copied?: string }).copied);

describe('my answers', () => {
  it('saves as typed, keeps it after a reload, copies, adds and removes', async () => {
    const { page, clean } = await open(browser, '');
    await fakeClipboard(page);
    await page.goto(`${base()}/answers/`);
    const start = page.locator('.answer[data-q="When can you start?"]');
    expect(await start.locator('[data-copy]').isDisabled()).toBe(true);
    await start.locator('textarea').fill('Two weeks after an offer');
    await page.fill('#new-q', 'Do you have a <b>car</b>?');
    await page.fill('#new-a', 'Yes');
    await page.click('#answer-add button');
    await page.reload();
    expect(await start.locator('textarea').inputValue()).toBe('Two weeks after an offer');
    await start.locator('[data-copy]').click();
    await expect.poll(() => copied(page)).toBe('Two weeks after an offer');
    expect(await answers(page)).toHaveLength(2);
    await page.click('[data-remove]');
    expect(await answers(page)).toEqual([{ q: 'When can you start?', a: 'Two weeks after an offer' }]);
    await clean();
  });
});

describe('apply kit', () => {
  it('without a resume shows the saved answers to copy and a way to add a resume', async () => {
    const { page, clean } = await open(browser, '');
    await fakeClipboard(page);
    await page.goto(`${base()}/answers/`);
    await page.locator('.answer[data-q="Pay you want"] textarea').fill('$25 an hour');
    await page.goto(base());
    await listReady(page);
    await page.locator('.row-link').first().click();
    expect(await page.locator('#kit').isVisible()).toBe(false);
    await page.click('#kit-open');
    await page.click('[data-copy-answer]');
    await expect.poll(() => copied(page)).toBe('$25 an hour');
    expect(await page.locator('#kit a[href="/resume/"]').count()).toBe(1);
    expect(await page.locator('.kit-go a').getAttribute('href')).toMatch(/^https:/);
    await clean();
  });
});

describe('apply kit with a resume', () => {
  it('puts the resume, letter and answers in one place, fits a phone, and "Delete my data" clears the answers', async () => {
    const { page, clean } = await open(browser, '', 'phone');
    await fakeClipboard(page);
    await addResume(page);
    await page.goto(`${base()}/answers/`);
    await page.locator('.answer[data-q="Pay you want"] textarea').fill('$40 an hour');
    expect(await a11y(page)).toEqual([]);
    expect(await overflowsX(page)).toBe(false);
    await page.goto(`${base()}/?q=icu`);
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.click('#tailor');
    await page.locator('#resume-pdf').waitFor();
    await page.click('#letter-copy');
    await expect.poll(() => copied(page)).toContain('Sincerely,\nMaria Lopez');
    const why = page.locator('#why-text');
    expect(await why.inputValue()).toMatch(/^I’d like to work at .+ role .+ At .+, I /);
    await why.fill('Your clinic is near my home.');
    await page.click('#why-copy');
    await expect.poll(() => copied(page)).toBe('Your clinic is near my home.');
    await page.locator('[data-copy-answer]', { hasText: 'Phone' }).click();
    await expect.poll(() => copied(page)).toBe('214-555-0100');
    expect(await page.locator('[data-copy-answer]').allTextContents()).toContain('Pay you want $40 an hour');
    expect(await a11y(page)).toEqual([]);
    expect(await overflowsX(page)).toBe(false);
    await page.goto(`${base()}/resume/`);
    await page.click('#delete');
    await expect.poll(() => page.evaluate(() => localStorage.getItem('ap.answers.v1'))).toBeNull();
    await clean();
  });
});

describe('quick apply filter', () => {
  it('narrows the list, shows in the link and comes off again', async () => {
    const { page, clean } = await open(browser);
    await listReady(page);
    await page.click('[data-quick=quick]');
    expect(page.url()).toContain('quick=1');
    expect(await page.locator('input[name=quick]').isChecked()).toBe(true);
    await page.locator('#chips .chip', { hasText: 'Quick apply' }).click();
    expect(page.url()).not.toContain('quick=1');
    await clean();
  });
});

describe('time to apply', () => {
  for (const size of ['desktop', 'phone'] as const)
    it(`says how long a form takes and puts the quickest first (${size})`, async () => {
      const { page, clean } = await open(browser, '/', size);
      await listReady(page);
      await page.selectOption('#sort', 'fast');
      const first = page.locator('#rows .row').first();
      await expect.poll(() => first.locator('.time').textContent()).toBe('About 2 min to apply');
      expect(page.url()).toContain('sort=fast');
      expect(await overflowsX(page)).toBe(false);
      await page.reload();
      await listReady(page);
      expect(await page.locator('#sort').inputValue()).toBe('fast');
      await first.locator('.row-link').click();
      await page.locator('.job-summary').waitFor();
      expect(await page.locator('.job-summary').textContent()).toContain('⚡ About 2 min, no account');
      expect(await overflowsX(page)).toBe(false);
      await clean();
    });
  it('says nothing about time where the form’s length is not known', async () => {
    const { page, clean } = await open(browser, '/?q=accountant');
    await listReady(page);
    expect(await page.locator('#rows .row').first().textContent()).not.toContain('to apply');
    await page.locator('#rows .row-link').first().click();
    expect(await page.locator('.job-summary').textContent()).toContain('⚡ Quick apply');
    await clean();
  });
});

describe('apply one by one', () => {
  for (const size of ['desktop', 'phone'] as const)
    it(`goes from the list through each saved job (${size})`, async () => {
      const { page, clean } = await open(browser, '/', size);
      await listReady(page);
      expect(await page.locator('[data-start-list]').count()).toBe(0);
      for (const i of [0, 1, 2]) await page.locator('[data-save]').nth(i).click();
      expect(await page.locator('.step-bar strong').textContent()).toBe('★ 3 saved');
      await page.click('[data-start-list]');
      await page.locator('.step-bar', { hasText: 'Job 1 of 3' }).waitFor();
      expect(await page.locator('#kit').isVisible()).toBe(true);
      expect(await overflowsX(page)).toBe(false);
      await page.click('[data-step=applied]');
      await page.locator('.step-bar', { hasText: 'Job 2 of 3' }).waitFor();
      await page.click('[data-step=skip]');
      await page.locator('.step-bar', { hasText: 'Job 3 of 3' }).waitFor();
      await page.click('[data-step=applied]');
      expect(await page.locator('.step-bar strong').textContent()).toBe('Done. You applied to 2 jobs.');
      expect(await states(page)).toEqual(['applied', 'applied', 'saved']);
      // Finished: the same job opened again is an ordinary page.
      await page.reload();
      await page.locator('#track').waitFor();
      expect(await page.locator('.step-bar').isVisible()).toBe(false);
      await clean();
    });

  it('starts from My jobs, passes a closed job, and stops', async () => {
    const { page, clean } = await open(browser, '/');
    await listReady(page);
    await page.locator('[data-save]').first().click();
    await page.evaluate(() => {
      const all = JSON.parse(localStorage.getItem('ap.tracked.v1')!) as Record<string, unknown>;
      all['zzzzzzzzzz'] = { state: 'saved', day: '2099-01-01', job: { id: 'zzzzzzzzzz', title: 'Closed job', company: 'Gone Co', location: '' } };
      localStorage.setItem('ap.tracked.v1', JSON.stringify(all));
      sessionStorage.setItem('ap.apply-list.v1', JSON.stringify({ ids: ['zzzzzzzzzz', Object.keys(all)[0]], applied: [] }));
    });
    await page.goto(`${base()}/job/?id=zzzzzzzzzz`);
    await page.locator('.step-bar', { hasText: 'Job 1 of 2' }).waitFor();
    expect(await page.locator('[data-step=applied]').count()).toBe(0);
    await page.click('[data-step=skip]');
    await page.locator('.step-bar', { hasText: 'Job 2 of 2' }).waitFor();
    await page.click('[data-step=stop]');
    expect(await page.locator('.step-bar').textContent()).toContain('Your saved jobs are still on My jobs');
    await clean();
  });
});
