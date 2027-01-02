import { describe, expect, it } from 'vitest';
import { answerField, type AnswerContext, type FormField } from '../src/apply/questions.ts';
import { cityList, configFromSetup, type PersonSetup } from '../src/onboard/setup.ts';

/**
 * Questions that share words with ones the person answered but ask something else. A made-up person who answers
 * Yes to most things: before the guard, "Have you ever been convicted…?" came out Yes.
 */
const setup = {
  id: 'pat',
  managedBy: 'Sam Example',
  contact: { firstName: 'Pat', lastName: 'Example', email: 'pat@example.com', phone: '555-010-0199', linkedin: 'https://www.linkedin.com/in/pat-example-000' },
  location: { city: 'Houston', state: 'TX' },
  experienceYears: 3.5,
  master: {
    contact: { name: 'Pat Example', location: 'Houston, TX', phone: '555-010-0199', email: 'pat@example.com' },
    summaries: [{ id: 's1', approved: true, text: 'QA analyst.' }],
    skills: [{ category: 'Testing', items: ['SQL'] }],
    experience: [{ id: 'e1', title: 'QA Analyst', company: 'Acme Health', location: 'Houston, TX', start: '2022-06', end: 'present', bullets: [{ id: 'b1', text: 'Tested claims APIs.' }] }],
    projects: [],
    certifications: [],
    education: [],
  },
  targets: { titles: ['QA Analyst'], nearbyCities: [], remoteUs: true, industries: [] },
  answers: { authorizedToWorkInUs: true, requiresSponsorship: false, salaryUsd: 70000, noticeWeeks: 2, willingToRelocate: true, arrangements: ['remote', 'hybrid'], over18: true, backgroundCheckOk: true, consentDataProcessing: true },
  authorization: null,
} as unknown as PersonSetup;

const contextOf = (over: Record<string, unknown> = {}): AnswerContext => {
  const config = configFromSetup({ ...setup, answers: { ...setup.answers, ...over } } as PersonSetup);
  const a = config.answers as unknown as Record<string, unknown>;
  a['legal'] = { over_18: true, background_check_ok: true, drug_screen_ok: true, bound_by_non_compete_or_non_solicit: false, previously_employed_by_company: false, previously_applied_to_company: false, relative_employed_by_company: false, drivers_license: true, active_security_clearance: false };
  a['travel'] = { willing: true };
  return { config, resumePath: '/tmp/r.pdf', source: 'greenhouse' };
};
const ctx = contextOf();
const yn = (label: string, required = true): FormField => ({ label, type: 'radio', required, options: ['Yes', 'No'] });
const box = (label: string): FormField => ({ label, type: 'text', required: true });

