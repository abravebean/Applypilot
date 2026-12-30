import { describe, expect, it } from 'vitest';
import { aboutOf } from '@applypilot/core/ranking/about-company.ts';
import { companyFacts, manyOld, manyReposted, timesAgain, peopleOf, similarCompanies, usualPay } from '../src/company.ts';
import { companyPackOf, FLAG, type Job } from '../src/shared.ts';

let n = 0;
const job = (company: string, title: string, over: Partial<Job> = {}): Job => ({
  id: `job${n++}`, title, company, location: 'Dallas, TX', moreLocations: 0, states: ['TX'], country: 'us', workplace: 'onsite', field: 'healthcare', level: 'mid',
  pay: null, posted: '2026-12-20', skills: [], yearsMin: null, place: 'Dallas, TX', otherPlaces: [], ...over,
});
const hourly = (min: number, max: number): Job['pay'] => ({ min, max, period: 'hour' });

describe('what a company says it does', () => {
  const is = 'Orchid Labs is a maker of small satellites for weather science.';
  it('quotes the sentence its postings share, word for word', () => {
    expect(aboutOf('Orchid Labs', [`${is} We want you.`, `Intro line\n${is}`, 'Orchid Labs provides launch services to one customer in Ohio.'])).toBe(is);
  });
  it('needs two postings to agree when there are several', () => {
    expect(aboutOf('Orchid Labs', [is, 'Something else entirely, with no company sentence.'])).toBeUndefined();
    expect(aboutOf('Orchid Labs', [is])).toBe(is);
  });
  it.each([
    'Orchid Labs is an equal opportunity employer that welcomes everyone who applies.',
    'Orchid Labs is seeking a Senior Technician for the night shift in Dallas.',
    'At Orchid Labs, we value an equitable workplace and strive to build teams.',
    'Orchid’s weather program serves as a single entry point for local families.',
    'Orchid Labs operates in a work culture that promotes results and time off.',
    'Orchid Labs is supporting a U.S. Government customer with incident response work.',
    'Orchid Labs will provide the Social Security Administration with information to confirm work.',
    'Our client is a leading maker of small satellites for weather science.',
  ])('leaves out: %s', (s) => expect(aboutOf('Orchid Labs', [s])).toBeUndefined());
});

describe('size', () => {
  it.each([
    ['With more than 1,200 employees in 20 countries, we keep growing.', '1,200+'],
    ['Our 300+ skilled employees work across Michigan.', '300+'],
    ['We have a workforce of approximately 500 employees.', '500'],
  ])('%s', (s, want) => expect(peopleOf('Orchid Labs', [s])).toBe(want));
  it.each([
    'You will manage our team of 120 employees across three sites.',
    'We serve employers with 5,000 employees or more.',
    'More than 700,000 employees already have access to our app.',
    'Our company has multiple 20 years plus employees to date.',
    'Our global team consists of 1 500+ employees in 15 countries.',
    'We close deals with teams ranging from 50 - 300 employees.',
    'Our messages reach more than 50 million employees worldwide.',
    'Our revenue grew in 2024 employees said.',
  ])('not a size: %s', (s) => expect(peopleOf('Orchid Labs', [s])).toBeUndefined());
  it('says nothing when postings disagree', () => {
    expect(peopleOf('Orchid Labs', ['We have 500 employees.', 'We have 500 employees.', 'We have 900 employees.', 'We have 900 employees.'])).toBeUndefined();
  });
});

describe('usual pay', () => {
  it('is the middle half of the jobs that list it, in the unit most use', () => {
    const jobs = [hourly(18, 22), hourly(20, 24), hourly(22, 26), hourly(24, 28), hourly(80, 90), { min: 90_000, max: 100_000, period: 'year' } as const].map((pay) => job('A', 'Nurse', { pay }));
    expect(usualPay(jobs)).toEqual({ min: 22, max: 26, period: 'hour', jobs: 5 });
  });
  it('needs three jobs, and a tenth of all of them', () => {
    const paid = (k: number) => Array.from({ length: k }, () => job('A', 'Nurse', { pay: hourly(20, 30) }));
    expect(usualPay(paid(2))).toBeUndefined();
    // With commission in it, an amount is not what the company pays.
    expect(usualPay([...paid(3), job('A', 'Closer', { pay: hourly(90, 100), flags: FLAG.notAllBase })])?.jobs).toBe(3);
    expect(usualPay([...paid(3), ...Array.from({ length: 40 }, () => job('A', 'Nurse'))])).toBeUndefined();
  });
});

describe('companies like this one', () => {
  it('share roles, never the same brand or a single title of a varied company', () => {
    const jobs = (c: string, ...titles: string[]) => [c, titles.map((t) => job(c, t))] as const;
    const like = similarCompanies(new Map([
      jobs('Home Health of Tampa', 'Registered Nurse', 'Physical Therapist'),
      jobs('Home Health of Dallas', 'Registered Nurse', 'Physical Therapist'),
      jobs('Bright Care', 'Registered Nurse', 'Physical Therapist', 'Driver'),
      jobs('Only Drivers', 'Driver'),
      jobs('Steel Works', 'Welder', 'Machinist'),
    ]));
    expect(like.get('Home Health of Tampa')).toEqual([{ name: 'Bright Care', roles: ['Registered Nurse', 'Physical Therapist'] }]);
    expect(like.get('Only Drivers')!.map((x) => x.name)).toEqual(['Bright Care']);
    expect(like.has('Steel Works')).toBe(false);
  });
});

describe('company facts', () => {
  const old = Array.from({ length: 9 }, (_, i) => ({ company: 'Acme', title: `Clerk ${'ABCDEFGHI'[i]}`, locations: ['Dallas, TX'], country: 'us' as const }));
  it('counts US jobs, old postings once each, and reposts', () => {
    const a = job('Acme', 'Registered Nurse');
    const [c] = companyFacts([a, job('Acme', 'Nurse', { posted: '2026-11-01' }), job('Acme', 'Nurse', { country: 'intl' })], new Map(), [...old, old[0]!, { ...old[1]!, country: 'intl' }], new Set([a.id]), '2026-12-24');
    expect(c).toMatchObject({ jobs: 2, abroad: 1, recent: 1, dated: 2, old: 9, reposted: 1 });
    expect(manyOld(c!)).toBe(true);
    expect(manyReposted(c!)).toBe(false);
  });
  it('a few old postings among many are not pointed out', () => {
    expect(manyOld({ old: 6, dated: 40 })).toBe(false);
    expect(manyOld({ old: 3, dated: 0 })).toBe(false);
    expect(manyReposted({ reposted: 6, jobs: 12 })).toBe(true);
    // On a job's own page: from the second time, and never on a system where an old job looks taken down.
    expect([timesAgain({ ats: 'lever' }), timesAgain({ reposted: 1, ats: 'lever' }), timesAgain({ reposted: 3, ats: 'lever' }), timesAgain({ reposted: 3, ats: 'oracle' })]).toEqual([0, 0, 3, 0]);
  });
  it('every name has a file', () => {
    for (const name of ['Acme', 'Señor Café 🌮', '__proto__', 'A/B & <C>']) expect(companyPackOf(name)).toMatch(/^c\/[0-9a-z]{1,2}\.gz$/);
  });
});
