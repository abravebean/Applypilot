import { describe, expect, it } from 'vitest';
import { bareTown, endsInState, isSure, readPlain, isAnyJob, teenPage, withoutFiller } from '../src/plain-search.ts';

const PLACES = ['New York, NY', 'Austin, TX', 'Portland, OR', 'Portland, ME', 'San Francisco, CA', 'Kansas City, MO'];
const read = (t: string) => readPlain(t, PLACES);

describe('a sentence typed in the search box', () => {
  it.each([
    ['remote nurse jobs in Texas over $80k', { q: 'nurse', workplaces: ['remote'], states: ['TX'], payMin: 80_000 }],
    ['I want a part-time cashier job in Austin', { q: 'cashier', kinds: ['part'], places: ['Austin, TX'], within: 25 }],
    ['software engineer in Portland, ME', { q: 'software engineer', places: ['Portland, ME'], within: 25 }],
    ['software engineer in Portland', { q: 'software engineer', places: ['Portland, OR'], within: 25 }],
    ['remote nurse jobs with salary listed', { q: 'nurse', workplaces: ['remote'], payMin: 1 }],
    ['cook jobs that list pay', { q: 'cook', payMin: 1 }],
    ['entry level data analyst paying at least $70,000', { q: 'data analyst', levels: ['entry'], payMin: 70_000 }],
    ['warehouse jobs over $25 an hour', { q: 'warehouse', payMin: 52_000 }],
    ['cashier $17.50 an hour', { q: 'cashier', payMin: 36_400 }],
    ['welder jobs in West Virginia', { q: 'welder', states: ['WV'] }],
    ['teacher jobs in TX posted this week', { q: 'teacher', states: ['TX'], posted: '7' }],
    ['accountant in NYC', { q: 'accountant', places: ['New York, NY'], within: 25 }],
    ['work from home customer service', { q: 'customer service', workplaces: ['remote'] }],
    ['analyst in Washington DC', { q: 'analyst', states: ['DC'] }],
    ['jobs with no degree in Ohio', { q: '', noDegree: true, states: ['OH'] }],
    ['warehouse jobs with no experience in Ohio', { q: 'warehouse', noExperience: true, states: ['OH'] }],
    ['no experience needed remote jobs', { q: '', noExperience: true, workplaces: ['remote'] }],
    ['entry level sales jobs without experience', { q: 'sales', levels: ['entry'], noExperience: true }],
    ['engineer jobs with visa sponsorship', { q: 'engineer', visa: 'yes' }],
    ['full time with benefits', { q: '', kinds: ['full'] }],
    ['remote benefits', { q: 'benefits', workplaces: ['remote'] }],
    ['part time jobs hiring now in Ohio', { q: '', kinds: ['part'], states: ['OH'] }],
    ['jobs for 16 year olds', { q: '', noExperience: true }],
    ['easy apply warehouse jobs', { q: 'warehouse', quickApply: true }],
    ['teen jobs in Ohio', { q: '', noExperience: true, states: ['OH'] }],
    // Was the whole state: "warehouse new york" led with Rochester, 330 miles off, and people who mean the state are few.
    ['marketing internships in New York', { q: 'marketing', levels: ['intern'], places: ['New York, NY'], within: 25 }],
    ['jobs for seniors', { q: '', kinds: ['part'] }],
    ['jobs for retirees in Austin', { q: '', kinds: ['part'], places: ['Austin, TX'], within: 25 }],
    ['senior engineer in Austin', { q: 'senior engineer', places: ['Austin, TX'], within: 25 }],
  ])('%s', (text, want) => expect(read(text)).toEqual(want));

  it.each(['registered nurse', 'nurse', 'senior living nurse', 'account manager', 'jobs under $50k', 'Work in or out', '401k specialist', 'python developer', 'teen counselor', 'high school teacher', '', '🚀'])('leaves "%s" as typed', (text) => expect(read(text)).toBeNull());
});