describe('a question that only sounds like one they answered is left for them', () => {
  it.each([
    'Have you ever been convicted of a crime that would appear on a background check?',
    'Is there anything that would come up in a background check?',
    'Have you ever failed a drug test?',
    'Have you ever refused a drug screen?',
    "Has your driver's license ever been suspended?",
    "Do you have a commercial driver's license?",
    'Are you authorized to work in Canada?',
    'Do you have the right to work in the United Kingdom?',
    'Are you eligible to work in the EU?',
    'Are you not authorized to work in the US?',
    'Do you understand that visa sponsorship is not available for this role?',
    'Have you ever required sponsorship in the past?',
    'Will you require relocation assistance?',
    'Are you willing to relocate at your own expense?',
    'Are you unable to work on-site?',
    'Do you require a hybrid schedule?',
    'Are you able to work on-site 5 days a week?', // they accept hybrid
    'Do you have at least 18 years of experience?',
    'Are you free of any non-compete agreements?',
    'Are you willing to sign a non-compete agreement?',
    'Are you willing to travel up to 75% of the time?',
    'Do you plan to work remotely from outside the US?',
    'Have you ever worked for a government agency?',
    'Have you ever been employed by a competitor of ours?',
    'Have you ever applied machine learning in production?',
    'Do you have a family member who works in healthcare?',
    'Does your current role require a clearance?',
    'May we contact your current employer?',
    'Do you have mobile testing experience?',
    'Do you have experience with email marketing?',
  ])('%s', (label) => {
    expect(answerField(yn(label), ctx).kind).toBe('unknown');
    // Optional: left blank, not flagged.
    expect(answerField(yn(label, false), ctx).kind).toMatch(/^(skip|unknown)$/);
  });

  it.each([
    'Name of your current manager',
    'Emergency contact phone',
    'Supervisor phone number',
    'Reference email',
    'Spouse first name',
    'Maiden / former last name',
    'Describe your cell culture experience',
    'Tell us about an email campaign you ran',
    'Reason for leaving most recent company',
    'What do you like about your current role?',
    'What was your start date at your current job?',
    'Your availability to interview',
    'What compensation tools have you used?',
  ])('%s', (label) => {
    expect(answerField(box(label), ctx).kind).toBe('unknown');
  });

  it('"live there or would relocate?" is not answered No for someone who won’t relocate but may live there', () => {
    const stays = contextOf({ willingToRelocate: false });
    expect(answerField(yn('Do you currently live in Houston, or are you willing to relocate?'), stays).kind).toBe('unknown');
    expect(answerField(yn('Are you willing to relocate for this position?'), stays)).toMatchObject({ value: 'No' });
  });
});

describe('the usual wording is still answered', () => {
  it.each([
    ['Are you legally authorized to work in the United States?', 'Yes'],
    ['Are you authorized to work in the country in which this job is located?', 'Yes'],
    ['Will you now or in the future require sponsorship for employment visa status (e.g. H-1B)?', 'No'],
    ['Will you need to be sponsored by an employer to work in the US?', 'No'],
    ['Are you willing to relocate?', 'Yes'],
    ['This role requires relocation to Austin. Are you willing to relocate?', 'Yes'],
    ['Are you able to work in our office 3 days a week (hybrid)?', 'Yes'],
    ['Are you at least 18 years of age or older?', 'Yes'],
    ['Are you willing to undergo a background check, in accordance with local law?', 'Yes'],
    ['Do you consent to a background check, including criminal history?', 'Yes'],
    ['Are you willing to take a pre-employment drug test?', 'Yes'],
    ["Do you have a valid driver's license?", 'Yes'],
    ['Are you currently subject to a non-compete agreement that would limit your ability to work here?', 'No'],
    ['Do you currently hold an active security clearance?', 'No'],
    ['Are you willing to travel up to 25% of the time?', 'Yes'],
    ['Have you ever been employed by Globex or any of its subsidiaries?', 'No'],
    ['Have you previously worked at Globex as a contractor?', 'No'],
    ['Have you previously applied to Globex?', 'No'],
    ['Have you ever applied for a position with us before?', 'No'],
    ['Do you have any relatives who work at Globex?', 'No'],
  ])('%s', (label, value) => {
    expect(answerField(yn(label), ctx)).toMatchObject({ kind: 'option', value });
  });

  it.each([
    ['First name', 'Pat'],
    ['Last name', 'Example'],
    ['Full name', 'Pat Example'],
    ['First and last name', 'Pat Example'],
    ['Email address', 'pat@example.com'],
    ['Mobile phone number', '555-010-0199'],
    ['LinkedIn profile', 'https://www.linkedin.com/in/pat-example-000'],
    ['Current company', 'Acme Health'],
    ['Current or most recent job title', 'QA Analyst'],
    ['Desired salary', '70000'],
  ])('%s', (label, value) => {
    expect(answerField(box(label), ctx)).toMatchObject({ kind: 'text', value });
  });
});

