import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type BrowserContext, type Page } from 'playwright';
import { docx } from '../../web/tests/make-docx.ts';
import { boardFetch } from './helpers.ts';
import { gzipSync } from 'node:zlib';

/**
 * The built extension, loaded unpacked into Chrome, used the way a new person would: a registered nurse sets
 * up the Fill button from her PDF resume, then fills company forms. The extension looks for no jobs itself.
 * The ApplyPilot site's shared job list is answered by a local fake; nothing leaves this computer, and no company job board is ever contacted.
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
  // Any request to a company job board would be a bug: record it instead of answering.
  const boardHits: string[] = [];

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
    // The only network the extension uses: the ApplyPilot site's shared job list. Answer it locally.
    await ctx.route(/^https:\/\/applypilot\.kevinvtran\.dev\//, async (route) => {
      const res = await boards(route.request().url());
      await route.fulfill({ status: res.status, contentType: 'application/json', body: await res.text() });
    });
    await ctx.route(/boards-api\.greenhouse\.io|api\.lever\.co|api\.ashbyhq\.com|myworkday/, async (route) => {
      boardHits.push(route.request().url());
      await route.abort();
    });
    let [sw] = ctx.serviceWorkers();
    sw ??= await ctx.waitForEvent('serviceworker');
    extId = new URL(sw.url()).host;
    page = ctx.pages().find((p) => p.url().startsWith(`chrome-extension://${extId}/app.html`)) ?? (await ctx.waitForEvent('page', { predicate: (p) => p.url().includes('app.html'), timeout: 10_000 }).catch(() => null)) ?? (await ctx.newPage());
    if (!page.url().includes('app.html')) await page.goto(`chrome-extension://${extId}/app.html`);
    page.on('pageerror', (e) => errors.push(e.message));
  }, 60_000);

  afterAll(async () => {
    await ctx?.close();
  });

  it('opens setup when she has none', async () => {
    await page.waitForSelector('form[data-wiz="1"]');
    expect(await page.textContent('#page-title')).toBe('Set up the Fill button');
    expect(await page.textContent('nav')).not.toMatch(/Jobs\b|Applications/);
    await shot('welcome');
  });

  it('reads her PDF resume in the browser', async () => {
    await page.setInputFiles('#drop input[type=file]', 'tests/fixtures/maria-lopez-rn.pdf');
    await page.click('form[data-wiz="1"] button[type=submit]');
    await page.waitForSelector('form[data-wiz="2"]');
    expect(await page.inputValue('[name=firstName]')).toBe('Maria');
    expect(await page.inputValue('[name=email]')).toBe('maria.lopez@example.com');
    expect(await page.textContent('.resume-preview')).toMatch(/Epic EHR/);
    expect(await page.$('[name=titles]')).toBeNull(); // the extension doesn't look for jobs
    // Five things to confirm, and nothing else in the way: what was read is folded up.
    expect(await page.locator('.five h3').allTextContents()).toEqual(['1Legal name', '2Email', '3Phone', '4Where you live', '5Working in the US']);
    expect(await page.locator('[data-read]').getAttribute('open')).toBeNull();
    expect(await page.$('[name=over18]')).toBeNull();
    await shot('resume-read');
  });

  it('is ready to fill after those five, without looking for jobs', async () => {
    await page.check('[name=authorized][value=yes]');
    await page.check('[name=sponsorship][value=no]');
    await page.click('form[data-wiz="2"] button[type=submit]');
    await page.waitForSelector('text=Ready to fill');
    expect(await page.textContent('#view')).toMatch(/Filling as Maria Lopez/);
    expect(await page.getAttribute('a:has-text("Find jobs on the ApplyPilot website")', 'href')).toBe('https://applypilot.kevinvtran.dev/');
    await shot('fill-ready');
    expect(boards.calls).toEqual([]);
    const stored = await page.evaluate(() => chrome.storage.local.get(null));
    // Her resume file as she chose it is kept too, so Fill can attach her own instead of one made for a job.
    expect(Object.keys(stored).sort()).toEqual(['ownResume', 'setup']);
    expect((stored as { ownResume: { name: string } }).ownResume.name).toBe('maria-lopez-rn.pdf');
    // Nothing she wasn't asked is assumed.
    expect((stored as { setup: { answers: object } }).setup.answers).toEqual({ authorizedToWorkInUs: true, requiresSponsorship: false, salaryUsd: null, hourlyUsd: null, howDidYouHear: null, arrangements: [], consentDataProcessing: false });
  });

  it('changes an answer on the Fill page without redoing setup', async () => {
    // Optional questions start as "Leave for me": nothing is guessed until she answers.
    expect(await page.isChecked('[data-answers] [name=clearance][value=""]')).toBe(true);
    expect(await page.isChecked('[data-answers] [name=relative][value=""]')).toBe(true);
    await page.click('[data-more]');
    for (const [k, v] of [['over18', 'yes'], ['relative', 'no'], ['background', 'yes'], ['relocate', 'no']] as const) await page.check(`[data-answers] [name=${k}][value=${v}]`);
    await page.check('[data-answers] [name=arr][value=onsite]');
    await page.fill('[data-answers] [name=notice]', '2');
    await page.check('[data-answers] [name=consent]');
    await page.check('[data-answers] [name=clearance][value=no]');
    await page.check('[data-answers] [name=license][value=yes]');
    await page.fill('[data-answers] [name=nearby]', 'Fort Worth, Shreveport LA; Plano');
    // Her address, a new phone and hourly pay go in here too.
    expect(await page.inputValue('[data-answers] [name=email]')).toBe('maria.lopez@example.com');
    for (const [k, v] of [['street', '12 Sample St'], ['zip', '80202'], ['phone', '303-555-0142'], ['salary', '38.5']] as const) await page.fill(`[data-answers] [name=${k}]`, v);
    await page.selectOption('[data-answers] [name=per]', 'hour');
    await page.check('[data-answers] [name=before][value=no]');
    expect(await page.inputValue('[data-answers] [name=lang] >> nth=0')).toBe(''); // never read from her resume
    await page.fill('[data-answers] [name=lang] >> nth=0', 'Spanish');
    await page.selectOption('[data-answers] [name=langlevel] >> nth=0', 'conversational');
    await shot('fill-answers');
    await page.click('[data-answers] button[type=submit]');
    await page.waitForSelector('text=Answers saved');
    const kept = (await page.evaluate(() => chrome.storage.local.get('setup'))) as { setup: Record<'contact' | 'location' | 'answers', object> & { master: { contact: object } } };
    expect(kept.setup.location).toEqual({ city: 'Denver', state: 'CO', street: '12 Sample St', zip: '80202' });
    expect(kept.setup.contact).toMatchObject({ phone: '303-555-0142' });
    expect(kept.setup.master.contact).toMatchObject({ name: 'Maria Lopez', phone: '303-555-0142', location: 'Denver, CO' });
    expect(kept.setup.answers).toMatchObject({ salaryUsd: null, hourlyUsd: 38.5, workedForThemBefore: false, languages: [{ language: 'Spanish', level: 'conversational' }] });
    const { setup } = (await page.evaluate(() => chrome.storage.local.get('setup'))) as { setup: { targets: { nearbyCities: string[] }; answers: Record<string, unknown>; contact: { firstName: string } } };
    expect(setup.answers).toMatchObject({ activeClearance: false, driversLicense: true, relativeAtCompany: false, over18: true });
    expect(setup.answers).not.toHaveProperty('willingToTravel');
    expect(setup.contact.firstName).toBe('Maria');
    expect(setup.targets.nearbyCities).toEqual(['Fort Worth', 'Shreveport, LA', 'Plano']);
  });

  it('on the company form, "Fill with ApplyPilot" fills her answers, and never submits', async () => {
    // The company's form is the runner's local mock, served at the real form address; nothing reaches Greenhouse.
    // Plus the usual screening block's relative question, word for word from a live form.
    const relative = `<div class="field"><label for="q_rel">Do you currently have a relative employed by our company?<span class="asterisk">*</span></label>
    <select id="q_rel" name="q_rel" required><option value="">Please select</option><option>Yes</option><option>No</option></select></div>`;
    const html = readFileSync(resolve('../runner/tests/fixtures/forms/greenhouse.html'), 'utf8')
      .replace('<script src="_guard.js"></script>', `<script>${readFileSync(resolve('../runner/tests/fixtures/forms/_guard.js'), 'utf8')}</script>`)
      .replace('<div class="field"><label for="q_hear">', `${relative}\n  <div class="field"><label for="q_hear">`);
    await ctx.route('https://job-boards.greenhouse.io/denverhealth/jobs/101', (r) => r.fulfill({ contentType: 'text/html', body: html }));
    const form = await ctx.newPage();
    form.on('pageerror', (e) => errors.push(e.message));
    await form.goto('https://job-boards.greenhouse.io/denverhealth/jobs/101');
    await form.getByRole('button', { name: 'Fill with ApplyPilot' }).click();
    await form.getByText('Ready for your review').waitFor();
    expect(await form.inputValue('#first_name')).toBe('Maria');
    expect(await form.inputValue('#q_spon')).toBe('No');
    expect(await form.inputValue('#q_rel')).toBe('No');
    // The spelling check runs in the extension, from its own word list: no request leaves for it.
    await form.evaluate(() => document.querySelector('form')!.insertAdjacentHTML('afterbegin', '<label for="more">Tell us about your telemetry work</label><textarea id="more"></textarea>'));
    await form.locator('#more').pressSequentially('I am definately a strong telemetry nurse.');
    await form.locator('#first_name').focus();
    await form.getByText('spelling: “definately” → “definitely”').waitFor();
    expect(await form.evaluate(() => document.body.dataset['submitted'])).toBeUndefined();
    // This page says nothing about the job, so her own file went in, and the panel says so.
    await form.getByText('Your own resume: maria-lopez-rn.pdf').waitFor();
    expect(await form.$eval('#resume', (i: HTMLInputElement) => i.files?.[0]?.size)).toBe(readFileSync('tests/fixtures/maria-lopez-rn.pdf').length);
    await form.close();
  });

  it('makes a resume for a job she found herself, keeps a copy of what she sent, and deletes it when she says', async () => {
    const posting = readFileSync(resolve('tests/fixtures/posting-and-form.html'), 'utf8').replace(/<script src="[^"]+_guard\.js"><\/script>/, `<script>${readFileSync(resolve('../runner/tests/fixtures/forms/_guard.js'), 'utf8')}</script>`);
    expect(posting).not.toContain('_guard.js');
    // The posting is on its own page; the form is the page under it.
    const formOnly = posting.replace(/<div class="job__description">[\s\S]*?<\/div>/, '');
    const asked: string[] = [];
    await ctx.route('https://job-boards.greenhouse.io/harborclinic/jobs/4412', (r) => (asked.push(r.request().headers()['cookie'] ?? ''), r.fulfill({ contentType: 'text/html', body: posting })));
    await ctx.route('https://job-boards.greenhouse.io/harborclinic/jobs/4412/apply', (r) => r.fulfill({ contentType: 'text/html', body: formOnly }));
    await ctx.addCookies([{ name: 'session', value: 'hers', url: 'https://job-boards.greenhouse.io/' }]);
    const form = await ctx.newPage();
    form.on('pageerror', (e) => errors.push(e.message));
    await form.goto('https://job-boards.greenhouse.io/harborclinic/jobs/4412/apply');
    await form.getByRole('button', { name: 'Fill with ApplyPilot' }).click();
    await form.getByText('Resume made for this job: Night Nurse, Telemetry').waitFor();
    if (SHOTS) await form.screenshot({ path: join(SHOTS, 'resume-made.png') });
    expect(asked).toEqual(['']); // one request for the posting, without her cookies
    const made = await form.$eval('#resume', async (i: HTMLInputElement) => ({ name: i.files![0]!.name, type: i.files![0]!.type, head: (await i.files![0]!.text()).slice(0, 5) }));
    expect(made).toEqual({ name: 'Maria_Lopez_Resume.pdf', type: 'application/pdf', head: '%PDF-' });
    await form.getByRole('button', { name: 'Use my own instead' }).click();
    await form.getByText('Your own resume: maria-lopez-rn.pdf').waitFor();
    await form.getByRole('button', { name: 'Use one made for this job' }).click();
    await form.getByText('Resume made for this job').waitFor();
    expect(await form.$eval('#resume', (i: HTMLInputElement) => i.files?.[0]?.name)).toBe('Maria_Lopez_Resume.pdf');
    expect(((await page.evaluate(() => chrome.storage.local.get('sent'))) as { sent?: unknown[] }).sent).toBeUndefined();
    await form.click('#submit_app');
    await expect.poll(async () => ((await page.evaluate(() => chrome.storage.local.get('sent'))) as { sent?: unknown[] }).sent?.length).toBe(1);
    await form.close();
    await page.bringToFront();
    await page.reload();
    const card = page.locator('[data-sent]');
    await card.getByText('Night Nurse, Telemetry · Harbor Clinic').click();
    expect(await card.locator('dl').innerText()).toMatch(/First Name\s+Maria\s+Last Name\s+Lopez\s+Email\s+maria\.lopez@example\.com\s+Resume\/CV\s+Maria_Lopez_Resume\.pdf/);
    expect(await card.textContent()).toContain('Resume: Maria_Lopez_Resume.pdf, made for this job');
    if (SHOTS) await card.screenshot({ path: join(SHOTS, 'sent-answers.png') });
    if (SHOTS) await page.locator('[data-attach]').screenshot({ path: join(SHOTS, 'resume-choice.png') });
    // Her choice of resume for every form, on the same page.
    await page.check('[data-attach] [value=own]');
    await page.getByText('Fill attaches your own file').waitFor();
    await page.check('[data-attach] [value=made]');
    page.once('dialog', (d) => void d.accept());
    await card.getByRole('button', { name: 'Delete: Night Nurse, Telemetry · Harbor Clinic' }).click();
    await card.getByText('None yet.').waitFor();
    expect(((await page.evaluate(() => chrome.storage.local.get('sent'))) as { sent: unknown[] }).sent).toEqual([]);
    // Turned off: the next form she sends leaves no copy.
    await card.getByLabel('Save a copy when I press Submit').uncheck();
    await page.getByText('No copies will be saved').waitFor();
    const again = await ctx.newPage();
    await again.goto('https://job-boards.greenhouse.io/harborclinic/jobs/4412/apply');
    await again.getByRole('button', { name: 'Fill with ApplyPilot' }).click();
    await again.getByText('Ready for your review').waitFor();
    await again.click('#submit_app');
    await again.waitForTimeout(600);
    await again.close();
    expect(((await page.evaluate(() => chrome.storage.local.get('sent'))) as { sent: unknown[] }).sent).toEqual([]);
    await card.getByLabel('Save a copy when I press Submit').check();
    await page.getByText('A copy is saved when you press Submit').waitFor();
  }, 60_000);

  it('goes on by itself on the next page of a form that loads each page anew, and not on another job', async () => {
    const boxes = [
      '<label for="first_name">First Name *</label><input id="first_name" required><label for="last_name">Last Name *</label><input id="last_name" required>',
      '<label for="q_auth">Are you legally authorized to work in the United States? *</label><select id="q_auth" required><option value="">Select</option><option>Yes</option><option>No</option></select>',
    ];
    const pageOf = (n: number) => `<!doctype html><title>Apply</title><h1>Step ${n}</h1><form action="?step=${n + 1}" onsubmit="event.preventDefault(); location.search = 'step=${n + 1}'">${boxes[n - 1] ?? 'Read it over.'}<button>${n < 3 ? 'Next' : 'Submit application'}</button></form>`;
    await ctx.route(/job-boards\.greenhouse\.io\/denverhealth\/jobs\/(103|104)/, (r) => r.fulfill({ contentType: 'text/html', body: pageOf(Number(new URL(r.request().url()).searchParams.get('step') ?? 1)) }));
    const form = await ctx.newPage();
    form.on('pageerror', (e) => errors.push(e.message));
    await form.goto('https://job-boards.greenhouse.io/denverhealth/jobs/103?step=1');
    await form.getByRole('button', { name: 'Fill with ApplyPilot' }).click();
    await form.getByText('ApplyPilot fills the next page.').waitFor();
    expect(await form.inputValue('#first_name')).toBe('Maria');
    await form.getByRole('button', { name: 'Next', exact: true }).click();
    await form.waitForURL(/step=2/);
    await expect.poll(() => form.inputValue('#q_auth'), { timeout: 8000 }).toBe('Yes');
    // Another job in the same tab waits for her press.
    await form.goto('https://job-boards.greenhouse.io/denverhealth/jobs/104?step=1');
    await form.getByRole('button', { name: 'Fill with ApplyPilot' }).waitFor();
    await form.waitForTimeout(1500);
    expect(await form.inputValue('#first_name')).toBe('');
    // So does the same job in another tab.
    const other = await ctx.newPage();
    await other.goto('https://job-boards.greenhouse.io/denverhealth/jobs/103?step=1');
    await other.getByRole('button', { name: 'Fill with ApplyPilot' }).waitFor();
    await other.waitForTimeout(1200);
    expect(await other.inputValue('#first_name')).toBe('');
    await Promise.all([form.close(), other.close()]);
  }, 40_000);

  it('fills a form by itself once she reaches it, only on a site she turned on, and never sends it', async () => {
    const html = `<!doctype html><title>Nurse</title><h1>Nurse</h1><p style="height:3000px">About the job</p><form onsubmit="document.body.dataset.submitted='1';return false"><label for="first_name">First Name *</label><input id="first_name" required><label for="last_name">Last Name *</label><input id="last_name" required value="Lopez-Diaz"><button>Submit application</button></form>`;
    await ctx.route(/job-boards\.greenhouse\.io\/denverhealth\/jobs\/(105|106)/, (r) => r.fulfill({ contentType: 'text/html', body: html }));
    const form = await ctx.newPage();
    form.on('pageerror', (e) => errors.push(e.message));
    await form.goto('https://job-boards.greenhouse.io/denverhealth/jobs/105');
    await form.locator('#first_name').scrollIntoViewIfNeeded();
    await form.waitForTimeout(800);
    expect(await form.inputValue('#first_name')).toBe(''); // off until she turns it on
    await form.getByRole('button', { name: 'Fill with ApplyPilot' }).click();
    await form.getByLabel('Fill greenhouse.io forms as soon as I open one').check();
    await form.getByText('Many sites upload your resume as soon as it is attached.').waitFor();
    await form.goto('https://job-boards.greenhouse.io/denverhealth/jobs/106');
    await form.getByRole('button', { name: 'Fill with ApplyPilot' }).waitFor();
    await form.waitForTimeout(800);
    expect(await form.inputValue('#first_name')).toBe(''); // still reading about the job
    await form.locator('#first_name').scrollIntoViewIfNeeded();
    await form.getByText('Ready for your review').waitFor();
    expect(await form.inputValue('#first_name')).toBe('Maria');
    expect(await form.inputValue('#last_name')).toBe('Lopez-Diaz'); // already there: not hers to lose
    expect(await form.evaluate(() => document.body.dataset['submitted'])).toBeUndefined();
    await form.getByLabel('Fill greenhouse.io forms as soon as I open one').uncheck();
    await expect.poll(async () => ((await page.evaluate(() => chrome.storage.local.get('prefs'))) as { prefs: { autoFillSites: string[] } }).prefs.autoFillSites).toEqual([]);
    await form.close();
  }, 30_000);

  it('puts back what she typed when the page is closed before she sent it', async () => {
    const html = `<!doctype html><title>Nurse</title><h1>Nurse</h1><form><label for="first_name">First Name *</label><input id="first_name" required><label for="last_name">Last Name *</label><input id="last_name" required>
      <label for="why">Tell us about a hard shift *</label><textarea id="why" required></textarea><label for="bird">Favorite bird *</label><select id="bird" required><option value="">Select</option><option>Owl</option><option>Wren</option></select>
      <label for="ssn">Social Security number *</label><input id="ssn" required><button>Submit application</button></form>`;
    await ctx.route(/job-boards\.greenhouse\.io\/denverhealth\/jobs\/(107|108)/, (r) => r.fulfill({ contentType: 'text/html', body: html }));
    const first = await ctx.newPage();
    await first.goto('https://job-boards.greenhouse.io/denverhealth/jobs/107');
    await first.getByRole('button', { name: 'Fill with ApplyPilot' }).click();
    await first.getByText('Ready for your review').waitFor();
    await first.locator('#why').pressSequentially('A full unit and two call-outs.');
    await first.locator('#bird').press('w'); // a real key: Chrome picks Wren
    await first.locator('#first_name').fill('Mia');
    await first.locator('#first_name').press('End');
    await first.locator('#ssn').pressSequentially('123-45-6789');
    await first.waitForTimeout(1100);
    await first.close();
    const places = JSON.stringify(await page.evaluate(() => chrome.storage.local.get('places')));
    expect(places).toContain('two call-outs');
    expect(places).not.toContain('6789');
    // Another job's form knows nothing of it.
    const other = await ctx.newPage();
    await other.goto('https://job-boards.greenhouse.io/denverhealth/jobs/108');
    await other.getByRole('button', { name: 'Fill with ApplyPilot' }).click();
    await other.getByText('Ready for your review').waitFor();
    expect(await other.inputValue('#why')).toBe('');
    await other.close();
    const again = await ctx.newPage();
    again.on('pageerror', (e) => errors.push(e.message));
    await again.goto('https://job-boards.greenhouse.io/denverhealth/jobs/107');
    await again.getByRole('button', { name: 'Put back my answers' }).click();
    await again.getByText(/Put back what you typed here before/).waitFor();
    expect(await again.inputValue('#why')).toBe('A full unit and two call-outs.');
    expect(await again.inputValue('#bird')).toBe('Wren');
    expect(await again.inputValue('#first_name')).toBe('Mia');
    expect(await again.inputValue('#last_name')).toBe('Lopez');
    await again.close();
  }, 30_000);

  it('also puts back an answer to a question that came after Fill, when a choice opened it', async () => {
    const html = `<!doctype html><title>Nurse</title><h1>Nurse</h1><form><label for="first_name">First Name *</label><input id="first_name" required><label for="last_name">Last Name *</label><input id="last_name" required>
      <label for="bird">Favorite bird *</label><select id="bird" required><option value="">Select</option><option>Owl</option><option>Wren</option></select><div id="more"></div><button>Submit application</button></form>
      <script>document.getElementById('bird').addEventListener('change', (e) => { document.getElementById('more').innerHTML = e.target.value === 'Wren' ? '<label for="whybird">Where did you last see a wren? *</label><textarea id="whybird" required></textarea>' : ''; });</script>`;
    await ctx.route(/job-boards\.greenhouse\.io\/denverhealth\/jobs\/207/, (r) => r.fulfill({ contentType: 'text/html', body: html }));
    const first = await ctx.newPage();
    await first.goto('https://job-boards.greenhouse.io/denverhealth/jobs/207');
    await first.getByRole('button', { name: 'Fill with ApplyPilot' }).click();
    await first.getByText('Ready for your review').waitFor();
    await first.locator('#bird').press('w');
    await first.locator('#whybird').pressSequentially('By the creek behind the clinic.');
    await first.waitForTimeout(1400);
    await first.close();
    expect(JSON.stringify(await page.evaluate(() => chrome.storage.local.get('places')))).toContain('behind the clinic');
    const again = await ctx.newPage();
    await again.goto('https://job-boards.greenhouse.io/denverhealth/jobs/207');
    await again.getByRole('button', { name: 'Put back my answers' }).click();
    await again.getByText(/Put back what you typed here before/).waitFor();
    expect(await again.inputValue('#bird')).toBe('Wren');
    await expect.poll(() => again.inputValue('#whybird')).toBe('By the creek behind the clinic.');
    await again.close();
  }, 30_000);

  it('the Fill button comes back when the page redraws itself after load (Greenhouse\'s React pages do)', async () => {
    const redraw = `<script>setTimeout(() => { document.documentElement.innerHTML = document.documentElement.innerHTML; document.body.dataset.redrawn = '1'; }, 1500)</script>`;
    const html = readFileSync(resolve('../runner/tests/fixtures/forms/greenhouse.html'), 'utf8').replace('<script src="_guard.js"></script>', redraw);
    await ctx.route('https://job-boards.greenhouse.io/denverhealth/jobs/102', (r) => r.fulfill({ contentType: 'text/html', body: html }));
    const form = await ctx.newPage();
    await form.goto('https://job-boards.greenhouse.io/denverhealth/jobs/102');
    await form.getByRole('button', { name: 'Fill with ApplyPilot' }).waitFor();
    await form.waitForSelector('body[data-redrawn="1"]');
    await form.waitForTimeout(300);
    expect(await form.getByRole('button', { name: 'Fill with ApplyPilot' }).isVisible()).toBe(true);
    await form.close();
  });

  it('"Fill with extension" on a website job page opens the company form with her answers ready to fill', async () => {
    // The website's job page, reduced to its contract with the extension: the button names the job by id.
    const sitePage = `<!doctype html><html lang="en"><title>Job</title><main><h1>Patient Care Technician</h1>
      <div data-ext="on" hidden><button type="button" data-applypilot-fill="pct77abc">Fill with extension</button><p data-applypilot-status role="status"></p></div>
      <script>const on = () => { if (document.documentElement.dataset.applypilotExtension) document.querySelector('[data-ext=on]').hidden = false; };
      on(); document.addEventListener('applypilot-extension', on);</script></main></html>`;
    await ctx.route('https://applypilot.kevinvtran.dev/job/**', (r) => r.fulfill({ contentType: 'text/html', body: sitePage }));
    await ctx.route('https://applypilot.kevinvtran.dev/d/abc.gz', (r) =>
      r.fulfill({
        contentType: 'application/gzip',
        body: gzipSync(JSON.stringify({ pct77abc: { id: 'pct77abc', title: 'Patient Care Technician', company: 'UCHealth', location: 'Aurora, CO', moreLocations: 0, states: ['CO'], country: 'us', workplace: 'onsite', field: 'healthcare', level: 'mid', pay: null, posted: '2026-12-08', skills: [], yearsMin: null, place: '', otherPlaces: [], locations: ['Aurora, CO'], description: 'Patient care on a busy unit. BLS. Epic EHR.', url: 'https://job-boards.greenhouse.io/uchealth/jobs/77', ats: 'greenhouse' } })),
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
    // A script on the page, even one of the extension's own, can't open what the extension keeps.
    const reach = await ctx.serviceWorkers()[0]!.evaluate(async (url) => {
      const [tab] = await chrome.tabs.query({ url });
      const [r] = await chrome.scripting.executeScript({ target: { tabId: tab!.id! }, func: () => chrome.storage.local.get(null).then((all) => `read ${Object.keys(all).join()}`, (e: Error) => `refused: ${e.message}`) });
      return r!.result;
    }, 'https://applypilot.kevinvtran.dev/job/*');
    expect(reach).toMatch(/^refused: .*not allowed/i);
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
    expect(await form.$eval('#resume', (i: HTMLInputElement) => i.files?.[0]?.name)).toBe('Maria_Lopez_Resume.pdf');
    if (SHOTS) await form.screenshot({ path: join(SHOTS, 'form-filled.png') });
    expect(await form.evaluate(() => document.body.dataset['submitted'])).toBeUndefined();
    // The page learned only that it worked; it was given nothing about her.
    expect(await site.evaluate(() => document.body.innerText)).not.toMatch(/Maria|example\.com|303-555/);
    await form.getByRole('button', { name: 'I submitted it' }).click();
    await form.getByText('Recorded as applied').waitFor();
    await Promise.all([form.close(), site.close()]);
  });

  it('once she applied, the filler on that form fills nothing (never apply twice)', async () => {
    const form = await ctx.newPage();
    await form.goto('https://job-boards.greenhouse.io/uchealth/jobs/77');
    await form.getByRole('button', { name: 'Fill with ApplyPilot' }).click();
    await form.getByText('Already applied').waitFor();
    expect(await form.inputValue('#first_name')).toBe('');
    await form.close();
  });

  it('going through saved jobs, "I submitted it, next job" opens the next form in that tab and fills it, and never a job twice', async () => {
    const job = (id: string, n: number) => ({ id, title: 'Patient Care Technician', company: 'UCHealth', location: 'Aurora, CO', moreLocations: 0, states: ['CO'], country: 'us', workplace: 'onsite', field: 'healthcare', level: 'mid', pay: null, posted: '2026-12-08', skills: [], yearsMin: null, place: '', otherPlaces: [], locations: ['Aurora, CO'], description: 'Patient care on a busy unit. BLS. Epic EHR.', url: `https://job-boards.greenhouse.io/uchealth/jobs/${n}`, ats: 'greenhouse' });
    await ctx.unroute('https://applypilot.kevinvtran.dev/d/abc.gz');
    await ctx.route('https://applypilot.kevinvtran.dev/d/abc.gz', (r) => r.fulfill({ contentType: 'application/gzip', body: gzipSync(JSON.stringify({ pct77abc: job('pct77abc', 77), rn88aabc: job('rn88aabc', 88), ma89aabc: job('ma89aabc', 89) })) }));
    // The website's job page while she goes through her saved jobs: the button also names the ones after this.
    // The first of them is the job she applied to above.
    const sitePage = `<!doctype html><html lang="en"><title>Job</title><main><h1>Patient Care Technician</h1>
      <button type="button" data-applypilot-fill="rn88aabc" data-applypilot-next="pct77abc,ma89aabc,not an id">Fill with extension</button><p data-applypilot-status role="status"></p>
      <p id="told"></p><script>document.addEventListener('applypilot-applied', () => (told.textContent = document.documentElement.dataset.applypilotApplied));</script></main></html>`;
    await ctx.unroute('https://applypilot.kevinvtran.dev/job/**');
    await ctx.route('https://applypilot.kevinvtran.dev/job/**', (r) => r.fulfill({ contentType: 'text/html', body: sitePage }));
    const html = readFileSync(resolve('../runner/tests/fixtures/forms/greenhouse.html'), 'utf8').replace('<script src="_guard.js"></script>', `<script>${readFileSync(resolve('../runner/tests/fixtures/forms/_guard.js'), 'utf8')}</script>`);
    await ctx.route(/job-boards\.greenhouse\.io\/uchealth\/jobs\/(88|89)$/, (r) => r.fulfill({ contentType: 'text/html', body: html }));
    const site = await ctx.newPage();
    site.on('pageerror', (e) => errors.push(e.message));
    await site.goto('https://applypilot.kevinvtran.dev/job/?id=rn88aabc');
    const [form] = await Promise.all([ctx.waitForEvent('page'), site.getByRole('button', { name: 'Fill with extension' }).click()]);
    await site.getByText('Opened the company’s form in a new tab').waitFor();
    await form.goto('https://job-boards.greenhouse.io/uchealth/jobs/88');
    form.on('pageerror', (e) => errors.push(e.message));
    await form.getByRole('button', { name: 'Fill with ApplyPilot' }).click();
    await form.getByText('Ready for your review').waitFor();
    expect(await form.evaluate(() => document.body.dataset['submitted'])).toBeUndefined();
    // Where the extension sends the tab is noted here; the test then loads it through the local answers.
    const sw = ctx.serviceWorkers()[0]!;
    await sw.evaluate(() => {
      const g = globalThis as unknown as { sent: string[]; update: typeof chrome.tabs.update };
      g.sent = [];
      g.update = chrome.tabs.update;
      chrome.tabs.update = ((_tab: number, o: chrome.tabs.UpdateProperties) => (g.sent.push(o.url ?? ''), Promise.resolve())) as unknown as typeof chrome.tabs.update;
    });
    await form.getByRole('button', { name: 'I submitted it, next job' }).click();
    await form.getByText('Opening the next job on your list…').waitFor();
    await expect.poll(() => sw.evaluate(() => (globalThis as unknown as { sent: string[] }).sent)).toEqual(['https://job-boards.greenhouse.io/uchealth/jobs/89']);
    // Her page on the website is told which job it was, and nothing about her.
    await expect.poll(() => site.locator('#told').textContent()).toBe('rn88aabc');
    expect(await site.evaluate(() => document.body.innerText)).not.toMatch(/Maria|example\.com|303-555/);
    await form.goto('https://job-boards.greenhouse.io/uchealth/jobs/89');
    // Filled without another press, and not sent.
    await form.getByText('Ready for your review').waitFor();
    expect(await form.inputValue('#first_name')).toBe('Maria');
    expect(await form.evaluate(() => document.body.dataset['submitted'])).toBeUndefined();
    // The last of the list: nothing more to open. Opened again, it is not filled by itself.
    expect(await form.getByRole('button', { name: 'I submitted it', exact: true }).count()).toBe(1);
    await form.reload();
    await form.getByRole('button', { name: 'Fill with ApplyPilot' }).waitFor();
    await form.waitForTimeout(800);
    expect(await form.inputValue('#first_name')).toBe('');
    await sw.evaluate(() => {
      const g = globalThis as unknown as { update: typeof chrome.tabs.update };
      chrome.tabs.update = g.update;
    });
    await Promise.all([form.close(), site.close()]);
  }, 40_000);

  it('redoes setup from a Word resume whose jobs give only years, without asking for months', async () => {
    const lines = [
      'Maria Lopez', 'Denver, CO | (555) 010-0100 | maria.lopez@example.com', 'EXPERIENCE',
      'Registered Nurse, Acme Health, Denver, CO, 2019 - 2024', 'Cared for patients on a 30-bed unit', 'Trained new nurses on Epic EHR',
      'EDUCATION', 'State University, B.S. Nursing, 2018', 'SKILLS', 'Epic EHR, Triage, Patient education',
    ];
    const xml = `<w:document><w:body>${lines.map((l) => `<w:p><w:r><w:t>${l}</w:t></w:r></w:p>`).join('')}</w:body></w:document>`;
    await page.bringToFront();
    await page.click('[data-redo-setup]');
    await page.waitForSelector('form[data-wiz="1"]');
    await page.setInputFiles('#drop input[type=file]', { name: 'resume.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from(docx(xml)) });
    await page.click('form[data-wiz="1"] button[type=submit]');
    await page.waitForSelector('form[data-wiz="2"]');
    expect(await page.inputValue('[name=start-0]')).toBe('2019');
    expect(await page.inputValue('[name=end-0]')).toBe('2024');
    expect(await page.textContent('[data-education]')).toBe("On forms: School: State University · Degree: Bachelor's · Field of study: Nursing");
    expect(await page.inputValue('[name=summary]')).toBe(''); // optional, so setup must finish without one
    // A new resume keeps the answers she gave before.
    expect(await page.isChecked('[name=authorized][value=yes]')).toBe(true);
    await page.click('form[data-wiz="2"] button[type=submit]');
    await page.waitForSelector('text=Ready to fill');
    expect(await page.isChecked('[data-answers] [name=arr][value=onsite]')).toBe(true);
    expect(await page.isChecked('[data-answers] [name=relative][value=no]')).toBe(true);
    expect(await page.inputValue('[data-answers] [name=salary]')).toBe('38.5');
    expect(await page.inputValue('[data-answers] [name=nearby]')).toBe('Fort Worth; Shreveport, LA; Plano');
    const { setup } = (await page.evaluate(() => chrome.storage.local.get('setup'))) as { setup: { master: { experience: Array<{ start: string }> }; location: object } };
    expect(setup.location).toMatchObject({ street: '12 Sample St', zip: '80202' });
    expect(setup.master.experience[0]!.start).toBe('2019');
  });

  it('remembers every answer she types after Fill, also in a box the page drew anew or added later, and fills them on another form', async () => {
    const html = `<!doctype html><title>Nurse</title><h1>Nurse</h1><form><label for="first_name">First Name *</label><input id="first_name" required><label for="last_name">Last Name *</label><input id="last_name" required>
      <label for="ta">Describe your charge nurse experience *</label><textarea id="ta" required></textarea>
      <label for="play">Do you play an instrument? *</label><select id="play" required><option value="">Select</option><option>Yes</option><option>No</option></select><div id="late"></div>
      <div id="box"><label for="speed">What is your typing speed? *</label><input id="speed" required></div>
      <label for="us">Can you travel within the US? *</label><input id="us" required><label for="county">County *</label><input id="county" required>
      <label for="here">Why do you want to work here? *</label><textarea id="here" required></textarea><button>Submit application</button></form>
      <script>document.getElementById('play').addEventListener('change', () => { document.getElementById('late').innerHTML = '<label for="which">Favorite instrument *</label><input id="which" required>'; const b = document.getElementById('box'); b.innerHTML = b.innerHTML; });</script>`;
    await ctx.route(/job-boards\.greenhouse\.io\/denverhealth\/jobs\/(311|312)/, (r) => r.fulfill({ contentType: 'text/html', body: html }));
    const first = await ctx.newPage();
    first.on('pageerror', (e) => errors.push(e.message));
    await first.goto('https://job-boards.greenhouse.io/denverhealth/jobs/311');
    await first.getByRole('button', { name: 'Fill with ApplyPilot' }).click();
    await first.getByText('Ready for your review').waitFor();
    await first.locator('#play').press('y');
    const typed = { ta: 'I led nights.', which: 'Cello', speed: '80', us: 'Sure', county: 'Denver County' };
    for (const [id, text] of Object.entries(typed)) await first.locator(`#${id}`).pressSequentially(text);
    await first.locator('#here').pressSequentially('Only for this one.');
    await first.locator('#first_name').click();
    await first.getByText('County: Denver County').waitFor();
    await first.close();
    const next = await ctx.newPage();
    await next.goto('https://job-boards.greenhouse.io/denverhealth/jobs/312');
    await next.getByRole('button', { name: 'Fill with ApplyPilot' }).click();
    await next.getByText('Ready for your review').waitFor();
    expect(await next.inputValue('#play')).toBe('Yes');
    for (const [id, text] of Object.entries(typed)) expect(await next.inputValue(`#${id}`), id).toBe(text);
    expect(await next.inputValue('#here')).not.toBe('Only for this one.');
    await next.close();
    await page.evaluate(() => chrome.storage.local.remove(['remembered', 'places']));
  }, 40_000);

  it('lists the remembered answers, changes one, removes one, and can be turned off', async () => {
    const at = '2026-12-23T00:00:00.000Z';
    await page.evaluate((r) => chrome.storage.local.set({ remembered: r }), { 'do you own a car': { label: 'Do you own a car?', value: 'Yes', at }, 'typing speed': { label: 'Typing <b>speed</b>', value: '80', at } });
    await page.reload();
    const card = page.locator('[data-remembered]');
    await card.getByText('Do you own a car?').waitFor();
    expect(await card.textContent()).toContain('Typing <b>speed</b>');
    const speed = card.getByLabel('Typing <b>speed</b>', { exact: true });
    await speed.fill('95');
    await speed.blur();
    await page.getByText('Saved', { exact: true }).waitFor();
    await speed.fill('123-45-6789');
    await speed.blur();
    await page.getByText('That answer can’t be kept').waitFor();
    expect(await speed.inputValue()).toBe('95');
    await card.getByRole('button', { name: 'Remove: Do you own a car?' }).click();
    await page.getByText('Removed').waitFor();
    expect(await card.textContent()).not.toContain('Do you own a car?');
    expect(Object.keys(((await page.evaluate(() => chrome.storage.local.get('remembered'))) as { remembered: object }).remembered)).toHaveLength(1);
    // A high school her resume leaves out: added once, kept as a school of its own.
    await card.getByLabel('High school name').fill('Hill High School');
    await card.getByLabel('State (2 letters, optional)').fill('co');
    await card.getByRole('group', { name: 'Did you graduate?' }).getByLabel('Yes').check();
    await card.getByRole('button', { name: 'Add high school' }).click();
    await page.getByText('High school added').waitFor();
    expect(await card.getByLabel('State (Hill High School)', { exact: true }).inputValue()).toBe('CO');
    expect(await card.getByLabel('Graduated (Hill High School)', { exact: true }).inputValue()).toBe('Yes');
    expect(await card.getByRole('button', { name: 'Add high school' }).count()).toBe(0);
    const toggle = card.getByLabel('Remember what I answer on forms');
    expect(await toggle.isChecked()).toBe(true);
    await toggle.uncheck();
    await page.getByText('Fill won’t remember new answers').waitFor();
    await page.reload();
    expect(await toggle.isChecked()).toBe(false);
    if (process.env['SHOT']) await card.screenshot({ path: process.env['SHOT'] });
  });

  it('saves her setup as a file, and loads it back after everything was deleted', async () => {
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('[data-save-setup]')]);
    const before = (await page.evaluate(() => chrome.storage.local.get(['setup', 'ownResume', 'remembered']))) as Record<string, unknown>;
    const path = (await file.path())!;
    page.once('dialog', (d) => void d.accept());
    await page.click('[data-delete-all]');
    await page.waitForSelector('form[data-wiz="1"]');
    await page.setInputFiles('[data-load-setup]', { name: 'other.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"else"}') });
    await page.getByText('That file isn’t a Fill setup file').waitFor();
    await page.setInputFiles('[data-load-setup]', { name: 'setup.json', mimeType: 'application/json', buffer: readFileSync(path) });
    await page.waitForSelector('text=Ready to fill');
    const after = (await page.evaluate(() => chrome.storage.local.get(['setup', 'ownResume', 'remembered']))) as Record<string, unknown>;
    expect(after['setup']).toEqual(before['setup']);
    expect(after['ownResume']).toEqual(before['ownResume']);
    const said = (all: Record<string, unknown>) => Object.values(all['remembered'] as Record<string, { label: string; value: string }>).map((r) => [r.label, r.value]);
    expect(said(after)).toEqual(said(before));
    expect(said(after)).toHaveLength(6); // one answer, and the high school's five details
    await shot('setup-loaded');
  });

  it('says what is wrong with a file it cannot read', async () => {
    await page.click('[data-redo-setup]');
    await page.waitForSelector('form[data-wiz="1"]');
    await page.setInputFiles('#drop input[type=file]', { name: 'resume.doc', mimeType: 'application/msword', buffer: Buffer.from('\u00d0\u00cf old Word file') });
    await page.click('form[data-wiz="1"] button[type=submit]');
    await page.getByText('That file isn’t a PDF or a Word (.docx) file').waitFor();
  });

  it('only ever called the ApplyPilot site, never a company job board, and threw no page errors', () => {
    expect(boards.calls.every((u) => u.startsWith('https://applypilot.kevinvtran.dev/'))).toBe(true);
    expect(boardHits).toEqual([]);
    expect(errors).toEqual([]);
  });
});
