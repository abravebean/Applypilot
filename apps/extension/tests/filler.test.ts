import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright';
import { scanForm } from '@applypilot/core/apply/form-scan.ts';
import nspell from 'nspell';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { findTypos } from '@applypilot/core/apply/spelling.ts';
import { forget, remember, questionKey, withPlainHighSchool } from '@applypilot/core/apply/remembered.ts';
import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { markApplied } from '../src/applications.ts';
import { fillPayload, type FillPayload } from '../src/fill-context.ts';
import { refreshFeed } from './seed-feed.ts';
import { getConfig, saveSetup } from '../src/profile.ts';
import { memoryKV } from '../src/store.ts';
import { boardFetch, nurseSetup } from './helpers.ts';

/**
 * The built form filler (dist/content/filler.js) on the runner's local mock forms, with the extension's
 * messaging stubbed by a payload the real background code built. Never a real employer page.
 */
const FORMS = resolve('../runner/tests/fixtures/forms');
const SCRIPT = resolve('dist/content/filler.js');
const JOB_URL = 'https://job-boards.greenhouse.io/denverhealth/jobs/101';

/** The school on the made-up nurse's resume, as each mock form shows it. It gives no year, so none is filled. */
const SCHOOLS = [['Community College of Denver', 'Associates']];
const ADDED_SCHOOLS = [['Community College of Denver', "Associate's Degree", '', '']];
/** The word list the extension carries, read here the way the background reads it. */
const DICTIONARY = dirname(createRequire(import.meta.url).resolve('dictionary-en'));
const speller = nspell(readFileSync(join(DICTIONARY, 'index.aff'), 'utf8'), readFileSync(join(DICTIONARY, 'index.dic'), 'utf8'));