describe('answers that depend on the options or on how the question is turned', () => {
  const pick = (label: string, options: string[], over = {}) => answerField({ label, type: 'select', required: true, options }, contextOf(over));

  it('two options that both say Yes (or No) mean different things, so the person picks', () => {
    expect(pick('Are you authorized to work in the United States?', ['Yes, I am a US citizen', 'Yes, on a visa', 'No']).kind).toBe('unknown');
    expect(pick('Will you require sponsorship?', ['Yes', 'No', 'No, but I will in the future']).kind).toBe('unknown');
  });

  it('one option that starts with Yes or No is still the answer', () => {
    expect(pick('Are you authorized to work in the United States?', ['Yes, I am authorized', 'No, I am not'])).toMatchObject({ value: 'Yes, I am authorized' });
    expect(pick('Will you require sponsorship?', ['Yes', 'No', 'Not sure'])).toMatchObject({ value: 'No' });
  });

  it.each([
    'I have never been employed by Globex',
    'I do not require visa sponsorship now or in the future',
    'I am not willing to relocate',
    "I don't have a valid driver's license",
    'Are you not willing to undergo a background check?',
    'Are you legally authorized to work in the US and will you require sponsorship?',
  ])('a negative or double question is left: %s', (label) => {
    expect(answerField(yn(label), ctx).kind).toBe('unknown');
    // The same words beside a single box: ticking or clearing it would say the opposite.
    expect(answerField({ label, type: 'checkbox', required: true }, ctx).kind).toBe('unknown');
  });

  it('"not" about someone else, or in the small print, doesn’t matter', () => {
    expect(answerField(yn('Will you require sponsorship? We do not sponsor visas for this role.'), ctx)).toMatchObject({ value: 'No' });
    expect(answerField(yn('Are you willing to undergo a background check? A record will not automatically disqualify you.'), ctx)).toMatchObject({ value: 'Yes' });
  });

  it('a salary in another currency is the person’s', () => {
    expect(answerField(box('Expected annual salary (GBP)'), ctx).kind).toBe('unknown');
    expect(answerField(box('Salary expectation in €'), ctx).kind).toBe('unknown');
    expect(answerField(box('Expected annual salary (USD)'), ctx)).toMatchObject({ value: '70000' });
  });
});

describe('jobs outside the US', () => {
  const answered = (label: string, places?: string[], over = {}) => answerField(yn(label), places ? { ...contextOf(over), places } : contextOf(over)).kind === 'option';
  const HERE = 'Are you legally authorized to work in the country where the job is located?';

  it('answers "this country" only for a job in the US', () => {
    expect(answered(HERE)).toBe(true); // the page doesn't say where
    expect(answered(HERE, ['Remote'])).toBe(true);
    expect(answered(HERE, ['Austin, TX'])).toBe(true);
    expect(answered(HERE, ['Remote, US or Canada'])).toBe(true);
    expect(answered(HERE, ['Toronto, Ontario, Canada'])).toBe(false);
    expect(answered(HERE, ['London, UK'])).toBe(false);
    expect(answered(HERE, ['San Francisco, CA; Toronto, Canada'])).toBe(false);
    expect(answered(HERE, ['San Francisco, CA', 'Berlin, Germany'])).toBe(false);
    expect(answered('Do you require visa sponsorship?', ['Lahore, Pakistan'])).toBe(false);
    expect(answered('Are you authorized to work in the US?', ['London, UK'])).toBe(true);
    expect(answered('Are you at least 18 years old?', ['London, UK'])).toBe(true);
  });

  it('a dollar salary is not an answer in another currency', () => {
    const pay = (label: string, places: string[]) => answerField(box(label), { ...ctx, places }).kind;
    expect(pay('What are your salary expectations?', ['Austin, TX'])).toBe('text');
    expect(pay('What are your salary expectations?', ['Bangalore, India'])).toBe('unknown');
    expect(pay('What are your salary expectations (USD)?', ['Bangalore, India'])).toBe('text');
  });

  it('a question naming another country is never answered from the US answer', () => {
    expect(answered('Are you legally authorized to work in Czechia?')).toBe(false);
    expect(answered('Are you willing to relocate to China?')).toBe(false);
    expect(answered('This role is based in China. If you are outside of China now, are you open to relocate?')).toBe(false);
    expect(answered('Are you willing to relocate to Austin, TX?')).toBe(true);
    expect(answered('Are you willing to relocate?', ['London, UK'])).toBe(false);
    // Not willing to move at all covers moving abroad too.
    expect(answered('Are you willing to relocate?', ['London, UK'], { willingToRelocate: false })).toBe(true);
  });
});

