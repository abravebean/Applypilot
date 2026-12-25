import { describe, expect, it } from 'vitest';
import { isLive, MAX_AGE_DAYS } from '../src/store.ts';
import { looksLikeScam, looksLikeSurveyAd, looksUnpaid } from '../src/trust.ts';

describe('scam postings', () => {
  it.each([
    'Message our HR on WhatsApp to schedule your interview.',
    'You will buy gift cards for clients and get reimbursed.',
    'Salary is paid in bitcoin every week.',
    'Receive and reship packages from home.',
    'A one-time registration fee of $49 is required.',
    'Hiring a payment processing agent, part time.',
    'Become a mystery shopper today!',
    'Send your bank login to apply before the interview.',
    'Email your resume to hiring.team.hr@gmail.com today.',
    'Deposit the check we mail you and buy your equipment.',
    'You must pay for the training before you start.',
    'No interview required, start today.',
  ])('flags: %s', (line) => {
    expect(looksLikeScam('Remote assistant', `About the role.\n${line}`)).toBe(true);
  });

  it.each([
    'We will never ask for an application fee or contact you on WhatsApp or Telegram.',
    'Beware of fraudulent recruiters who ask you to buy gift cards or send money.',
    'ApplyCo does not charge a registration fee. Report scams to security@applyco.com.',
    'Our engineers process payments at scale and own the money transfer platform.',
    '<p>Note: we never request your <b>social security number</b> before an offer.</p>',
    // Read on the real list (Dec 24 2026): each of these hid a real job.
    'Aqua-Tots Water Safety Instructor Certification - we provide and pay for training!',
    'Savio will pay for training for therapists to provide Multisystemic Therapy.',
    'We pay your registration fee and don’t require PTO for you to attend!',
    'No placement fee will be paid in the event a candidate is hired as a result of the referral.',
    'Assist students with admissions applications and application fee waiver processes.',
    'Process cash, gift card, and debit payments for in-store and online customer purchases.',
    'Process refunds, exchanges, money orders and transfers, bill pay, gift cards, purchase orders, equipment rentals',
    'And a Starbucks Gift Card every year to buy a treat for your Birthday!',
    'Prepare checks with any special mailing instructions and send check out according to specific instructions.',
    'Average Mystery Shopper Bonus - $.50/Hour',
    'No interview booking needed: just walk into our site on any Wednesday with a copy of your resume.',
    'Comfortable working independently in Microsoft Office, WhatsApp, text message platforms, travel and expense software',
    'Experience with fault-injection methods, including sensor signal manipulation and network-message corruption.',
    'We will never:\n- Send you a check in advance of your employment\n- Ask you to buy gift cards or equipment',
    'Review and apply enrollment and application fee payments.',
    'What we offer:\n- No placement or processing fee',
    'The MED Employee License application fee is $100.00 and is the responsibility of the applicant',
  ])('keeps an honest posting: %s', (line) => {
    expect(looksLikeScam('Software Engineer', `Build great things.\n${line}`)).toBe(false);
  });

  it('a package handler in a warehouse is a real job', () => {
    expect(looksLikeScam('PACKAGE HANDLER 6:00 PM- 10:00 PM Shift', 'Load and unload trucks.')).toBe(false);
    expect(looksLikeScam('Package forwarding agent', 'Work from home.')).toBe(true);
  });
});

describe('unpaid roles', () => {
  it.each([
    ['QA Engineer', 'This is an unpaid volunteer position until funding or revenue is secured.'],
    ['Marketing Intern', 'Interns work on a volunteer basis for college credit.'],
    ['Sales Associate', 'This role is commission-only.'],
    ['Volunteer Software Tester', 'Help us test our app.'],
  ])('leaves out %s: %s', (title, line) => {
    expect(looksUnpaid(title, `About us.\n${line}`)).toBe(true);
  });

  it.each(['Paid board: No (all roles are voluntary)', 'This is a volunteer leadership position that supports our volunteer programs.', 'The Financial Advisor is a volunteer position that helps with volunteer events.', 'The role is voluntary.', 'Remote candidates may be considered for this volunteer position.'])('a volunteer seat is no job: %s', (line) => {
    expect(looksUnpaid('Board Member', line)).toBe(true);
  });

  it.each([
    'This is not a paid position. The role is compensated by living onsite with discounted rent.',
    'This internship is for school credit only.',
    'The internship this term will offer academic credit only.',
    'This mentorship program is not compensated.',
    'Paid Board: Non-paid',
  ])('leaves out work paid in school credit or not at all: %s', (line) => {
    expect(looksUnpaid('QA Intern', `Learn with us.\n${line}`)).toBe(true);
  });

  it.each([
    'Completion of the form is entirely voluntary.',
    'Participation in recorded interviews is voluntary.',
    'This is a volunteer coordinator position.',
    'This role is a volunteer-facing position.',
    'We offer 16 hours of paid volunteer time each year.',
    'Benefits include unpaid leave for caregivers.',
    'Experience may include paid and unpaid work, including volunteer service.',
    'This is not an unpaid internship: interns earn $25 an hour.',
    'This is a paid internship that will meet most university requirements for college credit.',
    'Travel from home to the first site is not compensated.',
    'This position is not paid on a holiday unless it is worked.',
  ])('keeps a paid job that says: %s', (line) => {
    expect(looksUnpaid('Data Analyst', `Analyze data.\n${line}`)).toBe(false);
  });

  it('clears an unpaid job saved before this rule', () => {
    const saved = { title: 'QA Engineer', description: 'Unpaid until funding is secured.', lastSeen: '2026-12-14', firstSeen: '2026-12-10', firstSeenIsNew: false, postedAt: '2026-12-10' };
    expect(isLive(saved as never, '2026-12-15')).toBe(false);
  });
});

