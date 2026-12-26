/** Start a resume without one, interview practice on a job page, and the follow-up note on My jobs. All in the browser. */
import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addResume, base, launch, listReady, open } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

const ago = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

describe('start a resume', () => {
  it('builds a resume from the short form, keeps what was typed when something is missing, and lands on review', async () => {
    const { page, requests, clean } = await open(browser, '/resume/');
    const before = requests.length;
    await page.click('#start');
    await page.fill('input[name="name"]', 'Jordan Reyes');
    await page.fill('input[name="title-0"]', 'Cashier');
    await page.fill('input[name="company-0"]', 'Corner Mart');
    await page.click('button:has-text("Next: check it")');
    // A job with no lines is never dropped quietly: the form stays, with its text.
    expect(await page.locator('#start-err').textContent()).toMatch(/Cashier: add at least one thing you did/);
    expect(await page.locator('input[name="title-0"]').inputValue()).toBe('Cashier');
    await page.fill('textarea[name="did-0"]', 'Handled the register for 300 customers a day\nTrained 4 new cashiers');
    await page.fill('input[name="start-0"]', '2022-03');
    await page.check('input[name="now-0"]');
    await page.fill('input[name="skills"]', 'Cash handling, customer service');
    await page.click('button:has-text("Next: check it")');
    await page.waitForSelector('#review');
    expect(await page.locator('textarea[name="titles"]').inputValue()).toBe('Cashier');
    expect(await page.locator('input[name="c-name"]').inputValue()).toBe('Jordan Reyes');
    await page.click('text=Save and see matches');
    await page.waitForURL(/\/\?sort=match#near$/);
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('ap.resume.v1') ?? 'null'));
    expect(stored.master.experience[0].bullets.map((b: { text: string }) => b.text)).toEqual(['Handled the register for 300 customers a day', 'Trained 4 new cashiers']);
    expect(requests.slice(before).every((u) => u.startsWith(base()))).toBe(true);
    await clean();
  });
});

describe('interview prep', () => {
  it('is folded until the job is an interview, and offers the person’s own line for each skill', async () => {
    const { page, clean } = await open(browser, '/');
    await addResume(page);
    await page.goto(`${base()}/?q=charge+nurse`);
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.waitForSelector('#prep');
    expect(await page.locator('#prep').getAttribute('open')).toBeNull();
    await page.click('#prep summary');
    const text = await page.locator('#prep').textContent();
    expect(text).toContain('Tell me about yourself.');
    expect(text).toMatch(/Tell me about a time you used (BLS|ACLS|Epic)/);
    expect(await page.locator('.prep-line q').first().textContent()).toBe('Kept BLS and ACLS current and charted in Epic');
    // Real questions live on Glassdoor: one link, new tab, the practice questions labeled as practice.
    const gd = page.locator('#prep a[href*="glassdoor.com"]');
    expect(await gd.count()).toBe(1);
    expect(await gd.textContent()).toBe('Real interview questions for Hope Health on Glassdoor');
    expect(await gd.getAttribute('href')).toBe('https://www.glassdoor.com/Interview/hope-health-interview-questions-SRCH_KE0,11.htm');
    expect(await gd.getAttribute('target')).toBe('_blank');
    expect(await gd.getAttribute('rel')).toBe('noopener noreferrer');
    expect(await page.locator('#prep .prep-sub').textContent()).toBe('Practice questions');
    expect(text).toContain('not ones Hope Health said it will ask');
    // Marked as an interview on My jobs: the job page opens the practice right away.
    const id = new URL(page.url()).searchParams.get('id')!;
    await page.evaluate((id) => {
      const t = JSON.parse(localStorage.getItem('ap.tracked.v1') ?? '{}');
      t[id] = { state: 'interview', day: '2026-12-01', job: { id, title: 'Charge Nurse', company: 'Hope Health', location: '' } };
      localStorage.setItem('ap.tracked.v1', JSON.stringify(t));
    }, id);
    await page.reload();
    await page.waitForSelector('#prep');
    expect(await page.locator('#prep').getAttribute('open')).not.toBeNull();
    await clean();
  });
});

describe('follow-up note', () => {
  it('shows only on jobs applied to a week or more ago, built from the saved job', async () => {
    const { page, clean } = await open(browser, '/saved/');
    await page.evaluate(([old, recent]) => localStorage.setItem('ap.tracked.v1', JSON.stringify({
      a1b2c3d4e5: { state: 'applied', day: old, job: { id: 'a1b2c3d4e5', title: 'Line Cook', company: 'Diner Inc', location: '' } },
      f6g7h8i9j0: { state: 'applied', day: recent, job: { id: 'f6g7h8i9j0', title: 'Server', company: 'Cafe Co', location: '' } },
    })), [ago(9), ago(2)]);
    await page.reload();
    expect(await page.locator('[data-follow]').count()).toBe(1);
    await page.click('[data-follow="a1b2c3d4e5"]');
    expect(await page.locator('.follow-box a').getAttribute('href')).toMatch(/^https:\/\/www\.linkedin\.com\/search\/results\/people\/\?keywords=.+recruiter$/);
    const note = await page.locator('.follow-box textarea').inputValue();
    expect(note).toContain('the Line Cook position at Diner Inc');
    expect(note).toMatch(/\[Your name\]$/);
    await clean();
  });
});