describe('form filler on mock forms', () => {
  let browser: Browser;
  let ready: Extract<FillPayload, { ok: true }>;
  let applied: FillPayload;

  beforeAll(async () => {
    const kv = memoryKV();
    await saveSetup(kv, await nurseSetup());
    await refreshFeed(kv, (await getConfig(kv))!, new PoliteHttp({ userAgent: 't', minIntervalMs: 0, fetchImpl: boardFetch() }));
    ready = (await fillPayload(kv, JOB_URL)) as typeof ready;
    await markApplied(kv, ready.job!.id);
    applied = await fillPayload(kv, JOB_URL);
    browser = await chromium.launch(process.env['CHROME_PATH'] ? { executablePath: process.env['CHROME_PATH'] } : {});
  });
  afterAll(async () => browser?.close());

  /** Opens a mock form with the filler loaded; `payload` is what the background answers. */
  async function open(form: string, payload: FillPayload, tailored: unknown = null): Promise<Page & { sent: unknown[] }> {
    const page = (await browser.newPage()) as Page & { sent: unknown[] };
    page.sent = [];
    await page.exposeFunction('__apSent', (m: unknown) => void page.sent.push(m));
    await page.exposeFunction('__apSpell', (texts: string[]) => texts.map((t) => findTypos(t, speller)));
    await page.addInitScript(([p, made]) => {
      (window as unknown as { chrome: unknown }).chrome = {
        runtime: {
          sendMessage: async (m: { type: string }) => {
            (window as unknown as { __apSent: (m: unknown) => void }).__apSent(m);
            if (m.type === 'ap-spell') return (window as unknown as { __apSpell: (t: unknown) => unknown }).__apSpell((m as unknown as { texts: unknown }).texts);
            return m.type === 'ap-fill' ? p : m.type === 'ap-tailor' ? made : ['ap-following', 'ap-opened'].includes(m.type) ? null : { ok: true };
          },
        },
      };
    }, [payload, tailored] as const);
    const [file, query] = form.split('?');
    await page.goto(pathToFileURL(resolve(FORMS, file!)).href + (query ? `?${query}` : ''));
    await page.addScriptTag({ path: SCRIPT });
    return page;
  }
  const keptIn = (page: { sent: unknown[] }) => page.sent.filter((m) => (m as { type: string }).type === 'ap-remember');
  const fillButton = (page: Page) => page.getByRole('button', { name: 'Fill with ApplyPilot' });

  it('fills a Greenhouse form from her answers, attaches her tailored resume, and never submits', async () => {
    const page = await open('greenhouse.html', ready);
    await fillButton(page).click();
    // A moment's wait after each list (for pages that draw more questions): seven lists take over a second.
    await expect.poll(() => page.getByText('Ready for your review').count(), { timeout: 5000 }).toBe(1);
    expect(await page.inputValue('#first_name')).toBe('Maria');
    expect(await page.inputValue('#email')).toBe('maria.lopez@example.com');
    expect(await page.$eval('#q_auth', (s: HTMLSelectElement) => s.selectedOptions[0]!.text)).toBe('Yes');
    expect(await page.$eval('#q_spon', (s: HTMLSelectElement) => s.selectedOptions[0]!.text)).toBe('No');
    expect(await page.$eval('#gender', (s: HTMLSelectElement) => s.selectedOptions[0]!.text)).toBe('Decline To Self Identify');
    expect(await page.$eval('#resume', (i: HTMLInputElement) => i.files?.[0]?.name)).toBe('Maria_Lopez_Resume.pdf');
    expect(await page.$eval('#resume', (i: HTMLInputElement) => i.files?.[0]?.size)).toBeGreaterThan(1000);
    expect(await page.evaluate(() => document.body.dataset['submitted'])).toBeUndefined();
    await expect.poll(() => page.getByText(/never submits/).count()).toBe(1);
    await page.close();
  });

  it.each(['Accepted: .pdf,.doc,.docx', 'File types:.pdf', 'Drop a file here (.doc,.docx,.pdf)'])('a file box that lists its file types has no file yet (%s)', async (hint) => {
    const page = await open('greenhouse.html', ready);
    await page.$eval('#resume', (i, h) => i.insertAdjacentHTML('afterend', `<small>${h}</small>`), hint);
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Ready for your review').count(), { timeout: 5000 }).toBe(1);
    expect(await page.$eval('#resume', (i: HTMLInputElement) => i.files?.[0]?.name)).toBe('Maria_Lopez_Resume.pdf');
    await page.close();
  });

  it('a press made by the page’s own script fills nothing; the person’s press does', async () => {
    const page = await open('greenhouse.html', ready);
    await fillButton(page).waitFor();
    const asked = () => page.sent.some((m) => (m as { type: string }).type === 'ap-fill');
    await page.evaluate(() => {
      const b = document.querySelector('applypilot-filler')!.shadowRoot!.querySelector('button')!;
      b.click();
      b.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    });
    await page.waitForTimeout(300);
    expect(asked()).toBe(false);
    expect(await page.inputValue('#first_name')).toBe('');
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Ready for your review').count(), { timeout: 5000 }).toBe(1);
    expect(await page.inputValue('#first_name')).toBe('Maria');
    await page.close();
  });

  /** The questions the filler sees: label, type, required. */
  const seen = (page: Page) => page.evaluate(scanForm).then((l) => l.map((f) => `${f.label} | ${f.type}${f.required ? ' | required' : ''}`));

  it('finds the resume box on BambooHR by the words above it, and leaves the other file boxes', async () => {
    const page = await open('bamboohr.html', ready);
    expect(await seen(page)).toEqual(['First Name | text | required', 'Last Name | text | required', 'Cover Letter | file', 'Resume | file | required', 'Date Available | date', 'Please upload your college transcript. | file | required']);
    await fillButton(page).click();
    await expect.poll(() => page.getByText(/need(s)? you/).count()).toBe(1);
    expect(await page.$eval('#resume', (i: HTMLInputElement) => i.files?.[0]?.name)).toBe('Maria_Lopez_Resume.pdf');
    expect(await page.$eval('#transcript', (i: HTMLInputElement) => i.files?.length)).toBe(0);
    expect(await page.inputValue('#avail')).toMatch(/^\d\d\/\d\d\/\d{4}$/); // two weeks' notice from today
    await page.close();
  });

  it('reads Breezy questions from the heading, without hidden stars and error messages', async () => {
    const page = await open('breezy.html', ready);
    expect(await seen(page)).toEqual([
      'Full Name | text | required', 'Resume | file | required', 'Experience Summary | textarea', 'Are you authorized to work in the United States? | radio | required',
      'Which stations have you run? | text | required', 'I agree to receive text messages from Acme | checkbox',
    ]);
    await fillButton(page).click();
    await expect.poll(() => page.getByText(/need(s)? you/).count()).toBe(1);
    expect(await page.isChecked('input[value="Yes"]')).toBe(true);
    expect(await page.inputValue('#stations')).toBe('');
    expect(await page.isChecked('#sms')).toBe(false);
    await page.close();
  });

  it('reads JazzHR, Recruitee and Teamtailor questions', async () => {
    const page = await open('jazzhr.html', ready);
    expect(await seen(page)).toEqual([
      'First Name | text | required', 'Will you now or in the future require sponsorship for employment visa status? | select | required', 'Are you legally eligible for employment in the U.S.? | select | required',
      'How did you find out about this job? | checkbox | required', 'Do you like honey? | radio | required', 'Email | email | required',
    ]);
    await fillButton(page).click();
    await expect.poll(() => page.getByText(/need(s)? you/).count()).toBe(1);
    expect(await page.$eval('#q1', (s: HTMLSelectElement) => s.selectedOptions[0]!.text)).toBe('No');
    expect(await page.$eval('#q2', (s: HTMLSelectElement) => s.selectedOptions[0]!.text)).toBe('Yes');
    expect(await page.isChecked('#c0')).toBe(false);
    expect(await page.inputValue('#em')).toBe('maria.lopez@example.com');
    await page.close();
  });

  it('picks from lists opened by a button, and leaves the robot trap empty (BambooHR)', async () => {
    const page = await open('bamboohr-lists.html', ready);
    await fillButton(page).click();
    await page.getByText('Ready for your review').waitFor();
    const shown = await page.$$eval('.f .v', (els) => els.map((e) => e.textContent));
    expect(shown).toEqual(['Colorado', 'United States', '–Select–']);
    expect(await page.inputValue('#nick')).toBe('');
    expect(await page.locator('[role=listbox]').count()).toBe(0);
    expect(await page.getByText(/^Favorite Color:/).count()).toBe(1);
    // Her own pick from such a list is kept when Fill runs again.
    await page.click('[data-menu-id=m3]');
    await page.locator('[role=option]', { hasText: 'Blue' }).click();
    await page.getByRole('button', { name: 'Close' }).click();
    await fillButton(page).click();
    await page.getByText(/Kept 1 answer .*Favorite Color/).waitFor({ state: 'attached' });
    expect(await page.textContent('.f:nth-of-type(6) .v')).toBe('Blue');
    expect(await page.evaluate(() => document.body.dataset['submitted'])).toBeUndefined();
    await page.close();
  });

  it('puts a phone number and a start date asked for in three boxes in all three, and leaves an old job’s date', async () => {
    const able = structuredClone(ready);
    Object.assign((able.config.answers as unknown as { availability: object }).availability, { notice_period_weeks: 2 });
    const page = await open('split-boxes.html', able);
    await fillButton(page).click();
    await page.getByText('Ready for your review').waitFor({ timeout: 20_000 });
    const digits = able.config.profile.contact.phone!.replace(/\D/g, '').slice(-10);
    expect(await page.$$eval('#ph input', (els) => els.map((e) => (e as HTMLInputElement).value).join('-'))).toBe(`${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`);
    const start = await page.$$eval('#start select', (els) => els.map((e) => (e as HTMLSelectElement).value));
    expect(start.every(Boolean)).toBe(true);
    expect(await page.$$eval('#old select', (els) => els.map((e) => (e as HTMLSelectElement).value))).toEqual(['', '', '']);
    await page.close();
  });

  it('reads a long list to its end when it draws only the rows on screen, or loads more on scrolling', async () => {
    const page = await open('long-lists.html', ready);
    await fillButton(page).click();
    await page.getByText('Ready for your review').waitFor({ timeout: 20_000 });
    // Colorado is the 6th state, off screen at first; the United States comes with the last of three loads.
    expect(await page.$$eval('.f .v', (els) => els.map((e) => e.textContent))).toEqual(['Colorado', 'United States', '–Select–']);
    expect(await page.locator('[role=listbox]').count()).toBe(0);
    await page.close();
  });

  it('fills a Workday step: lists, names kept on leaving the box, and each job from her resume', async () => {
    const page = await open('workday-steps.html', ready);
    await fillButton(page).click();
    await page.getByText('Ready for your review').waitFor({ timeout: 20_000 });
    expect(await page.evaluate(() => (window as unknown as { kept: Record<string, string> }).kept)).toMatchObject({ fn: 'Maria', ln: 'Lopez' });
    expect(await page.textContent('#st')).toBe('Colorado');
    expect(await page.textContent('#sp')).toBe('No');
    // Typed words would be dropped there: it is left for her.
    expect(await page.inputValue('#source--source')).toBe('');
    const jobs = ready.config.master.experience;
    const got = await page.$$eval('#jobs > div', (els) =>
      els.map((e) => {
        const v = (q: string) => e.querySelector<HTMLInputElement>(q)!.value;
        return { title: v('[id$="--jobTitle"]'), company: v('[id$="--companyName"]'), month: v('[id*="--startDate"][id*=Month]'), year: v('[id*="--startDate"][id*=Year]'), endYear: v('[id*="--endDate"][id*=Year]'), now: e.querySelector<HTMLInputElement>('[type=checkbox]')!.checked, text: v('textarea') };
      }),
    );
    expect(got).toEqual(
      jobs.map((j) => ({ title: j.title, company: j.company, month: j.start.split('-')[1] ?? '', year: j.start.split('-')[0], endYear: j.end === 'present' ? '' : j.end.split('-')[0], now: j.end === 'present', text: j.bullets.map((b) => b.text).join('\n') })),
    );
    // Her school too, and the step was not sent on.
    const school = await page.$$eval('#schools > div', (els) => els.map((e) => [e.querySelector<HTMLInputElement>('[id$="--schoolName"]')!.value, e.querySelector('[id$="--degree"]')!.textContent]));
    expect(school).toEqual(SCHOOLS);
    expect(await page.evaluate(() => ({ ...document.body.dataset }))).toEqual({});
    // Again: no job twice.
    await page.getByRole('button', { name: 'Close' }).click();
    await fillButton(page).click();
    await page.getByText('Ready for your review').waitFor({ timeout: 20_000 });
    expect(await page.locator('#jobs > div').count()).toBe(jobs.length);
    expect(await page.locator('#schools > div').count()).toBe(SCHOOLS.length);
    await page.close();
  });

  /** Each past job and school as the form shows it. */
  const entries = (page: Page) =>
    page.evaluate(() => {
      const v = (e: Element, q: string) => e.querySelector<HTMLInputElement>(q)!.value;
      return {
        jobs: [...document.querySelectorAll('#jobs .entry')].map((e) => [v(e, '.title'), v(e, '.company'), v(e, '.sm'), v(e, '.sy'), v(e, '.ey'), e.querySelector<HTMLInputElement>('.now')!.checked, v(e, '.why')]),
        schools: [...document.querySelectorAll('#schools .entry')].map((e) => [v(e, '.school'), v(e, '.degree'), v(e, '.grad'), v(e, '.gpa')]),
      };
    });

  it('adds each job and school of her resume with "Add another", word for word, and nothing twice', async () => {
    const page = await open('add-another.html', ready);
    await fillButton(page).click();
    await page.getByText('Ready for your review').waitFor({ timeout: 30_000 });
    const got = await entries(page);
    expect(got.jobs).toEqual(
      ready.config.master.experience.map((j) => [j.title, j.company, String(Number(j.start.split('-')[1] ?? '') || ''), j.start.split('-')[0], j.end === 'present' ? '' : j.end.split('-')[0], j.end === 'present', '']),
    );
    if (process.env['SCREENSHOTS']) await page.screenshot({ path: resolve(process.env['SCREENSHOTS'], 'add-another.png'), fullPage: true });
    expect(got.schools).toEqual(ADDED_SCHOOLS);
    // References ask the same words about other people.
    expect(await page.inputValue('#refs input')).toBe(''); // a reference's name is not hers
    expect(await page.inputValue('#ref-title')).toBe('');
    expect(await page.inputValue('#ref-company')).toBe('');
    expect(await page.evaluate(() => ({ ...document.body.dataset }))).toEqual({});
    await page.getByRole('button', { name: 'Close' }).click();
    await fillButton(page).click();
    await page.getByText('Ready for your review').waitFor({ timeout: 30_000 });
    expect(await entries(page)).toEqual(got);
    await page.close();
  }, 60_000);

  it('presses Add on a Workday "My Experience" step and picks her school, certification, skills and website from its lists', async () => {
    const withSite = structuredClone(ready);
    withSite.config.profile.contact.portfolio_url = 'https://marialopez.example/nursing';
    const page = await open('workday-experience.html', withSite);
    const state = () =>
      page.evaluate(() => {
        const picked = (root: Element) => [...root.querySelectorAll('[data-automation-id="selectedItem"]')].map((p) => p.textContent);
        const blocks = (id: string) => [...document.querySelectorAll(`#${id} > div`)];
        return {
          jobs: blocks('jobs').map((b) => (b.querySelector('input[name="jobTitle"]') as HTMLInputElement).value),
          schools: blocks('schools').map((b) => [picked(b.querySelector('[data-automation-id="formField-schoolName"]')!), b.querySelector('button[id$="--degree"]')!.textContent, picked(b.querySelector('[data-automation-id="formField-fieldOfStudy"]')!), (b.querySelector('[id$="--gradeAverage"]') as HTMLInputElement).value]),
          certs: blocks('certs').map((b) => [picked(b), (b.querySelector('[id$="--certificationNumber"]') as HTMLInputElement).value]),
          langs: blocks('langs').length,
          skills: picked(document.querySelector('[data-automation-id="formField-skills"]')!),
          typed: [...document.querySelectorAll<HTMLInputElement>('[data-automation-id="searchBox"]')].map((i) => i.value).filter(Boolean),
          sites: blocks('sites').map((b) => (b.querySelector('[id$="--url"]') as HTMLInputElement).value),
          uploads: (window as unknown as { uploads?: string[] }).uploads ?? [],
          deleted: (window as unknown as { deleted?: string[] }).deleted ?? [],
          pressed: { ...document.body.dataset },
        };
      });
    await fillButton(page).click();
    await page.getByText('Ready for your review').waitFor({ timeout: 90_000 });
    const got = await state();
    if (process.env['SCREENSHOTS']) await page.screenshot({ path: resolve(process.env['SCREENSHOTS'], 'workday-experience.png'), fullPage: true });
    expect(got).toEqual({
      jobs: ['Registered Nurse, Telemetry', 'Registered Nurse, Medical-Surgical'], // the site read them from her resume: not added again
      schools: [[['Community College of Denver'], 'Associates', ['Nursing'], '']],
      certs: [[['ACLS'], '']], // "BLS" and her RN license are not in the list by those names: no guess, no empty box left
      langs: 0, // her resume names no language
      skills: ['Telemetry Monitoring', 'IV Therapy', 'Wound Care'], // "Epic EHR" is not "Epic", and the lone "Pyxis MedStation Repair" is not her Pyxis: taken out again
      typed: [],
      sites: ['https://marialopez.example/nursing'],
      uploads: [], // her resume is on the page already
      deleted: ['cert', 'cert'],
      pressed: {},
    });
    await page.getByText(/Skills: picked 3 of your resume’s 7/).waitFor({ timeout: 5_000 });
    await page.getByText(/Languages: add yours/).waitFor({ timeout: 5_000 });
    await page.getByText(/Certifications: Colorado RN License/).waitFor({ timeout: 5_000 });
    if (process.env['SCREENSHOTS']) await page.screenshot({ path: resolve(process.env['SCREENSHOTS'], 'workday-experience-panel.png') });
    await page.getByRole('button', { name: 'Close' }).click();
    await fillButton(page).click();
    await page.getByText('Ready for your review').waitFor({ timeout: 90_000 });
    expect({ ...(await state()), deleted: got.deleted }).toEqual(got);
    await page.close();
  }, 200_000);

  it('adds the languages she picked in setup, as well as she said she knows them, and nothing more', async () => {
    const speaks = structuredClone(ready);
    Object.assign(speaks.config.answers, { languages: [{ language: 'English', level: 'native' }, { language: 'Spanish', level: 'conversational' }, { language: 'French' }, { language: 'Quechua', level: 'basic' }] });
    const page = await open('workday-experience.html', speaks);
    await fillButton(page).click();
    await page.getByText('Ready for your review').waitFor({ timeout: 90_000 });
    const got = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('#langs > div')].map((b) => [...['language', 'overall', 'reading'].map((k) => b.querySelector(`button[id$="--${k}"]`)!.textContent), (b.querySelector('[id$="--native"]') as HTMLInputElement).checked]),
      );
    const want = [
      ['English', 'Fluent', 'Select One', true], // how well she reads it was not asked: hers
      ['Spanish', 'Intermediate', 'Select One', false],
      ['French', 'Select One', 'Select One', false], // she did not say how well
    ];
    expect(await got()).toEqual(want);
    await page.getByText(/Languages: Quechua: this form’s list doesn’t have it/).waitFor({ timeout: 5_000 });
    await page.getByRole('button', { name: 'Close' }).click();
    await fillButton(page).click();
    await page.getByText('Ready for your review').waitFor({ timeout: 90_000 });
    expect(await got()).toEqual(want);
    await page.close();
  }, 200_000);

  it.each(['paylocity-apply.html', 'paylocity-apply.html?empty'])('copies jobs and school into Paylocity\'s boxes, keeps her own address out of the employer\'s, and fills the next step (%s)', async (form) => {
    const page = await open(form, ready);
    const value = (id: string) => page.evaluate((i) => (document.getElementById(i) as HTMLInputElement).value, id);
    const list = (id: string) => page.evaluate((i) => document.getElementById(i)!.querySelector('.rw-input')!.textContent, id);
    const shownIn = (id: string) => page.evaluate((i) => document.getElementById(`${i}-select-wrapper`)!.querySelector('.shown')!.textContent, id);
    const state = async () => ({
      jobs: await Promise.all([0, 1].map(async (k) => [
        await value(`workHistory.companyName.${k}`), await value(`workHistory.position.${k}`), await value(`txt-workHistory-startDate-${k}`), await value(`txt-workHistory-endDate-${k}`),
        await value(`public-candidate-work-history-address-${k}-city`), await shownIn(`public-candidate-work-history-address-${k}-us-state`),
        await value(`workHistory.companyPhone.${k}`), await value(`public-candidate-work-history-address-${k}-address-1`), await value(`public-candidate-work-history-address-${k}-zip`), await list(`workHistory.mayWeContactSupervisor.${k}`),
      ])),
      school: [await value('educationHistory.name.0'), await value('educationHistory.areaOfStudy.0'), await list('educationHistory.type.0'), await list('educationHistory.didYouGraduate.0')],
      count: await page.evaluate(() => [document.querySelectorAll('#jobs > .panel').length, document.querySelectorAll('#schools > .panel').length]),
    });
    await fillButton(page).click();
    await page.getByText('Ready for your review').waitFor({ timeout: 60_000 });
    const got = await state();
    expect(got).toEqual({
      jobs: [
        // The employer's phone, street and ZIP are not on her resume: hers to add, never her own.
        ['St. Brigid Medical Center', 'Registered Nurse, Telemetry', '06/2023', '', 'Denver', 'Colorado', '', '', '', '--'],
        ['Front Range Community Hospital', 'Registered Nurse, Medical-Surgical', '08/2021', '05/2023', 'Aurora', 'Colorado', '', '', '', '--'],
      ],
      school: ['Community College of Denver', 'Nursing', 'College', 'Yes'],
      count: [2, 1],
    });
    expect(await page.evaluate(() => (document.getElementById('workHistory.currentlyWorkingHere.0') as HTMLInputElement).checked)).toBe(true);
    // A list that was opened and closed again keeps its lines in the page: that is no answer.
    expect(await list('info.haveYouAppliedWithUsBefore')).toBe('--');
    await page.getByText(/Have you applied for a job with us before\?.*only you can answer this/).first().waitFor({ timeout: 5_000 });
    await page.getByText(/Company Phone Number \(Registered Nurse, Telemetry/).first().waitFor({ timeout: 5_000 });
    if (process.env['SCREENSHOTS']) await page.screenshot({ path: resolve(process.env['SCREENSHOTS'], 'paylocity.png'), fullPage: true });
    await page.getByRole('button', { name: 'Close' }).click();
    await fillButton(page).click();
    await page.getByText('Ready for your review').waitFor({ timeout: 60_000 });
    expect(await state()).toEqual(got);
    await page.locator('#btn-submit').click();
    await expect.poll(() => page.evaluate(() => ['q1', 'q2'].map((i) => document.getElementById(i)!.querySelector('.rw-input')!.textContent)), { timeout: 15_000 }).toEqual(['Yes', 'No']);
    expect(await value('q3')).toBe('');
    expect(await page.evaluate(() => ({ ...document.body.dataset }))).toEqual({ next: '1' });
    await page.close();
  }, 120_000);

  it('goes through an Oracle application with her: its lists, "Yes" and "No" buttons, and each job and school after she presses its Save', async () => {
    const page = await open('oracle-apply.html?at=2', ready);
    const val = (name: string) => page.evaluate((n) => (document.querySelector(`[name="${n}"]`) as HTMLInputElement).value, name);
    const next = () => page.locator('#next').click();
    await fillButton(page).click();
    await page.getByText('ApplyPilot fills the next page.').waitFor({ timeout: 30_000 });
    expect(await Promise.all(['firstName', 'lastName', 'email', 'phoneNumber', 'country', 'city', 'state'].map(val))).toEqual(['Maria', 'Lopez', 'maria.lopez@example.com', '303-555-0188', 'United States', 'Denver', 'CO']);
    expect(await page.$eval('#attachment-upload-50', (i: HTMLInputElement) => i.files?.[0]?.name)).toBe('Maria_Lopez_Resume.pdf');
    await next();
    // A page with nothing but "Add" buttons: one school and one job are opened, and each waits for her to keep it.
    await page.getByText(/Work experience: check it, then press “Add Experience” there\. Fill adds the next one after that\./).waitFor({ timeout: 30_000 });
    expect(await val('educationalEstablishment')).toBe('Community College of Denver');
    expect(await val('contentItemId')).toBe("Associate's Degree");
    if (process.env['SCREENSHOTS']) await page.screenshot({ path: resolve(process.env['SCREENSHOTS'], 'oracle.png'), fullPage: true });
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => document.body.dataset['saves'])).toBeUndefined();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => page.evaluate(() => document.querySelectorAll('.apply-flow-profile-item-tile').length)).toBe(1);
    await page.getByText('Ready for your review').waitFor({ timeout: 30_000 });
    // The school's boxes are closed; keeping the first job brings the second.
    await page.locator('[data-kind="job"] .save-btn').click();
    await expect.poll(() => page.evaluate(() => (document.querySelector('[name="jobTitle"]') as HTMLInputElement | null)?.value), { timeout: 30_000 }).toBe('Registered Nurse, Medical-Surgical');
    await page.getByText('Ready for your review').waitFor({ timeout: 30_000 });
    await page.locator('.save-btn').click();
    await page.waitForTimeout(2500);
    expect(await page.locator('.save-btn').count()).toBe(0); // nothing is opened a second time
    const saved = await page.evaluate(() => (window as unknown as { saved: { job: Array<Record<string, unknown>>; school: Array<Record<string, unknown>> } }).saved);
    expect(saved.school.map((x) => [x['contentItemId'], x['educationalEstablishment'], x['major'], x['gpa']])).toEqual([["Associate's Degree", 'Community College of Denver', 'Nursing', '']]);
    expect(saved.job.map((x) => ['jobTitle', 'employerName', 'employerCity', 'month-startDate', 'year-startDate', 'month-endDate', 'year-endDate', 'currentJobFlag'].map((k) => x[k]))).toEqual([
      ['Registered Nurse, Telemetry', 'St. Brigid Medical Center', 'Denver', 'June', '2023', '', '', true],
      ['Registered Nurse, Medical-Surgical', 'Front Range Community Hospital', 'Aurora', 'August', '2021', 'May', '2023', false],
    ]);
    await page.getByText('Ready for your review').waitFor({ timeout: 30_000 });
    await next();
    const pressed = () => page.evaluate(() => [...document.querySelectorAll('.cx-select-pills-container')].map((u) => u.querySelector('[aria-pressed="true"]')?.textContent ?? ''));
    await expect.poll(pressed, { timeout: 15_000 }).toEqual(['Yes', 'No', '', 'Yes']);
    await page.getByText(/1 question needs you/).waitFor({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Evenings' }).click();
    await expect.poll(() => page.getByText(/1 question needs you/).count()).toBe(0);
    await next();
    await expect.poll(() => page.evaluate(() => (document.querySelector('[name="fullName"]') as HTMLInputElement | null)?.value), { timeout: 15_000 }).toBe('Maria Lopez');
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => ({ ...document.body.dataset }))).toEqual({ next: '3', saves: '3' });
    await page.close();
  }, 120_000);

  it("fills a lender's own questions on Oracle, and never writes her name as a relative's", async () => {
    const own = structuredClone(ready);
    const answers = own.config.answers as unknown as { legal: Record<string, unknown>; standing?: Record<string, unknown>; compensation: Record<string, unknown> };
    answers.legal = { ...answers.legal, over_18: true, relative_employed_by_company: false };
    answers.standing = { ...answers.standing, worked_for_employers_before: false };
    answers.compensation = { expected_annual_salary_usd: 80_000, answer_only_if_required: false };
    const page = await open('oracle-apply.html?at=6', own);
    await fillButton(page).click();
    await page.getByText(/1 question needs you/).waitFor({ timeout: 30_000 });
    // The auditor's family question is hers: setup asks about relatives at the company only.
    expect(await page.evaluate(() => [...document.querySelectorAll('.cx-select-pills-container')].map((u) => u.querySelector('[aria-pressed="true"]')?.textContent ?? ''))).toEqual(['Yes', 'No', 'Yes', 'No', 'No', '', 'No']);
    expect(await page.$$eval('textarea[name="box"]', (all) => all.map((t) => (t as HTMLTextAreaElement).value))).toEqual(['N/A', 'N/A', '80000']);
    await page.close();
  }, 60_000);

  it('never takes the boxes for an emailed code, or a trap box, for questions (Oracle)', async () => {
    const page = await open('oracle-apply.html', ready);
    expect(await seen(page)).toEqual(['Email Address | email | required', 'I agree with the terms and conditions | checkbox | required']);
    await page.locator('#next').click();
    expect(await seen(page)).toEqual([]);
    await page.waitForTimeout(900);
    expect(await fillButton(page).count()).toBe(0);
    await page.close();
  });

  it('leaves the jobs alone when one there is not on her resume', async () => {
    const page = await open('add-another.html', ready);
    await page.fill('#jobs .title', 'Lifeguard');
    await fillButton(page).click();
    await page.getByText(/Work experience has entries already/).waitFor({ timeout: 30_000 });
    const got = await entries(page);
    expect(got.jobs).toEqual([['Lifeguard', '', '', '', '', false, '']]);
    expect(got.schools).toEqual(ADDED_SCHOOLS);
    await page.close();
  }, 30_000);

  it('fills every page of a long form as she presses its Next, and never presses Next or Submit', async () => {
    const page = await open('workday-pages.html', ready);
    const next = () => page.locator('#next').click();
    const pageReady = (name: string) => page.getByRole('heading', { name: `Ready for your review: ${name}` }).waitFor({ timeout: 15_000 });
    await fillButton(page).click();
    await page.getByText('ApplyPilot fills the next page.').waitFor({ timeout: 15_000 });
    expect(await page.inputValue('#fn')).toBe('Maria');
    expect(await page.textContent('#st')).toBe('Colorado');
    await page.waitForTimeout(1200);
    expect(await page.textContent('h2')).toBe('My Information'); // it waits for her
    await next();
    await pageReady('My Experience');
    expect(await page.evaluate(() => (window as unknown as { uploads: string[] }).uploads)).toEqual(['Maria_Lopez_Resume.pdf']);
    // Back to change something: her change stays, and the resume does not go in twice.
    await page.click('#back');
    await pageReady('My Information');
    await page.fill('#fn', 'Mia');
    await next();
    await pageReady('My Experience');
    expect(await page.evaluate(() => (window as unknown as { uploads: string[] }).uploads)).toHaveLength(1);
    await page.click('#back');
    await pageReady('My Information');
    expect(await page.inputValue('#fn')).toBe('Mia');
    await next();
    await pageReady('My Experience');
    await next();
    await pageReady('Application Questions');
    expect(await page.textContent('#q1')).toBe('Yes');
    expect(await page.textContent('#q2')).toBe('Select One'); // hers to answer
    expect(await page.getByText(/1 question needs you/).count()).toBe(1);
    await page.locator('#q2').click();
    await page.getByRole('option', { name: 'Owl' }).click();
    await next(); // at once: her answer is read before the page goes
    expect(keptIn(page)).toEqual([{ type: 'ap-remember', answers: [{ label: 'What is your favorite bird?', value: 'Owl' }] }]);
    await pageReady('Voluntary Disclosures');
    expect(await page.textContent('#gender')).toBe('I do not wish to answer');
    await next();
    await pageReady('Self Identify');
    expect(await page.inputValue('#selfName')).toBe('Maria Lopez');
    expect(await page.evaluate(() => ['m', 'd', 'y'].map((id) => Number((document.getElementById(id) as HTMLInputElement).value)))).toEqual([new Date().getMonth() + 1, new Date().getDate(), new Date().getFullYear()]);
    await next();
    await page.getByRole('heading', { name: 'Last page' }).waitFor();
    expect(await page.getByRole('button', { name: 'I submitted it' }).count()).toBe(1);
    await page.waitForTimeout(1000);
    expect(await page.evaluate(() => document.body.dataset['submitted'])).toBeUndefined();
    expect(await page.inputValue('#nl')).toBe(''); // the job alerts box is not the application
    await page.close();
  }, 60_000);

  it('waits at a sign-in page, goes on after it, and stops when she says so', async () => {
    const page = await open('workday-pages.html?at=0&apply', ready);
    await fillButton(page).click();
    await page.getByRole('heading', { name: 'Sign-in page' }).waitFor();
    expect(await page.inputValue('#acc')).toBe('');
    await page.locator('#next').click();
    await page.getByText('ApplyPilot fills the next page.').waitFor({ timeout: 15_000 });
    expect(await page.inputValue('#ln')).toBe('Lopez');
    await page.getByRole('button', { name: 'Stop after this page' }).click();
    await page.locator('#next').click();
    await page.locator('#cv').waitFor();
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => 'uploads' in window)).toBe(false);
    expect(page.sent).toContainEqual({ type: 'ap-unfollow' });
    await page.close();
  }, 30_000);

  it('leaves the work history alone when there is a job of her own in it', async () => {
    const page = await open('workday-steps.html', ready);
    await page.click('#add');
    await page.fill('[id$="--jobTitle"]', 'Lifeguard');
    await fillButton(page).click();
    await page.getByText('Ready for your review').waitFor({ timeout: 20_000 });
    expect(await page.locator('#jobs > div').count()).toBe(1);
    expect(await page.inputValue('[id$="--jobTitle"]')).toBe('Lifeguard');
    expect(await page.inputValue('[id$="--companyName"]')).toBe('');
    await page.close();
  });

  it('fills boxes inside web components', async () => {
    const page = await open('web-components.html', ready);
    await fillButton(page).click();
    await page.getByText('Ready for your review').waitFor();
    expect(await page.$$eval('x-box', (els) => els.map((e) => e.shadowRoot!.querySelector('input')!.value))).toEqual(['Maria', 'Lopez', 'maria.lopez@example.com', '']);
    // She answers it herself: the outline goes, and Fill keeps it.
    await page.locator('x-box input').nth(3).fill('R2-D2');
    await page.locator('x-box input').nth(3).press('End');
    await page.keyboard.type('!');
    await page.getByRole('button', { name: 'Close' }).click();
    await fillButton(page).click();
    await page.getByText(/Kept 1 answer .*Favorite robot/).waitFor({ state: 'attached' });
    expect(await page.locator('x-box input').nth(3).inputValue()).toBe('R2-D2!');
    await page.close();
  });

  it('types what she told Paylocity about a job or school once: her next form there gets it, each with its own employer', async () => {
    const payload = structuredClone(ready);
    payload.config.master.education = [{ line: 'Bright Assembly, Software Development Bootcamp (coursework, full stack projects) Sep 2022 – Mar 2023' }];
    delete (payload.config.answers as { education?: unknown }).education;
    payload.config.master.certifications = ['Basic Life Support (BLS), 2026', 'Registered Nurse, Colorado'];
    const first = await open('paylocity-apply.html', payload);
    const value = (page: Page, id: string) => page.evaluate((i) => (document.getElementById(i) as HTMLInputElement | null)?.value, id);
    const list = (page: Page, id: string) => page.evaluate((i) => document.getElementById(i)?.querySelector('.rw-input')!.textContent, id);
    const box = (page: Page, id: string) => page.locator(`[id="${id}"]`);
    const choose = async (page: Page, id: string, option: string) => {
      await box(page, id).click();
      await box(page, id).getByRole('option', { name: option, exact: true }).click();
    };
    await fillButton(first).click();
    await first.getByText('Ready for your review').waitFor({ timeout: 60_000 });
    // The bootcamp is read from the resume; whether she graduated is hers to say.
    expect([await value(first, 'educationHistory.name.0'), await value(first, 'educationHistory.areaOfStudy.0'), await list(first, 'educationHistory.type.0'), await list(first, 'educationHistory.didYouGraduate.0')]).toEqual(['Bright Assembly', 'Software Development Bootcamp', 'Specialized', '--']);
    expect([await value(first, 'educationHistory.certifications'), await value(first, 'educationHistory.coursework')]).toEqual(['Basic Life Support (BLS), 2026; Registered Nurse, Colorado; BLS; ACLS', '']);
    const typed: Array<[string, string]> = [
      ['workHistory.companyPhone.0', '303-555-0101'], ['public-candidate-work-history-address-0-address-1', '1 Main St'], ['public-candidate-work-history-address-0-county', 'Denver'], ['public-candidate-work-history-address-0-zip', '80202'], ['workHistory.reasonForLeaving.0', 'Looking for growth'],
      ['workHistory.companyPhone.1', '303-555-0102'], ['workHistory.reasonForLeaving.1', 'Moved to another unit'],
      ['public-site-address-address-1', '9 Elm Ave'], ['public-site-address-zip', '80203'], ['public-site-address-county', 'CO'],
    ];
    for (const [id, text] of typed) await box(first, id).fill(text);
    await choose(first, 'workHistory.mayWeContactSupervisor.0', 'No');
    await choose(first, 'educationHistory.didYouGraduate.0', 'No');
    await first.getByRole('button', { name: 'Add Education' }).click();
    // Left empty first, so the form complains under the box in its own words.
    await box(first, 'educationHistory.name.1').focus();
    await box(first, 'educationHistory.areaOfStudy.1').fill('General');
    await box(first, 'educationHistory.name.1').fill('Hill High');
    await first.waitForTimeout(600);
    await box(first, 'educationHistory.name.1').fill('Hill High School');
    await choose(first, 'educationHistory.type.1', 'High School');
    await choose(first, 'educationHistory.didYouGraduate.1', 'Yes');
    await choose(first, 'educationHistory.degree.1', 'High School');
    await choose(first, 'educationHistory.state.1', 'Utah');
    await first.waitForTimeout(600);
    // As the extension's own storage keeps them, in order.
    let remembered = {};
    for (const m of first.sent as Array<{ type: string; label: string; answers: Parameters<typeof remember>[1] }>) remembered = m.type === 'ap-remember' ? remember(remembered, m.answers) : m.type === 'ap-forget' ? forget(remembered, m.label) : remembered;
    const said = Object.values(remembered as ReturnType<typeof remember>).map((r) => `${r.label}: ${r.value}`);
    expect(said).toContain('Street address: 9 Elm Ave');
    expect(said).toContain('ZIP code: 80203');
    expect(said.filter((x) => /^(County: CO|School: |School Name|Degree: |.*is required)/i.test(x))).toEqual([]);
    expect(said.filter((x) => /^School \(/.test(x))).toEqual(['School (Hill High School): Hill High School']);
    expect(said.filter((x) => /Hill High\)/.test(x))).toEqual([]);
    await first.close();

    const next = await open('paylocity-apply.html', { ...payload, remembered });
    await fillButton(next).click();
    await next.getByText('Ready for your review').waitFor({ timeout: 60_000 });
    for (const [id, text] of typed.slice(0, -1)) expect(await value(next, id), id).toBe(text);
    expect(await value(next, 'public-site-address-county')).toBe('');
    expect([await list(next, 'workHistory.mayWeContactSupervisor.0'), await list(next, 'workHistory.mayWeContactSupervisor.1')]).toEqual(['No', '--']);
    expect(await value(next, 'public-candidate-work-history-address-1-address-1')).toBe('');
    const school = async (k: number) => [await value(next, `educationHistory.name.${k}`), await value(next, `educationHistory.areaOfStudy.${k}`), ...(await Promise.all(['type', 'didYouGraduate', 'degree', 'state'].map((p) => list(next, `educationHistory.${p}.${k}`))))];
    expect(await school(0)).toEqual(['Bright Assembly', 'Software Development Bootcamp', 'Specialized', 'No', undefined, '--']);
    expect(await school(1)).toEqual(['Hill High School', 'General', 'High School', 'Yes', 'High School', 'Utah']);
    expect(await next.evaluate(() => document.querySelectorAll('#schools > .panel').length)).toBe(2);
    if (process.env['SCREENSHOTS']) await next.screenshot({ path: resolve(process.env['SCREENSHOTS'], 'paylocity-next.png'), fullPage: true });
    await next.close();

    // Typed on a form before schools were kept with their details, or added on the Fill page.
    const at = '2026-12-31T00:00:00.000Z';
    const plain = (label: string, value: string) => ({ [questionKey(label)]: { label, value, at } });
    const old = withPlainHighSchool({ ...plain('School Name', 'Bright Assembly'), ...plain('Degree Obtained', 'High School'), ...plain('School Name School name is required', 'Hill Highschool') });
    const later = await open('paylocity-apply.html', { ...payload, remembered: old });
    await fillButton(later).click();
    await later.getByText('Ready for your review').waitFor({ timeout: 60_000 });
    expect([await value(later, 'educationHistory.name.1'), ...(await Promise.all(['type', 'didYouGraduate', 'degree'].map((p) => list(later, `educationHistory.${p}.1`))))]).toEqual(['Hill Highschool', 'High School', 'Yes', 'High School']);
    await later.close();

    // A page that reads the resume itself writes the jobs and the school first, and guesses that she graduated.
    const reads = await open('paylocity-apply.html?reads', { ...payload, remembered });
    await fillButton(reads).click();
    await reads.getByText('Ready for your review').waitFor({ timeout: 60_000 });
    for (const [id, text] of typed.slice(0, -1)) expect(await value(reads, id), `reads ${id}`).toBe(text);
    expect(await reads.evaluate(() => ['public-site-address', 'public-candidate-work-history-address-1'].map((i) => document.getElementById(`${i}-us-state-select-wrapper`)!.querySelector('.shown')!.textContent))).toEqual(['CO', 'CO']);
    expect(await reads.evaluate(() => [...document.querySelectorAll('#certs_taglist li span')].map((x) => x.textContent))).toEqual(['Basic Life Support (BLS), 2026', 'Registered Nurse, Colorado', 'BLS', 'ACLS']);
    const there = async (k: number) => [await value(reads, `educationHistory.name.${k}`), ...(await Promise.all(['type', 'didYouGraduate', 'degree'].map((p) => list(reads, `educationHistory.${p}.${k}`))))];
    expect([await there(0), await there(1)]).toEqual([['Bright Assembly', 'Specialized', 'No', undefined], ['Hill High School', 'High School', 'Yes', 'High School']]);
    // What the page copied right needs no second look; the month it got wrong does.
    const panel = await reads.evaluate(() => document.querySelector('applypilot-filler')!.shadowRoot?.textContent ?? '');
    expect(panel.match(/filled by the page/g) ?? [], panel).toHaveLength(1);
    if (process.env['SCREENSHOTS']) await reads.screenshot({ path: resolve(process.env['SCREENSHOTS'], 'paylocity-reads.png'), fullPage: true });
    await reads.close();
  }, 200_000);

  it('reads Hireology, Personio, Gem and Paylocity questions, and never fills a refer-a-friend form', async () => {
    const page = await open('more-systems.html', ready);
    const fields = (await page.evaluate(scanForm)).slice(3);
    expect(fields.map((f) => [f.label, f.type, f.required])).toEqual([
      ['Address', 'text', true],
      ['First name', 'text', true],
      ['Last name', 'text', true],
      ['Resume', 'file', true],
      ['Will you require visa sponsorship?', 'checkbox', true],
      ['Can we text you?', 'select', true],
      ['Select Resume to Upload', 'file', false],
      ['Please add your resume', 'file', false],
    ]);
    await fillButton(page).click();
    await page.getByText('Ready for your review').waitFor({ timeout: 20_000 });
    expect(await page.$$eval('#refer-widget-form input', (els) => els.map((e) => (e as HTMLInputElement).value))).toEqual(['', '', '']);
    expect(await page.inputValue('#pf')).toBe('Maria');
    expect(await page.isChecked('#gn')).toBe(true);
    expect(await page.isChecked('#gy')).toBe(false);
    expect(await page.$eval('#gr', (e) => (e as HTMLInputElement).files!.length)).toBe(1);
    await page.close();
  });

  it('answers one box by the question beside it (Lever, Ashby), and finds "Associates" in a list you type in (Greenhouse)', async () => {
    const page = await open('lone-boxes.html', ready);
    expect(await seen(page)).toEqual([
      'Full name | text | required', 'Email | email | required', 'Do you agree to our privacy policy? | checkbox | required', 'Which site can you work at?: Reno | checkbox | required',
      'Please acknowledge that you have read our privacy notice. | checkbox | required', 'What is your highest level of education? | select | required',
    ]);
    await fillButton(page).click();
    await expect.poll(() => page.getByText(/1 question needs you/).count(), { timeout: 15_000 }).toBe(1);
    expect(await page.$$eval('input[type=checkbox]', (els) => els.filter((e) => (e as HTMLInputElement).checked).map((e) => e.id))).toEqual(['privacy', 'notice']);
    expect(await page.textContent('#shown')).toBe('Associates');
    await page.close();
  });

  it('waits for a page that draws more questions after a choice, so each answer lands in its own box, and answers the new ones (Hireology)', async () => {
    const page = await open('redraws-after-choice.html', ready);
    // The page's own bar is over the bottom corner: the button is above it.
    await fillButton(page).click({ timeout: 5000 });
    await expect.poll(() => page.getByText('Ready for your review').count()).toBe(1);
    expect(await page.$eval('#highest_grade', (s: HTMLSelectElement) => s.selectedOptions[0]!.text)).toBe("Associate's Degree");
    expect(await page.inputValue('#c1')).toBe('Yes');
    expect(await page.inputValue('#c2')).toBe('');
    // The school came onto the page with the degree: filled from her resume, and never with the next question's "Yes".
    expect(await page.inputValue('#school')).toBe('Community College of Denver');
    expect(await page.inputValue('#year')).toBe('');
    await expect.poll(() => page.getByRole('button', { name: /^Year graduated/ }).count()).toBe(1);
    expect(await page.evaluate(() => document.body.dataset['submitted'])).toBeUndefined();
    await page.close();
  });

  it('reads each choice by its own label, a box by its name in the code, and never a trap box (Lever, Breezy, JazzHR)', async () => {
    const page = await open('live-finds.html', ready);
    expect(await seen(page)).toEqual(['Resume | file | required', 'Full Name | text | required', 'Race | radio', 'Gender | select', 'Disability | radio']);
    expect((await page.evaluate(scanForm)).find((f) => f.label === 'Race')!.options).toEqual(['Hispanic or LatinoA person of Cuban, Mexican, Puerto Rican, South or Central American, or other Spanish culture or origin regardless of race.', 'White (Not Hispanic or Latino)A person having origins in any of the original peoples of Europe, the Middle East, or North Africa.', 'Decline to self-identify']);
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Ready for your review').count()).toBe(1);
    expect(await page.isChecked('input[value="Decline to self-identify"]')).toBe(true);
    expect(await page.isChecked('input[value="Hispanic or Latino"]')).toBe(false);
    expect(await page.isChecked('#d0')).toBe(true);
    expect(await page.inputValue('#hp_7f2b')).toBe('');
    expect(await page.inputValue('#far')).toBe('');
    // "Decline to answer" is the list's first line and an answer: not listed as left blank.
    expect(await page.getByText(/optional left blank/).isVisible()).toBe(false);
    expect(await page.evaluate(() => document.body.dataset['submitted'])).toBeUndefined();
    await page.close();
  });

  it('reads no file box of a form whose tab is closed, and fills the form once it is opened (Recruitee)', async () => {
    const page = await open('form-in-closed-tab.html', ready);
    expect(await seen(page)).toEqual([]);
    await page.click('#tab-apply');
    expect(await seen(page)).toEqual(['Full name | text | required', 'Email address | email | required', 'Phone number | tel | required', 'CV or resume | file | required', 'Cover letter | file']);
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Ready for your review').count()).toBe(1);
    expect(await page.inputValue('#name')).toBe('Maria Lopez');
    expect(await page.inputValue('#email')).not.toBe('');
    expect(await page.evaluate(() => document.body.dataset['submitted'])).toBeUndefined();
    await page.close();
  });

  it('copies her last job into work history boxes that lie flat under their heading, with the city of the employer (Hireology)', async () => {
    const moved = structuredClone(ready);
    moved.config.master.experience[0]!.location = 'Austin, TX';
    const page = await open('flat-work-history.html', moved);
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Ready for your review').count(), { timeout: 8000 }).toBe(1);
    expect(await page.inputValue('#company_name-0-0')).toBe('St. Brigid Medical Center');
    expect(await page.inputValue('#job_title_held-0-0')).toBe('Registered Nurse, Telemetry');
    // Where she worked, not where she lives.
    expect(await page.inputValue('#location_city-0-0')).toBe('Austin');
    expect(await page.$eval('#location_state_id-0-0', (e: HTMLSelectElement) => e.selectedOptions[0]!.text)).toBe('TX');
    expect(await page.inputValue('#city-0-0')).toBe('Denver');
    expect(await page.$eval('#state_id-0-0', (e: HTMLSelectElement) => e.selectedOptions[0]!.text)).toBe('CO');
    expect(await page.inputValue('#start_date-0-0')).toBe('June');
    expect(await page.inputValue('#start_date-0-0-year')).toBe('2023');
    expect(await page.isChecked('#current-0-0')).toBe(true);
    expect(await page.inputValue('#end_date-0-0-year')).toBe('');
    expect(await page.inputValue('#institute_name-1-1')).toBe('Community College of Denver');
    expect(await page.evaluate(() => document.body.dataset['submitted'])).toBeUndefined();
    await page.close();
  });

  it('keeps her phone number hers, credits a file only to its own box, and reads headed checkboxes as one question (Recruitee, Breezy)', async () => {
    const page = await open('live-finds-2.html', ready);
    expect(await seen(page)).toEqual(['Full name | text | required', 'Email address | email | required', 'Phone number | tel | required', 'CV or resume | file | required', 'Cover letter | file', 'How did you come to know about this job opportunity? | checkbox | required']);
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Ready for your review').count(), { timeout: 5000 }).toBe(1);
    // The box read "303-555-0188" as +30 (Greece).
    expect(await page.inputValue('#phone')).toBe('+1 3035550188');
    expect(await page.textContent('#country')).toBe('United States');
    expect(await page.textContent('#cv-name')).toBe(ready.resume!.name);
    expect(await page.textContent('#cl-name')).toBe('');
    const panel = await page.locator('applypilot-filler').evaluate((h) => (h.shadowRoot!.querySelector('.ap') as HTMLElement).innerText);
    expect(panel).not.toContain('filled by the page');
    expect(panel).toMatch(/optional left blank/);
    expect(await page.evaluate(() => document.body.dataset['submitted'])).toBeUndefined();
    await page.close();
  });

  it('sends a file once to a box the page swaps, and takes no untouched slider or "No answer" for an answer (Teamtailor, JazzHR)', async () => {
    const page = await open('live-finds-3.html', ready);
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Ready for your review').count()).toBe(1);
    expect(await page.evaluate(() => (window as unknown as { uploads: number }).uploads)).toBe(1);
    expect(await page.inputValue('#years')).toBe('4');
    const mark = (id: string) => page.evaluate((i) => document.getElementById(i)!.closest('[data-applypilot-mark]')?.getAttribute('data-applypilot-mark'), id);
    expect(await mark('years')).toBe('filled');
    expect(await mark('stairs')).toBe('you');
    expect(await mark('attorney')).toBe('you');
    await page.close();
  });

  it('picks her "how did you hear" answer on the form, and leaves it when she chose none', async () => {
    const hear = async (howDidYouHear: string | null) => {
      const kv = memoryKV();
      const base = await nurseSetup();
      await saveSetup(kv, { ...base, answers: { ...base.answers, howDidYouHear } });
      return (await fillPayload(kv, JOB_URL)) as typeof ready;
    };
    const chosen = await open('greenhouse.html', await hear('Company website'));
    await fillButton(chosen).click();
    await expect.poll(() => chosen.getByText('Ready for your review').count()).toBe(1);
    expect(await chosen.$eval('#q_hear', (s: HTMLSelectElement) => s.selectedOptions[0]!.text)).toBe('Company Website');
    await chosen.close();
    const none = await open('greenhouse.html', await hear(null));
    await fillButton(none).click();
    await expect.poll(() => none.getByText('Ready for your review').count()).toBe(1);
    expect(await none.$eval('#q_hear', (s: HTMLSelectElement) => s.value)).toBe('');
    await none.close();
  });

  it('records "I submitted it" for this job only when she presses it', async () => {
    const page = await open('greenhouse.html', ready);
    await fillButton(page).click();
    await page.getByRole('button', { name: 'I submitted it' }).click();
    await expect.poll(() => page.getByText('Recorded as applied').count()).toBe(1);
    const opening = ['ap-following', 'ap-opened']; // asked on every form, before she presses anything
    // Since copies of sent answers are kept, pressing it also notes what is on the form.
    expect(page.sent.filter((m) => !opening.includes((m as { type: string }).type))).toEqual([{ type: 'ap-fill', url: expect.stringContaining('greenhouse.html') }, { type: 'ap-applied', jobId: ready.job!.id }, expect.objectContaining({ type: 'ap-sent', final: true })]);
    await page.close();
  });

  it('leaves a question it cannot answer from her setup empty, outlines it and lists it', async () => {
    const page = await open('unknown-question.html', ready);
    await fillButton(page).click();
    await expect.poll(() => page.getByText(/need(s)? you/).count()).toBe(1);
    expect(await page.inputValue('#bug')).toBe('');
    expect(await page.$eval('#bug', (t) => t.getAttribute('data-applypilot-mark'))).toBe('you');
    await expect.poll(() => page.getByText(/Describe a bug you found recently:/).count()).toBe(1);
    expect(await page.inputValue('#fn')).toBe('Maria');
    await page.close();
  });

  it('never replaces what she typed or chose herself, also when Fill is pressed again', async () => {
    const page = await open('greenhouse.html', ready);
    await page.locator('#first_name').pressSequentially('Mari');
    await page.locator('#q_spon').focus();
    await page.keyboard.press('ArrowDown');
    const chosen = await page.$eval('#q_spon', (s: HTMLSelectElement) => s.selectedOptions[0]!.text);
    expect(chosen).not.toBe('No'); // her saved answer is No
    const fillAndRead = async () => {
      await expect.poll(() => page.getByText('Ready for your review').count(), { timeout: 5000 }).toBe(1);
      expect(await page.inputValue('#first_name')).toBe('Mari');
      expect(await page.$eval('#q_spon', (s: HTMLSelectElement) => s.selectedOptions[0]!.text)).toBe(chosen);
      expect(await page.inputValue('#email')).toBe('maria.lopez@example.com');
    };
    await fillButton(page).click();
    await fillAndRead();
    expect(await page.getByText(/^Kept 2 answers already there/).count()).toBe(1);
    await page.getByRole('button', { name: 'Close' }).click();
    // What the filler wrote is not hers: a second press fills it again, and still keeps the two.
    await fillButton(page).click();
    await fillAndRead();
    expect(await page.getByText(/^Kept 2 answers already there/).count()).toBe(1);
    // A box she emptied again is filled.
    await page.getByRole('button', { name: 'Close' }).click();
    await page.locator('#first_name').click({ clickCount: 3 });
    await page.keyboard.press('Backspace');
    await fillButton(page).click();
    await expect.poll(() => page.inputValue('#first_name')).toBe('Maria');
    await page.close();
  });

  it('keeps a radio she chose, and its own ticks do not count as hers', async () => {
    const page = await open('lever.html', ready);
    const radio = page.locator('input[type="radio"]').last();
    await radio.click();
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Ready for your review').count()).toBe(1);
    expect(await radio.isChecked()).toBe(true);
    expect(await page.getByText(/^Kept 1 answer already there/).count()).toBe(1);
    await page.getByRole('button', { name: 'Close' }).click();
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Ready for your review').count()).toBe(1);
    expect(await page.getByText(/^Kept 1 answer already there/).count()).toBe(1);
    await page.close();
  });

  it('presses Yes/No buttons, keeps the one she pressed, and never clears its own on a second Fill (Ashby)', async () => {
    const page = await open('ashby-yesno.html', ready);
    const chosen = (path: string) => page.locator(`[data-field-path="${path}"] [aria-pressed="true"]`).allTextContents();
    const done = () => expect.poll(() => page.getByText('Ready for your review').count()).toBe(1);
    await fillButton(page).click();
    await done();
    expect(await chosen('aa-1')).toEqual(['Yes']);
    expect(await chosen('aa-2')).toEqual(['No']);
    await page.getByRole('button', { name: 'Close' }).click();
    await fillButton(page).click();
    await done();
    expect(await chosen('aa-1')).toEqual(['Yes']);
    expect(await chosen('aa-2')).toEqual(['No']);
    await page.getByRole('button', { name: 'Close' }).click();
    await page.locator('[data-field-path="aa-2"]').getByRole('button', { name: 'Yes' }).click(); // her saved answer is No
    await fillButton(page).click();
    await done();
    expect(await chosen('aa-2')).toEqual(['Yes']);
    expect(await page.getByText(/^Kept 1 answer already there/).count()).toBe(1);
    await page.close();
  });

  it('outlines a required Yes/No question it cannot answer, and clears that once she presses one (Ashby)', async () => {
    const page = await open('ashby-unknown.html', ready);
    await fillButton(page).click();
    await expect.poll(() => page.getByText(/Have you ever kept bees\?/).count()).toBeGreaterThan(1);
    const marked = page.locator('[data-field-path="cc-1"] [data-applypilot-mark="you"]');
    expect(await marked.count()).toBe(1);
    expect(await page.locator('[data-field-path="cc-1"] [aria-pressed="true"]').count()).toBe(0);
    expect(await page.evaluate(() => document.body.dataset['submitted'])).toBeUndefined();
    await page.locator('[data-field-path="cc-1"]').getByRole('button', { name: 'No' }).click();
    await expect.poll(() => marked.count()).toBe(0);
    await page.close();
  });

  it('will not press a Yes button that would send the form', async () => {
    const page = await open('ashby-yesno.html', ready);
    await page.evaluate(() => document.querySelectorAll('[data-field-path="aa-1"] button').forEach((b) => b.removeAttribute('type')));
    await fillButton(page).click();
    await expect.poll(() => page.getByText(/could send the form/).count()).toBe(1);
    expect(await page.evaluate(() => document.body.dataset['submitted'])).toBeUndefined();
    await page.close();
  });

  it('turns the red outline green once she answers the question', async () => {
    const page = await open('unknown-question.html', ready);
    await fillButton(page).click();
    await expect.poll(() => page.locator('#bug[data-applypilot-mark="you"]').count()).toBe(1);
    await page.locator('#bug').pressSequentially('A date off by one');
    await expect.poll(() => page.locator('#bug').getAttribute('data-applypilot-mark')).toBe('filled');
    // Pressing Fill again keeps her words and no longer asks for them.
    await page.getByRole('button', { name: 'Close' }).click();
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Ready for your review').count()).toBe(1);
    expect(await page.inputValue('#bug')).toBe('A date off by one');
    expect(await page.getByText(/need(s)? you/).count()).toBe(0);
    await page.close();
  });

  it('keeps the option she picked in a type-to-search drop-down', async () => {
    const page = await open('greenhouse-remix.html', ready);
    await page.locator('#q_auth').click();
    await page.getByRole('option', { name: 'No', exact: true }).first().click();
    const value = (sel: string) => page.$eval(sel, (i) => (i.closest('.combo') as HTMLElement).dataset['value'] ?? '');
    expect(await value('#q_auth')).toBe('No'); // her saved answer is Yes
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Ready for your review').count(), { timeout: 20_000 }).toBe(1);
    expect(await value('#q_auth')).toBe('No');
    expect(await value('#country')).toBe('United States +1');
    await page.close();
  });

  it('fills address, ZIP, state list and calendar boxes, and says what to add in setup when it cannot', async () => {
    const kv = memoryKV();
    const setup = await nurseSetup();
    const payloadFor = async (more: object, answers: object) => {
      await saveSetup(kv, { ...setup, location: { ...setup.location, ...more }, answers: { ...setup.answers, ...answers } });
      return { ...ready, config: (await getConfig(kv))! };
    };
    const page = await open('address-lists.html', await payloadFor({ street: '12 Sample St', zip: '80202' }, { workedForThemBefore: false }));
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Ready for your review').count(), { timeout: 20_000 }).toBe(1);
    const shown = (sel: string) => page.$eval(sel, (i) => i.closest('.box')!.querySelector('.shown')!.textContent);
    expect(await page.inputValue('#ad')).toBe('12 Sample St');
    expect(await page.inputValue('#ct')).toBe('Denver');
    expect(await shown('#st')).toBe('Colorado');
    expect(await shown('#co')).toBe('United States');
    expect(await page.inputValue('#zp')).toBe('80202');
    const day = await page.inputValue('#d1');
    expect(day).toMatch(/^\d{4}-\d\d-\d\d$/);
    expect(await page.inputValue('#d2')).toBe(`${day.slice(5, 7)}/${day.slice(8)}/${day.slice(0, 4)}`);
    expect(await page.inputValue('#wh')).toBe('No');
    expect(await page.getByText(/need(s)? you/).count()).toBe(0);
    expect(await page.evaluate(() => document.body.dataset['submitted'])).toBeUndefined();
    await page.close();

    const bare = await open('address-lists.html', await payloadFor({}, {}));
    await fillButton(bare).click();
    await expect.poll(() => bare.getByText('Ready for your review').count(), { timeout: 20_000 }).toBe(1);
    expect(await bare.inputValue('#zp')).toBe('');
    expect(await bare.getByText(/Add once and Fill answers it next time/).textContent()).toMatch(/your street address, your ZIP code/);
    await bare.getByRole('button', { name: 'Add to my setup' }).click();
    await expect.poll(() => bare.sent).toContainEqual({ type: 'ap-open-setup', page: 'answers' });
    await bare.close();
  });

  it('picks options in type-to-search drop-downs only when one clearly is her answer', async () => {
    const page = await open('greenhouse-remix.html', ready);
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Ready for your review').count(), { timeout: 20_000 }).toBe(1);
    const value = (sel: string) => page.$eval(sel, (i) => (i.closest('.combo') as HTMLElement).dataset['value'] ?? '');
    expect(await value('#country')).toBe('United States +1');
    expect(await value('#q_auth')).toBe('Yes');
    expect(await value('#q_wa')).toBe('No'); // not "I'd prefer not to say"
    expect(await value('#candidate-location')).toBe(''); // no Denver option: hers to answer, not a guess
    expect(await page.evaluate(() => document.body.dataset['submitted'])).toBeUndefined();
    await page.close();
  });

  it('fills a Lever form: radios, consent box, full name', async () => {
    const page = await open('lever.html', ready);
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Ready for your review').count()).toBe(1);
    expect(await page.inputValue('input[name="name"]')).toBe('Maria Lopez');
    expect(await page.isChecked('input[name="cards[relocate]"][value="No"]')).toBe(true);
    expect(await page.isChecked('input[name="consent"]')).toBe(true);
    await page.close();
  });

  it('fills Lever questions written beside their answers, its location box, and waits for Lever to read the resume', async () => {
    const page = await open('lever-cards.html', ready);
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Ready for your review').count(), { timeout: 10_000 }).toBe(1);
    expect(await page.inputValue('[name="name"]')).toBe('Maria Lopez');
    expect(await page.inputValue('#selected-location')).toBe('{"name":"Denver, CO, USA"}');
    expect(await page.locator('[name="cards[aa][field0]"][value="Yes"]').isChecked()).toBe(true);
    expect(await page.locator('[name="cards[aa][field1]"][value="No"]').isChecked()).toBe(true);
    expect(await page.locator('[name="cards[aa][field1]"][value="Yes"]').isChecked()).toBe(false);
    expect(await page.getByText(/^Have you ever kept bees\?:/).count()).toBe(1);
    await page.close();
  });

  it('attaches her resume to a box labelled only "Attach" (Greenhouse)', async () => {
    const page = await open('greenhouse-uploads.html', ready);
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Ready for your review').count()).toBe(1);
    expect(await page.$eval('#resume', (i: HTMLInputElement) => i.files?.[0]?.name)).toBe('Maria_Lopez_Resume.pdf');
    expect(await page.$eval('#cover_letter', (i: HTMLInputElement) => i.files?.length)).toBe(0);
    await page.close();
  });

  it('writes an answer again when the page replaces it, and says so when it will not stay', async () => {
    const page = await open('greenhouse.html', ready);
    await page.evaluate(() => {
      const once = document.querySelector<HTMLInputElement>('#first_name')!;
      once.addEventListener('change', () => setTimeout(() => (once.value = 'READ FROM RESUME'), 50), { once: true });
      const always = document.querySelector<HTMLInputElement>('#last_name')!;
      always.addEventListener('change', () => setTimeout(() => (always.value = ''), 50));
    });
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Ready for your review').count(), { timeout: 8000 }).toBe(1);
    expect(await page.inputValue('#first_name')).toBe('Maria');
    expect(await page.getByText(/^Last Name: the page changed what was filled in/).count()).toBe(1);
    await page.close();
  });

  it('says so when a form had no box for the resume', async () => {
    const note = (page: Page) => page.getByText(/^ApplyPilot did not attach your resume/).count();
    const without = await open('ashby-yesno.html', ready);
    await fillButton(without).click();
    await expect.poll(() => note(without)).toBe(1);
    await without.close();
    const withBox = await open('greenhouse-uploads.html', ready);
    // Greenhouse swaps the box for the file's name once it has the file.
    await withBox.evaluate(() => document.querySelector('#resume')!.addEventListener('change', (e) => (e.target as Element).remove()));
    await fillButton(withBox).click();
    await expect.poll(() => withBox.getByText('Ready for your review').count()).toBe(1);
    expect(await note(withBox)).toBe(0);
    await withBox.close();
  });

  const POSTED = resolve('tests/fixtures/posting-and-form.html');
  /** A job that isn't in her list: no resume comes with the answers. */
  const unlisted = (more: object = {}) => ({ ...ready, job: null, resume: null, coverLetter: null, ...more }) as typeof ready;
  const OWN = { name: 'Maria Lopez RN.pdf', base64: Buffer.from('%PDF-1.4 her own file').toString('base64') };

  it('makes a resume for the job from the posting on the form\'s own page, says which is attached, and swaps to her own on one press', async () => {
    const page = await open(POSTED, unlisted({ own: OWN }), { name: 'Maria_Lopez_Resume.pdf', base64: ready.resume!.base64 });
    await fillButton(page).click();
    await page.getByText('Resume made for this job').waitFor();
    expect(await page.locator('applypilot-filler [data-resume]').textContent()).toContain(': Night Nurse, Telemetry');
    expect(await page.$eval('#resume', (i: HTMLInputElement) => i.files?.[0]?.name)).toBe('Maria_Lopez_Resume.pdf');
    const asked = page.sent.find((m) => (m as { type: string }).type === 'ap-tailor') as { posting: { title: string; company: string; text: string } };
    expect(asked.posting).toMatchObject({ title: 'Night Nurse, Telemetry', company: 'Harbor Clinic' });
    expect(asked.posting.text).toContain('- Monitor cardiac rhythms');
    expect(asked.posting.text).not.toMatch(/First Name|Subscribe|window\.x/); // the description, not the form or the page's scripts
    await page.getByRole('button', { name: 'Use my own instead' }).click();
    await page.getByText('Your own resume').waitFor();
    expect(await page.$eval('#resume', (i: HTMLInputElement) => i.files?.[0]?.name)).toBe('Maria Lopez RN.pdf');
    expect(await page.inputValue('#first_name')).toBe('Maria');
    await page.getByRole('button', { name: 'Use one made for this job' }).click();
    await page.getByText('Resume made for this job').waitFor();
    expect(await page.$eval('#resume', (i: HTMLInputElement) => i.files?.[0]?.name)).toBe('Maria_Lopez_Resume.pdf');
    expect(page.sent.filter((m) => (m as { type: string }).type === 'ap-tailor')).toHaveLength(1); // built once
    expect(await page.evaluate(() => document.body.dataset['submitted'])).toBeUndefined();
    await page.close();
  });

  it('attaches her own file when she chose that, or when the page says nothing about the job, and never reads the posting for it', async () => {
    const chosen = await open(POSTED, unlisted({ own: OWN, attach: 'own' }), { name: 'x.pdf', base64: ready.resume!.base64 });
    await fillButton(chosen).click();
    await chosen.getByText('Your own resume').waitFor();
    expect(await chosen.$eval('#resume', (i: HTMLInputElement) => i.files?.[0]?.name)).toBe('Maria Lopez RN.pdf');
    expect(chosen.sent.some((m) => (m as { type: string }).type === 'ap-tailor')).toBe(false);
    await chosen.close();
    // A form alone, with no description of the job anywhere.
    const bare = await open('greenhouse.html', unlisted({ own: OWN }));
    await fillButton(bare).click();
    await bare.getByText('Couldn’t read this job’s description here, so your own went in.').waitFor();
    expect(await bare.$eval('#resume', (i: HTMLInputElement) => i.files?.[0]?.name)).toBe('Maria Lopez RN.pdf');
    expect(bare.sent.some((m) => (m as { type: string }).type === 'ap-tailor')).toBe(false);
    await bare.close();
    // And with no file of her own either, it says so and attaches nothing.
    const none = await open('greenhouse.html', unlisted());
    await fillButton(none).click();
    await none.getByText(/^No resume to attach: this job’s description couldn’t be read here/).waitFor();
    expect(await none.$eval('#resume', (i: HTMLInputElement) => i.files?.length)).toBe(0);
    await none.close();
  });

  it('lets her pick her own file on the form when none is saved yet', async () => {
    const page = await open(POSTED, unlisted(), { name: 'Maria_Lopez_Resume.pdf', base64: ready.resume!.base64 });
    await fillButton(page).click();
    await page.getByText('Resume made for this job').waitFor();
    const [box] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Use my own instead' }).click()]);
    await box.setFiles({ name: 'mine.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from('PK her file') });
    await page.getByText('Your own resume: mine.docx').waitFor();
    expect(await page.$eval('#resume', (i: HTMLInputElement) => [i.files?.[0]?.name, i.files?.[0]?.type])).toEqual(['mine.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']);
    expect(page.sent.find((m) => (m as { type: string }).type === 'ap-own-resume')).toMatchObject({ file: { name: 'mine.docx' } });
    await page.close();
  });

  it('notes what is on the form when she presses its Submit, and not before, nor when she has that turned off', async () => {
    const sentIn = (p: { sent: unknown[] }) => p.sent.filter((m) => (m as { type: string }).type === 'ap-sent') as Array<{ final: boolean; title: string; company: string; resume?: object; answers: Array<{ label: string; value: string }> }>;
    const page = await open('greenhouse.html', ready);
    await fillButton(page).click();
    await page.getByText('Ready for your review').waitFor();
    await page.getByText('When you press Submit, a copy of your answers is saved on').waitFor();
    await page.fill('#phone', '303-555-0199');
    await page.waitForTimeout(400);
    expect(sentIn(page)).toEqual([]);
    await page.click('#submit_app');
    await expect.poll(() => sentIn(page).length).toBe(1);
    const [copy] = sentIn(page);
    expect(copy).toMatchObject({ final: true, title: 'Registered Nurse - Telemetry', company: 'Denver Health', resume: { name: 'Maria_Lopez_Resume.pdf', made: true } });
    const by = Object.fromEntries(copy!.answers.map((a) => [a.label, a.value]));
    expect(by).toMatchObject({ 'First Name': 'Maria', Phone: '303-555-0199', 'Resume/CV': 'Maria_Lopez_Resume.pdf', 'Are you legally authorized to work in the United States?': 'Yes', 'How did you hear about this job?': '' });
    await page.close();
    const off = await open('greenhouse.html', { ...ready, saveSent: false });
    await fillButton(off).click();
    await off.getByText('Ready for your review').waitFor();
    expect(await off.getByText(/a copy of your answers is saved/).count()).toBe(0);
    await off.click('#submit_app');
    await off.waitForTimeout(500);
    expect(sentIn(off)).toEqual([]);
    await off.close();
    // A form she never pressed Fill on is none of ApplyPilot's business.
    const untouched = await open('greenhouse.html', ready);
    await untouched.fill('#first_name', 'Someone');
    await untouched.click('#submit_app');
    await untouched.waitForTimeout(500);
    expect(sentIn(untouched)).toEqual([]);
    await untouched.close();
  });

  it('remembers what she answers after Fill by itself, and fills the same question next time', async () => {
    const page = await open('ashby-unknown.html', ready);
    await fillButton(page).click();
    await page.getByText('Fill remembers most answers for next time').waitFor();
    expect(keptIn(page)).toEqual([]);
    await page.locator('[data-field-path="cc-1"]').getByRole('button', { name: 'Yes' }).click();
    await page.getByText('Remembered for next time').waitFor();
    const answers = [{ label: 'Have you ever kept bees?', value: 'Yes' }];
    expect(keptIn(page)).toEqual([{ type: 'ap-remember', answers }]);
    // Forget: gone, and not kept again from this page.
    await page.getByRole('button', { name: 'Forget: Have you ever kept bees?' }).click();
    await page.getByText('Remembered for next time').waitFor({ state: 'detached' });
    expect(page.sent.at(-1)).toEqual({ type: 'ap-forget', label: 'Have you ever kept bees?' });
    await page.locator('[data-field-path="cc-1"]').getByRole('button', { name: 'No' }).click();
    await page.waitForTimeout(500);
    expect(keptIn(page)).toHaveLength(1);
    await page.close();

    const next = await open('ashby-unknown.html', { ...ready, remembered: remember({}, answers) });
    await fillButton(next).click();
    await expect.poll(() => next.getByText('Ready for your review').count()).toBe(1);
    expect(await next.locator('[data-field-path="cc-1"] [aria-pressed="true"]').allTextContents()).toEqual(['Yes']);
    expect(await next.getByText('Have you ever kept bees?: “Yes”, from an earlier form').count()).toBe(1);
    // A question she never answered is still hers.
    expect(await next.getByText(/^Do you hold a beekeeping license\?:/).count()).toBe(1);
    // What Fill wrote is not her answer; changing it is.
    expect(keptIn(next)).toEqual([]);
    await next.locator('[data-field-path="cc-1"]').getByRole('button', { name: 'No' }).click();
    await expect.poll(() => keptIn(next)).toEqual([{ type: 'ap-remember', answers: [{ label: 'Have you ever kept bees?', value: 'No' }] }]);
    await next.close();
  });

  /** Adds questions to a mock form, before Fill. */
  const ask = (page: Page, html: string) => page.evaluate((h) => document.querySelector('form')!.insertAdjacentHTML('afterbegin', h), html);

  it('lists what is blank or worth a check, goes to it when pressed, and keeps the colors true as she answers', async () => {
    const page = await open('unknown-question.html', { ...ready, remembered: remember({}, [{ label: 'Have you ever kept bees?', value: 'Yes, two hives' }]) });
    await ask(page, `<label for="bees">Have you ever kept bees? *</label><input id="bees" required><label for="opt">Favorite song</label><input id="opt">
      <div style="height:1500px"></div>`);
    await fillButton(page).click();
    await page.getByText('Ready for your review').waitFor();
    const state = (id: string) => page.locator(id).getAttribute('data-applypilot-mark');
    expect([await state('#fn'), await state('#bees'), await state('#bug'), await state('#opt')]).toEqual(['filled', 'check', 'you', null]);
    // Each color has its own line and its own words.
    expect(await page.$$eval('#fn, #bees, #bug', (els) => els.map((e) => (e as HTMLElement).style.outlineStyle + (e as HTMLElement).style.outlineWidth))).toEqual(['dashed3px', 'solid2px', 'solid4px']);
    const tag = page.locator('applypilot-filler .tag:visible');
    const status = page.locator('applypilot-filler [role="status"]');
    await expect.poll(() => status.textContent()).toMatch(/^1 question needs you · 1 to check · 5 filled$/);
    expect(await page.getByText('1 optional left blank').count()).toBe(1);

    // Pressing one goes to it, with the cursor in it.
    await page.getByRole('button', { name: /^Describe a bug/ }).click();
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('bug');
    await expect.poll(() => tag.allTextContents()).toContain('! Needs you');
    await page.keyboard.type('Off by one');
    await expect.poll(() => state('#bug')).toBe('filled');
    await expect.poll(() => status.textContent()).toMatch(/^1 to check · 6 filled$/);
    await page.locator('#bug').fill('');
    await expect.poll(() => state('#bug')).toBe('you');

    // One key goes to the next one that needs her, wherever the cursor is; with none left, to those to check.
    expect(await page.getByText(/^(Alt|Option)\+N jumps to the next one\.$/).count()).toBe(1);
    await page.locator('#fn').focus();
    await page.keyboard.press('Alt+KeyN');
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('bug');
    await page.keyboard.type('Off by one');
    await expect.poll(() => state('#bug')).toBe('filled');
    await page.keyboard.press('Alt+KeyN');
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('bees');
    expect(await page.inputValue('#bug')).toBe('Off by one'); // the key typed nothing
    await page.locator('#bug').fill('');
    await expect.poll(() => state('#bug')).toBe('you');

    // "OK" is enough for one that is right, until the page changes it.
    await page.getByRole('button', { name: /^OK, this is right: Have you ever kept bees/ }).click();
    await expect.poll(() => state('#bees')).toBe('filled');
    await page.evaluate(() => {
      document.querySelector<HTMLInputElement>('#bees')!.value = 'No';
      document.body.append(document.createElement('i'));
    });
    await expect.poll(() => state('#bees')).toBe('check');
    expect(await page.evaluate(() => document.body.dataset['submitted'])).toBeUndefined();
    await page.close();
  });

  it('marks what the form complains about, a question that shows up later, and a box drawn again', async () => {
    const page = await open('unknown-question.html', ready);
    await fillButton(page).click();
    await page.getByText('Ready for your review').waitFor();
    const state = (id: string) => page.locator(id).getAttribute('data-applypilot-mark');
    await page.locator('#em').fill('maria.lopez');
    await expect.poll(() => state('#em')).toBe('you');
    await page.locator('#em').fill('maria@example.com');
    await expect.poll(() => state('#em')).toBe('filled');
    await page.evaluate(() => document.querySelector('#fn')!.setAttribute('aria-invalid', 'true'));
    await expect.poll(() => state('#fn')).toBe('you');
    await page.evaluate(() => document.querySelector('#fn')!.setAttribute('aria-invalid', 'false'));
    await expect.poll(() => state('#fn')).toBe('filled');
    await ask(page, '<label for="why">If yes, explain *</label><input id="why" required>');
    await expect.poll(() => state('#why')).toBe('you');
    await page.evaluate(() => {
      const old = document.querySelector<HTMLInputElement>('#ln')!;
      const fresh = old.cloneNode() as HTMLInputElement;
      fresh.removeAttribute('style');
      fresh.removeAttribute('data-applypilot-mark');
      fresh.value = old.value;
      old.replaceWith(fresh);
    });
    await expect.poll(() => state('#ln')).toBe('filled');
    // Closed, the list is one press away with what is left; sent, the colors go.
    await page.getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: /^Check list: \d left$/ }).click();
    await page.getByText('Ready for your review').waitFor();
    await page.getByRole('button', { name: 'I submitted it' }).click();
    await page.getByText('Recorded as applied').waitFor();
    expect(await page.locator('[data-applypilot-mark]').count()).toBe(0);
    await page.close();
  });

  it('points out spelling mistakes in what she wrote, fixes them only on her press, and takes "OK" for a word that is right', async () => {
    const page = await open('unknown-question.html', ready);
    await fillButton(page).click();
    await page.getByText('Ready for your review').waitFor();
    const state = () => page.locator('#bug').getAttribute('data-applypilot-mark');
    await page.locator('#bug').pressSequentially('I recieved a report that teh totals were off by one in Zorblatt.');
    // Not while she is still typing.
    await page.waitForTimeout(600);
    expect(await state()).toBe('filled');
    await page.locator('#yrs').focus();
    await expect.poll(state).toBe('check');
    await page.getByText('spelling: “recieved” → “received”, “teh” → “the”').waitFor();
    expect(await page.inputValue('#bug')).toContain('recieved'); // nothing changed yet
    await page.getByRole('button', { name: 'Fix spelling: Describe a bug you found recently' }).click();
    expect(await page.inputValue('#bug')).toBe('I received a report that the totals were off by one in Zorblatt.');
    await expect.poll(state).toBe('filled');
    // Her names and email are never called mistakes.
    expect(await page.getByText(/spelling:/).count()).toBe(0);

    await page.locator('#bug').fill('The reciept showed the wrong date.');
    await page.locator('#yrs').focus();
    await page.getByText('spelling: “reciept” → “receipt”').waitFor();
    await page.getByRole('button', { name: /^OK, this is right: Describe a bug/ }).click();
    await expect.poll(state).toBe('filled');
    expect(await page.inputValue('#bug')).toBe('The reciept showed the wrong date.');
    expect(await page.evaluate(() => document.body.dataset['submitted'])).toBeUndefined();
    await page.close();
  });

  it('keeps an answer when Next clears the page at once, optional ones too, and never private or repeated ones', async () => {
    const page = await open('greenhouse.html', ready);
    await ask(page, `<label for="k1">Favorite kind of hive</label><input id="k1">
      <label for="k2">What is your marital status?</label><input id="k2">
      <label for="k3">Name of school attended</label><input id="k3"><label for="k4">Name of school attended</label><input id="k4">
      <button type="button" id="next">Next</button>`);
    await page.evaluate(() => document.querySelector('#next')!.addEventListener('click', () => document.querySelector('form')!.remove()));
    await page.locator('#k1').pressSequentially('Top bar'); // answered before Fill
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Ready for your review').count(), { timeout: 8000 }).toBe(1);
    await expect.poll(() => keptIn(page)).toEqual([{ type: 'ap-remember', answers: [{ label: 'Favorite kind of hive', value: 'Top bar' }] }]);
    for (const [id, v] of [['k2', 'Single'], ['k3', 'North High'], ['k1', 's']] as const) {
      await page.locator(`#${id}`).focus();
      await page.keyboard.press('End');
      await page.keyboard.type(v);
    }
    await page.evaluate(() => document.querySelector<HTMLElement>('#next')!.click());
    expect(keptIn(page).at(-1)).toEqual({ type: 'ap-remember', answers: [{ label: 'Favorite kind of hive', value: 'Top bars' }] });
    expect(JSON.stringify(keptIn(page))).not.toMatch(/Single|North High/);
    await page.close();
  });

  it('offers her finished story on a "Tell us about a time" box, and types nothing until she taps', async () => {
    const parts = { before: 'A patient was scared before surgery', hard: '', did: 'I sat with her and explained each step', after: 'She went in calm', learned: '' };
    const stories = [{ topic: 'customer', line: '', at: '', scene: '', parts }, { topic: 'team', line: '', at: '', scene: '', parts: { ...parts, after: '' } }];
    const page = await open('greenhouse.html', { ...ready, stories });
    await ask(page, `<div><label for="k1">Tell us about a time when you helped a patient. *</label><textarea id="k1" required></textarea></div>
      <div><label for="k2">Describe a time you worked on a team.</label><textarea id="k2"></textarea></div>`);
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Ready for your review').count(), { timeout: 8000 }).toBe(1);
    expect(await page.inputValue('#k1')).toBe('');
    // The team story still has a blank, so it is not offered.
    expect(await page.locator('applypilot-suggest').count()).toBe(1);
    const offer = page.getByRole('group', { name: 'Suggested answers: Tell us about a time when you helped a patient.' });
    expect(await offer.getByRole('button').count()).toBe(2);
    await offer.getByRole('button', { name: /\(medium\)/ }).click();
    await expect.poll(() => page.inputValue('#k1')).toBe('A patient was scared before surgery. I sat with her and explained each step. She went in calm.');
    expect(await page.inputValue('#k2')).toBe('');
    expect(JSON.stringify(keptIn(page))).not.toContain('scared');
    await page.close();
  });

  it('fills a question she answered in other words, and offers answers to tap for close ones', async () => {
    const remembered = remember({}, [{ label: 'How many years of SQL experience do you have?', value: '4' }, { label: 'Are you OK with nights?', value: 'Yes' }, { label: 'Favorite kind of tea', value: 'Green tea' }]);
    const page = await open('greenhouse.html', { ...ready, remembered });
    const yn = '<option value="">Select...</option><option>Yes</option><option>No</option>';
    await ask(page, `<div><label for="k1">How many years of experience do you have with SQL? *</label><input id="k1" required></div>
      <div><label for="k2">Can you work evenings? *</label><select id="k2" required>${yn}</select></div>
      <div><label for="k3">Your favorite tea</label><input id="k3"></div>
      <div><label for="k4">Do you smoke cigars? *</label><select id="k4" required>${yn}</select></div>`);
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Ready for your review').count(), { timeout: 8000 }).toBe(1);
    expect(await page.inputValue('#k1')).toBe('4');
    expect(await page.getByText('your answer to “How many years of SQL experience do you have?”').count()).toBe(1);
    expect(await page.inputValue('#k2')).toBe('');
    expect(await page.inputValue('#k3')).toBe('');
    expect(await page.locator('applypilot-suggest').count()).toBe(2);
    if (process.env['SHOT']) await page.screenshot({ path: process.env['SHOT'] });
    // One tap answers it, and the new wording is kept too.
    const nights = page.getByRole('group', { name: 'Suggested answers: Can you work evenings?' });
    await nights.getByRole('button', { name: 'Yes Your answer to “Are you OK with nights?”' }).click();
    await expect.poll(() => nights.count()).toBe(0);
    expect(await page.$eval('#k2', (e: HTMLSelectElement) => e.selectedOptions[0]!.text)).toBe('Yes');
    await expect.poll(() => keptIn(page)).toEqual([{ type: 'ap-remember', answers: [{ label: 'Can you work evenings?', value: 'Yes' }] }]);
    // Typed her own instead: the offer goes.
    await page.locator('#k3').fill('Mint');
    await page.locator('#k3').press('End');
    await page.keyboard.type('!');
    await page.locator('#k1').focus();
    await expect.poll(() => page.locator('applypilot-suggest').count()).toBe(0);
    // Fill again keeps what she picked.
    await page.getByRole('button', { name: 'Close' }).click();
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Ready for your review').count(), { timeout: 8000 }).toBe(1);
    expect(await page.$eval('#k2', (e: HTMLSelectElement) => e.selectedOptions[0]!.text)).toBe('Yes');
    await page.close();
  });

  it('offers answers for Yes/No buttons, and a press there never sends the form', async () => {
    const page = await open('ashby-unknown.html', { ...ready, remembered: remember({}, [{ label: 'Have you ever kept honey bees?', value: 'No' }]) });
    await fillButton(page).click();
    await page.getByRole('group', { name: 'Suggested answers: Have you ever kept bees?' }).getByRole('button').click();
    await expect.poll(() => page.locator('[data-field-path="cc-1"] [aria-pressed="true"]').allTextContents()).toEqual(['No']);
    await expect.poll(() => keptIn(page)).toEqual([{ type: 'ap-remember', answers: [{ label: 'Have you ever kept bees?', value: 'No' }] }]);
    await page.close();
  });

  it('learns a correction of what setup filled, uses it, and drops it when she goes back', async () => {
    const q = 'Will you now or in the future require visa sponsorship to work in the United States?';
    const html = `<div><label for="k1">${q}</label><select id="k1" required><option value="">Select...</option><option>Yes</option><option>No</option></select></div>`;
    const page = await open('greenhouse.html', ready);
    await ask(page, html);
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Ready for your review').count(), { timeout: 8000 }).toBe(1);
    expect(await page.inputValue('#k1')).toBe('No');
    await page.locator('#k1').focus();
    await page.keyboard.press('y');
    await page.keyboard.press('Tab');
    const answers = [{ label: q, value: 'Yes', instead: 'No' }];
    await expect.poll(() => keptIn(page)).toEqual([{ type: 'ap-remember', answers }]);
    await page.close();

    const next = await open('greenhouse.html', { ...ready, remembered: remember({}, answers) });
    await ask(next, html);
    await fillButton(next).click();
    await expect.poll(() => next.getByText('Ready for your review').count(), { timeout: 8000 }).toBe(1);
    expect(await next.inputValue('#k1')).toBe('Yes');
    expect(await next.getByText('“Yes”, from an earlier form').count()).toBe(1);
    await next.locator('#k1').focus();
    await next.keyboard.press('n');
    await next.keyboard.press('Tab');
    await expect.poll(() => next.sent.at(-1)).toEqual({ type: 'ap-forget', label: q });
    await next.close();
  });

  it('keeps nothing while she has it turned off', async () => {
    const page = await open('ashby-unknown.html', { ...ready, remember: false });
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Ready for your review').count()).toBe(1);
    await page.locator('[data-field-path="cc-1"]').getByRole('button', { name: 'Yes' }).click();
    await page.waitForTimeout(500);
    expect(keptIn(page)).toEqual([]);
    expect(await page.getByText('for next time').count()).toBe(0);
    await page.close();
  });

  it('checks that a drop-down kept the choice, and remembers one she picked herself', async () => {
    const page = await open('greenhouse-select.html', ready);
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Ready for your review').count(), { timeout: 8000 }).toBe(1);
    expect(await page.getByText(/^Will you require visa sponsorship\?: .*did not keep the choice/).count()).toBe(1);
    await page.locator('#q_bees').click();
    await page.getByRole('option', { name: 'No' }).click();
    await page.getByText('Remembered for next time').waitFor();
    expect(keptIn(page)).toEqual([{ type: 'ap-remember', answers: [{ label: 'Have you ever kept bees?', value: 'No' }] }]);
    await page.close();
  });

  it('leaves work permission to her when the job is outside the US, and does not remember it', async () => {
    const page = await open('greenhouse-abroad.html', ready);
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Ready for your review').count(), { timeout: 8000 }).toBe(1);
    expect(await page.locator('#q1').inputValue()).toBe('');
    expect(await page.locator('#q2').inputValue()).toBe('');
    expect(await page.locator('#q3').inputValue()).toBe('1');
    expect(await page.getByText(/about work outside the US/).count()).toBe(2);
    await page.locator('#q1').focus();
    await page.keyboard.type('Yes');
    await page.waitForTimeout(500);
    expect(keptIn(page)).toEqual([]);
    await page.close();
  });

  it('fills nothing on a job she already applied to', async () => {
    const page = await open('greenhouse.html', applied);
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Already applied').count()).toBe(1);
    expect(await page.inputValue('#first_name')).toBe('');
    await page.close();
  });

  it('stops at a sign-in step and before setup, filling nothing', async () => {
    const page = await open('greenhouse.html', ready);
    await page.evaluate(() => document.querySelector('form')!.insertAdjacentHTML('afterbegin', '<label>Password<input type="password"></label>'));
    await fillButton(page).click();
    await expect.poll(() => page.getByText('Sign-in page').count()).toBe(1);
    expect(await page.inputValue('#first_name')).toBe('');
    await page.close();

    const fresh = await open('greenhouse.html', { ok: false, reason: 'setup' });
    await fillButton(fresh).click();
    await expect.poll(() => fresh.getByText('Set up first').count()).toBe(1);
    expect(await fresh.inputValue('#first_name')).toBe('');
    await fresh.close();
  });

  it('leaves a CAPTCHA to her and says so', async () => {
    const page = await open('captcha.html', ready);
    await fillButton(page).click();
    await expect.poll(() => page.getByText(/Solve it yourself/).count()).toBe(1);
    await page.close();
  });

  it('shows no button on a page that is not an application (a newsletter box)', async () => {
    const page = await open('newsletter-only.html', ready);
    await page.waitForTimeout(800);
    expect(await fillButton(page).count()).toBe(0);
    await page.close();
  });
});
