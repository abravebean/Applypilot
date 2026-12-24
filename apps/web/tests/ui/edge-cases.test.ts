/** The awkward moments: a slow or failed job list, old saved data, interruptions, cancelled and blocked actions. */
import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addResume, base, launch, listReady, open } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

describe('edge cases', () => {
  it('choices made while the job list is still loading are kept and applied once it arrives', async () => {
    const { page, clean } = await open(browser, '');
    await page.route('**/data/list.json', async (r) => {
      await new Promise((res) => setTimeout(res, 1500));
      await r.continue();
    });
    await page.goto(`${base()}/`);
    expect(await page.locator('#pager').isHidden()).toBe(true);
    await page.locator('input[name="workplace"][value="remote"]').check();
    await page.fill('#city-in', 'Houston, TX');
    await page.click('#city-btn');
    expect(await page.locator('#city-msg').textContent()).toMatch(/Still loading/);
    const n = await listReady(page);
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(110);
    expect(new URL(page.url()).searchParams.get('workplace')).toBe('remote');
    await clean();
  });

  it('filters work on the newest jobs while older ones load, then take those in, keeping the page', async () => {
    const { page, clean } = await open(browser, '');
    let go = () => {};
    const held = new Promise<void>((r) => (go = r));
    await page.route('**/data/list-older.json', async (r) => (await held, r.continue()));
    await page.goto(`${base()}/`);
    await page.waitForSelector('body[data-newest="1"]', { state: 'attached' });
    // Nothing chosen: the page as built, with every job in its count.
    const count = page.locator('#count');
    const all = await count.locator('strong').textContent();
    const built = await page.locator('#rows .title').allTextContents();
    expect(await count.textContent()).not.toContain('so far');
    await page.fill('#q', 'nurse');
    await page.press('#q', 'Enter');
    await expect.poll(() => count.textContent()).toContain('so far, loading older ones');
    const soFar = Number(await count.locator('strong').textContent());
    expect(soFar).toBeGreaterThan(0);
    // A search only older jobs answer says it is still looking.
    await page.fill('#q', 'charge nurse');
    await page.press('#q', 'Enter');
    await expect.poll(() => page.locator('#rows').textContent()).toContain('Looking through older jobs');
    await page.fill('#q', 'nurse');
    await page.press('#q', 'Enter');
    await expect.poll(async () => Number(await count.locator('strong').textContent())).toBe(soFar);
    go();
    expect(await listReady(page)).toBeGreaterThan(soFar);
    expect(await count.textContent()).not.toContain('so far');
    await page.locator('#chips .chip').first().click();
    await expect.poll(() => count.locator('strong').textContent()).toBe(all);
    expect(await page.locator('#rows .title').allTextContents()).toEqual(built);
    await clean();
  });

  it('a link to page 2 of a search opens there, and older jobs that can’t load are named, not hidden', async () => {
    const { page, clean } = await open(browser, '/?q=nurse&page=2');
    await listReady(page);
    expect(await page.locator('#page-no').textContent()).toMatch(/^Page 2 /);
    await clean();
    const cut = await open(browser, '');
    await cut.page.route('**/data/list-older.json', (r) => r.abort());
    await cut.page.goto(`${base()}/?q=nurse`);
    expect(await listReady(cut.page)).toBeGreaterThan(0);
    expect(await cut.page.locator('#count').textContent()).toContain('among the newest jobs. Refresh to load older ones.');
    expect(await cut.page.locator('#q').isEnabled()).toBe(true);
  });

  it('if the job list can\'t load, the page says so and turns search and filters off instead of showing "no roles"', async () => {
    const { page } = await open(browser, '');
    await page.route('**/data/list.json', (r) => r.abort());
    await page.goto(`${base()}/`);
    await page.waitForSelector('body[data-ready="error"]', { state: 'attached' });
    expect(await page.locator('#count').textContent()).toMatch(/Couldn.t load/);
    expect(await page.locator('#q').isDisabled()).toBe(true);
    expect(await page.locator('input[name="workplace"][value="remote"]').isDisabled()).toBe(true);
    expect(await page.locator('.row-link').count()).toBeGreaterThan(0); // the rows built ahead of time stay
  });

  it('someone who saved a profile before tailored resumes existed is asked to add the resume again', async () => {
    const { page, clean } = await open(browser, '');
    await addResume(page);
    await page.evaluate(() => localStorage.removeItem('ap.resume.v1'));
    await page.goto(`${base()}/?q=icu`);
    await listReady(page);
    expect(await page.locator('.row-link .match').count()).toBeGreaterThan(0); // matching still works
    await page.locator('.row-link').first().click();
    await page.waitForSelector('.job-actions');
    expect(await page.locator('#tailor').count()).toBe(0);
    // The apply kit asks for it, since the older profile has no lines to build a resume from.
    await page.click('#kit-open');
    expect(await page.locator('#kit a', { hasText: 'Add my resume' }).count()).toBe(1);
    await page.goto(`${base()}/resume/`);
    await page.click('[data-replace]');
    await page.waitForSelector('#pdf', { state: 'attached' });
    await clean();
  });

  it('with a resume, the job page shows a recruiter scan for the exact role title and company', async () => {
    const { page, clean } = await open(browser, '');
    await addResume(page);
    await page.goto(`${base()}/`);
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.waitForSelector('.job-actions');
    expect(await page.locator('.ats-box .ats li').count()).toBe(2);
    expect(await page.locator('.ats-box').textContent()).toMatch(/Role title|exact title/);
    await clean();
  });

  it('the job page lists missing keywords; tapping one asks where it was used and adds only what the person saves', async () => {
    const { page, clean } = await open(browser, '');
    await addResume(page);
    await page.goto(`${base()}/?q=accountant`);
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.waitForSelector('.job-actions');
    // The score leads the page and goes to its reasons; the header no longer asks for a resume; a long list is folded.
    const score = page.locator('.job-summary a.match');
    expect(await score.textContent()).toMatch(/^\d+% match$/);
    expect((await score.textContent())!.split('%')[0]).toBe((await page.locator('#fit-h .match').textContent())!.split('%')[0]);
    expect(await page.locator('.top-actions a[href$="/resume/"]').textContent()).toBe('My resume');
    expect(await page.locator('.kw-box > .chips [data-kw]').count()).toBeLessThanOrEqual(12);
    const chip = page.locator('.kw-box [data-kw]').first();
    const kw = (await chip.getAttribute('data-kw'))!;
    await chip.click();
    expect(await page.locator('#kw-form').isHidden()).toBe(false);
    expect(await page.locator('#kw-where option').count()).toBeGreaterThan(1); // skills, roles, projects
    await page.selectOption('#kw-where', { index: 2 }); // a role
    await page.fill('#kw-line', 'to');
    await page.click('#kw-form [type=submit]');
    expect(await page.locator('#kw-note').textContent()).toContain('Finish the line');
    await page.fill('#kw-line', `Used ${kw} to ship a tested release.`);
    await page.click('#kw-form [type=submit]');
    await page.waitForSelector(`#kw-note:has-text("Added")`);
    const lines = await page.evaluate(() => JSON.parse(localStorage.getItem('ap.resume.v1')!).master.experience.flatMap((e: { bullets: { text: string }[] }) => e.bullets.map((b) => b.text)));
    expect(lines).toContain(`Used ${kw} to ship a tested release.`);
    expect(await page.locator(`.kw-box [data-kw="${kw}"]`).count()).toBe(0); // rescanned: no longer missing
    await clean();
  });

  it('a keyword added on the job page counts in the match too, here and on the jobs list', async () => {
    const { page, clean } = await open(browser, '');
    await addResume(page);
    await page.goto(`${base()}/?q=accountant`);
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.waitForSelector('.job-actions');
    const fit = async () => Number((await page.locator('#fit-h .match').textContent())!.replace('%', ''));
    const before = await fit();
    await page.click('.kw-box [data-kw="excel"]');
    await page.selectOption('#kw-where', 'skills');
    await page.click('#kw-form [type=submit]');
    await page.waitForSelector(`#kw-note:has-text("Added")`);
    const profile = await page.evaluate(() => JSON.parse(localStorage.getItem('ap.profile.v1')!));
    expect(profile.skillItems).toContain('excel');
    expect(profile.skills).toContain('excel');
    // What they chose on the resume page is untouched.
    expect(profile.titles).toEqual(['Registered Nurse, ICU', 'Barista']);
    expect(await fit()).toBeGreaterThan(before);
    await clean();
  });

  it('a keyword added on a job page that has been open a while keeps what the resume page saved since', async () => {
    const { page, clean } = await open(browser, '');
    await addResume(page);
    await page.goto(`${base()}/?q=accountant`);
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.waitForSelector('.job-actions');
    type Saved = { contact: { phone: string }; experience: { id: string; title: string }[]; skills: { items: string[] }[] };
    const master = () => page.evaluate(() => JSON.parse(localStorage.getItem('ap.resume.v1')!).master as Saved);
    const barista = (await master()).experience[1]!.id;
    // The resume page, in another tab, saves a new phone number and takes the older job off while this page stays open.
    await page.evaluate(() => {
      const r = JSON.parse(localStorage.getItem('ap.resume.v1')!);
      r.master.contact.phone = '214-555-0199';
      r.master.experience.pop();
      localStorage.setItem('ap.resume.v1', JSON.stringify(r));
    });
    // The job picked here is no longer on the resume: nothing is added, and the page says so and shows the jobs there are now.
    await page.click('.kw-box [data-kw="excel"]');
    await page.selectOption('#kw-where', `exp:${barista}`);
    await page.fill('#kw-line', 'Used Excel to count the till every night.');
    await page.click('#kw-form [type=submit]');
    await page.waitForSelector('#kw-note:has-text("Your resume changed on another page. Pick the keyword again.")');
    expect((await master()).experience.map((e) => e.title)).toEqual(['Registered Nurse, ICU']);
    expect(await page.locator(`#kw-where option[value="exp:${barista}"]`).count()).toBe(0);
    // Added to the skills list, it goes on the resume as saved now: the new phone number stays and the job stays off.
    await page.click('.kw-box [data-kw="excel"]');
    await page.selectOption('#kw-where', 'skills');
    await page.click('#kw-form [type=submit]');
    await page.waitForSelector('#kw-note:has-text("Added")');
    let m = await master();
    expect(m.contact.phone).toBe('214-555-0199');
    expect(m.experience.map((e) => e.title)).toEqual(['Registered Nurse, ICU']);
    expect(m.skills[0]!.items).toEqual(['BLS', 'Epic', 'ACLS', 'excel']);
    // A skill the other page already added is not added twice.
    const next = (await page.locator('.kw-box [data-kw]').first().getAttribute('data-kw'))!;
    await page.evaluate((kw) => {
      const r = JSON.parse(localStorage.getItem('ap.resume.v1')!);
      r.master.skills[0].items.push(kw);
      localStorage.setItem('ap.resume.v1', JSON.stringify(r));
    }, next);
    await page.click(`.kw-box [data-kw="${next}"]`);
    await page.selectOption('#kw-where', 'skills');
    await page.click('#kw-form [type=submit]');
    await page.waitForSelector(`#kw-note:has-text("“${next}” is already in your skills.")`);
    m = await master();
    expect(m.skills[0]!.items).toEqual(['BLS', 'Epic', 'ACLS', 'excel', next]);
    expect(await page.locator(`.kw-box [data-kw="${next}"]`).count()).toBe(0);
    await clean();
  });

  it('pressing Save while a resume is being tailored doesn\'t interrupt it', async () => {
    const { page, clean } = await open(browser, '');
    await addResume(page);
    await page.goto(`${base()}/?q=icu`);
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.click('#tailor');
    await page.click('[data-track=saved]');
    await page.locator('#resume-pdf').waitFor();
    expect(await page.locator('[data-track=saved]').getAttribute('aria-pressed')).toBe('true');
    expect(await page.locator('#tailor').isDisabled()).toBe(false);
    await clean();
  });

  it('cancelling "Delete my data" keeps everything', async () => {
    const { page, clean } = await open(browser, '', 'desktop', { manualDialogs: true });
    await addResume(page);
    await page.goto(`${base()}/resume/`);
    page.once('dialog', (d) => void d.dismiss());
    await page.click('#delete');
    expect(await page.evaluate(() => localStorage.getItem('ap.resume.v1'))).not.toBeNull();
    expect(await page.locator('#review').count()).toBe(1);
    await clean();
  });

  it('with storage blocked, Save explains why nothing was kept', async () => {
    const { page } = await open(browser, '', 'desktop', { manualDialogs: true });
    await page.addInitScript(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException('quota', 'QuotaExceededError');
      };
    });
    await page.goto(`${base()}/?q=teacher`);
    await listReady(page);
    await page.locator('.row-link').first().click();
    const message = new Promise<string>((resolve) => page.once('dialog', (d) => (resolve(d.message()), void d.accept())));
    await page.click('[data-track=saved]');
    expect(await message).toMatch(/isn.t letting the site save/);
    expect(await page.locator('[data-track=saved]').getAttribute('aria-pressed')).toBe('false');
  });

  it('the search and company chips clear the box and the URL', async () => {
    const { page, clean } = await open(browser, `/?q=nurse&company=${encodeURIComponent('Hope Health')}`);
    const n = await listReady(page);
    expect(await page.locator('#chips .chip').count()).toBe(2);
    await page.locator('#chips .chip', { hasText: 'nurse' }).click();
    expect(await page.locator('#q').inputValue()).toBe('');
    expect(new URL(page.url()).searchParams.get('q')).toBeNull();
    expect(await listReady(page)).toBeGreaterThanOrEqual(n);
    await page.locator('#chips .chip', { hasText: 'Hope Health' }).click();
    expect(new URL(page.url()).searchParams.get('company')).toBeNull();
    expect(await listReady(page)).toBe(110);
    await clean();
  });

  it('"Next" moves keyboard focus to the first row of the new page', async () => {
    const { page, clean } = await open(browser, '/');
    await listReady(page);
    await page.click('#next');
    const focused = await page.evaluate(() => [...document.querySelectorAll('.row-link')].indexOf(document.activeElement as Element));
    expect(focused).toBe(0);
    await clean();
  });

  it('removing the last saved job shows the empty page again', async () => {
    const { page, clean } = await open(browser, '/?q=warehouse');
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.click('[data-track=saved]');
    await page.goto(`${base()}/saved/`);
    await page.locator('[data-remove]').click();
    expect(await page.locator('#saved-root').textContent()).toContain('Nothing saved yet');
    await clean();
  });

  it('Help me search: picking internships asks which term, and unpicking takes the question away', async () => {
    const { page, clean } = await open(browser, '/');
    await listReady(page);
    await page.click('#guide-open');
    const d = page.locator('dialog#guide');
    await d.locator('[data-skip]').click(); // field
    await d.locator('input[name="g-level"][value="intern"]').check();
    await d.locator('[data-next]').click();
    expect(await d.locator('input[name="g-term"]').count()).toBeGreaterThan(0);
    await d.locator('input[name="g-term"][value="summer"]').check();
    await d.locator('[data-back]').click();
    // Back lands on the level question with the answer kept.
    expect(await d.locator('input[name="g-level"][value="intern"]').isChecked()).toBe(true);
    await d.locator('input[name="g-level"][value="intern"]').uncheck();
    await d.locator('[data-next]').click();
    expect(await d.locator('input[name="g-term"]').count()).toBe(0);
    // Intern-only searches skip "What type of job?"; others are asked it.
    const asked: string[] = [];
    for (let i = 0; i < 8 && (await d.evaluate((x: HTMLDialogElement) => x.open)); i++) {
      asked.push((await d.locator('#guide-h').textContent())!);
      await d.locator('[data-skip]').click();
    }
    expect(asked.some((q) => /type of job/i.test(q))).toBe(true);
    await clean();
  });

  it('a posting with a hard requirement gets "Check before you apply", quoted from the posting', async () => {
    const { page, clean } = await open(browser, '/?q=teacher');
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.waitForSelector('.job-actions');
    const box = page.locator('.checks');
    expect(await box.count()).toBe(1);
    expect((await box.locator('q').allTextContents()).join(' ')).toMatch(/citizen|degree/i);
    await clean();
  });
});
