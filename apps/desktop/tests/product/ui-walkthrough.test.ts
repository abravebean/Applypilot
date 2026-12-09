import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Browser, Page } from 'playwright';
import { startProductApp, type ProductApp } from '../../src/product/app.ts';
import { mappedBrowser, nurseFetch, startMockForms } from './helpers.ts';

/**
 * The whole product as a new user sees it, driven through the app's own screens: a registered nurse
 * who has never met the developer installs nothing else, opens ApplyPilot, uploads a Word resume,
 * answers her questions, names a company, finds jobs, approves, does a practice run, looks it over,
 * sends, and finishes the one form that needs her with assist mode.
 *
 * Set SCREENSHOTS=<folder> to save a numbered screenshot of every step (the demo walkthrough).
 * Everything runs against local fakes: nothing leaves this computer.
 */
const SHOTS = process.env['SCREENSHOTS'] ? resolve(process.env['SCREENSHOTS']) : null;

describe('UI walkthrough: a nurse goes from first launch to sent applications, alone', () => {
  let app: ProductApp;
  let forms: Awaited<ReturnType<typeof startMockForms>>;
  let ui: Browser;
  let page: Page;
  const browsers: Browser[] = [];
  let assistBrowser: Browser | undefined;
  let n = 0;

  const shot = async (name: string) => {
    if (!SHOTS) return;
    await page.waitForTimeout(150); // let the page settle (fonts, toasts)
    await page.screenshot({ path: join(SHOTS, `${String(++n).padStart(2, '0')}-${name}.png`), fullPage: false });
  };
  const runAndWait = async (button: string, timeout = 120_000) => {
    await page.click(button);
    await page.waitForSelector('#run-panel .run-status', { timeout: 10_000 }).catch(() => {});
    await page.waitForFunction(() => !document.querySelector('#run-panel .run-status'), null, { timeout });
  };

  beforeAll(async () => {
    if (SHOTS) mkdirSync(SHOTS, { recursive: true });
    forms = await startMockForms();
    app = await startProductApp({
      root: mkdtempSync(join(tmpdir(), 'applypilot-ui-')),
      fetchImpl: nurseFetch(),
      minIntervalMs: 0,
      pacingSeconds: [0, 0],
      launchBrowser: async () => {
        const b = await mappedBrowser(forms.port);
        browsers.push(b);
        return b;
      },
      launchAssist: async () => {
        assistBrowser = await mappedBrowser(forms.port);
        browsers.push(assistBrowser);
        return assistBrowser.newContext();
      },
    });
    ui = await mappedBrowser(forms.port);
    page = await ui.newPage({ viewport: { width: 1360, height: 860 } });
    page.on('pageerror', (err) => {
      throw err;
    });
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await ui?.close();
    for (const b of browsers) await b.close().catch(() => {});
    forms?.server.close();
  });

  it('first launch shows setup, not an empty dashboard', async () => {
    await page.goto(app.url);
    await page.waitForSelector('form[data-wiz="1"]');
    expect(await page.textContent('#page-title')).toBe('Welcome to ApplyPilot');
    expect(await page.isVisible('nav')).toBe(false); // nothing to navigate to yet
    await shot('welcome');
  });

  it('reads her Word resume and shows exactly what it found', async () => {
    await page.setInputFiles('#drop input[type=file]', 'tests/fixtures/resumes/maria-lopez-rn.docx');
    await page.click('form[data-wiz="1"] button[type=submit]');
    await page.waitForSelector('form[data-wiz="2"]');
    expect(await page.inputValue('[name=firstName]')).toBe('Maria');
    expect(await page.inputValue('[name=titles]')).toMatch(/Registered Nurse/);
    expect(await page.isChecked('[name=qa]')).toBe(false); // the QA rules are opt-in
    await page.fill('[name=titles]', 'Registered Nurse, RN');
    await page.fill('[name=nearby]', 'Aurora, Lakewood');
    await page.fill('[name=industries]', 'healthcare, hospital');
    await page.uncheck('[name=remote]');
    await shot('resume-read');
    await page.click('form[data-wiz="2"] button[type=submit]');
  });

  it('asks the questions only she can answer, with demographic questions declined', async () => {
    await page.waitForSelector('form[data-wiz="3"]');
    for (const [name, v] of [['authorized', 'yes'], ['sponsorship', 'no'], ['over18', 'yes'], ['background', 'yes'], ['relocate', 'no']]) {
      await page.check(`[name=${name}][value=${v}]`);
    }
    await page.check('[name=arr][value=onsite]');
    await page.check('[name=consent]');
    await shot('your-answers');
    await page.click('form[data-wiz="3"] button[type=submit]');
  });

  it('finds a company job board from its name and finishes setup', async () => {
    await page.waitForSelector('form[data-wiz="4"]');
    await page.fill('[name=companies]', 'Denver Health\nNowhere Clinic Group');
    await page.click('[data-lookup]');
    await page.waitForSelector('.lookups');
    expect(await page.textContent('.lookups')).toMatch(/Denver Health.*Greenhouse.*Nowhere Clinic Group.*not found/s);
    await shot('companies');
    await page.click('form[data-wiz="4"] button[type=submit]');
    await page.waitForSelector('#run-panel');
    expect(await page.textContent('#page-title')).toBe('Hi, Maria');
    expect(await page.isDisabled('[data-run=apply]')).toBe(true); // locked until a practice run is looked over
    await shot('dashboard-first-time');
  });

  it('Find jobs: finds, scores and builds a one-page resume for each match', async () => {
    await runAndWait('[data-run=search]');
    expect(await page.textContent('#run-panel')).toMatch(/2 new jobs found · 2 matches · 2 resumes ready/);
    await page.waitForSelector('.match');
    await shot('jobs-found');
  });

  it('opening a job shows why it fits, and she approves both nurse jobs', async () => {
    await page.goto(`${app.url}/#/jobs`);
    await page.waitForSelector('#jobs-table [data-job]');
    const ids = await page.$$eval('#jobs-table [data-job]', (els) => [...new Set(els.map((e) => (e as HTMLElement).dataset['job']!))]);
    expect(ids).toHaveLength(2);
    for (const [i, id] of ids.entries()) {
      await page.click(`#jobs-table [data-job="${id}"]`);
      await page.waitForSelector('#drawer:not([hidden]) .drawer-title');
      if (i === 0) {
        expect(await page.textContent('#drawer')).toMatch(/Why it fits/);
        expect(await page.textContent('#drawer')).toMatch(/ACLS.*BLS.*Epic EHR/s); // her skills, written the way she writes them
        await shot('job-detail');
      }
      if (await page.isVisible('#drawer [data-action=approve]')) {
        await page.click('#drawer [data-action=approve]');
        await page.waitForSelector('#drawer [data-action=reset], #drawer [data-assist-job]');
      }
      await page.click('#drawer [data-close]');
    }
  });

  it('practice run fills the forms without sending, then she looks it over', async () => {
    await page.goto(`${app.url}/#/overview`);
    await page.waitForSelector('#run-panel');
    await runAndWait('[data-run=dry-run]');
    expect(await page.textContent('#run-panel')).toMatch(/Practice run: 1 forms filled completely \(nothing sent\) · 1 need you/);
    await shot('practice-run');
    // Every answer and a screenshot of the filled form are on the job.
    await page.goto(`${app.url}/#/activity`);
    await page.waitForSelector('#view');
    await page.goto(`${app.url}/#/jobs`);
    await page.click('#jobs-table [data-job]');
    await page.waitForSelector('#drawer:not([hidden]) .drawer-title');
    await page.waitForSelector('#drawer details.table-toggle');
    await page.click('#drawer details.table-toggle summary');
    await shot('practice-run-answers');
    await page.click('#drawer [data-close]');
    await page.goto(`${app.url}/#/overview`);
    await page.click('[data-reviewed]');
    await page.waitForFunction(() => !(document.querySelector('[data-run=apply]') as HTMLButtonElement).disabled);
  });

  it('Send applications submits the complete one and leaves the other for her', async () => {
    await runAndWait('[data-run=apply]');
    expect(await page.textContent('#run-panel')).toMatch(/1 applications sent · 1 need you/);
    await shot('sent');
  });

  it('assist: opens the remaining form, tells her what is left, and records it when she submits', async () => {
    await page.goto(`${app.url}/#/review`);
    await page.goto(`${app.url}/#/jobs`);
    await page.waitForSelector('#jobs-table [data-job]');
    const medSurg = await page.$eval('#jobs-table', (t) => {
      const row = [...t.querySelectorAll('[data-job]')].find((r) => /Medical Surgical/.test(r.textContent ?? ''));
      return (row as HTMLElement).dataset['job']!;
    });
    await page.click(`#jobs-table [data-job="${medSurg}"]`);
    await page.waitForSelector('#drawer [data-assist-job]');
    await page.click('#drawer [data-assist-job]');
    await page.waitForSelector('.assist-box', { timeout: 60_000 });
    expect(await page.textContent('.assist-box')).toMatch(/Answer: Describe a bug you found recently.*Answer: Years of experience/s);
    await shot('assist-open');
    // She finishes the form in the browser window ApplyPilot opened.
    const form = assistBrowser!.contexts()[0]!.pages().at(-1)!;
    await form.fill('#bug', 'A pump alarm that reset after shift change; reported it to biomed.');
    await form.fill('#yrs', '4');
    await form.click('button[type=submit], input[type=submit]');
    await page.waitForFunction(() => /Recorded as applied/.test(document.querySelector('#run-panel')?.textContent ?? ''), null, { timeout: 30_000 });
    await shot('assist-recorded');
  }, 120_000);

  it('applications are tracked for interviews and offers', async () => {
    await page.goto(`${app.url}/#/applications`);
    await page.waitForSelector('[data-status-for]');
    expect(await page.$$eval('[data-status-for]', (e) => e.length)).toBe(2);
    await shot('applications');
    await page.goto(`${app.url}/#/settings`);
    await page.waitForSelector('[data-save-key]');
    expect(await page.textContent('#view')).toMatch(/Denver Health/);
    await shot('settings');
  });
}, 600_000);
