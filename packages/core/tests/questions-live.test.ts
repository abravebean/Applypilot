import { describe, expect, it } from 'vitest';
import { addInSetup, answerField, type Answer, type AnswerContext, type FormField } from '../src/apply/questions.ts';
import { configFromSetup, type PersonSetup } from '../src/onboard/setup.ts';

/** Questions as live application forms ask them (company names made up), for a made-up person. */
const setup = {
  id: 'pat',
  managedBy: null,
  contact: { firstName: 'Pat', lastName: 'Example', email: 'pat@example.com', phone: '303-555-0199' },
  location: { city: 'Denver', state: 'CO', street: '12 Sample St', zip: '80202' },
  experienceYears: 4,
  master: {
    contact: { name: 'Pat Example', location: 'Denver, CO', phone: '303-555-0199', email: 'pat@example.com' },
    summaries: [{ id: 's1', approved: true, text: 'Coordinator.' }],
    skills: [],
    experience: [{ id: 'e1', title: 'Coordinator', company: 'Acme Health, Inc.', location: 'Denver, CO', start: '2022-06', end: 'present', bullets: [] }],
    projects: [],
    certifications: [],
    education: [{ line: 'B.A. in Communication, State University, 2019' }],
  },
  targets: { titles: ['Coordinator'], nearbyCities: [], remoteUs: true, industries: [], qaPreset: false },
  answers: {
    authorizedToWorkInUs: true, requiresSponsorship: false, salaryUsd: 60000, howDidYouHear: 'Company website', noticeWeeks: 2, willingToRelocate: false, arrangements: ['onsite'], over18: true,
    backgroundCheckOk: true, drugScreenOk: true, driversLicense: true, willingToTravel: true, relativeAtCompany: false, consentDataProcessing: true,
    textsOk: true, workedForThemBefore: false, essentialDutiesOk: true, reliableTransportation: true,
  },
  authorization: null,
} as unknown as PersonSetup;

const contextOf = (answers: Record<string, unknown> = {}, more: Partial<AnswerContext> = {}): AnswerContext => ({
  config: configFromSetup({ ...setup, answers: { ...setup.answers, ...answers } } as PersonSetup),
  resumePath: '/tmp/r.pdf',
  source: 'greenhouse',
  page: 'Coordinator at Northwind Clinics jobs.example.com',
  now: new Date(2026, 11, 24),
  ...more,
});
const YN = ['Yes', 'No'];
const ask = (label: string, options: string[] | null = YN, ctx = contextOf(), over: Partial<FormField> = {}): Answer =>
  answerField({ label, type: options ? 'select' : 'text', required: true, ...(options ? { options } : {}), ...over }, ctx);
const value = (a: Answer) => ('value' in a ? a.value : a.kind);