describe('on-site work away from home', () => {
  // Lives in Houston, accepts hybrid.
  const said = (label: string, places?: string[], over: object = { willingToRelocate: false }) => {
    const a = answerField(yn(label), { ...contextOf(over as Record<string, unknown>), ...(places ? { places } : {}) });
    return 'value' in a ? a.value : a.kind;
  };
  const DAYS = 'Are you able to work on-site 3 days a week?';

  it('is answered only when the office is near them', () => {
    expect(said(DAYS, ['Houston, TX'])).toBe('Yes');
    expect(said(DAYS, ['Denver, CO', 'Houston, Texas, United States'])).toBe('Yes');
    expect(said(DAYS, ['Denver, CO'])).toBe('unknown');
    expect(said(DAYS, ['Houston, MS'])).toBe('unknown');
    expect(said(DAYS, ['Austin, TX / Hybrid'])).toBe('unknown');
    // The page doesn't say, or names no city.
    expect(said(DAYS)).toBe('Yes');
    expect(said(DAYS, ['Remote - US', 'United States'])).toBe('Yes');
  });

  it('the place in the question comes first', () => {
    expect(said('Are you able to commute to our Austin office?')).toBe('unknown');
    expect(said('Are you able to commute to our Plano office?', ['Houston, TX'])).toBe('unknown');
    expect(said('This is a hybrid role in New York. Are you able to work in office 3 days a week?')).toBe('unknown');
    expect(said('Are you able to work onsite in Houston, TX 3 days per week?', ['Denver, CO'])).toBe('Yes');
    expect(said('Are you able to commute to our Houston office?')).toBe('Yes');
    expect(said('Are you able to commute to our Denver office?')).toBe('unknown');
    expect(said('Are you able to work in the office Monday to Thursday?')).toBe('Yes');
    expect(said('Are you able to commute to the Company office?')).toBe('Yes');
  });

  it('someone who would move, or who only takes remote work, has one answer everywhere', () => {
    expect(said('Are you able to commute to our Austin office?', ['Austin, TX'], { willingToRelocate: true })).toBe('Yes');
    expect(said(DAYS, ['Denver, CO'], { willingToRelocate: false, arrangements: ['remote'] })).toBe('No');
  });

  it('nearby cities count as home', () => {
    const c = contextOf({ willingToRelocate: false });
    c.config.targets.locations.metro.cities.push('The Woodlands');
    expect(answerField(yn(DAYS), { ...c, places: ['The Woodlands, TX'] })).toMatchObject({ value: 'Yes' });
  });

  it('a nearby city can be over the state line, and only there', () => {
    const c = contextOf({ willingToRelocate: false });
    c.config.targets.locations.metro.cities.push('Lake Charles, LA', 'Katy');
    expect(answerField(yn(DAYS), { ...c, places: ['Lake Charles, LA'] })).toMatchObject({ value: 'Yes' });
    expect(answerField(yn('Are you able to commute to our Lake Charles office?'), c)).toMatchObject({ value: 'Yes' });
    expect(answerField(yn(DAYS), { ...c, places: ['Katy, TX'] })).toMatchObject({ value: 'Yes' });
    expect(answerField(yn(DAYS), { ...c, places: ['Houston, LA'] }).kind).toBe('unknown');
    expect(answerField(yn(DAYS), { ...c, places: ['New Orleans, LA'] }).kind).toBe('unknown');
  });

  it.each([
    ['Aurora, Lakewood', ['Aurora', 'Lakewood']],
    ['Hoboken NJ, Jersey City, NJ; White Plains', ['Hoboken, NJ', 'Jersey City, NJ', 'White Plains']],
    ['  St. Paul ,, aurora, aurora', ['St. Paul', 'aurora']],
    ['jersey city, nj', ['jersey city, NJ']],
    ['La Porte', ['La Porte']],
    ['TX', []],
    ['', []],
  ])('cities as typed: %s', (typed, want) => expect(cityList(typed)).toEqual(want));
});

