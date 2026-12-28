/**
 * The same journey for seven different people: a new resume is read, the right jobs come first, and the tailored
 * PDF holds only that person's own lines. Each resume is laid out in its own way, as real ones are.
 * To test one more person, add them to PEOPLE.
 */
import { parseResume, textLines } from '@applypilot/core/onboard/parse-resume.ts';
import { renderResumePdf } from '@applypilot/core/tailoring/resume-pdf.ts';
import { fromMaster } from '@applypilot/core/tailoring/validator.ts';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import type { Browser, Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addResume, base, launch, listReady, open, RESUME_TEXT } from './browser.ts';

interface Person {
  who: string;
  resume: string;
  name: string;
  email: string;
  /** Their newest job title, as the review page should show it. */
  title: string;
  /** Skills the resume names, by the key the site keeps them under. */
  skills: string[];
  /** The job that should come first for them. */
  firstJob: RegExp;
}

const PEOPLE: Person[] = [
  { who: 'a nurse', resume: RESUME_TEXT, name: 'Maria Lopez', email: 'maria@example.com', title: 'Registered Nurse, ICU', skills: ['bls', 'epic'], firstJob: /Nurse/ },
  {
    who: 'a software engineer with the dates beside the title',
    name: 'Sam Reyes',
    email: 'sam@example.com',
    title: 'Software Engineer',
    skills: ['typescript', 'react', 'postgresql'],
    firstJob: /Software Engineer/,
    resume: `Sam Reyes
San Francisco, CA | sam@example.com | 415-555-0100
PROFESSIONAL EXPERIENCE
Software Engineer | Jan 2020 - Present
Example Apps, San Francisco, CA
- Built scheduling screens in TypeScript and React for 40,000 users
- Moved 12 reports to PostgreSQL and cut their load time in half
- Reviewed code for a team of five engineers
TECHNICAL SKILLS
TypeScript, React, SQL, PostgreSQL, AWS
EDUCATION
BS Computer Science, State University, 2019`,
  },
  {
    who: 'an accountant with education first',
    name: 'Dana Whitfield',
    email: 'dana@example.com',
    title: 'Staff Accountant',
    skills: ['quickbooks', 'excel'],
    firstJob: /Accountant/,
    resume: `DANA WHITFIELD
dana@example.com | 602-555-0100 | Phoenix, AZ
EDUCATION
BS Accounting, Example State University, 2018
WORK HISTORY
Staff Accountant, Northwind Traders, Phoenix, AZ
06/2018 - Present
- Closed the books for three companies each month in QuickBooks
- Prepared 40 tax schedules a year under GAAP
- Rebuilt the budget workbook in Excel for two departments
SKILLS
GAAP, Excel, QuickBooks, Accounts payable`,
  },
  {
    who: 'a teacher with an accent in the name',
    name: 'Renée Okafor',
    email: 'renee@example.com',
    title: 'Elementary School Teacher',
    skills: ['classroom management'],
    firstJob: /Teacher/,
    resume: `Renée Okafor
Seattle, WA | renee@example.com | 206-555-0100
SUMMARY
Teacher with eight years in public elementary schools.
EXPERIENCE
Elementary School Teacher
Example Elementary, Seattle, WA | Aug 2017 - Present
- Taught reading and math to 26 third graders
- Planned weekly lessons with two other teachers
- Met with every family twice a year
CERTIFICATIONS
Washington State Teaching License
SKILLS
Classroom management, Lesson planning
EDUCATION
BA Education, Example College, 2017`,
  },
  {
    who: 'a warehouse worker without college',
    name: 'Luis Ortega',
    email: 'luis@example.com',
    title: 'Warehouse Associate',
    skills: ['forklift'],
    firstJob: /Warehouse/,
    resume: `Luis Ortega
Reno, NV
775-555-0100
luis@example.com

Work Experience

Warehouse Associate
Example Freight, Reno, NV
March 2021 - Present
• Loaded 30 trucks a week by forklift
• Counted stock in four aisles every Friday
• Trained six new workers

Skills
Forklift, Inventory, Shipping and receiving

Education
High School Diploma, Example High School, 2020`,
  },
  {
    who: 'a support worker with two jobs',
    name: 'Aisha Khan',
    email: 'aisha@example.com',
    title: 'Customer Support Specialist',
    skills: ['customer service'],
    firstJob: /Customer Support/,
    resume: `Aisha Khan
Columbus, OH | aisha@example.com | 614-555-0100
EXPERIENCE
Customer Support Specialist
Example Goods, Columbus, OH | Feb 2022 - Present
- Answered 60 customer emails and chats a day
- Wrote 15 help pages for the most common questions
Cashier
Corner Market, Columbus, OH | Jun 2019 - Jan 2022
- Rang up 200 customers a day
- Balanced the drawer every night
SKILLS
Customer service, Zendesk
EDUCATION
High School Diploma, Example High School, 2019`,
  },
  {
    who: 'a consultant with client work and skill groups side by side',
    name: 'Nadia Brooks',
    email: 'nadia@example.com',
    title: 'Senior QA Analyst',
    skills: ['playwright', 'sql', 'jira'],
    firstJob: /QA Analyst/,
    resume: `Nadia Brooks
Chicago, IL | nadia@example.com | 312-555-0100
EDUCATION
MS Computer Science, Example State University, 2020
PROFESSIONAL EXPERIENCE
Senior QA Analyst     May 2021 – Present
Northwind Consulting | Chicago, IL
    Test Lead — Large Grocery Chain     Jul 2023 – Present
    • Wrote 80 Playwright tests for the checkout pages
    • Checked order data with SQL before each release
    QA Analyst— Regional Bank     May 2021 – Jul 2023
    • Logged and retested 300 bugs in Jira
SKILLS
Testing: Playwright, Postman     Data: SQL, Excel
Tracking: Jira, Confluence`,
  },
];

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