describe('answers that were wrong on live forms', () => {
  it.each([
    'Are you currently authorized to work in the United States without the need for visa sponsorship now or in the future?',
    'Are you authorized to work in the United States without requiring sponsorship now or in the future?',
    'Are you currently authorized to work in the country the role is located without needing company assistance (i.e. sponsorship)?',
    'If hired, can you provide documentation verifying your identity and legal authorization to work in the U.S. without the need for employer sponsorship?',
    'Are you currently authorized to work in the United States and able to accept employment without requiring current or future employer sponsorship?',
  ])('%s: Yes for someone who needs none, No for someone who does', (q) => {
    expect(value(ask(q))).toBe('Yes');
    expect(value(ask(q, YN, contextOf({ requiresSponsorship: true })))).toBe('No');
  });

  it('still reads the usual sponsorship question the usual way round', () => {
    expect(value(ask('We cannot sponsor visas. Candidates must be authorized to work in the U.S. without current or future sponsorship. Will you now or in the future require sponsorship?'))).toBe('No');
    expect(value(ask('Do you now or in the future require sponsorship? (Select No if you can work without sponsorship.)'))).toBe('No');
  });

  it('leaves working "without limits" to someone who needs sponsorship', () => {
    const visa = contextOf({ requiresSponsorship: true });
    expect(ask('Do you have the unrestricted right to work in the United States?', YN, visa).kind).toBe('unknown');
    expect(ask('Are you legally authorized to work in the United States for any employer?', YN, visa).kind).toBe('unknown');
    expect(value(ask('Are you legally authorized to work in the United States?', YN, visa))).toBe('Yes');
  });

  it.each([
    'If yes, please provide the first and last name of the current employee',
    "(Required if you answered 'yes' above) What was your work email?",
    'If you answered yes, what was your job title?',
    'Do you require work authorization?',
    'Are you currently in student (F-1) or Trainee (J1) status and/or have work authorization under CPT or OPT?',
    'Do you have any concerns with passing this drug test?',
    'End date with current/most recent employer',
    'Second most recent employer',
    "Do you have professional experience in workers’ compensation?",
    'Do you use an alternative first name (other than your official first name)?',
    'Please list any other names used (maiden, alias, nickname) or type NONE.',
    'Company Phone Number',
    'Have you ever worked with a value-based care model?',
    'Are you currently or have you ever been registered with the state board?',
    'Are you now working with, or have you ever worked with, a Northwind product?',
    'Which partners have you worked with?',
    'Have you ever worked for any of the places found at this link? https://example.com/HealthcareLocations',
  ])('%s: left for the person', (q) => {
    expect(ask(q, null, contextOf({ workedForThemBefore: undefined })).kind).toBe('unknown');
  });

  it('does not answer No to "work here, or relocate" for someone who may already live there', () => {
    expect(ask('Are you able to work in the specified job location, or are you willing to relocate for this position?').kind).toBe('unknown');
    expect(value(ask('Are you willing to relocate?'))).toBe('No');
  });

  it('needs both parts of a question that asks two things', () => {
    const q = 'Are you over the age of 18 and legally authorized to work in the United States?';
    expect(value(ask(q))).toBe('Yes');
    expect(value(ask(q, YN, contextOf({ authorizedToWorkInUs: false })))).toBe('No');
    expect(value(ask("Do you have a valid driver's license and reliable transportation?", YN, contextOf({ reliableTransportation: false })))).toBe('No');
    expect(ask("Do you have a valid driver's license and reliable transportation?", YN, contextOf({ reliableTransportation: undefined })).kind).toBe('unknown');
  });
});

describe('worked here before', () => {
  it.each([
    'Are you a current or former Northwind employee?',
    'Are you currently employed by Northwind or any of its affiliates?',
    'Have you previously been employed by Northwind Family of Companies?',
    'Are you now, or have you ever been, employed by Northwind, Inc.?',
    'Have you worked with us before?',
    'Do you currently work for Northwind?',
    'Were you previously employed with Northwind?',
  ])('%s: No, when they said so in setup', (q) => {
    expect(value(ask(q))).toBe('No');
    expect(ask(q, YN, contextOf({ workedForThemBefore: undefined })).kind).toBe('unknown');
    expect(ask(q, YN, contextOf({ workedForThemBefore: true })).kind).toBe('unknown');
  });

  it('asks them when a company on their resume is named in the question or on the page', () => {
    expect(ask('Have you ever worked for Acme Health?').kind).toBe('unknown');
    expect(ask('Have you worked with us before?', YN, contextOf({}, { page: 'Nurse jobs.example.com /acmehealth/jobs/1' })).kind).toBe('unknown');
    const { page: _none, ...blind } = contextOf();
    expect(ask('Have you worked with us before?', YN, blind).kind).toBe('unknown');
  });

  it('picks the option that says never', () => {
    expect(value(ask('Are you a current or former Northwind employee?', ['Current Employee', 'Former Employee', 'New to the Company']))).toBe('New to the Company');
    expect(value(ask('Have you ever been employed by Northwind?', ['I have been employed by Northwind', 'I have NEVER been employed by Northwind']))).toBe('I have NEVER been employed by Northwind');
  });

  it.each(['Have you ever worked for a competitor?', 'Do you know a current employee?', 'Are you related to any person currently employed at Northwind?', 'Are you currently employed?', 'May we contact your current employer?', 'Are you a current employee of a federal agency?'])('%s: another question', (q) => {
    expect(ask(q).kind).toBe('unknown');
  });
});