describe('old listings', () => {
  const base = { title: 'Nurse', description: 'Care for patients.', lastSeen: '2026-12-14', firstSeen: '2026-12-01', firstSeenIsNew: false } as const;
  const job = (o: object) => ({ ...base, ...o }) as never;

  it(`hides postings older than ${MAX_AGE_DAYS} days, even while the company still lists them`, () => {
    expect(isLive(job({ postedAt: '2026-11-01' }), '2026-12-15')).toBe(true);
    expect(isLive(job({ postedAt: '2026-09-01' }), '2026-12-15')).toBe(false);
  });

  it('with no posted date, hides jobs seen listed for longer than that', () => {
    expect(isLive(job({ postedAt: null, firstSeen: '2026-11-20' }), '2026-12-15')).toBe(true);
    expect(isLive(job({ postedAt: null, firstSeen: '2026-08-01' }), '2026-12-15')).toBe(false);
  });

  it('drops a saved job that newer scam rules catch', () => {
    expect(isLive(job({ postedAt: '2026-12-10', description: 'Salary is paid in crypto.' }), '2026-12-15')).toBe(false);
  });
});

describe('"get paid to take surveys" ads', () => {
  it.each([
    ['Work From Home Survey Taker - Part Time', ''],
    ['Remote Data Entry Clerk', 'We are looking for people nationwide.\nEarn at Home by Taking Polls - Data Entry Clerk'],
    ['Customer Service Rep', '<p>Make extra income by completing online surveys.</p>'],
    ['Game Developers: Paid Interview on Porting Workflows', 'Tell us how your studio works.'],
    ['Platform Engineers: 30-Minute Interview on Platform Selection', 'Tell us how you choose.'],
    ['School Librarians: Survey on Digital Content', 'What we are researching.'],
    ['For Hiring Managers: Evaluating AI Agents', 'WHAT WE’RE RESEARCHING We’re running a paid study on how teams buy software.'],
    ['Client Support Representative - Remote Data Entry Clerk', 'We are seeking people across the country to join paid surveys - Apply ASAP!'],
    ['Work From Home - Remote Data Entry Clerk', 'Work at home and take surveys to earn Money. There are many payment options.'],
    ['Data Entry Clerk', 'Join this Work from Home Market Research Panel Today. You have two options when it comes to paid research : you can take part online.'],
    ['Customer Service Rep', 'We need on-line support in our work at home Panelist Program.'],
    ['Data Entry Clerk', 'You are the person we want. APPLY AT : https://5o6x7a.ttrk.example/5de57100'],
    ['Data Entry Clerk', 'Visit this link to APPLY : http://track.example.com/5ea98'],
    ['Finance and Operations Leaders: Interview on Reconciliation Tools', ''],
    ['Desktop Professionals: AI Assistant Usage Study [ Mac Only ]', ''],
  ])('left out: %s', (title, text) => expect(looksLikeSurveyAd(title, text)).toBe(true));
  it.each([
    ['Survey Technician', 'Take land surveys with a total station. Earn $30 an hour.'],
    ['Paid Focus Group Moderator', 'Lead sessions for our clients. We run paid studies every week.'],
    ['Finance Experts: Develop Investment Scenarios for AI Training', 'A leading AI company is paying experienced bankers by the hour.'],
    ['Field Interviewer', 'Conduct surveys door to door. You will be paid hourly.'],
    ['Panel Manager', 'Run our market research panel and keep panelists happy. Apply at https://jobs.example.com/tracks/12.'],
    ['Associate Director, Clinical Study Management', 'You will interview candidates on each study.'],
    ['UX Researcher', 'Design surveys and polls, and recruit people for paid surveys.'],
    ['Instrument Person', 'You will be taking surveys of road beds and earn your license.'],
  ])('kept: %s', (title, text) => expect(looksLikeSurveyAd(title, text)).toBe(false));
});

it('a job type of "Volunteer" is unpaid; a full-time one that thanks volunteers is not', () => {
  expect(looksUnpaid('Firefighter', 'Job type: Volunteer\nJoin us.')).toBe(true);
  expect(looksUnpaid('Coordinator', 'Job type: Full-Time\nYou will thank our volunteers.')).toBe(false);
});

describe('boards that are one recruiting ad for agents', () => {
  it('are left out like companies that asked to be removed', async () => {
    const { readExclusions } = await import('../src/store.ts');
    const { companies } = await readExclusions(new URL('../seeds/excluded.json', import.meta.url).pathname);
    expect(companies).toEqual(expect.arrayContaining(['Meron Financial Agency', 'Destinationknot']));
  });
});

describe('paid to be studied, not hired', () => {
  it.each([
    ['Aesthetic Physician - AI Research Participants - United States', true],
    ['Australian English Voice Recording Participant', true],
    ['Focus Group Participants Needed', true],
    ['Research Participant Coordinator', false],
    ['Study Participant Recruiter', false],
    ['Research Study Coordinator', false],
    ['Volunteer Services Manager', false],
  ])('%s → %s', (title, want) => expect(looksLikeSurveyAd(title, '')).toBe(want));
});
