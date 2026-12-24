/**
 * Easier to use: the jobs list remembers the last search, quick filters, the page in the link, "new since your
 * last visit", folded filter groups; the job page's summary line and main actions; the resume check's sample
 * button and step bar.
 */
import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { base, launch, listReady, open } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

describe('easier to use', () => {
  it('quick filters, folded groups, and the last search comes back with a way to start over', async () => {
    const { page, clean } = await open(browser, '/', 'desktop', { openFilters: false });
    const total = await listReady(page);
    await page.click('#show-filters');
    // Only Workplace and Posted start open; the rest are one click away.
    const open_ = await page.locator('details.fgroup[open]').evaluateAll((ds) => ds.map((d) => (d as HTMLElement).dataset.group));
    expect(open_).toEqual(['workplace', 'posted']);
    const remote = page.locator('[data-quick=remote]');
    await remote.click();
    await expect.poll(() => remote.getAttribute('aria-pressed')).toBe('true');
    expect(new URL(page.url()).searchParams.get('workplace')).toBe('remote');
    const remoteCount = Number((await page.locator('#count strong').textContent())!.replace(/\D/g, ''));
    expect(remoteCount).toBeLessThan(total);
    // A plain visit to the home page later starts from that search.
    await page.goto(`${base()}/`);
    await listReady(page);
    expect(await page.locator('[data-quick=remote]').getAttribute('aria-pressed')).toBe('true');
    expect(await page.locator('.resumed').textContent()).toContain('Showing your last search');
    await page.click('[data-quick=reset]');
    await expect.poll(() => page.locator('[data-quick=remote]').getAttribute('aria-pressed')).toBe('false');
    expect(await page.locator('#count strong').textContent()).toBe(String(total));
    await page.goto(`${base()}/`);
    await listReady(page);
    expect(await page.locator('.resumed').count()).toBe(0);
    await clean();
  });

  it('filters read out of one search don’t stay for the next', async () => {
    const { page, clean } = await open(browser, '/');
    await listReady(page);
    const search = async (q: string) => {
      await page.fill('#search input[name=q]', q);
      await page.keyboard.press('Enter');
      await page.waitForTimeout(400);
      return new URL(page.url()).searchParams;
    };
    expect((await search('entry level nurse')).get('level')).toBe('entry');
    // Enter pressed again is the same search; a new one starts over.
    expect((await search('nurse')).get('level')).toBe('entry');
    const next = await search('engineer');
    expect([next.get('q'), next.get('level')]).toEqual(['engineer', null]);
    // Also after leaving the page and coming back.
    await search('entry level nurse');
    await page.goto(`${base()}/`);
    await listReady(page);
    expect((await search('engineer')).get('level')).toBe(null);
    // A filter picked by hand is the person's own, and stays.
    await page.goto(`${base()}/?workplace=remote`);
    await listReady(page);
    await search('entry level nurse');
    const kept = await search('engineer');
    expect([kept.get('workplace'), kept.get('level')]).toEqual(['remote', null]);
    await clean();
  });

  it('a minimum pay says how many jobs list no pay, and one tap shows them', async () => {
    const { page, clean } = await open(browser, '/?pay=40000', 'phone');
    const total = await listReady(page);
    const note = page.locator('#pay-note');
    const more = Number(/^([\d,]+) more/.exec((await note.textContent())!)![1]!.replace(/\D/g, ''));
    expect(more).toBeGreaterThan(0);
    await note.locator('button').click();
    await expect.poll(() => page.locator('#count strong').textContent()).toBe((total + more).toLocaleString('en-US'));
    expect(await note.isVisible()).toBe(false);
    expect(new URL(page.url()).searchParams.get('payunk')).toBe('1');
    await clean();
  });

  it('the page number is in the link, so a reload or Back keeps the page', async () => {
    const { page, clean } = await open(browser, '/');
    await listReady(page);
    await page.click('#next');
    expect(new URL(page.url()).searchParams.get('page')).toBe('2');
    await page.reload();
    await listReady(page);
    await expect.poll(() => page.locator('#showing').textContent()).toBe('Showing 51 to 100 of 110');
    await page.locator('.row-link').first().click();
    await page.waitForSelector('.job-actions');
    await page.click('[data-back]');
    await listReady(page);
    await expect.poll(() => page.locator('#page-no').textContent()).toBe('Page 2 of 3');
    await clean();
  });

  it('"new since your last visit" counts jobs posted after the previous visit, and filters to them', async () => {
    const { page, clean } = await open(browser, '/');
    // A previous visit long ago (and quiet for hours since), so this visit starts a new one.
    await page.evaluate(() => localStorage.setItem('ap.visit.v1', JSON.stringify({ prev: null, cur: Date.parse('2000-01-01'), seen: Date.parse('2000-01-01') })));
    await page.reload();
    const total = await listReady(page);
    const chip = page.locator('[data-quick=new]');
    expect(await chip.textContent()).toMatch(/new since your last visit/);
    await chip.click();
    await expect.poll(() => chip.getAttribute('aria-pressed')).toBe('true');
    expect(Number((await page.locator('#count strong').textContent())!.replace(/\D/g, ''))).toBeLessThanOrEqual(total);
    await clean();
  });

  it('job page: a summary line, Apply as the main button, resume check next to it', async () => {
    const { page, clean } = await open(browser, '/?q=warehouse');
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.waitForSelector('.job-summary');
    expect((await page.locator('.job-summary span').allTextContents()).join(' | ')).toMatch(/📍.*\|.*🗓️ Posted/);
    expect(await page.locator('.job-actions a.btn.solid').textContent()).toMatch(/^Apply on /);
    expect(await page.locator('#to-lab').textContent()).toBe('Job fit report for this job');
    // No Chrome Web Store link in this build: no pitch for an extension nobody can install yet.
    expect(await page.locator('[data-ext-hint]').count()).toBe(0);
    await clean();
  });

  it('resume check: "Try it with a sample" runs a check, and the step bar follows along', async () => {
    const { page, clean } = await open(browser, '/lab/');
    await page.waitForSelector('body[data-ready="1"]', { state: 'attached' });
    expect(await page.locator('#lab-progress-now').textContent()).toBe('Step 1 of 5 · Whose resume?');
    expect(await page.locator('#lab-progress a[data-step="4"]').getAttribute('aria-disabled')).toBe('true');
    await page.click('#lab-sample');
    await page.waitForSelector('#lab-report h3.rs', { timeout: 60_000 });
    await expect.poll(() => page.locator('#lab-progress a[data-step="4"]').getAttribute('aria-disabled'), { timeout: 30_000 }).toBe('false');
    await clean();
  });

  it('saved searches, hiding a company (and showing it again), and "Viewed" on opened jobs', async () => {
    const { page, clean } = await open(browser, '/?q=warehouse');
    await listReady(page);
    await page.click('[data-quick=save]');
    await page.waitForSelector('#searches [data-search]');
    expect(await page.locator('#searches [data-search]').textContent()).toContain('“warehouse”');
    const first = page.locator('.row-link').first();
    const company = (await first.locator('.company, .c-company').first().textContent())?.trim();
    await first.click();
    await page.waitForSelector('[data-hide-company]');
    await page.click('[data-hide-company]');
    expect(await page.locator('[data-hide-company]').textContent()).toContain('Undo');
    await page.goto(`${base()}/?q=warehouse`);
    await listReady(page);
    expect(await page.locator('#quick').textContent()).toMatch(/1 company hidden/);
    if (company) expect(await page.locator('.row-link').allTextContents()).not.toContain(expect.stringContaining(company));
    await page.click('[data-quick=unhide]');
    await expect.poll(() => page.locator('.row-link.viewed').count()).toBeGreaterThan(0);
    await clean();
  });

  it('a saved search opens on its new jobs, from the row or from a reminder', async () => {
    for (const device of ['desktop', 'phone'] as const) {
      const { page, clean } = await open(browser, '/?q=nurse', device);
      const all = await listReady(page);
      await page.click('[data-quick=save]');
      const chip = page.locator('#searches [data-search]');
      await chip.waitFor();
      expect(await chip.textContent()).not.toContain('new');
      // As if three of them were listed since it was last opened, later the same day.
      const back = () => page.evaluate(() => {
        for (const k of Object.keys(localStorage)) {
          const v = JSON.parse(localStorage.getItem(k)!);
          if (Array.isArray(v) && v[0]?.query) localStorage.setItem(k, JSON.stringify(v.map((s) => ({ ...s, had: s.had.slice(3) }))));
        }
      });
      const shown = async () => Number((await page.locator('#count strong').textContent())!.replace(/\D/g, ''));
      await back();
      await page.goto(`${base()}/?new=1`);
      await listReady(page);
      const fresh = await shown();
      expect([fresh, all > 3]).toEqual([3, true]);
      expect(new URL(page.url()).searchParams.get('q')).toBe('nurse');
      expect(await page.locator('[data-quick=new]').textContent()).toContain('new in this search');
      await page.click('[data-quick=new]');
      await expect.poll(shown).toBe(all);
      // Opened once, nothing is new any more.
      await page.goto(`${base()}/?new=1`);
      await listReady(page);
      expect(await shown()).toBe(all);
      expect(await page.locator('.step-bar').first().textContent()).toContain('No new jobs');
      // The reminder: two calendars to pick from, and a real file for the phone's own.
      await page.click('[data-remind]');
      expect(await page.locator('#remind a').count()).toBe(2);
      const ics = await page.request.get(new URL((await page.locator('#remind a[href$=".ics"]').getAttribute('href'))!, page.url()).href);
      expect(await ics.text()).toContain('RRULE:FREQ=DAILY');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await page.screenshot({ path: `/tmp/remind-${device}.png` });
      await clean();
    }
  });

  it('Visa & degree filter goes in the link and shows a chip', async () => {
    const { page, clean } = await open(browser, '/');
    await listReady(page);
    await page.locator('input[name=visa][value=ok]').check();
    await expect.poll(() => new URL(page.url()).searchParams.get('visa')).toBe('ok');
    expect(await page.locator('#chips').textContent()).toContain('won’t sponsor');
    await clean();
  });

  it('My jobs: notes, a next-step date with a calendar file, and a backup that restores', async () => {
    const { page, clean } = await open(browser, '/?q=warehouse');
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.click('[data-track=saved]');
    await page.goto(`${base()}/saved/`);
    await page.locator('details.notes summary').first().click();
    await page.fill('[data-notes]', 'Called Sam');
    await page.locator('[data-notes]').blur();
    await page.fill('[data-next]', '2026-12-20');
    await page.locator('[data-next]').dispatchEvent('change');
    const [cal] = await Promise.all([page.waitForEvent('download'), page.click('[data-ics]')]);
    expect(cal.suggestedFilename()).toMatch(/\.ics$/);
    const [bak] = await Promise.all([page.waitForEvent('download'), page.locator('[data-backup]').last().click()]);
    const path = await bak.path();
    await page.evaluate(() => localStorage.removeItem('ap.tracked.v1'));
    await page.reload();
    await page.setInputFiles('[data-restore]', path!);
    await page.waitForSelector('.tracked li');
    expect(await page.inputValue('[data-notes]')).toBe('Called Sam');
    await clean();
  });

  it('recent jobs have a static page search engines can read, with JobPosting data and no script injection', async () => {
    const { page, clean } = await open(browser, '/');
    const ids = await page.evaluate(async () => ((await (await fetch('data/index.json')).json()) as { jobs: string[][] }).jobs.map((r) => r[0]!));
    let found = '';
    for (const id of ids) if ((await page.request.get(`${base()}/j/${id}/`)).ok()) { found = id; break; }
    expect(found).not.toBe('');
    await page.goto(`${base()}/j/${found}/`);
    const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!) as { '@type': string; description: string; datePosted: string; title: string; jobLocation?: Array<{ address: Record<string, string> }> };
    expect(ld['@type']).toBe('JobPosting');
    expect(ld.datePosted).toMatch(/^\d{4}-\d{2}-\d{2}/);
    for (const l of ld.jobLocation ?? []) expect(l.address).toMatchObject({ addressLocality: expect.not.stringMatching(/remote|,/i), addressRegion: expect.stringMatching(/^[A-Z]{2}$/) });
    expect(await page.locator('h1').textContent()).toBe(ld.title);
    // The text given to search engines is the text on the page.
    const shown = (await page.locator('.desc').textContent())!.replace(/\s+/g, ' ').trim();
    expect(shown.length).toBeGreaterThan(20);
    expect(await page.evaluate((html) => new DOMParser().parseFromString(html, 'text/html').body.textContent!.replace(/\s+/g, ' ').trim(), ld.description)).toBe(shown);
    expect(await page.locator(`a[href*="job/?id=${found}"]`).count()).toBe(1);
    expect(await page.evaluate(() => (window as { __pwned?: number }).__pwned)).toBeUndefined();
    await clean();
  });
});