describe('address, ZIP and pay', () => {
  it('gives the street alone beside a city box, and the whole address when it is the only one', () => {
    expect(value(ask('Address', null, contextOf({}, { cityBox: true })))).toBe('12 Sample St');
    expect(value(ask('Address', null, contextOf({}, { cityBox: false })))).toBe('12 Sample St, Denver, CO 80202');
    expect(value(ask('What is your current address (Street, City, State, Zip Code)?', null, contextOf({}, { cityBox: true })))).toBe('12 Sample St, Denver, CO 80202');
    expect(value(ask('Address Line 1', null, contextOf({}, { cityBox: true })))).toBe('12 Sample St');
    expect(ask('Address Line 2', null, contextOf(), { required: false }).kind).toBe('skip');
  });
  it('gives the ZIP code, and says what to add in setup when there is none', () => {
    for (const q of ['Zip Code', 'Postal Code:', 'ZIP', 'Zip/Postal Code (optional)']) expect(value(ask(q, null))).toBe('80202');
    const bare = { ...contextOf(), config: configFromSetup({ ...setup, location: { city: 'Denver', state: 'CO' } } as PersonSetup) };
    expect(addInSetup(ask('Zip Code', null, bare))).toBe('your ZIP code');
    expect(addInSetup(ask('Address', null, bare))).toBe('your street address');
    expect(addInSetup(ask('What is your favorite color?', null))).toBeNull();
  });
  it('does not take an email address or a state for a street', () => {
    expect(value(ask('Email Address', null))).toBe('pat@example.com');
    expect(ask('Home Address (State/Province)', null).kind).toBe('unknown');
  });
  it('gives pay by the hour only where it cannot be read as a year', () => {
    const hourly = contextOf({ salaryUsd: null, hourlyUsd: 24.5 });
    expect(value(ask('Desired pay', null, hourly))).toBe('$24.5 per hour');
    expect(value(ask('What is your desired hourly rate?', null, hourly))).toBe('$24.5 per hour');
    expect(ask('Desired annual salary', null, hourly).kind).toBe('unknown');
    expect(ask('Desired salary', null, hourly, { type: 'number' }).kind).toBe('unknown');
    expect(ask('What was your ending hourly pay rate?', null, hourly).kind).toBe('unknown');
    expect(value(ask('Desired Salary Type', ['Hourly', 'Yearly'], hourly))).toBe('Hourly');
    expect(value(ask('Desired Salary Type', ['Hourly', 'Yearly']))).toBe('Yearly');
    expect(value(ask('', ['Hourly', 'Weekly', 'Monthly', 'Yearly']))).toBe('Yearly');
    expect(ask('', YN).kind).toBe('unknown');
  });
});

describe('when they can start', () => {
  it('counts their notice from today for a calendar date, and skips weekends', () => {
    expect(value(ask('Date Available', null, contextOf(), { type: 'date' }))).toBe('2027-01-07');
    expect(value(ask('Date Available to Start? (enter in MM/DD/YY format)', null))).toBe('01/07/27');
    expect(value(ask('Earliest start date', null, contextOf({ noticeWeeks: 0 }, { now: new Date(2026, 11, 26) }), { type: 'date' }))).toBe('2026-12-28');
  });
  it('reads a question about age as one', () => {
    expect(value(ask('Will you be age eighteen (18) or older by your preferred start date?'))).toBe('Yes');
  });
  it('leaves a bare "Start date" box: it may be about an old job', () => {
    expect(ask('Start Date', null, contextOf(), { type: 'date' }).kind).toBe('unknown');
  });
  it('picks the notice option that holds theirs', () => {
    const q = 'Timeframe to start new position';
    const list = ['Immediately', 'Two-weeks notice from offer', '3-4 weeks notice from offer', 'More than 4 weeks from offer'];
    expect(value(ask(q, list))).toBe('Two-weeks notice from offer');
    expect(value(ask(q, list, contextOf({ noticeWeeks: 0 })))).toBe('Immediately');
    expect(value(ask(q, list, contextOf({ noticeWeeks: 4 })))).toBe('3-4 weeks notice from offer');
    expect(value(ask(q, list, contextOf({ noticeWeeks: 6 })))).toBe('More than 4 weeks from offer');
    expect(ask('What is your notice period?', ['Immediately Available', '1 Month', '2 Months']).kind).toBe('unknown');
  });
});

