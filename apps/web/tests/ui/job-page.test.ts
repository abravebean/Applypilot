import { gunzipSync, gzipSync } from 'node:zlib';
/** A job's own page: facts, apply link, save / applied tracking, and every way it can fail to load. */
import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { STATE_NAMES } from '@applypilot/core/config/states.ts';
import { a11y, base, changeJobs, launch, listReady, open, overflowsX } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

describe('job page', () => {
  it('shows the facts, an excerpt and a safe link to the employer\'s own posting', async () => {
    const { page, clean } = await open(browser, '/?q=accountant');
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.waitForSelector('.job-actions');
    expect(await page.locator('h1').textContent()).toBe('Staff Accountant');
    expect(await page.title()).toBe('Staff Accountant at Ledger & Co · ApplyPilot');
    const facts = Object.fromEntries(
      await page.locator('.facts > div').evaluateAll((els) => els.map((e) => [e.querySelector('dt')!.textContent, e.querySelector('dd')!.textContent])),
    );
    expect(facts).toMatchObject({ Location: 'Phoenix, AZ', Pay: '$65k - $80kAbout $31 to $38 an hour' });
    expect(await page.locator('.desc').textContent()).toContain('QuickBooks');
    expect(await page.locator('[data-more]').textContent()).toBe('More Staff Accountant jobs near Phoenix, AZ →');
    const apply = page.locator('.job-actions a.btn.solid');
    expect(await apply.getAttribute('href')).toBe('https://apply.workable.com/ledger/j/acct');
    expect(await apply.getAttribute('target')).toBe('_blank');
    expect(await apply.getAttribute('rel')).toContain('noopener');
    // Next to Apply: it's the company's own posting, and no job costs money.
    expect(await page.locator('.job-actions + .trust-line').textContent()).toMatch(/apply directly with Ledger.*Never pay to get a job/);
    // The breadcrumb goes back to the list; the company link opens the company's page.
    await page.click('.lede a');
    await page.waitForSelector('text=See all 4 jobs');
    await clean();
  });

  it('shows the whole text also when it is kept under another job of the employer', async () => {
    const { page, clean } = await open(browser, '/?q=accountant');
    await listReady(page);
    const id = new URL((await page.locator('.row-link').first().getAttribute('href'))!, base()).searchParams.get('id')!;
    const other = 'zzzzzzzz0a1b2c';
    let whole = '';
    const asked: string[] = [];
    await page.route('**/d/*.gz*', async (route) => {
      const file = new URL(route.request().url()).pathname;
      asked.push(file);
      if (file.endsWith('/b2c.gz')) return route.fulfill({ body: gzipSync(JSON.stringify({ [other]: { id: other, description: whole } })) });
      const pack = JSON.parse(gunzipSync(await (await route.fetch()).body()).toString()) as Record<string, { description: string; textOf?: string }>;
      whole = pack[id]!.description;
      pack[id] = { ...pack[id]!, description: whole.slice(0, 10), textOf: other };
      return route.fulfill({ body: gzipSync(JSON.stringify(pack)) });
    });
    await page.goto(`${base()}/job/?id=${id}`);
    await page.waitForSelector('.job-actions');
    expect(await page.locator('.desc').textContent()).toContain('QuickBooks');
    expect(asked).toHaveLength(2);
    await clean();
  });

  it('a job on the employer\'s own site also links to its form', async () => {
    const { page, clean } = await open(browser, '/?q=charge+nurse');
    await listReady(page);
    await page.locator('.row-link', { hasText: 'Charge Nurse' }).first().click();
    await page.waitForSelector('.job-actions');
    expect(await page.locator('#apply').getAttribute('href')).toBe('https://hope.example.com/careers?gh_jid=4567');
    expect(await page.locator('#form-link a').getAttribute('href')).toBe('https://job-boards.greenhouse.io/embed/job_app?for=hope&token=4567');
    await clean();
  });

  it('a kept copy older than the list doesn\'t call an open job closed', async () => {
    const { page, clean } = await open(browser, '/?q=accountant');
    await listReady(page);
    // Cloudflare or the browser still holds the pack from before this job was posted.
    await page.route(/\/d\/\w+\.gz$/, (r) => r.fulfill({ body: '{}', contentType: 'application/gzip' }));
    await page.locator('.row-link').first().click();
    await page.waitForSelector('.job-actions');
    expect(await page.locator('h1').textContent()).toBe('Staff Accountant');
    await clean();
  });

  it('a site too busy to answer is asked once more', async () => {
    const { page } = await open(browser, '');
    const turnedAway = new Set<string>();
    await page.route(/\/data\/list[^/]*\.js\?v=\w+$/, (r) => {
      const file = new URL(r.request().url()).pathname;
      if (turnedAway.has(file)) return r.continue();
      turnedAway.add(file);
      return r.fulfill({ status: 429, body: 'busy' });
    });
    await page.goto(`${base()}/?q=accountant`);
    await listReady(page);
    expect(turnedAway.size).toBe(2);
    expect(await page.locator('.row-link').count()).toBeGreaterThan(0);
  });

  it('Save and "I applied" toggle, show on the list and on the saved page, and survive a reload', async () => {
    const { page, clean } = await open(browser, '/?q=warehouse');
    await listReady(page);
    await page.locator('.row-link').first().click();
    const save = page.locator('[data-track=saved]');
    await save.click();
    await expect.poll(() => save.getAttribute('aria-pressed')).toBe('true');
    expect(await save.textContent()).toContain('Saved');
    await page.reload();
    await expect.poll(() => page.locator('[data-track=saved]').getAttribute('aria-pressed')).toBe('true');
    await page.locator('[data-track=applied]').click();
    await expect.poll(() => page.locator('[data-track=applied]').getAttribute('aria-pressed')).toBe('true');
    expect(await page.locator('[data-track=saved]').getAttribute('aria-pressed')).toBe('false');
    await page.goto(`${base()}/?q=warehouse`);
    await listReady(page);
    expect(await page.locator('.row-link .mark.applied').count()).toBe(1);
    await page.goto(`${base()}/saved/`);
    expect(await page.locator('.tracked li').count()).toBe(1);
    expect(await page.locator('h2', { hasText: 'Applied' }).count()).toBe(1);
    // Pressing it again un-marks it.
    await page.goBack();
    await page.locator('.row-link').first().click();
    await page.locator('[data-track=applied]').click();
    await expect.poll(() => page.locator('[data-track=applied]').getAttribute('aria-pressed')).toBe('false');
    await clean();
  });

  it('Share gives the job\'s own link, by the phone\'s share sheet or the clipboard', async () => {
    const { page, clean } = await open(browser, '/?q=accountant');
    // Each browser asks for the clipboard its own way, so the page gets a stand-in that keeps what it was given.
    await page.addInitScript(() => {
      const got: unknown[] = [];
      Object.assign(window, { got });
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t: string) => void got.push(t) } });
      Object.defineProperty(navigator, 'share', { configurable: true, writable: true, value: undefined });
    });
    const got = () => page.evaluate(() => (window as unknown as { got: unknown[] }).got);
    await page.reload();
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.click('#share');
    await expect.poll(() => page.locator('#share-status').textContent()).toBe('Link copied.');
    const id = new URL(page.url()).searchParams.get('id');
    const url = `${base()}/job/?id=${id}`;
    expect(await got()).toEqual([`Staff Accountant at Ledger & Co: ${url}`]);
    await page.evaluate(() => Object.assign(navigator, { share: async (d: unknown) => void (window as unknown as { got: unknown[] }).got.push(d) }));
    await page.click('#share');
    await expect.poll(async () => (await got()).length).toBe(2);
    expect((await got())[1]).toEqual({ title: 'Staff Accountant at Ledger & Co', url });
    await clean();
  });

  it('says where one has to live for a remote job that takes people from a few states', async () => {
    const { page, clean } = await open(browser, '/?q=teacher');
    await listReady(page);
    let over: Record<string, unknown> = { workplace: 'remote', states: ['MI', 'OH'], locations: ['Remote in Michigan or Ohio only'], flags: 16777216 };
    await changeJobs(page, () => over);
    await page.locator('.row-link').first().click();
    await page.waitForSelector('.job-actions');
    expect(await page.locator('.job-summary').textContent()).toContain('Remote, if you live in Michigan or Ohio');
    expect(await page.locator('.facts').textContent()).toContain('You must live in Michigan or Ohio');
    over = { ...over, states: ['CO', 'IN', 'MI', 'OH'], locations: ['Remote in 4 states only'] };
    await page.reload();
    await page.waitForSelector('.job-actions');
    expect(await page.locator('.job-summary').textContent()).toContain('Remote, if you live in one of 4 states');
    expect(await page.locator('.facts').textContent()).toContain('You must live in Colorado, Indiana, Michigan or Ohio');
    over = { ...over, states: Object.keys(STATE_NAMES).filter((s) => s !== 'CA' && s !== 'NY'), locations: ['Remote, not in California or New York'] };
    await page.reload();
    await page.waitForSelector('.job-actions');
    expect(await page.locator('.job-summary').textContent()).toContain('Remote, not in California or New York');
    expect(await page.locator('.facts').textContent()).toContain('Not hiring in California or New York');
    for (const [locations, says] of [[['Atlanta, GA', 'Macon, GA'], 'Remote · Atlanta, GA +1'], [['Remote (United States)'], 'Remote'], [['United States'], 'Remote']] as const) {
      over = { ...over, states: [], locations, flags: 0 };
      await page.reload();
      await page.waitForSelector('.job-actions');
      expect((await page.locator('.job-summary span:has-text("Remote")').first().textContent())!.trim()).toBe(says);
    }
    await clean();
  });
  it('links to the person the posting says the job reports to, for the recruiter message only', async () => {
    const { page, clean } = await open(browser, '/?q=teacher');
    await listReady(page);
    await changeJobs(page, () => ({ description: 'Teach math.\nThis position reports to the Director of Curriculum and works with families.' }));
    await page.locator('.row-link').first().click();
    await page.waitForSelector('.job-actions');
    await page.click('#refer summary');
    const boss = page.locator('#refer a', { hasText: 'Or the person this job reports to: Director of Curriculum' });
    expect(await boss.getAttribute('href')).toMatch(/keywords=.+Director\+of\+Curriculum$/);
    await page.click('[data-reader="friend"]');
    expect(await boss.isVisible()).toBe(false);
    await clean();
  });

  it('quotes what the posting asks for beyond its form, and says nothing otherwise', async () => {
    const { page, clean } = await open(browser, '/?q=teacher');
    await listReady(page);
    let description = 'Teach math.\nTo apply, please submit a cover letter with your application.';
    await changeJobs(page, () => ({ description }));
    await page.locator('.row-link').first().click();
    await page.waitForSelector('.job-actions');
    expect(await page.textContent('#also-asks')).toBe('Before you apply, the posting asks: “To apply, please submit a cover letter with your application.”');
    expect(await page.locator('#email-them').count()).toBe(0);
    // A posting that takes resumes by email: the message opens in their own mail program, nothing is sent.
    description = 'Teach math.\nTo apply, email your resume to jo@acme.example with Job Code MA-1234 in the subject line.';
    await page.reload();
    await page.waitForSelector('.job-actions');
    const mail = new URL((await page.locator('#email-them').getAttribute('href'))!);
    expect(mail.protocol + mail.pathname).toBe('mailto:jo@acme.example');
    expect(mail.searchParams.get('subject')).toMatch(/ application, Job Code MA-1234$/);
    expect(mail.searchParams.get('body')).toContain('My resume is attached.');
    // Never for a posting with a scam sign.
    description = 'Teach math.\nA refundable equipment deposit of $150 is required.\nSend your resume to jo@acme.example.';
    await page.reload();
    await page.waitForSelector('.job-actions');
    expect(await page.locator('#check-first').count()).toBe(1);
    expect(await page.locator('#email-them').count()).toBe(0);
    description = 'Teach math.\nA cover letter is optional when you apply.';
    await page.reload();
    await page.waitForSelector('.job-actions');
    expect(await page.locator('#also-asks').count()).toBe(0);
    await clean();
  });

  it('says what to check first, in the posting’s own terms, and never calls a job a scam', async () => {
    const { page, clean } = await open(browser, '/?q=teacher');
    await listReady(page);
    let over: Record<string, unknown> = { description: 'Teach math.\nApplicants are responsible for the cost of their own background check.' };
    await changeJobs(page, () => over);
    await page.locator('.row-link').first().click();
    await page.waitForSelector('.job-actions');
    const note = () => page.locator('#check-first').textContent();
    expect(await note()).toBe('Worth checking first. It asks you to pay for something before you start. Ask the company why, and don’t pay until you have a signed offer.');
    // The company's own warning about people who pretend to be it, with the address it says is real and not the fake one.
    over = { description: 'Teach math.\nBeware of recruiting scams.\nOur recruiters will only contact you from @acmeschools.org email addresses.\nThe domain @acmeschools-jobs.com is fraudulent.' };
    await page.reload();
    await page.waitForSelector('.job-actions');
    expect(await note()).toMatch(/^Check who contacts you\. .+ warns that scammers pretend to be its recruiters\. It says its real emails come from @acmeschools\.org\.$/);
    over = { description: 'Teach math.\nWe will never ask you to pay for training or contact you on Telegram.' };
    await page.reload();
    await page.waitForSelector('.job-actions');
    expect(await page.locator('#check-first').count()).toBe(0);
    await clean();
  });
  it('says when the posting’s pay is all commission, with or without a figure', async () => {
    const { page, clean } = await open(browser, '/?q=teacher');
    await listReady(page);
    let over: Record<string, unknown> = { description: 'Sell windows.\nCompensation: 100% commission, uncapped.', pay: { min: 90_000, max: 130_000, period: 'year' } };
    await changeJobs(page, () => over);
    await page.locator('.row-link').first().click();
    await page.waitForSelector('.job-actions');
    expect(await page.locator('.job-summary').textContent()).toMatch(/\$90k - \$130k \(commission only\)/);
    expect(await page.locator('.facts').textContent()).toContain('All commission');
    over = { ...over, pay: null };
    await page.reload();
    await page.waitForSelector('.job-actions');
    expect(await page.locator('.facts').textContent()).toContain('PayCommission only');
    over = { description: 'Sell trucks.\nPay: $150,000 - $600,000 Total Compensation ($24,000 base salary + commission)', pay: { min: 150_000, max: 600_000, period: 'year' } };
    await page.reload();
    await page.waitForSelector('.job-actions');
    expect(await page.locator('.job-summary').textContent()).toMatch(/\$150k - \$600k \(not all base pay\)/);
    expect(await page.locator('.facts').textContent()).toContain('Ask for the base pay');
    over = { description: 'Base salary plus commission.', pay: null };
    await page.reload();
    await page.waitForSelector('.job-actions');
    expect(await page.locator('.facts').textContent()).not.toMatch(/commission/i);
    expect(await page.locator('main').textContent()).not.toMatch(/may not start|Contractor \(1099\)/);
    over = { description: 'This position is contingent upon contract award.\nThis is a 1099 independent contractor role.', pay: null };
    await page.reload();
    await page.waitForSelector('.job-actions');
    expect(await page.locator('.before').textContent()).toContain('This job may not start.');
    expect(await page.locator('.facts').textContent()).toContain('Contractor (1099)');
    expect(await page.locator('.facts').textContent()).not.toContain('Also asked');
    over = { description: 'Fix trucks.\n- Must have own tools\n- Reliable personal vehicle required', pay: null };
    await page.reload();
    await page.waitForSelector('.job-actions');
    expect(await page.locator('.facts').textContent()).toContain('Also askedYour own car · Your own tools');
    over = { description: 'Fix trucks.\n- Must be 21 or older\n- Valid driver’s license\n- Lift up to 75 lbs\n- Bilingual (English/Spanish)\n- French a plus', pay: null };
    await page.reload();
    await page.waitForSelector('.job-actions');
    expect(await page.locator('.facts').textContent()).toContain('Also askedA driver’s license · Being 21 or older · Lifting 75 lbs · Speaking Spanish');
    const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
    over = { description: `Fix trucks.\nApplication deadline: ${inDays(5)}`, pay: null };
    await page.reload();
    await page.waitForSelector('.job-actions');
    expect(await page.locator('.facts').textContent()).toContain('Apply by');
    expect(await page.locator('.job-summary').textContent()).toContain('Apply by');
    over = { description: `Fix trucks.\nApplication deadline: ${inDays(40)}`, pay: null };
    await page.reload();
    await page.waitForSelector('.job-actions');
    expect(await page.locator('.facts').textContent()).toContain('Apply by');
    expect(await page.locator('.job-summary').textContent()).not.toContain('Apply by');
    await clean();
  });

  it('shows what similar jobs pay under the job’s own pay, and nothing when it isn’t known', async () => {
    const { page, clean } = await open(browser, '/?q=teacher');
    await listReady(page);
    let typical: unknown = { min: 52_000, max: 68_000, period: 'year', companies: 12, where: 'Washington' };
    await changeJobs(page, () => ({ typical }));
    await page.locator('.row-link').first().click();
    await page.waitForSelector('.job-actions');
    const facts = page.locator('.facts');
    expect(await facts.textContent()).toMatch(/PayNot listedSimilar jobs pay\$52k - \$68kFrom 12 companies in Washington/);
    expect(await page.locator('.job-summary').textContent()).toContain('Pay not listed');
    // The box people stop at: a sentence from what similar jobs list, theirs to copy or change.
    await page.click('#kit-open');
    expect(await page.locator('#kit-pay').textContent()).toContain('Similar jobs list $52k - $68k');
    typical = undefined;
    await page.reload();
    await page.waitForSelector('.job-actions');
    expect(await facts.textContent()).not.toContain('Similar jobs pay');
    await clean();
  });

  it('says beside the pay how it compares, and nothing when too few companies list theirs', async () => {
    const { page, clean } = await open(browser, '/?q=teacher');
    await listReady(page);
    let companies = 12;
    await changeJobs(page, () => ({ pay: { min: 40_000, max: 44_000, period: 'year' }, flags: 0, typical: { min: 52_000, max: 68_000, period: 'year', companies, where: 'Washington' } }));
    await page.locator('.row-link').first().click();
    await page.waitForSelector('.job-actions');
    expect(await page.locator('.pay-check').textContent()).toBe('Lower than similar jobs');
    expect(await page.locator('#similar-pay').textContent()).toContain('From 12 companies in Washington');
    expect(await a11y(page)).toEqual([]);
    companies = 6;
    await page.reload();
    await page.waitForSelector('.job-actions');
    expect(await page.locator('.pay-check').count()).toBe(0);
    await clean();
  });

  it('a job word opens its meaning under the line and closes again, in the title too', async () => {
    const { page, clean } = await open(browser, '/?q=teacher', 'phone');
    await listReady(page);
    await changeJobs(page, () => ({ title: 'Teacher (PRN)', description: 'Requirements:\n- Know HIPAA rules and other HIPAA papers\n- This is a non-exempt role' }));
    await page.locator('.row-link').first().click();
    await page.waitForSelector('.job-actions');
    expect(await page.locator('.word').allTextContents()).toEqual(['PRN', 'HIPAA', 'non-exempt']);
    expect(await page.textContent('h1')).toBe('Teacher (PRN)');
    const word = page.locator('.word', { hasText: 'HIPAA' });
    await word.focus();
    await page.keyboard.press('Enter');
    expect(await page.locator('.word-means').textContent()).toBe('HIPAA: The US law that keeps patients’ health information private.');
    expect(await word.getAttribute('aria-expanded')).toBe('true');
    await page.locator('.word', { hasText: 'PRN' }).click();
    expect(await page.locator('.job-head + .word-means').textContent()).toContain('Work as needed');
    expect(await overflowsX(page)).toBe(false);
    expect(await a11y(page)).toEqual([]);
    await word.click();
    expect(await page.locator('.word-means').count()).toBe(1);
    await clean();
  });

  it('without a resume, the fit and tailor boxes point to the resume page', async () => {
    const { page, clean } = await open(browser, '/?q=teacher');
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.waitForSelector('.job-actions');
    expect(await page.locator('a[href$="/resume/"]', { hasText: /match my resume|add my resume/i }).count()).toBeGreaterThanOrEqual(2);
    expect(await page.locator('#tailor').count()).toBe(0);
    await clean();
  });

  it('a malformed id, a closed job, and a network failure each get a plain message', async () => {
    const { page, clean } = await open(browser, '/job/?id=<script>');
    await expect.poll(() => page.locator('h1').textContent()).toBe('Job not found');
    // A well-formed id we never had is "not found", not blamed on the company.
    await page.goto(`${base()}/job/?id=doesnotexist123`);
    await expect.poll(() => page.locator('h1').textContent()).toBe('Job not found');
    expect(await page.title()).toBe('Job not found · ApplyPilot');
    // A job saved earlier that has since closed (its file is gone) still shows what it was.
    await page.evaluate(() =>
      localStorage.setItem('ap.tracked.v1', JSON.stringify({ zzzzzzzz9: { state: 'saved', day: '2026-01-01', job: { id: 'zzzzzzzz9', title: 'Night Baker', company: 'Crumb Co', location: 'Austin, TX' } } })),
    );
    await page.goto(`${base()}/job/?id=zzzzzzzz9`);
    await expect.poll(() => page.locator('h1').textContent()).toBe('This job has closed');
    expect(await page.locator('#job').textContent()).toContain('Night Baker at Crumb Co');
    await clean();
    const offline = await open(browser, '');
    await offline.page.route('**/d/*.gz', (r) => r.abort());
    await offline.page.goto(`${base()}/job/?id=abcdef123`);
    await expect.poll(() => offline.page.locator('h1').textContent(), { timeout: 10_000 }).toBe('Couldn’t load this job');
    // A browser that can't unpack a job's file is given what it lacks (client/old.ts), so it hears what became of the job too.
    const old = await open(browser, '');
    await old.page.addInitScript(() => delete (window as Partial<typeof window & { DecompressionStream: unknown }>).DecompressionStream);
    await old.page.goto(`${base()}/job/?id=abcdef123`);
    await expect.poll(() => old.page.locator('h1').textContent()).toBe('Job not found');
  });

  it('a job that has left the list says which it was and offers open ones like it', async () => {
    const { page, clean } = await open(browser, '');
    const was = { title: 'Night Baker', company: 'Crumb & Co', place: 'Austin, TX', states: ['TX'], workplace: 'onsite', field: 'hospitality', country: 'us', day: '2026-12-01', hiring: true, more: [{ field: true }, { role: 'Baker', wide: true }] };
    await page.route('**/data/left/*.gz*', (r) => r.fulfill({ status: 200, contentType: 'application/gzip', body: gzipSync(JSON.stringify({ gone12345: was, old123345: { ...was, old: 'https://example.com/jobs/1' } })) }));
    // Its own page is gone, and that address leads here.
    await page.goto(`${base()}/j/gone12345/`);
    await expect.poll(() => page.locator('h1').textContent()).toBe('This job has closed');
    expect(new URL(page.url()).search).toBe('?id=gone12345');
    expect(await page.title()).toBe('Night Baker at Crumb & Co · ApplyPilot');
    expect(await page.locator('#job').textContent()).toMatch(/Night Baker at Crumb & Co in Austin, TX left the company’s job board\. We last saw it there Dec 1/);
    expect(await page.locator('#job li a').allTextContents()).toEqual(['Retail, food & hospitality jobs near Austin, TX →', 'Baker jobs in Texas →', 'Open jobs at Crumb & Co →', 'All open jobs →']);
    await page.goto(`${base()}/job/?id=old123345`);
    await expect.poll(() => page.locator('h1').textContent()).toBe('This job is over 60 days old');
    expect(await page.locator('#job a[target]').getAttribute('href')).toBe('https://example.com/jobs/1');
    await clean();
  });

  it('"Fill with extension": a note without the extension, the button once it is there, and only for forms it fills', async () => {
    const { page, clean } = await open(browser, '/?q=qa%20analyst');
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.waitForSelector('#ext-h');
    const id = new URL(page.url()).searchParams.get('id')!;
    // No extension: a short note and a link to what it is; no button.
    expect(await page.locator('[data-ext=off]').isVisible()).toBe(true);
    expect(await page.locator('[data-applypilot-fill]').isVisible()).toBe(false);
    expect(await page.locator('[data-ext=off] a').getAttribute('href')).toMatch(/\/extension\/$/);
    // The extension's page script arrives after the page drew (it runs when the page is idle).
    await page.evaluate(() => {
      document.documentElement.dataset['applypilotExtension'] = '1';
      document.dispatchEvent(new Event('applypilot-extension'));
    });
    const button = page.getByRole('button', { name: 'Fill with extension' });
    await button.waitFor();
    expect(await page.locator('[data-ext=off]').isVisible()).toBe(false);
    // The button names only this job; the extension's script writes its status into the page.
    expect(await button.getAttribute('data-applypilot-fill')).toBe(id);
    expect(await page.locator('[data-applypilot-status]').getAttribute('role')).toBe('status');
    expect(await button.getAttribute('data-applypilot-next')).toBeNull(); // not going through a list
    await clean();
  });

  it('going through saved jobs, tells the extension which come next and marks the job applied when the extension says so', async () => {
    const { page, clean } = await open(browser, '/?q=qa%20analyst');
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.waitForSelector('#ext-h');
    const id = new URL(page.url()).searchParams.get('id')!;
    await page.evaluate((id) => sessionStorage.setItem('ap.apply-list.v1', JSON.stringify({ ids: ['aaaaaaaaaa', id, 'bbbbbbbbbb', 'cccccccccc'], applied: ['cccccccccc'] })), id);
    await page.reload();
    await page.locator('.step-bar', { hasText: 'Job 2 of 4' }).waitFor();
    await page.evaluate(() => {
      document.documentElement.dataset['applypilotExtension'] = '1';
      document.dispatchEvent(new Event('applypilot-extension'));
    });
    const button = page.getByRole('button', { name: 'Fill with extension' });
    await button.waitFor();
    expect(await button.getAttribute('data-applypilot-next')).toBe('bbbbbbbbbb');
    expect(await page.getByText('Your next saved job opens there.').isVisible()).toBe(true);
    // Another job's id changes nothing; this job's marks it applied, here and in the list.
    const say = (job: string) =>
      page.evaluate((job) => {
        document.documentElement.dataset['applypilotApplied'] = job;
        document.dispatchEvent(new Event('applypilot-applied'));
      }, job);
    const state = () => page.evaluate((id) => (JSON.parse(localStorage.getItem('ap.tracked.v1') ?? '{}') as Record<string, { state: string }>)[id]?.state, id);
    await say('bbbbbbbbbb');
    expect(await state()).toBeUndefined();
    await say(id);
    expect(await state()).toBe('applied');
    expect(await page.locator('#track [data-track=applied]').getAttribute('aria-pressed')).toBe('true');
    expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('ap.apply-list.v1')!).applied)).toEqual(['cccccccccc', id]);
    await clean();
  });

  it('with the extension already marked before the page draws, the button shows straight away', async () => {
    const { page, clean } = await open(browser, '');
    await page.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () => (document.documentElement.dataset['applypilotExtension'] = '1'));
    });
    await page.goto(`${base()}/?q=qa%20analyst`);
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.getByRole('button', { name: 'Fill with extension' }).waitFor();
    await clean();
  });

  it('on a BambooHR job the button says to use the popup on the company\'s page', async () => {
    const { page, clean } = await open(browser, '/?q=accountant');
    // The fixture's accountant, with its form on BambooHR instead.
    await page.route('**/d/*.gz', async (route) => {
      const raw = Buffer.from(await (await route.fetch()).body());
      const text = (raw[0] === 0x1f ? gunzipSync(raw) : raw).toString();
      await route.fulfill({ body: text.replaceAll('https://apply.workable.com/ledger/j/acct', 'https://ledger.bamboohr.com/careers/12') });
    });
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.waitForSelector('#ext-h');
    await page.evaluate(() => {
      document.documentElement.dataset['applypilotExtension'] = '1';
      document.dispatchEvent(new Event('applypilot-extension'));
    });
    await page.getByRole('button', { name: 'Fill with extension' }).waitFor();
    expect(await page.locator('[data-ext=on]').innerText()).toContain('click the ApplyPilot icon in Chrome’s toolbar and press Fill this form');
    await clean();
  });

  it('a job whose form the extension can\'t fill has no "Fill with extension" box, only the scan pitch', async () => {
    const { page, clean } = await open(browser, '/?q=accountant');
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.waitForSelector('.job-actions');
    expect(await page.locator('#ext-h').count()).toBe(0);
    // It offers the extension's resume scan instead, which works on any posting.
    expect(await page.locator('#scan-h').isVisible()).toBe(true);
    expect(await page.locator('[data-ext=off] a', { hasText: 'Add to Chrome' }).count()).toBe(0);
    await clean();
  });
});
