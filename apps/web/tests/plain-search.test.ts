import { describe, expect, it } from 'vitest';
import { isSure, readPlain, isAnyJob } from '../src/plain-search.ts';

const PLACES = ['New York, NY', 'Austin, TX', 'Portland, OR', 'Portland, ME', 'San Francisco, CA', 'Kansas City, MO'];
const read = (t: string) => readPlain(t, PLACES);

describe('a sentence typed in the search box', () => {
  it.each([
    ['remote nurse jobs in Texas over $80k', { q: 'nurse', workplaces: ['remote'], states: ['TX'], payMin: 80_000 }],
    ['I want a part-time cashier job in Austin', { q: 'cashier', kinds: ['part'], places: ['Austin, TX'] }],
    ['software engineer in Portland, ME', { q: 'software engineer', places: ['Portland, ME'] }],
    ['software engineer in Portland', { q: 'software engineer', places: ['Portland, OR'] }],
    ['remote nurse jobs with salary listed', { q: 'nurse', workplaces: ['remote'], payMin: 1 }],
    ['cook jobs that list pay', { q: 'cook', payMin: 1 }],
    ['entry level data analyst paying at least $70,000', { q: 'data analyst', levels: ['entry'], payMin: 60_000 }],
    ['warehouse jobs over $25 an hour', { q: 'warehouse', payMin: 40_000 }],
    ['welder jobs in West Virginia', { q: 'welder', states: ['WV'] }],
    ['teacher jobs in TX posted this week', { q: 'teacher', states: ['TX'], posted: '7' }],
    ['accountant in NYC', { q: 'accountant', places: ['New York, NY'] }],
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
    ['marketing internships in New York', { q: 'marketing', levels: ['intern'], states: ['NY'] }],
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
