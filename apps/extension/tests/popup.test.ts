import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type BrowserContext } from 'playwright';
import { nurseSetup } from './helpers.ts';

/**
 * The toolbar popup, in the built extension: upload a resume, open a job posting, press Scan, see the match.
 * Chrome grants activeTab only on a real toolbar click, which Playwright can't make, so this copy of the build
 * also lists the fake job site as a host (the shipped manifest does not). SCREENSHOTS=<folder> saves the
 * store screenshot (1280x800: the posting with the popup open over it).
 */
const SHOTS = process.env['SCREENSHOTS'] ? resolve(process.env['SCREENSHOTS']) : null;
const JOB_URL = 'https://jobs.example.com/acme/senior-qa-engineer';
const JOB_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>Senior QA Engineer, Acme</title>
<style>body{font:16px/1.6 system-ui,sans-serif;margin:0;background:#fff;color:#222}header{padding:18px 48px;border-bottom:1px solid #ddd;font-weight:700}
main{max-width:720px;padding:32px 48px}h1{margin:0 0 4px}.meta{color:#666;margin-bottom:24px}</style></head>
<body><header>Acme Careers</header><main><h1>Senior QA Engineer</h1><div class="meta">Acme Robotics · Austin, TX · Full time</div>
<div class="job__description"><p>Acme builds warehouse robots. You will own test automation for our web and mobile apps.</p>
<h3>What you'll do</h3><ul><li>Build test automation with Playwright and TypeScript for web apps and REST APIs.</li>
<li>Run tests in CI/CD with GitHub Actions and Docker; keep deployment pipelines green.</li>
<li>Write clear documentation for test plans and release checklists.</li><li>Work with engineers on API design and performance testing.</li></ul>
<h3>What you bring</h3><ul><li>5+ years of QA with test automation (Playwright, Selenium or Cypress).</li><li>SQL and PostgreSQL for test data.</li>
<li>Experience with AWS and Kubernetes is a plus.</li><li>Clear documentation and design reviews; you care about deployment quality.</li></ul></div></main></body></html>`;
const RESUME = `Jordan Rivera
QA Engineer
Built test automation with Playwright and TypeScript for a web app; ran it in GitHub Actions on every pull request.
Tested REST APIs and wrote SQL against PostgreSQL to set up test data.
Wrote documentation for test plans and helped with Docker based deployment of the test suite.
Skills: Playwright, Selenium, TypeScript, SQL, PostgreSQL, Docker, GitHub Actions, Jira`;

/** A form on a board ApplyPilot has no script for, with a newsletter box and a search box beside it. */
const FORM_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>Apply, Acme</title></head><body>
<form id="find"><label for="where">Location</label><input id="where"></form>
<form id="apply"><h1>Senior QA Engineer</h1><label for="fn">First name *</label><input id="fn" required><label for="ln">Last name *</label><input id="ln" required>
<label for="em">Email *</label><input id="em" type="email" required><label for="cv">Resume *</label><input id="cv" type="file" required>
<label for="why">What is your favorite robot? *</label><input id="why" required><button type="submit">Send</button></form>
<footer><form id="news"><label for="nl">Email</label><input id="nl" type="email"><button type="submit">Join</button></form></footer>
<script>document.addEventListener('submit', (e) => { e.preventDefault(); document.body.dataset.sent = 'true'; });</script></body></html>`;

describe('resume scan popup', () => {
  let ctx: BrowserContext;
  let extId: string;

  beforeAll(async () => {
    const dist = mkdtempSync(join(tmpdir(), 'ap-dist-'));
    cpSync(resolve('dist'), dist, { recursive: true });
    const m = JSON.parse(readFileSync(join(dist, 'manifest.json'), 'utf8'));
    // BambooHR as if she had pressed "Show the Fill button on job sites": Chrome's own question can't be answered here.
    m.host_permissions.push('https://jobs.example.com/*', 'https://*.bamboohr.com/*');
    writeFileSync(join(dist, 'manifest.json'), JSON.stringify(m));
    ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'ap-pop-')), {
      ...(process.env['CHROME_PATH'] ? { executablePath: process.env['CHROME_PATH'] } : { channel: 'chromium' }),
      headless: true,
      viewport: { width: 1280, height: 800 },
      args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`, '--no-proxy-server'],
    });
    await ctx.route(/^https:\/\/(?!jobs\.example\.com)/, (r) => r.fulfill({ status: 404, body: '' }));
    await ctx.route(`${JOB_URL}`, (r) => r.fulfill({ contentType: 'text/html', body: JOB_HTML }));
    await ctx.route(`${JOB_URL}/apply`, (r) => r.fulfill({ contentType: 'text/html', body: FORM_HTML }));
    await ctx.route('https://jobs.example.com/signup', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Join</title><label for="u">Work email</label><input id="u" type="email">' }));
    const inFrame = FORM_HTML.replace('Senior QA Engineer</h1>', 'In a frame</h1>');
    await ctx.route('https://job-boards.greenhouse.io/embed/job_app?for=acme', (r) => r.fulfill({ contentType: 'text/html', body: inFrame }));
    await ctx.route('https://careers-acme.icims.com/jobs/1/candidate', (r) => r.fulfill({ contentType: 'text/html', body: inFrame }));
    await ctx.route('https://acme.bamboohr.com/careers/1', (r) => r.fulfill({ contentType: 'text/html', body: FORM_HTML }));
    for (const [path, src] of [['greenhouse', 'https://job-boards.greenhouse.io/embed/job_app?for=acme'], ['icims', 'https://careers-acme.icims.com/jobs/1/candidate']])
      await ctx.route(`https://jobs.example.com/${path}`, (r) => r.fulfill({ contentType: 'text/html', body: `<!doctype html><title>Acme</title><h1>Careers</h1><iframe src="${src}" width="800" height="600"></iframe>` }));
    let [sw] = ctx.serviceWorkers();
    sw ??= await ctx.waitForEvent('serviceworker');
    extId = new URL(sw.url()).host;
  }, 60_000);

  afterAll(async () => {
    await ctx?.close();
  });

  it('scores the open posting against the uploaded resume', async () => {
    const job = await ctx.newPage();
    await job.goto(JOB_URL);
    const pop = await ctx.newPage();
    await pop.setViewportSize({ width: 340, height: 600 });
    // The popup looks in storage before it answers a click, so wait for the words rather than reading them at once.
    const shows = (sel: string, text: string) => pop.waitForFunction(([q, t]) => document.querySelector(q!)?.textContent === t, [sel, text]);
    const errors: string[] = [];
    pop.on('pageerror', (e) => errors.push(e.message));
    await pop.goto(`chrome-extension://${extId}/popup.html`);
    expect(await pop.textContent('#resume-name')).toBe('No resume yet');
    await pop.click('#analyze');
    await shows('#msg', 'Upload your resume first.');

    await pop.setInputFiles('#file', { name: 'Jordan_Rivera_Resume.txt', mimeType: 'text/plain', buffer: Buffer.from(RESUME) });
    await pop.waitForFunction(() => document.getElementById('resume-name')?.textContent === 'Jordan_Rivera_Resume.txt');
    // In a real popup "the active tab" is the posting; here the popup is a tab of its own, so point it there.
    await pop.evaluate(async (url) => {
      const [t] = await chrome.tabs.query({ url });
      chrome.tabs.query = (async () => [t]) as unknown as typeof chrome.tabs.query;
    }, JOB_URL);
    await pop.click('#analyze');
    await pop.waitForSelector('#result:not([hidden])');
    const matched = await pop.$$eval('#matched li', (l) => l.map((e) => e.textContent));
    const missing = await pop.$$eval('#missing li', (l) => l.map((e) => e.textContent));
    expect(matched).toEqual(expect.arrayContaining(['playwright', 'typescript', 'docker', 'documentation']));
    expect(missing).toEqual(expect.arrayContaining(['+ cypress']));
    expect(missing).not.toContain('+ kubernetes'); // the posting says it is only a plus
    const score = Number(await pop.textContent('#score'));
    expect(score).toBeGreaterThan(0);
    expect(score).toBeLessThan(100);
    expect(await pop.getAttribute('#site', 'href')).toBe('https://applypilot.kevinvtran.dev/');
    await shows('#analyze', 'Analyze job description');

    await pop.click('#missing button:text("+ cypress")');
    await shows('#add-kw', 'cypress');
    await pop.selectOption('#add-where', 'skills');
    await pop.click('#add-save');
    await pop.waitForFunction(() => [...document.querySelectorAll('#matched li')].some((l) => l.textContent === 'cypress'));

    const [dl] = await Promise.all([pop.waitForEvent('download', { timeout: 20_000 }).catch(() => null), pop.click('#tailor')]);
    await pop.waitForSelector('#done:not([hidden])');
    await shows('#tailor', 'Rebuild resume');
    const [again] = await Promise.all([pop.waitForEvent('download'), pop.click('#download')]);
    expect(again.suggestedFilename()).toBe('Jordan_Rivera_Resume.pdf');
    expect(dl?.suggestedFilename()).toBe('Jordan_Rivera_Resume.pdf');
    expect(errors).toEqual([]);

    if (SHOTS) {
      mkdirSync(SHOTS, { recursive: true });
      const png = await pop.locator('main').screenshot();
      await job.bringToFront();
      await job.evaluate((src) => {
        const box = Object.assign(document.createElement('div'), { style: 'position:fixed;top:12px;right:16px;border-radius:10px;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,.25);border:1px solid #ddd;background:#fff' });
        box.append(Object.assign(document.createElement('img'), { src, style: 'display:block;width:340px' }));
        document.body.append(box);
      }, `data:image/png;base64,${png.toString('base64')}`);
      await job.waitForTimeout(200);
      await job.screenshot({ path: join(SHOTS, '0-scan.png') });
    }
  });

  it('"Fill this form" fills the application on any site, only when pressed, and attaches the resume built there', async () => {
    const page = await ctx.newPage();
    const press = async (url: string) => {
      await page.goto(url);
      const pop = await ctx.newPage();
      await pop.goto(`chrome-extension://${extId}/popup.html`);
      await pop.evaluate(async (u) => {
        const [t] = await chrome.tabs.query({ url: u });
        chrome.tabs.query = (async () => [t]) as unknown as typeof chrome.tabs.query;
      }, url);
      return pop;
    };
    // Not set up yet: setup opens and the page is left alone.
    let pop = await press(`${JOB_URL}/apply`);
    const [setupPage] = await Promise.all([ctx.waitForEvent('page'), pop.click('#fill').catch(() => undefined)]);
    expect(setupPage.url()).toContain('app.html#/setup');
    await setupPage.close();
    expect(await page.locator('applypilot-filler').count()).toBe(0);

    pop = await press('https://jobs.example.com/signup');
    await pop.evaluate((setup) => chrome.storage.local.set({ setup }), await nurseSetup());
    await pop.click('#fill');
    await pop.waitForFunction(() => /No application form here yet/.test(document.getElementById('msg')?.textContent ?? ''));
    expect(await page.inputValue('#u')).toBe('');
    await pop.close();

    // The first test built a resume on this posting; its form is the page under it.
    pop = await press(`${JOB_URL}/apply`);
    await Promise.all([pop.waitForEvent('close'), pop.click('#fill').catch(() => undefined)]);
    await page.getByText('Ready for your review').waitFor();
    expect(await page.inputValue('#fn')).toBe('Maria');
    expect(await page.inputValue('#em')).toBe('maria.lopez@example.com');
    expect(await page.$eval('#cv', (i: HTMLInputElement) => i.files?.[0]?.name)).toBe('Jordan_Rivera_Resume.pdf');
    expect(await page.inputValue('#why')).toBe('');
    expect(await page.getByText(/favorite robot\?:/).count()).toBe(1);
    // Beside the application, nothing is touched, and nothing is sent.
    expect(await page.inputValue('#nl')).toBe('');
    expect(await page.inputValue('#where')).toBe('');
    expect(await page.evaluate(() => document.body.dataset['sent'])).toBeUndefined();
    expect(await page.getByText(/Look for boxes it missed/).count()).toBe(1);

    // Pressed again: the same panel, not a second one.
    await page.bringToFront();
    pop = await ctx.newPage();
    await pop.goto(`chrome-extension://${extId}/popup.html`);
    await pop.evaluate(async (u) => {
      const [t] = await chrome.tabs.query({ url: u });
      chrome.tabs.query = (async () => [t]) as unknown as typeof chrome.tabs.query;
    }, `${JOB_URL}/apply`);
    await Promise.all([pop.waitForEvent('close'), pop.click('#fill').catch(() => undefined)]);
    await page.getByText('Ready for your review').waitFor();
    expect(await page.locator('applypilot-filler').count()).toBe(1);
  });

  it('fills a form that sits in a frame, or opens it in its own tab, and shows the button by itself where allowed', async () => {
    const popFor = async (url: string) => {
      const page = await ctx.newPage();
      await page.goto(url);
      const pop = await ctx.newPage();
      await pop.goto(`chrome-extension://${extId}/popup.html`);
      await pop.evaluate(async (u) => {
        const [t] = await chrome.tabs.query({ url: u });
        chrome.tabs.query = (async () => [t]) as unknown as typeof chrome.tabs.query;
      }, url);
      return { page, pop };
    };
    // A company's own page around a Greenhouse form.
    const a = await popFor('https://jobs.example.com/greenhouse');
    await Promise.all([a.pop.waitForEvent('close'), a.pop.click('#fill').catch(() => undefined)]);
    const frame = a.page.frameLocator('iframe');
    await frame.getByText('Ready for your review').waitFor();
    expect(await frame.locator('#fn').inputValue()).toBe('Maria');

    // A frame the extension can't read: its form opens in a tab of its own, where Fill works.
    const b = await popFor('https://jobs.example.com/icims');
    await b.pop.click('#fill');
    await b.pop.getByText(/frame from careers-acme\.icims\.com/).waitFor();
    const [own] = await Promise.all([ctx.waitForEvent('page'), b.pop.click('#open-frame').catch(() => undefined)]);
    await own.waitForURL('https://careers-acme.icims.com/jobs/1/candidate');

    // Allowed on job sites: the button is there without the popup, and nothing is filled until she presses it.
    const c = await ctx.newPage();
    await c.goto('https://acme.bamboohr.com/careers/1');
    await c.getByRole('button', { name: 'Fill with ApplyPilot' }).waitFor();
    expect(await c.inputValue('#fn')).toBe('');
    // Not allowed there: no button.
    expect(await own.locator('applypilot-filler').count()).toBe(0);
    const pop = await ctx.newPage();
    await pop.goto(`chrome-extension://${extId}/popup.html`);
    expect(await pop.isVisible('#sites')).toBe(true);
  });
});
