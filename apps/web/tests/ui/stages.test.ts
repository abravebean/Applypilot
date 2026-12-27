/** My jobs past "applied" (interview, offer, not selected) with their notes and Undo, and the referral note on a job page. */
import { readFile } from 'node:fs/promises';
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { a11y, addResume, base, launch, listReady, open, overflowsX } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

const tracked = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('ap.tracked.v1') ?? '{}'));
const today = (page: Page) => page.evaluate(() => JSON.parse(document.getElementById('boot')!.textContent!).day as string);
const seed = (page: Page) =>
  page.evaluate(() =>
    localStorage.setItem(
      'ap.tracked.v1',
      JSON.stringify({
        a1b2c3d4e5: { state: 'saved', day: '2026-12-01', notes: 'Ask for Dana', job: { id: 'a1b2c3d4e5', title: 'Line Cook', company: 'Diner Inc', location: 'Austin, TX' } },
        f6g7h8i9j0: { state: 'applied', day: '2026-12-05', job: { id: 'f6g7h8i9j0', title: 'Senior Line Cook II', company: 'Cafe Co', location: '' } },
      }),
    ),
  );

describe('My jobs, after applying', () => {
  it('an interview gets a thank-you note, an offer is celebrated, and the day they applied is kept', async () => {
    const { page, clean } = await open(browser, '/saved/');
    await seed(page);
    await page.reload();
    const day = await today(page);
    await page.click('[data-move="applied"][data-id="a1b2c3d4e5"]');
    expect(await page.textContent('.moved')).toBe('Moved to Applied. Undo');
    await page.click('[data-move="interview"][data-id="a1b2c3d4e5"]');
    // The practice questions are one tap away at the moment they're needed.
    expect(await page.locator('.moved a').getAttribute('href')).toBe('/job/?id=a1b2c3d4e5#prep');
    expect(await page.locator('[data-thanks]').count()).toBe(1);
    await page.click('[data-thanks="a1b2c3d4e5"]');
    const note = await page.locator('.follow-box textarea').inputValue();
    expect(note).toContain('Subject: Thank you for the Line Cook interview');
    expect(note).toContain('the Line Cook position at Diner Inc');
    // The one detail only they know is theirs to write: nothing about the interview is made up.
    expect(note).toContain('[Add one thing from the interview that you liked or learned.]');
    expect(note).toMatch(/\[Your name\]$/);
    await page.click('[data-say="reply"]');
    expect(await page.locator('.follow-box textarea').inputValue()).toContain('Thank you for the invitation. I would be glad to talk about the Line Cook position at Diner Inc.');
    await page.click('[data-say="reference"]');
    expect(await page.locator('.follow-box textarea').inputValue()).toContain('Would you be willing to be a reference for me?');
    await page.click('[data-say="withdraw"]');
    expect(await page.locator('.follow-box textarea').inputValue()).toContain('Please take me out of consideration for the Line Cook position at Diner Inc');
    await page.click('[data-move="offer"][data-id="a1b2c3d4e5"]');
    expect(await page.textContent('.moved')).toContain('Congratulations on the offer!');
    // The thank-you note belonged to the interview stage; it doesn't follow the job to Offer.
    expect(await page.locator('.follow-box').count()).toBe(0);
    expect(await page.locator('h2').allTextContents()).toEqual(['Offer 1', 'Applied 1']);
    expect(await page.textContent('.stages')).toBe('Saved 0 → Applied 1 → Interview 0 → Offer 1');
    // After an offer the only move left is "Not selected", for one that falls through.
    expect(await page.locator('[data-li="a1b2c3d4e5"] [data-move]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.move))).toEqual(['closed']);
    expect((await tracked(page)).a1b2c3d4e5).toMatchObject({ state: 'offer', day, applied: day, notes: 'Ask for Dana' });
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-export]')]);
    const csv = (await readFile((await download.path())!, 'utf8')).split('\r\n');
    expect(csv[0]).toMatch(/,Applied on$/);
    expect(csv[1]).toBe(`Offer,${day},Line Cook,Diner Inc,"Austin, TX",,${base()}/job/?id=a1b2c3d4e5,${day}`);
    expect(csv[2]).toMatch(/^Applied,2026-12-05,.*,2026-12-05$/);
    await clean();
  });

  it('"Not selected" folds the job away with similar jobs to try, and Undo puts a job back as it was', async () => {
    const { page, clean } = await open(browser, '/saved/');
    await seed(page);
    await page.reload();
    await page.click('[data-li="f6g7h8i9j0"] .notes summary');
    await page.click('[data-move="closed"][data-id="f6g7h8i9j0"]');
    // The way forward: open jobs with the same role, without the seniority or level.
    expect(await page.locator('.moved a').getAttribute('href')).toBe('/?role=Line%20Cook&sort=new');
    expect(await page.textContent('.stages')).toBe('Saved 1 → Applied 0 → Interview 0 · Not selected 1');
    expect(await page.locator('h2').allTextContents()).toEqual(['Saved 1']);
    expect(await page.locator('.past').getAttribute('open')).toBeNull();
    expect(await page.textContent('.past summary')).toBe('Not selected 1');
    expect((await tracked(page)).f6g7h8i9j0).toMatchObject({ state: 'closed', applied: '2026-12-05' });
    await page.click('.past summary');
    expect(await page.locator('.past a.btn').getAttribute('href')).toBe('/?role=Line%20Cook&sort=new');
    await page.click('[data-undo]');
    expect(await page.textContent('.moved')).toBe('Put back.');
    expect((await tracked(page)).f6g7h8i9j0).toEqual({ state: 'applied', day: '2026-12-05', job: { id: 'f6g7h8i9j0', title: 'Senior Line Cook II', company: 'Cafe Co', location: '' } });
    expect(await page.locator('.past').count()).toBe(0);
    // The keyboard stays with the job that came back, not at the top of the page.
    expect(await page.evaluate(() => document.activeElement?.closest('[data-li]')?.getAttribute('data-li'))).toBe('f6g7h8i9j0');
    // Remove can be undone too, notes and all.
    await page.click('[data-remove="a1b2c3d4e5"]');
    expect(await page.textContent('.moved')).toBe('Removed Line Cook. Undo');
    expect((await tracked(page)).a1b2c3d4e5).toBeUndefined();
    await page.click('[data-undo]');
    expect((await tracked(page)).a1b2c3d4e5).toMatchObject({ state: 'saved', day: '2026-12-01', notes: 'Ask for Dana' });
    expect(await page.locator('h2').allTextContents()).toEqual(['Applied 1', 'Saved 1']);
    await clean();
  });

  it('a wrong tap can be put right later: "Back to Applied" keeps the day they applied', async () => {
    const { page, clean } = await open(browser, '/saved/');
    await seed(page);
    await page.reload();
    await page.click('[data-li="f6g7h8i9j0"] .notes summary');
    await page.click('[data-move="closed"][data-id="f6g7h8i9j0"]');
    // Its row is folded away, so the keyboard goes to Undo.
    expect(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.undo)).toBe('');
    // Undo is gone after a reload; the job can still come back.
    await page.reload();
    await page.click('.past summary');
    await page.click('.past [data-move="applied"]');
    expect((await tracked(page)).f6g7h8i9j0).toMatchObject({ state: 'applied', day: '2026-12-05', applied: '2026-12-05' });
    expect(await page.textContent('[data-li="f6g7h8i9j0"] .muted.small')).toMatch(/^Applied Dec 5\b/);
    expect(await page.locator('.past').count()).toBe(0);
    await clean();
  });

  it('a backup on a new device brings the resume back, says so, and searches start from its city', async () => {
    const { page, clean } = await open(browser, '/saved/', 'phone');
    const master = { contact: { name: 'Nina Cole', email: 'nina@example.com', phone: '', location: 'Austin, TX' }, summaries: [], skills: [], experience: [], projects: [], certifications: [], education: [{ line: 'Example College' }] };
    const profile = { v: 1, titles: ['Nurse'], skillItems: [], skills: [], years: 1, near: 'Austin, TX', states: [], remoteOk: true };
    const said: string[] = [];
    page.on('dialog', (d) => said.push(d.message()));
    await page.setInputFiles('[data-restore]', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'applypilot', v: 1, resume: { v: 1, master }, profile })) });
    await expect.poll(() => said).toEqual(['Restored your resume from the backup.']);
    await expect.poll(() => page.locator('.top-actions a[href$="/resume/"]').textContent().catch(() => '')).toBe('My resume');
    await page.goto(new URL('../', page.url()).href);
    await page.waitForSelector('body[data-ready="1"]', { state: 'attached' });
    await page.fill('#q', 'nurse');
    await page.press('#q', 'Enter');
    await page.waitForSelector('#state-pick:not([hidden])');
    expect(await page.inputValue('#state-pick-in')).toBe('Austin, TX');
    await clean();
  });

  it('restoring an older backup brings back what is missing and leaves newer stages and notes alone', async () => {
    const { page, clean } = await open(browser, '/saved/');
    await page.evaluate(() =>
      localStorage.setItem(
        'ap.tracked.v1',
        JSON.stringify({
          a1b2c3d4e5: { state: 'offer', day: '2026-12-15', applied: '2026-12-01', notes: 'Offer call with Dana', job: { id: 'a1b2c3d4e5', title: 'Line Cook', company: 'Diner Inc', location: '' } },
          f6g7h8i9j0: { state: 'saved', day: '2026-12-02', job: { id: 'f6g7h8i9j0', title: 'Server', company: 'Cafe Co', location: '' } },
        }),
      ),
    );
    await page.reload();
    await page.click('[data-move="applied"][data-id="f6g7h8i9j0"]');
    expect(await page.locator('[data-undo]').count()).toBe(1);
    const job = (id: string, title: string) => ({ id, title, company: 'Diner Inc', location: '' });
    const backup = {
      app: 'applypilot',
      v: 1,
      tracked: {
        // Older than what is here: applied, before the offer.
        a1b2c3d4e5: { state: 'applied', day: '2026-12-01', notes: 'Applied online', job: job('a1b2c3d4e5', 'Line Cook') },
        // Not here: every new stage and the applied day come back as saved.
        k1l2m3n4o5: { state: 'closed', day: '2026-12-10', applied: '2026-11-20', job: job('k1l2m3n4o5', 'Prep Cook') },
        p1q2r3s4t5: { state: 'interview', day: '2026-12-11', applied: 'not a date', next: '2026-12-20', job: job('p1q2r3s4t5', 'Dishwasher') },
        bad: { state: 'hired', day: '2026-12-11', job: job('bad', 'Nope') },
      },
    };
    const said: string[] = [];
    page.on('dialog', (d) => said.push(d.message()));
    await page.setInputFiles('[data-restore]', { name: 'applypilot-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
    await expect.poll(() => said).toEqual(['Restored 2 jobs from the backup. 1 already here is newer and stayed as it is.']);
    const t = await tracked(page);
    expect(t.a1b2c3d4e5).toMatchObject({ state: 'offer', day: '2026-12-15', applied: '2026-12-01', notes: 'Offer call with Dana' });
    expect(t.k1l2m3n4o5).toMatchObject({ state: 'closed', applied: '2026-11-20' });
    expect(t.p1q2r3s4t5).toMatchObject({ state: 'interview', next: '2026-12-20' });
    expect(t.p1q2r3s4t5.applied).toBeUndefined();
    expect(Object.keys(t).sort()).toEqual(['a1b2c3d4e5', 'f6g7h8i9j0', 'k1l2m3n4o5', 'p1q2r3s4t5']);
    // Undo belonged to the list as it was before the restore.
    expect(await page.locator('[data-undo]').count()).toBe(0);
    expect(await page.locator('h2').allTextContents()).toEqual(['Offer 1', 'Interview 1', 'Applied 1']);
    await clean();
  });

  it('works on a phone: the row’s buttons wrap and nothing runs off the screen', async () => {
    const { page, clean } = await open(browser, '/saved/', 'phone');
    await seed(page);
    await page.reload();
    await page.click('[data-move="applied"][data-id="a1b2c3d4e5"]');
    await page.click('[data-move="interview"][data-id="a1b2c3d4e5"]');
    await page.click('[data-thanks="a1b2c3d4e5"]');
    await page.fill('.follow-box textarea', 'Thank you for showing me the kitchen.');
    await page.click('[data-li="f6g7h8i9j0"] .notes summary');
    await page.click('[data-move="closed"][data-id="f6g7h8i9j0"]');
    await page.click('.past summary');
    // The note they were writing is still there after another job moved.
    expect(await page.locator('[data-li="a1b2c3d4e5"] .follow-box textarea').inputValue()).toBe('Thank you for showing me the kitchen.');
    expect(await overflowsX(page)).toBe(false);
    // The status line, the note box and the folded group are all readable and labelled.
    expect(await a11y(page)).toEqual([]);
    await clean();
  });
});

