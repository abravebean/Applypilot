import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { parseResume, textLines } from '../src/onboard/parse-resume.ts';
import { coverLetterFileName, introduction, saidTitle, writeCoverLetter } from '../src/tailoring/cover-letter.ts';
import { firstPerson, saidCompany } from '../src/tailoring/said.ts';
import { renderCoverLetterPdf } from '../src/tailoring/resume-pdf.ts';
import { toneFindings } from '../src/tailoring/tone.ts';
import { fromMaster, resumeText } from '../src/tailoring/validator.ts';

const master = parseResume(
  textLines(`Maria Lopez
Dallas, TX | maria@example.com | 214-555-0100
SUMMARY
Registered nurse with six years in intensive care and emergency departments.
EXPERIENCE
Registered Nurse, ICU
Hope Hospital, Dallas, TX | Jan 2019 - Present
- Cared for 4 ICU patients a shift on telemetry
- Charted in Epic for every patient and trained 5 new nurses on BLS
Barista
Bean Cafe, Austin, TX | Jun 2015 - Dec 2018
- Served 200 customers a day
SKILLS
Clinical: BLS, ACLS, Epic
EDUCATION
Associate Degree in Nursing, Dallas College`),
).master;
// The parser splits "Hope Hospital, Dallas, TX"; a role with no employer on file must still read right.
master.experience[1]!.company = '';
const resume = fromMaster(master);
const letter = writeCoverLetter(resume, { company: 'Hope  Health', title: 'ICU  Nurse' });

