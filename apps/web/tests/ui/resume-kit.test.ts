/**
 * "Your resume" on the resume page: download the whole resume as a PDF, change it on the same form that starts
 * one, and the checkup's quick fixes. All in the browser; nothing typed is lost, reworded or sent anywhere.
 */
import { parseResume, pdfLines } from '@applypilot/core/onboard/parse-resume.ts';
import { readFile } from 'node:fs/promises';
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { a11y, addResume, base, launch, open, overflowsX, RESUME_TEXT } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

const stored = (page: Page) => page.evaluate(() => ({ resume: JSON.parse(localStorage.getItem('ap.resume.v1') ?? 'null'), profile: JSON.parse(localStorage.getItem('ap.profile.v1') ?? 'null') }));
const tips = (page: Page) => page.locator('.tip').allTextContents();

/** Starts a first resume on the short form, with a few things for the checkup to find. */
async function startResume(page: Page) {
  await page.click('#start');
  await page.fill('input[name="name"]', 'Jordan Reyes');
  await page.fill('input[name="phone"]', '555-0100');
  await page.fill('input[name="title-0"]', 'Cashier');
  await page.fill('input[name="company-0"]', 'Corner Mart');
  await page.fill('textarea[name="did-0"]', 'Responsible for the register\nTrained 4 new cashiers\nCounted the drawer at close');
  await page.fill('input[name="start-0"]', '2022-03');
  await page.check('input[name="now-0"]');
  await page.fill('textarea[name="summary"]', 'Friendly cashier who likes busy shifts.');
  await page.fill('input[name="skills"]', 'Cash handling, Microsoft Office (Word, Excel)');
  await page.click('button:has-text("Next: check it")');
  await page.waitForSelector('#review');
}

