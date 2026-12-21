/**
 * The jobs list: search, every filter group, chips, sort, paging, the city box, region and URL state.
 * Assertions check what a visitor sees (count line, rows, chips, URL), not internals.
 */
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addResume, base, launch, listReady, open } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

const titles = (page: Page) => page.locator('.row-link .title').allTextContents();
const rows = (page: Page) => page.locator('.row-link').allTextContents();
const query = (page: Page) => new URL(page.url()).searchParams;

describe('jobs list', () => {
  it('filters: Workplace, Posted and Level first, in smaller text than the job titles', async () => {
    const { page, clean } = await open(browser, '/');
    await listReady(page);
    const legends = (await page.locator('#filters legend').allTextContents()).map((t) => t.trim().split(/\s/)[0]);
    expect(legends.slice(0, 6)).toEqual(['Workplace', 'Posted', 'Level', 'Category', 'Role', 'City']);
    const px = (sel: string) => page.locator(sel).first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    expect(await px('#filters .opt')).toBeLessThan(await px('.row-link .title'));
    await clean();
  });

  it('"Last 3 days" shows only jobs posted today, yesterday or up to 3 days ago, and keeps it in the URL', async () => {
    const { page, clean } = await open(browser, '/');
    const all = await listReady(page);
    await page.click('[data-quick=fresh]');
    await page.waitForFunction((n) => !document.querySelector('#count')?.textContent?.includes(String(n)), all.toLocaleString('en-US'));
    expect(query(page).get('posted')).toBe('3');
    const ages = await page.locator('.row-link .c-posted').allTextContents();
    expect(ages.length).toBeGreaterThan(0);
    for (const a of ages) expect(a.trim()).toMatch(/^(today|yesterday|[0-3]d ago)/);
    expect(await page.locator('.chips, #chips').first().textContent()).toContain('Past 3 days');
    await page.reload();
    await listReady(page);
    expect(await page.locator('[data-quick=fresh]').getAttribute('aria-pressed')).toBe('true');
    await clean();
  });

  it('loads every US + remote job, 50 a page, with Previous and Next', async () => {
    const { page, clean } = await open(browser, '/');
    const total = await listReady(page);
    expect(total).toBe(110); // 111 fixture jobs, one in London
    expect(await page.locator('.row-link').count()).toBe(50);
    await expect.poll(() => page.locator('#showing').textContent()).toBe('Showing 1 to 50 of 110');
    expect(await page.textContent('#page-no')).toBe('Page 1 of 3');
    expect(await page.locator('#prev').isDisabled()).toBe(true);
    await page.click('#next');
    expect(await page.locator('.row-link').count()).toBe(50);
    expect(await page.textContent('#showing')).toBe('Showing 51 to 100 of 110');
    expect(await page.textContent('#next')).toBe('Next 10 →');
    await page.click('#next');
    expect(await page.locator('.row-link').count()).toBe(10);
    expect(await page.textContent('#page-no')).toBe('Page 3 of 3');
    expect(await page.locator('#next').isDisabled()).toBe(true);
    await page.click('#prev');
    expect(await page.textContent('#showing')).toBe('Showing 51 to 100 of 110');
    await clean();
  });

  it('search narrows as you type, matches title, company or city, and lives in the URL', async () => {
    const { page, clean } = await open(browser, '/');
    await listReady(page);
    await page.fill('#q', 'accountant');
    await expect.poll(() => titles(page)).toEqual(['Staff Accountant']);
    expect(query(page).get('q')).toBe('accountant');
    await page.fill('#q', 'ledger');
    await expect.poll(async () => (await rows(page)).every((r) => r.includes('Ledger'))).toBe(true);
    await page.fill('#q', 'reno');
    await expect.poll(() => titles(page)).toEqual(['Warehouse Associate']);
    await page.fill('#q', 'zzzz-no-such-job');
    await expect.poll(() => page.locator('.empty').textContent()).toContain('No roles match');
    await clean();
  });

  it('each filter group narrows the list, shows a chip, and the chip removes it', async () => {
    const { page, clean } = await open(browser, '/');
    const total = await listReady(page);
    const cases: Array<[string, string, (row: string) => boolean]> = [
      ['field', 'education', (r) => r.includes('Teacher')],
      ['workplace', 'remote', (r) => /remote/i.test(r)],
      ['level', 'senior', (r) => /senior|director|charge|staff|principal|architect/i.test(r)],
      ['kind', 'intern', (r) => /intern/i.test(r)],
      ['kind', 'part', (r) => /part-time/i.test(r)],
    ];
    for (const [name, value, ok] of cases) {
      const box = page.locator(`input[name="${name}"][value="${value}"]`);
      const group = page.locator(`details.fgroup:has(input[name="${name}"])`);
      if (!(await group.getAttribute('open') !== null)) await group.locator('summary').click();
      // Long groups show their top 5; the rest are one "Show all" away.
      if (!(await box.isVisible())) await group.locator('.more-btn').click();
      await box.check();
      const n = await listReady(page);
      expect(n, `${name}=${value}`).toBeGreaterThan(0);
      expect(n, `${name}=${value}`).toBeLessThan(total);
      const shown = await rows(page);
      expect(shown.every(ok), `${name}=${value}: ${shown.join(' / ')}`).toBe(true);
      expect(page.url()).toContain(value);
      // The option's live count equals the list's count when it is the only filter.
      expect(Number((await page.locator(`label.opt:has(input[name="${name}"][value="${value}"]) .n`).textContent())!.replace(/\D/g, ''))).toBe(n);
      await page.locator('#chips .chip').first().click();
      expect(await listReady(page)).toBe(total);
      expect(await box.isChecked()).toBe(false);
    }
    await clean();
  });

  it('roles: type any role, the top 3 show as boxes, and long groups show 5 until "Show all"', async () => {
    const { page, clean } = await open(browser, '/');
    const total = await listReady(page);
    expect(await page.locator('#role-top input[name="role"]').count()).toBe(3);
    expect(await page.locator('details[data-group="field"] label.opt:visible').count()).toBeLessThanOrEqual(5);
    await page.fill('#role-in', 'nurse');
    await page.press('#role-in', 'Enter');
    const n = await listReady(page);
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(total);
    expect((await rows(page)).every((r) => /nurse/i.test(r))).toBe(true);
    expect(page.url()).toContain('role=Nurse');
    expect(await page.locator('#role-top input[value="Nurse"]').isChecked()).toBe(true);
    await page.locator('#chips .chip').first().click();
    expect(await listReady(page)).toBe(total);
    await clean();
  });

  it('places, posted date and pay filters; "Clear all" resets them but keeps the sort', async () => {
    const { page, clean } = await open(browser, '/?sort=pay');
    const total = await listReady(page);
    await page.locator('input[name="place"][value="Denver, CO"]').check();
    const denver = await listReady(page);
    expect((await rows(page)).every((r) => r.includes('Denver'))).toBe(true);
    const posted = page.locator('details.fgroup[data-group="posted"]');
    if ((await posted.getAttribute('open')) === null) await posted.locator('summary').click();
    await page.locator('input[name="posted"][value="7"]').check();
    expect(await listReady(page)).toBeLessThanOrEqual(denver);
    const payGroup = page.locator('details.fgroup[data-group="pay"]');
    if ((await payGroup.getAttribute('open')) === null) await payGroup.locator('summary').click();
    await page.selectOption('select[name="pay"]', '200000');
    const q = query(page);
    expect([q.get('place'), q.get('posted'), q.get('pay')]).toEqual(['Denver, CO', '7', '200000']);
    expect(await listReady(page)).toBe(0);
    await page.click('#chips button.link:has-text("Clear all")');
    expect(await listReady(page)).toBe(total);
    expect(query(page).get('sort')).toBe('pay');
    expect(await page.locator('#chips .chip').count()).toBe(0);
    await clean();
  });

  it('sort: highest pay puts the director first; newest puts today first; relevant spreads companies out', async () => {
    const { page, clean } = await open(browser, '/');
    await listReady(page);
    await page.selectOption('#sort', 'pay');
    await expect.poll(async () => (await titles(page))[0]).toBe('Director of Finance');
    await page.selectOption('#sort', 'new');
    await expect.poll(async () => (await page.locator('.row-link .c-posted').first().textContent())?.toLowerCase()).toMatch(/today|new|0d|just/);
    await page.selectOption('#sort', 'rel');
    await listReady(page);
    const companies = new Set((await page.locator('.row-link .c-company').allTextContents()).slice(0, 8));
    expect(companies.size).toBeGreaterThan(1);
    await clean();
  });

  it('the URL restores the same view on reload and when shared', async () => {
    const { page, clean } = await open(browser, '/?field=software&workplace=remote&sort=new');
    const n = await listReady(page);
    expect(n).toBeGreaterThan(0);
    expect(await page.locator('input[name="field"][value="software"]').isChecked()).toBe(true);
    expect(await page.locator('input[name="workplace"][value="remote"]').isChecked()).toBe(true);
    expect(await page.locator('#sort').inputValue()).toBe('new');
    await page.reload();
    expect(await listReady(page)).toBe(n);
    // Junk in the URL is ignored, not shown or run.
    await page.goto(`${base()}/?field=<script>&sort=%22onload&pay=abc&place=${encodeURIComponent('<img src=x onerror=alert(1)>')}`);
    await listReady(page);
    await clean();
  });

  it('the city box adds any US city, explains one it can\'t find, and "also remote" widens it', async () => {
    const { page, clean } = await open(browser, '/');
    await listReady(page);
    await page.fill('#city-in', 'houston texas');
    await page.press('#city-in', 'Enter');
    await expect.poll(() => page.locator('#city-msg').textContent()).toContain('Houston, TX');
    expect(await listReady(page)).toBe(1);
    await page.fill('#city-in', 'Atlantis');
    await page.click('#city-btn');
    await expect.poll(() => page.locator('#city-msg').textContent()).toMatch(/couldn.t find/);
    await page.locator('input[name="orRemote"]').check();
    expect(await listReady(page)).toBeGreaterThan(1);
    expect(query(page).get('remote')).toBe('1');
    await clean();
  });

  it('State filter: pick Texas, the count and every row follow; the link restores it; remote US jobs only when asked', async () => {
    const { page, clean } = await open(browser, '/');
    await listReady(page);
    const group = page.locator('details[data-group="state"]');
    if ((await group.getAttribute('open')) === null) await group.locator('summary').click();
    await expect.poll(() => group.getAttribute('open')).not.toBeNull();
    const texas = page.locator('input[name="state"][value="TX"]');
    expect(await texas.locator('xpath=../span[@class="n"]').textContent()).not.toBe('0');
    await texas.check();
    const n = await listReady(page);
    expect(n).toBeGreaterThan(1);
    expect(n).toBeLessThan(110);
    expect(query(page).get('state')).toBe('TX');
    await expect.poll(() => page.locator('#chips').textContent()).toContain('Texas');
    // The Texas option's count is what the list now shows.
    expect(Number((await texas.locator('xpath=../span[@class="n"]').textContent())!.replace(/,/g, ''))).toBe(n);
    for (const loc of await page.locator('.row-link').evaluateAll((els) => els.map((e) => e.textContent ?? ''))) expect(loc).toMatch(/TX|Texas|Remote/);
    await page.locator('input[name="orRemoteState"]').check();
    expect(await listReady(page)).toBeGreaterThan(n);
    expect(query(page).get('remote')).toBe('1');
    // The same box under City is the same setting.
    expect(await page.locator('input[name="orRemote"]').isChecked()).toBe(true);
    await page.goto(`${base()}/?state=TX`);
    expect(await listReady(page)).toBe(n);
    expect(await page.locator('input[name="state"][value="TX"]').isChecked()).toBe(true);
    await clean();
  });

  it('State pages: /jobs/texas/ states its counts honestly and lists only jobs that name Texas', async () => {
    const { page, clean } = await open(browser, '/jobs/texas/');
    expect(await page.locator('h1').textContent()).toBe('Jobs in Texas');
    const lede = (await page.locator('.lede').textContent())!;
    const total = Number(/^([\d,]+) open jobs/.exec(lede)![1]!.replace(/,/g, ''));
    const m = /([\d,]+) on-site or hybrid and ([\d,]+) remote/.exec(lede)!;
    expect(Number(m[1]!.replace(/,/g, '')) + Number(m[2]!.replace(/,/g, ''))).toBe(total);
    expect(await page.locator('.rows li').count()).toBe(Math.min(50, total));
    expect(await page.locator('body').textContent()).toContain('remote US jobs');
    // "Filter all" opens the list with the same count.
    await page.locator('a', { hasText: 'Filter all' }).click();
    expect(await listReady(page)).toBe(total);
    await clean();
  });

  it('By-state index lists every state with jobs, each linking to its page', async () => {
    const { page, clean } = await open(browser, '/states/');
    expect(await page.locator('h1').textContent()).toBe('Jobs by state');
    const tx = page.locator('.state-index a', { hasText: 'Texas' });
    expect(await tx.getAttribute('href')).toMatch(/\/jobs\/texas\/$/);
    await tx.click();
    expect(await page.locator('h1').textContent()).toBe('Jobs in Texas');
    await clean();
  });

  it('"Everywhere" adds jobs outside the US', async () => {
    const { page, clean } = await open(browser, '/');
    expect(await listReady(page)).toBe(110);
    await page.selectOption('#region', 'any');
    expect(await listReady(page)).toBe(111);
    expect(query(page).get('region')).toBe('any');
    await clean();
  });

  it('a company link from the companies page lists only that company', async () => {
    const { page, clean } = await open(browser, '/companies/');
    await page.fill('#cq', 'ledger');
    const link = page.locator('#company-list li:not([hidden]) a');
    expect(await link.count()).toBe(1);
    await link.click();
    expect(await listReady(page)).toBe(4); // its London job is outside the US view
    expect((await page.locator('.row-link .c-company').allTextContents()).every((c) => c === 'Ledger & Co')).toBe(true);
    await clean();
  });

  it('the list never downloads per-job files (that would tell the host which jobs fit a resume)', async () => {
    const { page, requests, clean } = await open(browser, '/');
    await listReady(page);
    await page.fill('#q', 'nurse');
    await listReady(page);
    expect(requests.filter((u) => u.includes('/d/'))).toEqual([]);
    await clean();
  });

  it('stays light with a resume: the list and a job page never load the resume reader', async () => {
    const { page, requests, clean } = await open(browser, '/');
    await addResume(page);
    const before = requests.length;
    await page.reload();
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.waitForSelector('.job-actions');
    const scripts = [...new Set(requests.slice(before).filter((u) => u.endsWith('.js')))];
    expect(scripts.length).toBeGreaterThan(2);
    // A sentence only the resume reader says: matching reads the saved profile and needs none of it.
    for (const u of scripts) expect((await (await page.request.get(u)).text()).includes('no bullet points found under this role'), u).toBe(false);
    // The check itself works: the resume page does load it.
    const resumeJs = await (await page.request.get(`${base()}/assets/resume.js`)).text();
    const chunks = [resumeJs, ...(await Promise.all([...resumeJs.matchAll(/from"\.\/(chunk-[A-Z0-9]+\.js)"/g)].map(async (m) => (await page.request.get(`${base()}/assets/${m[1]}`)).text())))];
    expect(chunks.some((t) => t.includes('no bullet points found under this role'))).toBe(true);
    await clean();
  });

  it('first visit asks "Which state?" once; the choice filters the list and stays in this browser', async () => {
    const { page, clean } = await open(browser, '/');
    await listReady(page);
    expect(await page.locator('#state-pick').isVisible()).toBe(true);
    const opts = await page.locator('#state-pick select option').allTextContents();
    expect(opts[0]).toBe('Choose a state');
    expect(opts.every((o, i) => i === 0 || /\(\d[\d,]*\)$/.test(o))).toBe(true);
    const code = await page.locator('#state-pick select option').nth(1).getAttribute('value');
    await page.selectOption('#state-pick select', code!);
    await page.click('#state-pick button[type=submit]');
    await page.waitForFunction(() => new URLSearchParams(location.search).has('state'));
    expect(query(page).get('state')).toBe(code);
    expect(await page.locator('#state-pick').isVisible()).toBe(false);
    await page.goto(`${base()}/`);
    await listReady(page);
    expect(await page.locator('#state-pick').isVisible()).toBe(false); // asked once
    await clean();
  });

  it('"Not now" hides the state question and keeps the list as it was', async () => {
    const { page, clean } = await open(browser, '/');
    const n = await listReady(page);
    await page.click('#state-pick-skip');
    expect(await page.locator('#state-pick').isVisible()).toBe(false);
    expect(query(page).get('state')).toBeNull();
    await page.reload();
    expect(await listReady(page)).toBe(n);
    expect(await page.locator('#state-pick').isVisible()).toBe(false);
    await clean();
  });

  it('a link that already has a search is not interrupted by the state question', async () => {
    const { page, clean } = await open(browser, '/?workplace=remote');
    await listReady(page);
    expect(await page.locator('#state-pick').isVisible()).toBe(false);
    await clean();
  });
});
