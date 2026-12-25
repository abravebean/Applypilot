import type { Browser } from 'playwright';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { addResume, base, launch, listReady, open } from '../browser.ts';

let browser: Browser;
beforeAll(async () => void (browser = await launch()));
afterAll(() => browser?.close());

it('BUG-15: an open job page follows a resume changed in another tab', async () => {
  const { page, clean } = await open(browser, '');
  await addResume(page);
  await page.goto(`${base()}/?q=software`);
  await listReady(page);
  await page.locator('.row-link').first().click();
  await page.waitForSelector('.job-summary');
  const says = () => page.evaluate(() => document.querySelector('main')!.innerText);
  const before = await says();
  const other = await page.context().newPage();
  await other.goto(`${base()}/about/`);
  await other.evaluate(() => {
    const p = JSON.parse(localStorage.getItem('ap.profile.v1')!);
    localStorage.setItem('ap.profile.v1', JSON.stringify({ ...p, years: 9, skills: [...p.skills, 'typescript', 'react', 'sql', 'postgresql'] }));
  });
  await expect.poll(says).not.toBe(before);
  const now = await says();
  await page.reload();
  await page.waitForSelector('.job-summary');
  expect(now.match(/\d+% match/)?.[0]).toBe((await says()).match(/\d+% match/)?.[0]);
  await clean();
});