describe('when the filters are sure', () => {
  const sure = (t: string) => isSure(t, read(t)!);
  it.each(['part time jobs', 'no experience jobs chicago', '$20 an hour', 'nurse near Austin', 'remote accountant', 'jobs for teens', 'welder jobs in Ohio', 'nurse in TX part time', 'jobs Ohio'])('%s', (t) => expect(sure(t)).toBe(true));
  it.each(['contract administrator', 'temp agency recruiter', 'hybrid technician', 'remote sensing scientist', 'Texas Roadhouse server', 'tutor for high school students'])('not "%s"', (t) => expect(sure(t)).toBe(false));

  it('reads shifts and training, and leaves job titles that hold the same words alone', () => {
    const cases: Array<[string, unknown]> = [
      ['night shift jobs', { q: '', shifts: ['night'] }],
      ['overnight jobs', { q: '', shifts: ['night'] }],
      ['weekend jobs', { q: '', shifts: ['weekend'] }],
      ['nights and weekends', { q: '', shifts: ['night', 'weekend'] }],
      ['night shift warehouse', { q: 'warehouse', shifts: ['night'] }],
      ['warehouse will train', { q: 'warehouse', willTrain: true }],
      ['jobs with health insurance', { q: '', offers: ['health'] }],
      ['warehouse jobs with 401k', { q: 'warehouse', offers: ['retirement'] }],
      ['felon friendly jobs', { q: '', offers: ['record'] }],
      ['second chance jobs', { q: '', offers: ['record'] }],
      ['jobs with paid training', { q: '', willTrain: true }],
    ];
    for (const [t, want] of cases) expect([t, readPlain(t, [])]).toEqual([t, want]);
    for (const t of ['night auditor', 'overnight stocker', 'weekend anchor', 'training manager']) expect([t, readPlain(t, [])]).toEqual([t, null]);
  });
  it('“hiring immediately” shows postings that say so; a hiring manager is a job', () => {
    for (const t of ['jobs hiring immediately', 'now hiring', 'urgently hiring jobs', 'immediate start jobs']) expect([t, readPlain(t, [])]).toEqual([t, { q: '', hiringNow: true }]);
    expect(readPlain('warehouse jobs hiring now', [])).toBeNull(); // the job is what they asked for: none hidden by date
    expect(readPlain('hiring manager', [])).toBeNull();
  });
});

it('what someone does not want is never what they get', () => {
  const cases: Array<[string, unknown]> = [
    ['no weekends', { q: '', offers: ['weekendsoff'] }],
    ['nurse no nights or weekends', { q: 'nurse', offers: ['weekendsoff'] }],
    ['receptionist Monday to Friday', { q: 'receptionist', offers: ['weekendsoff'] }],
    ['m-f warehouse', { q: 'warehouse', offers: ['weekendsoff'] }],
    ['project manager experience instead of a degree', { q: 'project manager', offers: ['experience'] }],
    ['weekday jobs', { q: '', offers: ['weekendsoff'] }],
    ['trabajo sin fines de semana', { q: '', offers: ['weekendsoff'] }],
    ['not remote accountant', { q: 'accountant', workplaces: ['hybrid', 'onsite'] }],
    ['non-hybrid jobs', { q: '', workplaces: ['remote', 'onsite'] }],
    ['weekend jobs', { q: '', shifts: ['weekend'] }],
    // No filter leaves these out: the words are searched as typed.
    ['no nights', null],
    ['no overnight', null],
    ['not part time', null],
    ['no contract jobs', null],
  ];
  for (const [t, want] of cases) expect([t, readPlain(t, [])]).toEqual([t, want]);
});

it('“anything” is every job, and a job that starts with the word is a job', () => {
  for (const t of ['anything', 'Any job', 'any', 'idk', 'I don’t know', 'not sure', 'whatever', 'all jobs', 'cualquier trabajo']) expect([t, isAnyJob(t)]).toEqual([t, true]);
  for (const t of ['nurse', 'work from home', 'allergy nurse', 'job coach', 'anesthesiologist', 'any nurse job']) expect([t, isAnyJob(t)]).toEqual([t, false]);
});

