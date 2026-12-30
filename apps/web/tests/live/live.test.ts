/**
 * Read-only check of the deployed site, as a visitor sees it, run by CI right after each deploy.
 * Uses a made-up resume, keeps everything in the test browser, and never leaves the site (no employer links are followed).
 */
import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { a11y, addResume, base, launch, listReady, open } from '../ui/browser.ts';
import { fromPack, packOf } from '../../src/shared.ts';
import { JobSource } from '../../src/mcp/jobs.ts';
import { readJob, search } from '../../src/mcp/server.ts';

if (!process.env.LIVE_URL) throw new Error('Set LIVE_URL to the site to check, e.g. https://applypilot.kevinvtran.dev');

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

describe('live site', () => {
  it('lists the night\'s jobs and its numbers agree with stats.json', async () => {
    const { page, clean } = await open(browser, '/');
    const n = await listReady(page);
    const stats = (await (await page.request.get(`${base()}/data/stats.json`)).json()) as { jobs: number; usJobs: number; day: string };
    expect(stats.usJobs).toBeGreaterThan(Number(process.env.LIVE_MIN_JOBS ?? 1000));
    expect(n).toBe(stats.usJobs);
    expect(await page.locator('.row-link').count()).toBe(50);
    await clean();
  });

  it('search, a filter and sorting work on the real index', async () => {
    const { page, clean } = await open(browser, '/');
    const total = await listReady(page);
    await page.fill('#q', 'nurse');
    await expect.poll(() => listReady(page), { timeout: 10_000 }).toBeLessThan(total);
    await page.locator('input[name="workplace"][value="remote"]').check();
    await listReady(page);
    await page.selectOption('#sort', 'pay');
    await listReady(page);
    expect(new URL(page.url()).searchParams.get('sort')).toBe('pay');
    await clean();
  });

  it('the add-on for Claude can be downloaded, finds jobs in the real list and reads one', async () => {
    const file = Buffer.from(await (await fetch(`${base()}/applypilot.mcpb`)).arrayBuffer());
    expect(file.subarray(0, 4).toString('latin1')).toBe('PK\x03\x04');
    const source = new JobSource(`${base()}/`);
    const found = (await search({ query: 'registered nurse', location: 'Dallas, TX', limit: 5 }, source)).content[0]!.text;
    console.log(found.slice(0, 900));
    const ids = [...found.matchAll(/^ {3}id (\S+)/gm)].map((m) => m[1]!);
    expect(ids).toHaveLength(5);
    const read = await Promise.all(ids.map(async (id) => (await readJob(id, source)).content[0]!.text));
    expect(read.some((t) => t.includes('Apply on the company\'s site: https://'))).toBe(true);
  }, 120_000);

  it('a job page loads with its facts and an https link to the employer', async () => {
    const { page, clean } = await open(browser, '/?q=analyst');
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.waitForSelector('.job-actions');
    // A posting that says little has few facts: what it leaves out stands together in one line. Its place and pay are always there.
    expect(await page.locator('.facts dt').allTextContents()).toEqual(expect.arrayContaining(['Location', 'Pay']));
    expect(await page.locator('.job-actions a.btn.solid').getAttribute('href')).toMatch(/^https:\/\//);
    await clean();
  });

  it('the page of complaints says how many jobs list pay, and its link shows only those', async () => {
    const { page, clean } = await open(browser, '/job-board-complaints/');
    const said = await page.locator('.gripes li').first().textContent();
    console.log(said);
    expect(Number(/([\d,]+) today/.exec(said!)![1]!.replace(/,/g, ''))).toBeGreaterThan(10_000);
    await page.getByRole('link', { name: 'See only jobs that list pay' }).click();
    expect(await listReady(page)).toBeGreaterThan(0);
    expect(await page.locator('#rows').textContent()).not.toContain('Pay not listed');
    await clean();
  });

  it('a job whose form the extension fills offers "Fill with extension" (a note, since this browser has no extension)', async () => {
    const { page, clean } = await open(browser, '/?q=engineer');
    await listReady(page);
    // Find a listed job on Greenhouse, Lever or Ashby from its file (read outside the page, so the page's own
    // requests stay those of a visitor who opened one job).
    const ids = await page.locator('.row-link').evaluateAll((els) => els.slice(0, 20).map((a) => new URL((a as HTMLAnchorElement).href).searchParams.get('id')));
    let pick: string | null = null;
    for (const id of ids) {
      const file = await page.request.get(`${base()}/${packOf(id!)}`);
      // Minutes after an update Cloudflare may still hand out the pack from before a new job. The page then asks again (`readPack`); here the next job will do.
      const d = await fromPack<{ url: string }>(new Response(new Uint8Array(await file.body())), id!);
      if (d && /^https:\/\/(job-boards\.greenhouse\.io|boards\.greenhouse\.io|jobs\.lever\.co|jobs\.ashbyhq\.com)\//.test(d.url)) {
        pick = id;
        break;
      }
    }
    expect(pick, 'one of the first 20 engineering jobs is on Greenhouse, Lever or Ashby').not.toBeNull();
    await page.goto(`${base()}/job/?id=${pick}`);
    await page.waitForSelector('#ext-h');
    expect(await page.locator('[data-ext=off]').isVisible()).toBe(true);
    expect(await page.locator('[data-applypilot-fill]').isVisible()).toBe(false);
    await clean();
  });

  it('a made-up resume ranks the list and tailors a one-page PDF and cover letter, all in the browser', async () => {
    const { page, requests, clean } = await open(browser, '');
    await addResume(page);
    await page.goto(`${base()}/?q=registered%20nurse&sort=rel`);
    await listReady(page);
    await page.locator('.row-link .match').first().waitFor(); // how well each job fits the resume
    await page.locator('.row-link').first().click();
    await page.click('#tailor');
    // Real postings: the result is a PDF, or a plain reason why not (never a silent wait).
    const result = page.locator('#tailor-out [role=status]:not(:has-text("Building")), #tailor-out [role=alert]');
    await result.first().waitFor({ timeout: 30_000 });
    expect(await result.first().textContent()).toMatch(/Ready: one page/);
    expect(await page.locator('#resume-pdf').count()).toBe(1);
    expect(await page.locator('#letter-pdf').count()).toBe(1); // the cover letter beside it
    expect([1, 2]).toContain(requests.filter((u) => u.includes('/d/')).length); // only the opened job's file, and the one its text is in
    await clean();
  });

  it('every page answers, with one heading and no serious accessibility problems on the jobs list', async () => {
    const w = await open(browser, '');
    for (const p of ['/companies/', '/resume/', '/saved/', '/lab/', '/about/', '/privacy/', '/terms/', '/bot/']) {
      const res = await w.page.goto(base() + p);
      expect(res?.status(), p).toBe(200);
      expect(await w.page.locator('h1').count(), p).toBe(1);
    }
    for (const f of ['favicon.svg', 'favicon.ico', 'apple-touch-icon.png']) expect((await w.page.request.get(`${base()}/${f}`)).status(), f).toBe(200);
    await w.page.goto(`${base()}/`);
    await listReady(w.page);
    expect(await a11y(w.page)).toEqual([]);
    await w.clean();
  });
});
