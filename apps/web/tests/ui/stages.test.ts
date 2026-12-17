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
    await page.click('[data-move="offer"][data-id="a1b2c3d4e5"]');
    expect(await page.textContent('.moved')).toContain('Congratulations on the offer!');
    // The thank-you note belonged to the interview stage; it doesn't follow the job to Offer.
    expect(await page.locator('.follow-box').count()).toBe(0);
    expect(await page.locator('h2').allTextContents()).toEqual(['Offer 1', 'Applied 1']);
    expect(await page.textContent('.stages')).toBe('Saved 0 → Applied 1 → Interview 0 → Offer 1');
    // An offer is the end of the line: nothing left to press but notes and Remove.
    expect(await page.locator('[data-li="a1b2c3d4e5"] [data-move]').count()).toBe(0);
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
    expect(await page.locator('.past [data-move]').count()).toBe(0);
    await page.click('[data-undo]');
    expect(await page.textContent('.moved')).toBe('Put back.');
    expect((await tracked(page)).f6g7h8i9j0).toEqual({ state: 'applied', day: '2026-12-05', job: { id: 'f6g7h8i9j0', title: 'Senior Line Cook II', company: 'Cafe Co', location: '' } });
    expect(await page.locator('.past').count()).toBe(0);
    // Remove can be undone too, notes and all.
    await page.click('[data-remove="a1b2c3d4e5"]');
    expect(await page.textContent('.moved')).toBe('Removed Line Cook. Undo');
    expect((await tracked(page)).a1b2c3d4e5).toBeUndefined();
    await page.click('[data-undo]');
    expect((await tracked(page)).a1b2c3d4e5).toMatchObject({ state: 'saved', day: '2026-12-01', notes: 'Ask for Dana' });
    expect(await page.locator('h2').allTextContents()).toEqual(['Applied 1', 'Saved 1']);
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
    expect(await page.textContent('#refer summary')).toBe(`Know someone at ${company}? Ask for a referral`);
    await page.click('#refer summary');
    const note = await page.locator('#refer-note').inputValue();
    expect(note).toContain(`I am applying for the ${title} position at ${company}:`);
    // The company's own posting, so the person referring can find the exact job.
    expect(note).toContain(await page.locator('.job-actions a.solid').getAttribute('href'));
    expect(note.startsWith('Hi [their name],')).toBe(true);
    expect(note).toMatch(/Thank you,\nMaria Lopez$/);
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
});