describe('texts, duties, referrals and other common questions', () => {
  it('answers texts about the application as they said, and No until they do', () => {
    const q = 'If you provided a phone number, do you consent to receiving follow-up communication via text message (or SMS message) regarding your application status?';
    expect(value(ask(q))).toBe('Yes');
    expect(value(ask(q, YN, contextOf({ textsOk: undefined })))).toBe('No');
    expect(value(ask('I agree to receive marketing text messages', YN))).toBe('No');
    expect(ask('Do you have experience running SMS campaigns?').kind).toBe('unknown');
  });
  it('answers essential duties "with or without accommodation", never "without"', () => {
    expect(value(ask('Are you able to perform the essential functions of this position with or without reasonable accommodation?'))).toBe('Yes');
    expect(ask('Can you perform the essential functions of this job without reasonable accommodation?').kind).toBe('unknown');
    expect(ask('This role requires you to lift up to 30 pounds. Are you able to perform these job duties?').kind).toBe('unknown');
  });
  it('was not referred when they found the job on a website', () => {
    expect(value(ask('Were you referred by a current employee?'))).toBe('No');
    expect(ask('Were you referred by a current employee?', YN, contextOf({ howDidYouHear: 'Employee referral' })).kind).toBe('unknown');
    expect(ask('Who were you referred by?', null).kind).toBe('unknown');
  });
  it('says Yes to a degree the resume shows, and never No', () => {
    expect(value(ask("Do you have a Bachelor's Degree?"))).toBe('Yes');
    expect(ask("Do you have a Master's Degree?").kind).toBe('unknown');
  });
  it('picks the one option that says they may work for anyone', () => {
    const list = ['I am authorized to work in this country for any employer', 'I am authorized to work in this country for my present employer only', 'I require sponsorship to work in this country', 'My status to work in this country is unknown'];
    expect(value(ask('Are you legally authorized to work in the United States?', list))).toBe(list[0]);
    expect(value(ask('Are you authorized to work in the United States?', ['Yes', 'Yes, with company sponsorship', 'No']))).toBe('Yes');
    expect(ask('Are you legally authorized to work in the United States?', list, contextOf({ requiresSponsorship: true })).kind).toBe('unknown');
  });
  it('goes by their first name when a form insists on a preferred one', () => {
    expect(value(ask('Preferred Name', null))).toBe('Pat');
    expect(ask('Preferred Name', null, contextOf(), { required: false }).kind).toBe('skip');
  });
});

describe('a quick setup that left questions out', () => {
  const quick = contextOf({ over18: undefined, backgroundCheckOk: undefined, willingToRelocate: undefined, noticeWeeks: undefined, arrangements: [] });
  it.each([
    ['Are you at least 18 years old?', 'whether you are 18 or older'],
    ['Are you willing to undergo a background check?', 'whether a background check is OK'],
    ['Are you willing to relocate?', 'whether you would relocate'],
    ['When can you start?', 'how much notice you give'],
  ])('%s: left for the person, and it says what to add', (q, add) => {
    const a = ask(q, /start/.test(q) ? null : YN, quick);
    expect(a.kind).toBe('unknown');
    expect(addInSetup(a)).toBe(add);
  });
});