describe('a city typed with no "in" or "near"', () => {
  const places = ['Atlanta, GA', 'Houston, TX', 'Phoenix, AZ', 'Mobile, AL', 'Boston, MA', 'West Palm Beach, FL', 'Palm Beach, FL', 'New York, NY', 'Dallas, TX', 'Aurora, CO', 'Aurora, IL', 'St. Louis, MO', 'Cook, MN'];
  const read = (t: string) => readPlain(t, places, ({ place, coded }) => coded || !/^(?:Mobile|Cook)/.test(place));
  it.each([
    ['security guard atlanta', { q: 'security guard', places: ['Atlanta, GA'], within: 25 }],
    ['Cashier Houston TX', { q: 'Cashier', places: ['Houston, TX'], within: 25 }],
    ['nurse phoenix, az', { q: 'nurse', places: ['Phoenix, AZ'], within: 25 }],
    ['nurse aurora il', { q: 'nurse', places: ['Aurora, IL'], within: 25 }],
    ['nurse mobile al', { q: 'nurse', places: ['Mobile, AL'], within: 25 }],
    ['server west palm beach', { q: 'server', places: ['West Palm Beach, FL'], within: 25 }],
    ['welder st. louis', { q: 'welder', places: ['St. Louis, MO'], within: 25 }],
    ['part time jobs dallas', { q: '', kinds: ['part'], places: ['Dallas, TX'], within: 25 }],
    ['nurse dallas full time', { q: 'nurse', kinds: ['full'], places: ['Dallas, TX'], within: 25 }],
    ['atlanta warehouse jobs', { q: 'warehouse', places: ['Atlanta, GA'], within: 25 }],
    ['dallas jobs', { q: '', places: ['Dallas, TX'], within: 25 }],
    ['barista nyc', { q: 'barista', places: ['New York, NY'], within: 25 }],
  ])('%s', (t, want) => expect(read(t)).toEqual(want));
  it.each(['react native mobile', 'line cook', 'mobile developer', 'University of Phoenix', 'City of Dallas', 'nurse', ''])('leaves "%s" as typed', (t) => expect(read(t)).toBeNull());
  it('a state is not taken for its city, and nothing is read without a way to tell', () => {
    const more = [...places, 'York, PA', 'Mexico, MO'];
    // The city, and never York, PA: that was offered for "warehouse new york" (Dec 31, 2026).
    expect(readPlain('accountant new york', more, () => true)).toEqual({ q: 'accountant', places: ['New York, NY'], within: 25 });
    expect(readPlain('teacher new mexico', more, () => true)).toEqual({ q: 'teacher', states: ['NM'] });
    expect(readPlain('welder york', more, () => true)).toEqual({ q: 'welder', places: ['York, PA'], within: 25 });
    expect(readPlain('security guard atlanta', places)).toBeNull();
    expect(bareTown('🚀', places)).toBeNull();
  });
  it('a city before other words may be a company: offered, not used', () => {
    expect(isSure('Boston Scientific', read('Boston Scientific')!)).toBe(false);
    expect(isSure('security guard atlanta', read('security guard atlanta')!)).toBe(true);
    expect(isSure('dallas', read('dallas')!)).toBe(true);
  });
});

it('the words of a sentence that say what is wanted', () => {
  const cases = [['jobs that pay weekly', 'pay weekly'], ['jobs where you can bring your dog', 'bring your dog'], ['I want a job with animals', 'animals'], ['nurse', 'nurse'], ['jobs for me', '']];
  for (const [t, want] of cases) expect([t, withoutFiller(t!)]).toEqual([t, want]);
});

it('a teenager’s search leads to the jobs that say they hire under 18', () => {
  const at = (t: string) => teenPage(t, PLACES, () => true);
  expect(at('jobs for 16 year olds')).toEqual({ age: 16, state: '' });
  expect(at('part time jobs for 15 year olds near me')).toEqual({ age: 15, state: '' });
  expect(at('jobs for teens in Ohio')).toEqual({ age: 0, state: 'OH' });
  expect(at('teen jobs austin')).toEqual({ age: 0, state: 'TX' });
  for (const t of ['tutor for high school students', 'my first job', 'teen counselor', 'cashier jobs for 16 year olds', 'nurse', 'remote jobs for teens', '']) expect(at(t), t).toBeNull();
});

it('a state typed last is a place', () => {
  const last = (t: string) => endsInState(t, readPlain(t, PLACES)!);
  for (const t of ['cashier texas', 'jobs in ohio', 'security guard new jersey']) expect(last(t), t).toBe(true);
  expect(last('Texas Roadhouse server')).toBe(false);
});