describe('a contact rule never answers a question about something else', () => {
  const open = (label: string) => {
    const c = contextOf();
    (c.config.answers as unknown as Record<string, unknown>)['how_did_you_hear'] = { default: 'Company website' };
    const a = answerField(box(label), c);
    return 'value' in a ? a.value : a.kind;
  };
  it.each([
    'Phone Extension', 'Phone Country Code', 'Mobile carrier', 'Best time to call your phone', 'Name pronunciation',
    'How do you pronounce your name?', 'First name (phonetic)', 'Legal name of your business', 'Name of your emergency contact',
    'What is your weekend availability?', 'What is your shift availability?', 'Which LinkedIn Learning courses have you taken?', 'How did you learn SQL?',
  ])('%s', (label) => expect(open(label)).toBe('unknown'));

  it('whether a phone gets texts is not whether they want them', () => {
    expect(answerField(yn('Is your phone able to receive text messages?'), ctx).kind).toBe('unknown');
    expect(answerField(yn('Do you agree to receive text messages?'), ctx)).toMatchObject({ value: 'No' });
  });

  it.each([
    ['How did you hear about us? (LinkedIn, Indeed, our website, a friend)', 'Company website'],
    ['How did you find this job?', 'Company website'],
    ['Name of current employer', 'Acme Health'],
    ['Name of applicant', 'Pat Example'],
    ['Name', 'Pat Example'],
    ['Phone number (with country code)', '555-010-0199'],
    ['What is your current location?', 'Houston, TX'],
    ['Where do you currently live?', 'Houston, TX'],
    ['Current location (city, state)', 'Houston, TX'],
    ['Please list your current city and state', 'Houston, TX'],
  ])('still answered: %s', (label, value) => expect(open(label)).toBe(value));
});

describe('a box for certifications', () => {
  const c = contextOf();
  c.config.master.certifications = ['ISTQB Foundation Level'];
  c.config.master.skills.push({ category: 'Certification', items: ['ISTQB Foundation Level', 'CompTIA A+'] } as never);
  it.each(['Certifications & Awards Earned', 'Certifications', 'Licenses and Certifications', 'Please list any relevant certifications', 'Certifications/Licenses (optional)'])('gets the resume’s own, once each: %s', (label) => {
    expect(answerField({ label, type: 'textarea', required: false }, c)).toMatchObject({ kind: 'text', value: 'ISTQB Foundation Level; CompTIA A+' });
  });
  it.each(['License', 'Awards', 'Certification number', 'Certification expiration date', 'Do you have a certification?', 'Certificate of completion', 'Which certifications are you working toward?', 'Nursing license and certification state', 'Coursework'])('a question about something else is theirs: %s', (label) => {
    expect(answerField({ label, type: 'text', required: true }, c).kind).not.toBe('text');
  });
  it('stays empty without any, and is never a choice or a file', () => {
    expect(answerField(box('Certifications'), ctx).kind).not.toBe('text');
    expect(answerField({ label: 'Certifications', type: 'select', required: true, options: ['CPR', 'None'] }, c).kind).not.toBe('option');
    for (const type of ['file', 'checkbox', 'date'] as const) expect(answerField({ label: 'Certificate (Optional)', type, required: true }, c).kind, type).not.toBe('text');
  });
});