describe('cover letter', () => {
  it.each([
    ['Registered Nurse (RN) - Full-Time - Days', 'Registered Nurse (RN)'],
    ['Cook - $500 Sign-On Bonus!', 'Cook'],
    ['Mapping Driver (Company Car Provided)', 'Mapping Driver'],
    ['Engineer, Payments - Remote', 'Engineer, Payments'],
    ['Account Executive - Mid-Market', 'Account Executive - Mid-Market'],
    ['Remote', 'Remote'],
  ])('says "%s" as "%s"', (title, said) => expect(saidTitle(title)).toBe(said));

  it.each([
    ['1st Shift Forklift Operator', '', 'Forklift Operator'],
    ['079 - Cashier', '', 'Cashier'],
    ['Pizza Delivery Driver-6037', '', 'Pizza Delivery Driver'],
    ['Mobile Phlebotomist, Birmingham, AL', '', 'Mobile Phlebotomist'],
    ['Warehouse Associate, G1', '', 'Warehouse Associate'],
    ['Server: 7AM–3PM or 11AM–7PM Shifts Available', '', 'Server'],
    ['Lab Technician 2nd Shift', '', 'Lab Technician'],
    ['Truck Driver - CDL Class A - Penske Logistics', 'Penske', 'Truck Driver - CDL Class A'],
    ['Cook - Hilton Garden Inn, Morgantown', 'Hilton Garden Inn Morgantown', 'Cook'],
    ['CNA - Certified Nursing Aide (Weekends)', '', 'CNA - Certified Nursing Aide'],
    ['Chinese-to-English Editor', '', 'Chinese-to-English Editor'],
    ['2027-28 High School Biology Teacher', '', '2027-28 High School Biology Teacher'],
  ])('says "%s" at "%s" as "%s"', (title, company, said) => expect(saidTitle(title, company)).toBe(said));

  it.each([
    ['Acme, Inc.', 'Acme'],
    ['Pandya Medical Center- Gainesville, GA', 'Pandya Medical Center'],
    ['Moaddel Law Firm Careers Page', 'Moaddel Law Firm'],
    ['Joe & the Juice / United States', 'Joe & the Juice'],
    ['Allied Universal', 'Allied Universal'],
    ['The Kroger Co.', 'The Kroger Co.'],
  ])('calls "%s" "%s"', (company, said) => expect(saidCompany(company)).toBe(said));

  it('ends its first sentence once for "The Kroger Co."', () => {
    expect(writeCoverLetter(resume, { company: 'The Kroger Co.', title: 'Nurse' }).body).toContain('role at The Kroger Co. I am');
  });

  const letterOf = (text: string, job: { company: string; title: string; description?: string }) => writeCoverLetter(fromMaster(parseResume(textLines(text)).master), job).body.split('\n\n');

  it('leads with lines that show what the posting asks for, not one from an unrelated job', () => {
    const description = 'Requirements\n- Telemetry experience\n- Epic charting\n- BLS';
    const { body } = writeCoverLetter(resume, { company: 'Hope Health', title: 'ICU Nurse', description });
    expect(body).toContain('I also charted in Epic');
    expect(body).not.toContain('200 customers');
  });

  it('tells of the job most like this one, newest first, not of an old one', () => {
    const text = `Sam Lee\nMesa, AZ | sam@example.com\nEXPERIENCE\nMaintenance Technician | Carolina Beverage | Mesa, AZ | 2020 - Present\n- Repair conveyors and fillers on 4 lines\n- Cut unplanned downtime 18% with a weekly plan\nApprentice Electrician | Piedmont Electric Co. | Mesa, AZ | 2017 - 2020\n- Bent conduit and pulled wire on commercial sites`;
    const [, points] = letterOf(text, { company: 'Oak Homes', title: 'Maintenance Technician III', description: 'Requirements\n- HVAC certification\n- Boilers' });
    expect(points).toBe('My current role is Maintenance Technician at Carolina Beverage, where I cut unplanned downtime 18% with a weekly plan. Also from that job: Repair conveyors and fillers on 4 lines.');
  });

  it('a skills-first resume is told of by the points under its skills', () => {
    const text = `Rosa Jimenez\nEl Paso, TX | rosa@example.com\nRELEVANT SKILLS\nCustomer Service\n• Answered 60 calls a day for a utility company\nOffice Work\n• Kept paper files for 400 clients\nWORK HISTORY\nReceptionist, Hill Dental Clinic, El Paso, TX, 2009 – 2012\nEDUCATION\nGED, 2008`;
    expect(letterOf(text, { company: 'Oak Homes', title: 'Office Clerk' })[1]).toBe('I answered 60 calls a day for a utility company. I also kept paper files for 400 clients.');
  });

  it('a student with a counter job is told of by what they built', () => {
    const text = `Ana Diaz\nTempe, AZ | ana@example.com\nPROJECTS\nBus Tracker\n• Built a Flask app that shows live bus times for 3 routes\nEXPERIENCE\nBarista, Bean Cafe, Tempe, AZ, Aug 2024 - Present\n• Make drinks for 100+ customers a shift`;
    expect(letterOf(text, { company: 'Oak Homes', title: 'Software Intern' }).join(' ')).toContain('In my project Bus Tracker, I built a Flask app that shows live bus times for 3 routes.');
  });

  it('names listed skills the posting asks for, as written, and never one still being learned', () => {
    const text = `Kim Doe\nReno, NV | kim@example.com\nEXPERIENCE\nData Analyst, Oak Labs, Reno, NV, 2020 - Present\n- Built 12 dashboards in Tableau for the sales team\nSKILLS\nTableau, Excel (pivot tables), Python (learning), Snowflake`;
    const { 1: points } = letterOf(text, { company: 'Fir', title: 'Data Analyst', description: 'Requirements\n- Tableau\n- Excel\n- Python\n- Snowflake' });
    expect(points).toContain('My resume also lists Excel and Snowflake, which your posting asks for.');
  });

  it.each([
    ['Line cook with 9 years in busy restaurants. ServSafe certified.', 'I am a line cook with 9 years in busy restaurants.'],
    ['Registered Nurse with 7 years of experience in telemetry.', 'I am a Registered Nurse with 7 years of experience in telemetry.'],
    ['IT professional with 8 years of support experience', 'I am an IT professional with 8 years of support experience.'],
    ['CPA with 7 years in public accounting.', 'I am a CPA with 7 years in public accounting.'],
    ['Spanish teacher with 4 years in middle schools.', 'I am a Spanish teacher with 4 years in middle schools.'],
    ['Former high school teacher moving into customer success.', 'I am a former high school teacher moving into customer success.'],
    ['Results-driven Account Executive with 6 years of sales.', ''],
    ['Reliable professional with a proven track record of 5 years.', ''],
    ['To obtain a position as a cashier with 2 years of growth.', ''],
    ['Work as a cashier with 2 years at a busy store.', ''],
    ['Seeking a warehouse job.', ''],
    ['', ''],
  ])('introduces "%s" as "%s"', (summary, said) => expect(introduction(summary)).toBe(said));

  it.each([
    ['Load and unload 20 trailers a shift', 'I load and unload 20 trailers a shift'],
    ['Lead a team of 8 nurses', 'I lead a team of 8 nurses'],
    ['Read blueprints for a crew of 4', 'I read blueprints for a crew of 4'],
    ['Lead cook for the evening line', null],
    ['Clean driving record since 2015', null],
    ['Support for 40 users in two offices', null],
    ['Test cases for the mobile app', null],
    ['Order forms and invoices', null],
    ['Help desk support for 200 staff', null],
  ])('says "%s" as "%s"', (line, said) => expect(firstPerson(line)).toBe(said));

  it('a word that is a thing as often is a verb among verbs, but never "Lead cook"', () => {
    expect(firstPerson('Design pump housings in SolidWorks', true)).toBe('I design pump housings in SolidWorks');
    expect(firstPerson('Lead cook on weekends', true)).toBeNull();
  });

  it('"Responsible for" and lines with no verb are still said as sentences', () => {
    const text = (line: string) => `Al Ray\nReno, NV | al@example.com\nSUMMARY\nSecurity officer with 5 years on night patrol.\nEXPERIENCE\nSecurity Officer, Oak Guard Inc, Reno, NV, 2020 - Present\n- ${line}`;
    const said = (line: string) => letterOf(text(line), { company: 'Fir', title: 'Guard' })[1];
    expect(said('Responsible for patrolling a 12-story building')).toBe('At Oak Guard Inc, I am responsible for patrolling a 12-story building.');
    expect(said('Monitoring 40 cameras and the alarm panel')).toBe('My work at Oak Guard Inc includes monitoring 40 cameras and the alarm panel.');
    expect(said('Zero incidents in the last 3 years')).toBe('From my work at Oak Guard Inc: Zero incidents in the last 3 years.');
  });

  it('never says "I answer" of a job that has ended', () => {
    const text = `Al Ray\nReno, NV | al@example.com\nEXPERIENCE\nReceptionist, Oak Clinic Inc, Reno, NV, 2015 - 2020\n- Answer 60 calls a day for four doctors`;
    expect(letterOf(text, { company: 'Fir', title: 'Receptionist' }).join(' ')).toContain('My most recent role was Receptionist at Oak Clinic Inc.  From my work there: Answer 60 calls a day for four doctors.'.replace('  ', ' '));
  });

  it('uses only lines from the resume, plus the job title and company', () => {
    const allowed = resumeText(resume).toLowerCase();
    const said = letter.body.replace('I am applying for the ICU Nurse role at Hope Health.', '').replace('My resume is attached. Thank you for your time.', '');
    const claims = said.split(/(?<=\.)\s+/).map((x) => x.trim().replace(/^At [^,]+, /, '').replace(/^I (?:also |am an? )?/, '').replace(/\.$/, '')).filter(Boolean);
    expect(claims.length).toBeGreaterThan(1);
    for (const claim of claims) expect(allowed, `"${claim}" is not from the resume`).toContain(claim.toLowerCase());
  });

  it('short, and two lines from the job most like this one', () => {
    expect(letter.body.split('\n\n')).toEqual([
      'I am applying for the ICU Nurse role at Hope Health. I am a registered nurse with six years in intensive care and emergency departments.',
      'At Hope Hospital, I cared for 4 ICU patients a shift on telemetry. I also charted in Epic for every patient and trained 5 new nurses on BLS.',
      'My resume is attached. Thank you for your time.',
    ]);
    expect(letter.text.split(/\s+/).length).toBeLessThan(90);
  });

  it('a fuller line goes before one of three or four words', () => {
    const [nurse] = resume.experience;
    const bullets = ['Chart in Epic', 'Triage 40 patients a shift', 'Train 10 new nurses a year'].map((text, i) => ({ ...nurse!.bullets[0]!, id: `x${i}`, text }));
    const made = writeCoverLetter({ ...resume, experience: [{ ...nurse!, bullets }] }, { company: 'Hope Health', title: 'Nurse' });
    expect(made.body).toContain('I triage 40 patients a shift. I also train 10 new nurses a year.');
  });

  it('signs with the resume’s own name and contact details; the body has no greeting or sign-off', () => {
    expect(letter.text).toContain('Sincerely,\nMaria Lopez\nmaria@example.com · 214-555-0100');
    expect(letter.body).not.toMatch(/Dear|Sincerely/);
  });

  it('with no bullets, it leaves out the highlights instead of making some up', () => {
    const bare = writeCoverLetter({ ...resume, experience: resume.experience.map((e) => ({ ...e, bullets: [] })), projects: [] }, { company: 'A', title: 'B' });
    expect(bare.body).not.toMatch(/From my|At /);
  });

  it('its own wording passes the tone check', () => {
    expect(toneFindings(letter.text)).toEqual([]);
  });

  it('renders a one-page PDF with real text and a recruiter-friendly file name', async () => {
    const { pdf, pages } = await renderCoverLetterPdf(letter, 'Maria Lopez');
    expect(pages).toBe(1);
    expect((await PDFDocument.load(pdf)).getTitle()).toBe('Maria Lopez - Cover Letter');
    expect(coverLetterFileName('María López', 'Hope & Health')).toBe('Maria-Lopez-Cover-Letter-Hope-Health.pdf');
  });
});

it('a letter to an employer nobody names greets the hiring team and names no company', () => {
  const said = (company: string) => writeCoverLetter(resume, { company, title: 'ICU Nurse' }).text;
  expect(said('Employer not named')).toMatch(/^Dear Hiring Team,\n\nI am applying for the ICU Nurse role\. /);
  expect(said('Unknown Worlds')).toMatch(/^Dear Unknown Worlds Hiring Team,\n\nI am applying for the ICU Nurse role at Unknown Worlds\./);
});
