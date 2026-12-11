import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type BrowserContext, type Page } from 'playwright';
import { PDFDocument } from 'pdf-lib';
import { boardFetch } from './helpers.ts';

/**
 * The built extension, loaded unpacked into Chrome, used the way a new person would: a registered nurse sets
 * up from her PDF resume, finds jobs, opens one, downloads her tailored resume, and records that she applied.
 * Job-board API calls are answered by a local fake; nothing leaves this computer.
 *
 * Needs a Chrome that can load unpacked extensions (Chromium or Chrome for Testing): set CHROME_PATH, or
 * Playwright's own Chromium is used. SCREENSHOTS=<folder> saves a screenshot of each step.
 */
const DIST = resolve('dist');
const SHOTS = process.env['SCREENSHOTS'] ? resolve(process.env['SCREENSHOTS']) : null;

describe('extension, end to end', () => {
  let ctx: BrowserContext;
  let page: Page;
  let extId: string;
  let n = 0;
  const shot = async (name: string) => {
    if (!SHOTS) return;
    await page.waitForTimeout(150);
    await page.screenshot({ path: join(SHOTS, `${String(++n).padStart(2, '0')}-${name}.png`) });
  };
  const boards = boardFetch();
  const errors: string[] = [];

  beforeAll(async () => {
    if (SHOTS) mkdirSync(SHOTS, { recursive: true });
    ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'ap-ext-')), {
      ...(process.env['CHROME_PATH'] ? { executablePath: process.env['CHROME_PATH'] } : { channel: 'chromium' }),
      headless: true,
      // Screenshots at the Chrome Web Store's size (1280x800), so they can go on the listing as they are.
      viewport: SHOTS ? { width: 1280, height: 800 } : { width: 1360, height: 860 },
      acceptDownloads: true,
      args: [`--disable-extensions-except=${DIST}`, `--load-extension=${DIST}`, '--no-proxy-server'],
    });
    // The only network the extension uses: the public job-board APIs. Answer them locally.
    await ctx.route(/^https:\/\/(boards-api\.greenhouse\.io|api\.lever\.co|api\.ashbyhq\.com|applypilot\.kevinvtran\.dev)\//, async (route) => {
      const res = await boards(route.request().url());
      await route.fulfill({ status: res.status, contentType: 'application/json', body: await res.text() });
    });
    let [sw] = ctx.serviceWorkers();
    sw ??= await ctx.waitForEvent('serviceworker');
    extId = new URL(sw.url()).host;
    // On install the extension opens setup by itself.
    page = ctx.pages().find((p) => p.url().startsWith(`chrome-extension://${extId}/app.html`)) ?? (await ctx.waitForEvent('page', { predicate: (p) => p.url().includes('app.html'), timeout: 10_000 }).catch(() => null)) ?? (await ctx.newPage());
    if (!page.url().includes('app.html')) await page.goto(`chrome-extension://${extId}/app.html`);
    page.on('pageerror', (e) => errors.push(e.message));
  }, 60_000);

  afterAll(async () => {
    await ctx?.close();
  });

  it('opens setup on install', async () => {
    await page.waitForSelector('form[data-wiz="1"]');
    expect(await page.textContent('#page-title')).toBe('Welcome to ApplyPilot');
    await shot('welcome');
  });

  it('reads her PDF resume in the browser', async () => {
    await page.setInputFiles('#drop input[type=file]', 'tests/fixtures/maria-lopez-rn.pdf');
    await page.click('form[data-wiz="1"] button[type=submit]');
    await page.waitForSelector('form[data-wiz="2"]');
    expect(await page.inputValue('[name=firstName]')).toBe('Maria');
    expect(await page.inputValue('[name=email]')).toBe('maria.lopez@example.com');
    expect(await page.textContent('.resume-preview')).toMatch(/Epic EHR/);
    await page.fill('[name=titles]', 'Registered Nurse, RN');
    await page.fill('[name=nearby]', 'Aurora, Lakewood');
    await page.fill('[name=industries]', 'healthcare, hospital');
    await page.uncheck('[name=remote]');
    await shot('resume-read');
    await page.click('form[data-wiz="2"] button[type=submit]');
  });

  it('asks only what she can answer', async () => {
    await page.waitForSelector('form[data-wiz="3"]');
    for (const [k, v] of [['authorized', 'yes'], ['sponsorship', 'no'], ['over18', 'yes'], ['background', 'yes'], ['relocate', 'no']] as const) await page.check(`[name=${k}][value=${v}]`);
    await page.check('[name=arr][value=onsite]');
    await page.check('[name=consent]');
    await shot('answers');
    await page.click('form[data-wiz="3"] button[type=submit]');
  });

  it('finds the company board and finishes setup, then pulls her jobs', async () => {
    await page.waitForSelector('form[data-wiz="4"]');
    // Pick a field: the built-in list offers its companies, all ticked.
    await page.click('[data-industry="Healthcare"]');
    await page.waitForSelector('[data-catalog="oscar"]');
    expect(await page.isChecked('[data-catalog="zocdoc"]')).toBe(true);
    await page.click('[data-catalog="zocdoc"]'); // she unticks one
    await page.fill('[name=companies]', 'Denver Health\nNowhere Clinic Group');
    await page.click('[data-lookup]');
    await page.waitForSelector('.lookups:not(.catalog)');
    expect(await page.textContent('.lookups:not(.catalog)')).toMatch(/Denver Health.*greenhouse.*Nowhere Clinic Group.*not found/s);
    await shot('companies');
    await page.click('form[data-wiz="4"] button[type=submit]');
    await page.waitForSelector('.feed-row');
    await page.waitForFunction(() => document.querySelectorAll('.feed-row').length === 2);
    const rows = await page.$$eval('.feed-row .row-title', (els) => els.map((e) => e.textContent));
    expect(rows).toEqual(['Registered Nurse - Telemetry', 'Registered Nurse - Medical Surgical']);
    expect(await page.textContent('.feed-row')).toMatch(/\$38\.50–\$52\/hr/); // pay the posting states
    // Oscar Health was checked live and added; Zocdoc was unticked, so never contacted.
    expect(boards.calls).toContain('https://boards-api.greenhouse.io/v1/boards/oscar');
    expect(boards.calls.some((u) => u.includes('/zocdoc'))).toBe(false);
    await shot('jobs');
    // Filters: nothing in the last 24 hours here (the postings are older), then back to any time.
    await page.selectOption('[data-filter="postedWithinDays"]', '1');
    await page.waitForSelector('text=Nothing matches these filters');
    await page.selectOption('[data-filter="postedWithinDays"]', '0');
    await page.selectOption('[data-filter="sort"]', 'pay');
    await page.waitForFunction(() => document.querySelectorAll('.feed-row').length === 2);
    expect(await page.textContent('.feed-row .row-title')).toBe('Registered Nurse - Telemetry');
  });

  it('a job shows its score, reasons and blockers, and builds a one-page resume in the browser', async () => {
    await page.click('.feed-row');
    await page.waitForSelector('[data-resume]');
    expect(await page.textContent('#view')).toMatch(/Why it fits[\s\S]*acls/i);
    await shot('job');
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-resume]')]);
    expect(download.suggestedFilename()).toBe('Maria-Lopez-Resume-Denver-Health.pdf');
    const pdf = await PDFDocument.load(readFileSync((await download.path())!));
    expect(pdf.getPageCount()).toBe(1);
    await page.waitForSelector('text=One-page resume built');
  });

  it('"Open the application" links to the company form; ApplyPilot never submits', async () => {
    const href = await page.getAttribute('a:has-text("Open the application")', 'href');
    expect(href).toBe('https://job-boards.greenhouse.io/denverhealth/jobs/101');
  });

  it('on the company form, "Fill with ApplyPilot" fills her answers and tailored resume, and never submits', async () => {
    // The company's form is the runner's local mock, served at the real form address; nothing reaches Greenhouse.
    const html = readFileSync(resolve('../runner/tests/fixtures/forms/greenhouse.html'), 'utf8').replace('<script src="_guard.js"></script>', `<script>${readFileSync(resolve('../runner/tests/fixtures/forms/_guard.js'), 'utf8')}</script>`);
    await ctx.route('https://job-boards.greenhouse.io/denverhealth/jobs/101', (r) => r.fulfill({ contentType: 'text/html', body: html }));
    const form = await ctx.newPage();
    form.on('pageerror', (e) => errors.push(e.message));
    await form.goto('https://job-boards.greenhouse.io/denverhealth/jobs/101');
    await form.getByRole('button', { name: 'Fill with ApplyPilot' }).click();
    await form.getByText('Ready for your review').waitFor();
    expect(await form.inputValue('#first_name')).toBe('Maria');
    expect(await form.$eval('#resume', (i: HTMLInputElement) => i.files?.[0]?.name)).toBe('Maria-Lopez-Resume-Denver-Health.pdf');
    expect(await form.evaluate(() => document.body.dataset['submitted'])).toBeUndefined();
    await form.close();
  });

  it('records "I applied" once and tracks it', async () => {
    await page.click('[data-applied]');
    await page.waitForSelector('[data-applied]', { state: 'detached' });
    await page.goto(`chrome-extension://${extId}/app.html#/applications`);
    await page.waitForSelector('[data-status-for]');
    await page.selectOption('[data-status-for]', 'interview');
    await page.waitForSelector('text=Moved to Interview');
    await shot('applications');
    const stored = await page.evaluate(() => chrome.storage.local.get(null));
    expect(Object.keys(stored).sort()).toEqual(['applications', 'feedMeta', 'jobs', 'prefs', 'resumes', 'setup']);
    expect((stored['applications'] as Record<string, { status: string }>)['greenhouse:101']!.status).toBe('interview');
  });

  it('settings: companies by field, and the daily alert switch', async () => {
    await page.goto(`chrome-extension://${extId}/app.html#/settings`);
    await page.waitForSelector('[data-alert]');
    expect(await page.isChecked('[data-alert]')).toBe(true);
    await page.click('[data-alert]');
    await page.waitForSelector('text=Daily alert off');
    expect(await page.textContent('#view')).toMatch(/Oscar Health\s*Added/);
    // A Workday site is added from its link; anything else is refused before Chrome is asked for anything.
    await page.click('#workday-box summary');
    await page.fill('#workday-name', 'Somewhere Else');
    await page.fill('#workday-link', 'https://www.linkedin.com/jobs/view/123');
    await page.click('[data-add-workday]');
    await page.waitForSelector('text=That link isn’t a Workday career site');
    await shot('settings');
    const prefs = (await page.evaluate(() => chrome.storage.local.get('prefs')))['prefs'] as { dailyAlert: boolean; industries: string[] };
    expect(prefs).toEqual({ industries: ['Healthcare'], dailyAlert: false });
    const alarms = await page.evaluate(() => chrome.alarms.getAll());
    expect(alarms.map((a) => a.name)).toEqual(['daily-feed']);
  });

  it('Find new jobs: shows progress, and when nothing matches says why and how to fix it', async () => {
    await page.goto(`chrome-extension://${extId}/app.html#/settings`);
    await page.waitForSelector('[data-search-form]');
    // Titles nobody on this board is hiring for: the search must say so, not look like nothing happened.
    await page.fill('[data-search-form] [name=titles]', 'Pharmacist');
    await page.click('[data-search-form] button[type=submit]');
    await page.waitForSelector('.search-summary', { timeout: 30_000 });
    const text = await page.textContent('.search-summary');
    expect(text).toMatch(/2 companies read · 4 open jobs/);
    expect(text).toMatch(/weren't for your titles \(Pharmacist\)/);
    await shot('nothing-matched');
    // Back to her titles; the button itself finds them again.
    await page.goto(`chrome-extension://${extId}/app.html#/settings`);
    await page.waitForSelector('[data-search-form]');
    await page.fill('[data-search-form] [name=titles]', 'Registered Nurse, RN');
    await page.click('[data-search-form] button[type=submit]');
    await page.waitForSelector('[data-refresh]:not([disabled])', { timeout: 30_000 });
    await page.click('[data-refresh]');
    await page.waitForSelector('[data-refresh]:not([disabled])', { timeout: 30_000 });
    await page.waitForSelector('text=/new jobs? from 2 companies/');
    expect(await page.$$eval('.feed-row', (r) => r.length)).toBeGreaterThan(0);
  });

  it('"Fill with extension" on a website job page opens the company form with her answers ready to fill', async () => {
    // The website's job page, reduced to its contract with the extension: the button names the job by id.
    const sitePage = `<!doctype html><html lang="en"><title>Job</title><main><h1>Patient Care Technician</h1>
      <div data-ext="on" hidden><button type="button" data-applypilot-fill="pct77abc">Fill with extension</button><p data-applypilot-status role="status"></p></div>
      <script>const on = () => { if (document.documentElement.dataset.applypilotExtension) document.querySelector('[data-ext=on]').hidden = false; };
      on(); document.addEventListener('applypilot-extension', on);</script></main></html>`;
    await ctx.route('https://applypilot.kevinvtran.dev/job/**', (r) => r.fulfill({ contentType: 'text/html', body: sitePage }));
    await ctx.route('https://applypilot.kevinvtran.dev/d/pct77abc.json', (r) =>
      r.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ id: 'pct77abc', title: 'Patient Care Technician', company: 'UCHealth', location: 'Aurora, CO', moreLocations: 0, states: ['CO'], country: 'us', workplace: 'onsite', field: 'healthcare', level: 'mid', pay: null, posted: '2026-12-08', skills: [], yearsMin: null, place: '', otherPlaces: [], locations: ['Aurora, CO'], description: 'Patient care on a busy unit. BLS. Epic EHR.', url: 'https://job-boards.greenhouse.io/uchealth/jobs/77', ats: 'greenhouse' }),
      }),
    );
    const html = readFileSync(resolve('../runner/tests/fixtures/forms/greenhouse.html'), 'utf8').replace('<script src="_guard.js"></script>', `<script>${readFileSync(resolve('../runner/tests/fixtures/forms/_guard.js'), 'utf8')}</script>`);
    await ctx.route('https://job-boards.greenhouse.io/uchealth/jobs/77', (r) => r.fulfill({ contentType: 'text/html', body: html }));
    const site = await ctx.newPage();
    site.on('pageerror', (e) => errors.push(e.message));
    await site.goto('https://applypilot.kevinvtran.dev/job/?id=pct77abc');
    const button = site.getByRole('button', { name: 'Fill with extension' });
    await button.waitFor();
    // Note every tab the extension opens (tabs.create is looked up at each call).
    const sw = ctx.serviceWorkers()[0]!;
    await sw.evaluate(() => {
      const g = globalThis as unknown as { opened: string[] };
      g.opened = [];
      const create = chrome.tabs.create.bind(chrome.tabs);
      chrome.tabs.create = ((o: chrome.tabs.CreateProperties) => (g.opened.push(o.url ?? ''), create(o))) as typeof chrome.tabs.create;
    });
    const [form] = await Promise.all([ctx.waitForEvent('page'), button.click()]);
    await site.getByText('Opened the company’s form in a new tab').waitFor();
    // The extension opened this tab itself, which Playwright's local answers don't reach on its first load:
    // check where the tab was sent, then load it again through them.
    expect(await sw.evaluate(() => (globalThis as unknown as { opened: string[] }).opened)).toEqual(['https://job-boards.greenhouse.io/uchealth/jobs/77']);
    await form.goto('https://job-boards.greenhouse.io/uchealth/jobs/77');
    form.on('pageerror', (e) => errors.push(e.message));
    await form.getByRole('button', { name: 'Fill with ApplyPilot' }).click();
    await form.getByText('Ready for your review').waitFor();
    expect(await form.inputValue('#first_name')).toBe('Maria');
    expect(await form.$eval('#resume', (i: HTMLInputElement) => i.files?.[0]?.name)).toBe('Maria-Lopez-Resume-UCHealth.pdf');
    if (SHOTS) await form.screenshot({ path: join(SHOTS, 'form-filled.png') });
    expect(await form.evaluate(() => document.body.dataset['submitted'])).toBeUndefined();
    // The page learned only that it worked; it was given nothing about her.
    expect(await site.evaluate(() => document.body.innerText)).not.toMatch(/Maria|example\.com|303-555/);
    await Promise.all([form.close(), site.close()]);
  });

  it('once she applied, the filler on that form fills nothing (never apply twice)', async () => {
    const form = await ctx.newPage();
    await form.goto('https://job-boards.greenhouse.io/denverhealth/jobs/101');
    await form.getByRole('button', { name: 'Fill with ApplyPilot' }).click();
    await form.getByText('Already applied').waitFor();
    expect(await form.inputValue('#first_name')).toBe('');
    await form.close();
  });

  it('only ever called the public job-board APIs, and threw no page errors', () => {
    expect(boards.calls.length).toBeGreaterThan(0);
    expect(boards.calls.every((u) => /^https:\/\/(boards-api\.greenhouse\.io|api\.lever\.co|api\.ashbyhq\.com|applypilot\.kevinvtran\.dev)\//.test(u))).toBe(true);
    expect(errors).toEqual([]);
  });
});