describe('your resume: quick fixes, edit, download', () => {
  it('a first job seeker finishes the form with no job, and the fit report opens on their own resume', async () => {
    const { page, clean } = await open(browser, '/resume/', 'phone');
    await page.click('#start');
    await page.fill('input[name="name"]', 'Ty Ng');
    await page.fill('textarea[name="education"]', 'Example High School, 2026');
    await page.fill('input[name="skills"]', 'babysitting, cash register');
    await page.click('button:has-text("Next: check it")');
    await page.waitForSelector('#review');
    expect(await page.locator('#own-sections').count()).toBe(0);
    expect(await page.locator('#headings-note').count()).toBe(0);
    // Their own words for a skill, not the name matching uses.
    expect(await page.locator('#skills').textContent()).toContain('cash register');
    await page.click('[data-first-job="Cashier"]');
    await page.click('button:has-text("Save and see matches")');
    await page.waitForSelector('body[data-ready="1"]', { state: 'attached' });
    await page.goto(page.url().replace(/\/(?:\?.*)?(?:#.*)?$/, '/lab/?pace=0&model=0'));
    await page.waitForFunction(() => document.querySelectorAll('#lab-person option').length > 3);
    expect(await page.inputValue('#lab-person')).toBe('mine');
    await clean();
  }, 30_000);

  it('a first resume gets quick fixes; each one opens the form at the right box, already filled in', async () => {
    const { page, requests, clean } = await open(browser, '/resume/');
    const before = requests.length;
    await startResume(page);
    // The new screen starts at the top, where the resume card is.
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    expect(await tips(page)).toEqual([
      'Add your email so employers can reply.',
      'Responsible for the registerStart with what you did, not with your duties.',
      'Add your city and state.',
    ]);
    // The line is theirs, word for word (shown as a quote), and the tip opens that job's box.
    expect(await page.locator('.tip q').allTextContents()).toEqual(['Responsible for the register']);
    await page.click('.tip:has-text("Responsible for")');
    await page.waitForSelector('#start-form');
    expect(await page.evaluate(() => document.activeElement?.getAttribute('name'))).toBe('did-0');
    expect(await page.locator('textarea[name="did-0"]').inputValue()).toBe('Responsible for the register\nTrained 4 new cashiers\nCounted the drawer at close');
    expect(await page.locator('input[name="start-0"]').inputValue()).toBe('2022-03');
    expect(await page.locator('input[name="now-0"]').isChecked()).toBe(true);
    expect(await page.locator('input[name="skills"]').inputValue()).toBe('Cash handling, Microsoft Office (Word, Excel)');
    await page.fill('textarea[name="did-0"]', 'Ran the register for 300 customers a day\nTrained 4 new cashiers\nCounted the drawer at close');
    await page.fill('input[name="email"]', 'jordan@example.com');
    await page.fill('input[name="location"]', 'Tulsa, OK');
    await page.click('button:has-text("Done")');
    await page.waitForSelector('#review');
    expect(await tips(page)).toEqual([]);
    expect(await page.locator('#kit-ok').textContent()).toBe('✓ Looks good. Nothing to fix.');
    // Not saved until they say so: a first resume still goes through "Save and see matches".
    expect((await stored(page)).resume).toBeNull();
    await page.click('text=Save and see matches');
    await page.waitForURL(/\/\?sort=match#near$/);
    const { resume, profile } = await stored(page);
    expect(resume.master.experience[0].bullets.map((b: { text: string }) => b.text)).toEqual(['Ran the register for 300 customers a day', 'Trained 4 new cashiers', 'Counted the drawer at close']);
    expect(resume.master.contact).toMatchObject({ name: 'Jordan Reyes', email: 'jordan@example.com', phone: '555-0100', location: 'Tulsa, OK' });
    expect(resume.master.skills).toEqual([{ category: 'Skills', items: ['Cash handling', 'Microsoft Office (Word, Excel)'] }]);
    expect(profile.titles).toEqual(['Cashier']);
    expect(requests.slice(before).every((u) => u.startsWith(base()))).toBe(true);
    await clean();
  });

  it('the resume check shows three at a time, adds skills from their own lines, and a skipped fix stays away', async () => {
    const { page, requests, clean } = await open(browser, '/resume/', 'phone');
    const before = requests.length;
    await page.click('#start');
    await page.fill('input[name="name"]', 'Jordan Reyes');
    await page.fill('input[name="email"]', 'jordan@example.com');
    await page.fill('input[name="title-0"]', 'Office Assistant');
    await page.fill('input[name="company-0"]', 'Corner Clinic');
    await page.fill('textarea[name="did-0"]', 'Responsible for the front desk\nRecieved 30 calls a day\nTracked supplies in Excel');
    await page.fill('input[name="start-0"]', '2022-03');
    await page.check('input[name="now-0"]');
    await page.fill('input[name="skills"]', 'Filing');
    await page.click('button:has-text("Next: check it")');
    await page.waitForSelector('#review');
    expect(await page.locator('#fixes').textContent()).toBe('Resume check: 3 quick fixes');
    expect(await tips(page)).toEqual([
      'Add your phone number. Many employers call.',
      'Recieved 30 calls a dayCheck the spelling: “Recieved” is usually “Received”.',
      'Your jobs mention Excel, but your skills list doesn’t.',
    ]);
    expect(await page.locator('#tips-more').textContent()).toBe('3 more after these. ');
    expect(await a11y(page)).toEqual([]);
    expect(await overflowsX(page)).toBe(false);
    // Skipping one brings the next, for good, until it is asked back.
    await page.click('[data-skip="phone"]');
    expect((await tips(page)).at(-1)).toBe('Responsible for the front deskStart with what you did, not with your duties.');
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('fixes');
    expect(await page.locator('#tips-more').textContent()).toBe('2 more after these. Show 1 skipped');
    await page.click('#tips-back');
    expect((await tips(page))[0]).toBe('Add your phone number. Many employers call.');
    // The skill goes in the box for them to see; it is on the resume only once they press Done.
    await page.click('.tip:has-text("Excel")');
    await page.waitForSelector('#start-form');
    expect(await page.inputValue('input[name="skills"]')).toBe('Filing, Excel');
    expect(await page.locator('#added').textContent()).toBe('Added at the end: Excel. Take out any you don’t want, then save.');
    expect(await page.evaluate(() => document.activeElement?.getAttribute('name'))).toBe('skills');
    await page.click('#back');
    await page.waitForSelector('#review');
    expect((await tips(page)).some((t) => t.includes('Excel'))).toBe(true);
    await page.click('.tip:has-text("Excel")');
    await page.click('button:has-text("Done")');
    await page.waitForSelector('#review');
    expect((await tips(page)).some((t) => t.includes('Excel'))).toBe(false);
    expect(await page.locator('#skills').textContent()).toContain('Excel');
    // With all that can be skipped skipped, it says so rather than "looks good".
    while (await page.locator('.tip-skip').count()) await page.locator('.tip-skip').first().click();
    expect(await page.locator('#kit-ok').textContent()).toMatch(/^✓ Nothing left to fix\. Show \d skipped$/);
    expect(requests.slice(before).every((u) => u.startsWith(base()))).toBe(true);
    await clean();
  });

  it('downloads the whole resume as a PDF that a resume reader can read back, made in the browser', async () => {
    const { page, requests, clean } = await open(browser, '/resume/');
    await startResume(page);
    const before = requests.length;
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#kit-pdf')]);
    expect(download.suggestedFilename()).toBe('Jordan_Reyes_Resume.pdf');
    expect(await page.locator('#kit-note').textContent()).toBe('Downloaded. Get it again');
    const lines = await pdfLines(new Uint8Array(await readFile((await download.path())!)));
    const text = lines.map((l) => l.text);
    // Their words only: the three lines as typed, no heading for a part they don't have, nothing added.
    expect(text).toEqual([
      'Jordan Reyes',
      '555-0100',
      'PROFESSIONAL SUMMARY',
      'Friendly cashier who likes busy shifts.',
      'SKILLS',
      'Cash handling, Microsoft Office (Word, Excel)',
      'WORK EXPERIENCE',
      'Cashier',
      'Corner Mart | Mar 2022 – Present',
      '• Responsible for the register',
      '• Trained 4 new cashiers',
      '• Counted the drawer at close',
    ]);
    const back = parseResume(lines).master;
    expect(back.experience.map((e) => [e.title, e.company, e.start, e.end, e.bullets.length])).toEqual([['Cashier', 'Corner Mart', '2022-03', 'present', 3]]);
    // The link stays for browsers that don't start a download by themselves, and nothing left the site.
    expect(await page.locator('#kit-note a').getAttribute('download')).toBe('Jordan_Reyes_Resume.pdf');
    expect(requests.slice(before).every((u) => u.startsWith(base()) || u.startsWith('blob:'))).toBe(true);
    await clean();
  });

  it('a saved resume read from a file is changed in place: saved right away, nothing else lost, choices kept', async () => {
    const { page, clean } = await open(browser, '');
    await addResume(page);
    await page.goto(`${base()}/resume/`);
    await page.waitForSelector('#review');
    // What they chose on this screen (not yet saved) goes along with the edit.
    await page.click('summary:has-text("whole states")');
    await page.check('input[name="state"][value="TX"]');
    await page.fill('textarea[name="titles"]', 'Registered Nurse, ICU\nCharge Nurse');
    await page.click('#kit-edit');
    await page.waitForSelector('#start-form');
    expect(await page.locator('.start-job summary').allTextContents()).toEqual(['Registered Nurse, ICU at Hope Hospital', 'Barista at Bean Cafe', 'Another job (3)', 'Another job (4)', 'Another job (5)']);
    // A year alone stays a year: it is shown as typed, never turned into a month.
    expect(await page.locator('input[name="start-1"]').inputValue()).toBe('2015');
    expect(await page.locator('input[name="start-1"]').getAttribute('type')).toBeNull();
    expect((await page.locator('textarea[name="did-0"]').inputValue()).split('\n').length).toBe(9);
    expect(await a11y(page)).toEqual([]);
    const first = (await page.locator('textarea[name="did-0"]').inputValue()).split('\n');
    await page.fill('textarea[name="did-0"]', [...first.slice(0, 8), 'Kept BLS and ACLS current, charted in Epic and trained 6 new nurses'].join('\n'));
    await page.click('.start-job:nth-of-type(3) summary');
    await page.fill('input[name="title-2"]', 'Volunteer');
    await page.fill('input[name="company-2"]', 'Food Bank');
    await page.fill('textarea[name="did-2"]', 'Sorted donations for 80 families a week');
    await page.fill('input[name="skills"]', 'BLS, Epic, ACLS, Spanish');
    await page.click('button:has-text("Save changes")');
    await page.waitForSelector('#review');
    expect(await page.locator('[role="status"]').first().textContent()).toContain('Saved in this browser.');
    const { resume, profile } = await stored(page);
    const m = resume.master;
    expect(m.experience.map((e: { title: string }) => e.title)).toEqual(['Registered Nurse, ICU', 'Barista', 'Volunteer']);
    expect(m.experience[0].bullets.at(-1).text).toBe('Kept BLS and ACLS current, charted in Epic and trained 6 new nurses');
    expect(m.experience[0].bullets.length).toBe(9);
    expect(m.experience[1]).toMatchObject({ start: '2015', end: '2018' });
    expect(m.experience[2]).toMatchObject({ start: '', end: '' });
    expect(m.skills).toEqual([{ category: 'Skills', items: ['BLS', 'Epic', 'ACLS', 'Spanish'] }]);
    expect(m.education).toEqual([{ line: 'Associate Degree in Nursing, Dallas College' }]);
    expect(m.contact).toMatchObject({ name: 'Maria Lopez', email: 'maria@example.com', phone: '214-555-0100', location: 'Dallas, TX' });
    // The profile follows the new skill, and keeps their state and the titles they want. Volunteering is no job to look for.
    expect(profile.titles).toEqual(['Registered Nurse, ICU', 'Charge Nurse']);
    expect(profile.states).toEqual(['TX']);
    expect(profile.skillItems).toContain('Spanish');
    // The new job has no dates yet, so the checkup asks for them and opens that job.
    expect(await tips(page)).toContain('Volunteer at Food Bank: add when you worked there.');
    await page.click('.tip:has-text("Volunteer at Food Bank")');
    await page.waitForSelector('#start-form');
    expect(await page.evaluate(() => document.activeElement?.getAttribute('name'))).toBe('start-2');
    // Cancel changes nothing.
    await page.click('#back');
    await page.waitForSelector('#review');
    expect((await stored(page)).resume.master).toEqual(m);
    // After a reload it is all still there.
    await page.reload();
    await page.waitForSelector('#review');
    expect(await tips(page)).toContain('Volunteer at Food Bank: add when you worked there.');
    await clean();
  });

  it('keeps the form and says why when an edit is unfinished, and fits a phone', async () => {
    const { page, clean } = await open(browser, '', 'phone');
    await addResume(page);
    await page.goto(`${base()}/resume/`);
    await page.waitForSelector('.kit');
    expect(await overflowsX(page)).toBe(false);
    const before = (await stored(page)).resume;
    await page.click('#kit-edit');
    await page.click('.start-job:nth-of-type(2) summary');
    await page.fill('textarea[name="did-1"]', '');
    await page.click('button:has-text("Save changes")');
    expect(await page.locator('#start-err').textContent()).toMatch(/Barista: add at least one thing you did/);
    expect(await page.locator('input[name="title-1"]').inputValue()).toBe('Barista');
    expect((await stored(page)).resume).toEqual(before);
    expect(await overflowsX(page)).toBe(false);
    await clean();
  });

  it('a line that starts with a minus sign or a star comes back letter for letter after an edit', async () => {
    const { page, clean } = await open(browser, '');
    await addResume(page, RESUME_TEXT.replace('- Kept BLS and ACLS current and charted in Epic', '• -20% wait time in the ICU in six months\n• *Preceptor of the year* 2023'));
    await page.goto(`${base()}/resume/`);
    await page.waitForSelector('#review');
    const before = (await stored(page)).resume.master;
    expect(before.experience[0].bullets.slice(-2).map((b: { text: string }) => b.text)).toEqual(['-20% wait time in the ICU in six months', '*Preceptor of the year* 2023']);
    await page.click('#kit-edit');
    await page.waitForSelector('#start-form');
    // Only the phone changes; every line of the resume is left alone.
    await page.fill('input[name="phone"]', '214-555-0199');
    await page.click('button:has-text("Save changes")');
    await page.waitForSelector('#review');
    const after = (await stored(page)).resume.master;
    expect(after.contact.phone).toBe('214-555-0199');
    expect({ ...after, contact: { ...after.contact, phone: before.contact.phone } }).toEqual(before);
    await clean();
  });

  it('never saves an older copy over a change made on another page: it shows the latest and says so', async () => {
    const { page, clean } = await open(browser, '');
    await addResume(page);
    await page.goto(`${base()}/resume/`);
    await page.waitForSelector('#review');
    // Another tab saves a newer resume (a keyword added on a job page, say) while this screen stays open.
    const elsewhere = (skill: string) =>
      page.evaluate((s) => {
        const r = JSON.parse(localStorage.getItem('ap.resume.v1')!);
        r.master.skills[0].items.push(s);
        localStorage.setItem('ap.resume.v1', JSON.stringify(r));
      }, skill);
    const skills = async () => (await stored(page)).resume.master.skills[0].items;
    await elsewhere('Excel');
    await page.click('text=Save and see matches');
    expect(await page.locator('#moved-on').textContent()).toBe('Your resume changed on another page. This is the latest.');
    expect(page.url()).toBe(`${base()}/resume/`);
    expect(await skills()).toEqual(['BLS', 'Epic', 'ACLS', 'Excel']);
    await elsewhere('Spanish');
    await page.click('#kit-edit');
    await page.waitForSelector('#moved-on');
    expect(await page.locator('#start-form').count()).toBe(0);
    // Pressed again, the form opens with the latest.
    await page.click('#kit-edit');
    await page.waitForSelector('#start-form');
    expect(await page.locator('input[name="skills"]').inputValue()).toBe('BLS, Epic, ACLS, Excel, Spanish');
    // The next change lands while the form is open: saving waits, and what was typed stays on the form.
    await page.fill('input[name="phone"]', '214-555-0199');
    await elsewhere('Phlebotomy');
    await page.click('button:has-text("Save changes")');
    expect(await page.locator('#start-err').textContent()).toBe('Your resume changed on another page while this was open. Press Cancel to see the latest, then make your change again.');
    expect(await page.locator('input[name="phone"]').inputValue()).toBe('214-555-0199');
    expect((await stored(page)).resume.master.contact.phone).toBe('214-555-0100');
    expect(await skills()).toEqual(['BLS', 'Epic', 'ACLS', 'Excel', 'Spanish', 'Phlebotomy']);
    await page.click('#back');
    await page.waitForSelector('#moved-on');
    await page.click('#kit-edit');
    await page.waitForSelector('#start-form');
    await page.fill('input[name="phone"]', '214-555-0199');
    await page.click('button:has-text("Save changes")');
    await page.waitForSelector('#review');
    expect(await page.locator('#moved-on').count()).toBe(0);
    expect((await stored(page)).resume.master.contact.phone).toBe('214-555-0199');
    expect(await skills()).toEqual(['BLS', 'Epic', 'ACLS', 'Excel', 'Spanish', 'Phlebotomy']);
    await clean();
  });

  it('"Remove this job" takes a job off the resume once saved, and Cancel keeps it', async () => {
    const { page, clean } = await open(browser, '');
    await addResume(page);
    await page.goto(`${base()}/resume/`);
    await page.waitForSelector('#review');
    const before = await stored(page);
    const remove = async () => {
      await page.click('#kit-edit');
      await page.waitForSelector('#start-form');
      await page.click('.start-job:nth-of-type(2) summary');
      await page.click('.start-job:nth-of-type(2) [data-clear-job]');
    };
    await remove();
    // Only jobs already on the resume have the button; the emptied one folds and says what happened.
    expect(await page.locator('[data-clear-job]').count()).toBe(1);
    expect((await page.locator('.start-job summary').allTextContents()).slice(0, 3)).toEqual(['Registered Nurse, ICU at Hope Hospital', 'Job removed', 'Another job (3)']);
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe('Job removed');
    expect(await a11y(page)).toEqual([]);
    await page.click('#back');
    await page.waitForSelector('#review');
    expect(await stored(page)).toEqual(before);
    await remove();
    await page.click('button:has-text("Save changes")');
    await page.waitForSelector('#review');
    const { resume, profile } = await stored(page);
    expect(resume.master.experience.map((e: { title: string }) => e.title)).toEqual(['Registered Nurse, ICU']);
    // The matching profile follows: the old job's title and its years go with it.
    expect(profile.titles).toEqual(['Registered Nurse, ICU']);
    expect(profile.years).toBeLessThan(before.profile.years);
    await clean();
  });
});