describe('job page', () => {
  const openJob = async (page: Page) => {
    await page.goto(`${base()}/?q=charge+nurse`);
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.waitForSelector('#refer');
    return new URL(page.url()).searchParams.get('id')!;
  };

  it('offers a referral note built from the posting and the person’s name, folded until wanted', async () => {
    const { page, clean } = await open(browser, '/');
    await addResume(page);
    await openJob(page);
    expect(await page.locator('#refer').getAttribute('open')).toBeNull();
    const title = (await page.textContent('h1'))!;
    const company = (await page.textContent('.job-head .lede'))!;
    expect(await page.textContent('#refer summary')).toBe(`Message someone at ${company}`);
    await page.click('#refer summary');
    // For a recruiter first: one line of the person's own resume. Edits stay when the other one is looked at.
    const first = await page.locator('#refer-note').inputValue();
    expect(first).toContain(`I'm applying for the ${title} job at ${company}:`);
    expect(first).toMatch(/\n\n(At Hope Hospital, I |My background: Registered Nurse)/);
    expect(await page.locator('#refer a:visible').textContent()).toBe(`Find recruiters at ${company} on LinkedIn`);
    await page.fill('#refer-note', `${first}!`);
    await page.click('[data-reader="friend"]');
    const note = await page.locator('#refer-note').inputValue();
    expect(note).toContain(`I saw ${company} is hiring a ${title} and I'm applying:`);
    // The company's own posting, so the person referring can find the exact job.
    expect(note).toContain(await page.locator('.job-actions a.solid').getAttribute('href'));
    expect(note.startsWith('Hi [their name],')).toBe(true);
    expect(note).toMatch(/Thanks either way!\nMaria Lopez$/);
    await page.click('[data-reader="recruiter"]');
    expect(await page.locator('#refer-note').inputValue()).toBe(`${first}!`);
    await page.click('#refer-copy');
    await expect.poll(() => page.textContent('#refer-status')).toMatch(/Copied\.|Press Ctrl\+C/);
    expect(await a11y(page)).toEqual([]);
    await clean();
  });

  it('marking applied keeps the notes written on My jobs and records the day', async () => {
    const { page, clean } = await open(browser, '/');
    const id = await openJob(page);
    const day = await today(page);
    await page.click('[data-track="saved"]');
    await page.evaluate((id) => {
      const t = JSON.parse(localStorage.getItem('ap.tracked.v1')!);
      t[id] = { ...t[id], notes: 'Call Dana on Friday', next: '2026-12-24' };
      localStorage.setItem('ap.tracked.v1', JSON.stringify(t));
    }, id);
    await page.click('[data-track="applied"]');
    expect((await tracked(page))[id]).toMatchObject({ state: 'applied', day, applied: day, notes: 'Call Dana on Friday', next: '2026-12-24' });
    await clean();
  });

  it('a job page drawn before the job moved on never undoes the interview or the day applied', async () => {
    const { page, clean } = await open(browser, '/');
    const id = await openJob(page);
    await page.click('[data-track="applied"]');
    // Moved to Interview on My jobs since (another tab, or before pressing Back): this page still shows its old buttons.
    await page.evaluate((id) => {
      const t = JSON.parse(localStorage.getItem('ap.tracked.v1')!);
      t[id] = { ...t[id], state: 'interview', day: '2026-12-16', applied: '2026-12-07', notes: 'Panel on Friday' };
      localStorage.setItem('ap.tracked.v1', JSON.stringify(t));
    }, id);
    expect(await page.locator('[data-track="applied"]').getAttribute('aria-pressed')).toBe('true');
    await page.click('[data-track="applied"]');
    expect((await tracked(page))[id]).toMatchObject({ state: 'interview', day: '2026-12-16', applied: '2026-12-07', notes: 'Panel on Friday' });
    expect(await page.textContent('.stage-link')).toBe('✓ Interview · on My jobs');
    expect(await page.locator('[data-track]').count()).toBe(0);
    await clean();
  });

  it('a change on My jobs in another tab shows on the open job page', async () => {
    const { page, clean } = await open(browser, '/');
    const id = await openJob(page);
    await page.click('[data-track="applied"]');
    const other = await page.context().newPage();
    await other.goto(`${base()}/saved/`);
    await other.click(`[data-move="interview"][data-id="${id}"]`);
    await page.waitForSelector('.stage-link');
    expect(await page.textContent('.stage-link')).toBe('✓ Interview · on My jobs');
    await clean();
  });

  it('taking a job with notes off the list asks first', async () => {
    const { page, clean } = await open(browser, '/', 'desktop', { manualDialogs: true });
    const id = await openJob(page);
    await page.click('[data-track="saved"]');
    await page.evaluate((id) => {
      const t = JSON.parse(localStorage.getItem('ap.tracked.v1')!);
      t[id] = { ...t[id], notes: 'Call Dana on Friday' };
      localStorage.setItem('ap.tracked.v1', JSON.stringify(t));
    }, id);
    const asked: string[] = [];
    let answer = false;
    page.on('dialog', (d) => {
      asked.push(d.message());
      void (answer ? d.accept() : d.dismiss());
    });
    await page.click('[data-track="saved"]');
    expect(asked).toEqual(['Take this job off My jobs? Your notes for it go too.']);
    expect((await tracked(page))[id]).toMatchObject({ state: 'saved', notes: 'Call Dana on Friday' });
    answer = true;
    await page.click('[data-track="saved"]');
    expect((await tracked(page))[id]).toBeUndefined();
    // With no notes there is nothing to lose, so nothing is asked.
    await page.click('[data-track="saved"]');
    await page.click('[data-track="saved"]');
    expect(asked.length).toBe(2);
    await clean();
  });

  it('past "applied", shows the stage with a link to My jobs instead of buttons that would undo it', async () => {
    const { page, clean } = await open(browser, '/');
    const id = await openJob(page);
    await page.click('[data-track="applied"]');
    for (const [state, label] of [['interview', 'Interview'], ['offer', 'Offer'], ['closed', 'Not selected']] as const) {
      await page.evaluate(([id, state]) => {
        const t = JSON.parse(localStorage.getItem('ap.tracked.v1')!);
        t[id!] = { ...t[id!], state };
        localStorage.setItem('ap.tracked.v1', JSON.stringify(t));
      }, [id, state]);
      await page.reload();
      await page.waitForSelector('.stage-link');
      expect(await page.textContent('.stage-link')).toBe(`✓ ${label} · on My jobs`);
      expect(await page.locator('.stage-link').getAttribute('href')).toBe('/saved/');
      expect(await page.locator('[data-track]').count()).toBe(0);
    }
    expect(await a11y(page)).toEqual([]);
    // The jobs list marks it too.
    await page.goto(`${base()}/?q=charge+nurse`);
    await listReady(page);
    expect(await page.locator('.mark.closed').first().textContent()).toBe('Not selected');
    await clean();
  });

  // Playwright starts Chromium with the back/forward cache off, so the rest of the suite reloads on Back and never
  // sees a page come back exactly as it was left. This test turns the cache on, as people's browsers have it.
  it('the Back button brings a page back showing what is saved now, and keeps what nothing changed', async () => {
    // Playwright's Chromium never restores pages from the back-forward cache (it reports a "masked" reason), so
    // Back is simulated: another tab changes what is saved, then this page gets the event a page restored from
    // that cache gets (pageshow with persisted set).
    const { page, clean } = await open(browser, '');
    // A page waiting in that cache misses the other tab's storage events; blocking them keeps this test about Back.
    await page.context().addInitScript(() => addEventListener('storage', (e) => e.stopImmediatePropagation(), true));
    const other = await page.context().newPage();
    const back = async (p: typeof page, ready: string) => {
      await p.bringToFront();
      await p.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
      await p.waitForSelector(ready);
    };
    await addResume(page);
    await page.goto(`${base()}/?q=accountant`);
    await listReady(page);
    await page.locator('.row-link').first().click();
    await page.waitForSelector('.job-actions');
    const job = page.url();
    const id = new URL(job).searchParams.get('id')!;
    await page.click('[data-track="applied"]');
    await page.click('#tailor');
    await page.locator('#resume-pdf').waitFor();
    // Moved to Interview on My jobs, then Back: the job page shows the interview, and the tailored resume is still there.
    await other.goto(`${base()}/saved/`);
    await other.click(`[data-move="interview"][data-id="${id}"]`);
    await back(page, '.stage-link');
    expect(page.url()).toBe(job);
    expect(await page.textContent('.stage-link')).toBe('✓ Interview · on My jobs');
    expect(await page.locator('[data-track]').count()).toBe(0);
    expect(await page.locator('#resume-pdf').count()).toBe(1);
    // The resume page, left open, then a keyword added on the job page, then Back: it shows the resume as saved now.
    await other.goto(`${base()}/resume/`);
    await other.waitForSelector('#review');
    await page.bringToFront();
    await page.click('.kw-box [data-kw="excel"]');
    await page.selectOption('#kw-where', 'skills');
    await page.click('#kw-form [type=submit]');
    await page.waitForSelector('#kw-note:has-text("Added")');
    await back(other, '#moved-on');
    expect(await other.textContent('#moved-on')).toBe('Your resume changed on another page. This is the latest.');
    await other.click('#kit-edit');
    await other.waitForSelector('#start-form');
    expect(await other.locator('input[name="skills"]').inputValue()).toBe('BLS, Epic, ACLS, excel');
    await clean();
  });
});