/** What the review page read from the resume. */
async function expectRead(page: Page, person: Person) {
  await page.waitForSelector('#review');
  expect(await page.locator('input[name="c-name"]').inputValue()).toMatch(new RegExp(`^${person.name}$`, 'i'));
  expect(await page.locator('input[name="c-email"]').inputValue()).toBe(person.email);
  expect((await page.locator('textarea[name="titles"]').inputValue()).split('\n')[0]).toBe(person.title);
  const skills = await page.locator('#skills [data-s]').evaluateAll((els) => els.map((e) => e.getAttribute('data-s')));
  expect(skills).toEqual(expect.arrayContaining(person.skills));
}

describe.each(PEOPLE)('the resume of $who', (person) => {
  it('is read from pasted text and from a PDF', async () => {
    const { page, clean } = await open(browser, '/resume/');
    await page.click('summary:has-text("Paste")');
    await page.fill('#paste', person.resume);
    await page.click('#use-text');
    await expectRead(page, person);

    const { pdf } = await renderResumePdf(fromMaster(parseResume(textLines(person.resume)).master));
    await page.goto(`${base()}/resume/`);
    await page.setInputFiles('#pdf', { name: 'resume.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf) });
    await expectRead(page, person);
    await clean();
  });

  it('puts the right job first and makes a one-page PDF from its own lines', async () => {
    const { page, clean } = await open(browser);
    await addResume(page, person.resume);
    const first = page.locator('.row-link').first();
    expect(await first.locator('.title').textContent()).toMatch(person.firstJob);

    await first.click();
    await page.click('#tailor');
    const link = page.locator('#resume-pdf');
    await link.waitFor();
    const lines = await page.locator('.tailored li').allTextContents();
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(person.resume).toContain(line);

    const [download] = await Promise.all([page.waitForEvent('download'), link.click()]);
    expect(download.suggestedFilename()).toMatch(/_Resume\.pdf$/);
    const pdf = await PDFDocument.load(await readFile((await download.path())!));
    expect(pdf.getPageCount()).toBe(1);
    await clean();
  });
});

it('seven people in seven browsers at once each keep their own resume and matches', async () => {
  const visits = await Promise.all(PEOPLE.map(() => open(browser)));
  await Promise.all(visits.map(({ page }, i) => addResume(page, PEOPLE[i]!.resume)));
  for (const [i, { page, clean }] of visits.entries()) {
    const person = PEOPLE[i]!;
    await page.reload();
    await listReady(page);
    expect(await page.locator('.row-link .title').first().textContent()).toMatch(person.firstJob);
    await page.goto(`${base()}/resume/`);
    await expectRead(page, person);
    await clean();
  }
}, 90_000);
