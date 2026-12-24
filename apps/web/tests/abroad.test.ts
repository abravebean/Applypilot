import { countryOf } from '@applypilot/core/config/places.ts';
import type { IndexedJob } from '@applypilot/crawler/src/types.ts';
import { describe, expect, it } from 'vitest';
import { abroadByText, namesPlace } from '../src/abroad.ts';
import { toJobs } from '../src/to-job.ts';

const FILL = 'You will work with the team and you will help our customers in the store. We are looking for people who like to learn, and we will teach you the rest of the job in the first weeks with us.';
const raw = (id: string, locations: string[], description = '', more: Partial<IndexedJob> = {}): IndexedJob =>
  ({ id: `job${id}000`, board: 'greenhouse:acme', ats: 'greenhouse', company: 'Acme', title: 'Store Manager', locations, states: [], country: 'unknown', workplace: 'onsite', field: 'retail', level: 'mid', pay: { min: 20, max: 25, period: 'hour' }, yearsMin: null, skills: [], description, url: 'https://example.com', postedAt: '2026-12-20', firstSeen: '2026-12-20', lastSeen: '2026-12-23', ...more }) as IndexedJob;
const countries = async (...raws: IndexedJob[]) => (await toJobs(raws, '2026-12-23')).map((j) => j.country);

describe('jobs abroad whose place names no country', () => {
  it('another language, or money and terms from elsewhere, say so', () => {
    expect(abroadByText(['Lyon'], 'Vous êtes auxiliaire de vie diplômé ou expérimenté et vous aimez faire votre métier auprès des personnes âgées. '.repeat(4))).toBe(true);
    expect(abroadByText([], 'Wir suchen eine Person, die gern mit Menschen arbeitet und unsere Kunden in der Filiale freundlich berät. '.repeat(4))).toBe(true);
    expect(abroadByText(['Manchester'], `${FILL} Pay: £12.50 an hour and 28 days of annual leave.`)).toBe(true);
    expect(abroadByText(['Bristol'], `${FILL} You must have the right to work in the UK.`)).toBe(true);
  });

  it('anything from the US keeps a job, and so does a place that says nothing', () => {
    for (const us of ['401(k) match', 'Pay: $18 an hour', 'a GED', 'our stores across Ohio', 'the United States and Canada, UK']) expect(abroadByText(['Manchester'], `${FILL} We offer ${us}. We also have an office in the UK, £5 lunches.`), us).toBe(false);
    expect(abroadByText(['Manchester'], FILL)).toBe(false);
    // Remote for a company in Berlin may well be open to someone in the US.
    expect(abroadByText(['Remote'], `${FILL} Our office is in Germany.`)).toBe(false);
    expect(abroadByText(['Manchester'], '')).toBe(false);
    // Dollars that aren't US ones don't make it a US job.
    expect(abroadByText(['Christchurch'], `${FILL} NZ$30 an hour, in New Zealand.`)).toBe(true);
  });

  it('tells a place from words that name none', () => {
    expect([['Remote'], ['HQ'], ['Remote, Global'], ['(Multiple states)'], []].map(namesPlace)).toEqual([false, false, false, false, false]);
    expect([['Cairo'], ['Remote', 'Wien'], ['東京都中央区']].map(namesPlace)).toEqual([true, true, true]);
  });

  it('the rest of the employer’s jobs settle a bare city', async () => {
    expect(await countries(raw('1', ['Cairo']), raw('2', ['Giza, Egypt']), raw('3', ['Remote']))).toEqual(['intl', 'intl', 'unknown']);
    expect(await countries(raw('1', ['Cairo']), raw('2', ['Giza, Egypt']), raw('3', ['Austin, TX']))).toEqual(['intl', 'intl', 'us']);
    // Only US jobs there: this Cairo may well be the one in Georgia. No jobs to go by: the far larger city.
    expect(await countries(raw('1', ['Cairo']), raw('3', ['Austin, TX']))).toEqual(['unknown', 'us']);
    expect(await countries(raw('1', ['Cairo']))).toEqual(['intl']);
    // One US job keeps a name that is not clearly abroad.
    expect(await countries(raw('1', ['Millfield']), raw('2', ['Giza, Egypt']), raw('3', ['Austin, TX']))).toEqual(['unknown', 'intl', 'us']);
    expect(await countries(raw('1', ['Cairo'], `${FILL} We offer a 401(k).`), raw('2', ['Giza, Egypt']))).toEqual(['unknown', 'intl']);
    expect(await countries(raw('1', ['Millfield']), raw('2', ['Giza, Egypt'], '', { board: 'greenhouse:other' }))).toEqual(['unknown', 'intl']);
    const [job] = await toJobs([raw('1', ['Cairo']), raw('2', ['Giza, Egypt'])], '2026-12-23');
    expect(job!.pay).toBeNull();
  });

  it('BambooHR’s region after the city, when it isn’t a state', async () => {
    const bamboo = { ats: 'bamboohr' as const, board: 'bamboohr:acme' };
    expect(await countries(raw('1', ['Norwich, Norfolk'], '', bamboo), raw('2', ['Watford (hybrid)'], '', bamboo))).toEqual(['intl', 'intl']);
    expect(await countries(raw('1', ['Pleasanton, Building 4'], '', bamboo))).toEqual(['unknown']);
    expect(await countries(raw('1', ['Norwich, Norfolk']))).toEqual(['unknown']);
  });

  it('US islands are the US', () => {
    const at = (l: string) => countryOf([l]);
    expect(['San Juan, PR', 'Tamuning, Guam', 'Saint Thomas, Virgin Islands', 'St. Croix, US Virgin Islands'].map(at)).toEqual(['us', 'us', 'us', 'us']);
    expect(['Curitiba, PR', 'Tortola, British Virgin Islands'].map(at)).not.toContain('us');
  });
});

describe('a job abroad by its title or its employer’s name', () => {
  const german = 'Wir suchen eine Person, die gern mit Menschen arbeitet und unsere Kunden in der Filiale freundlich berät. '.repeat(5);
  it('a German title over a German text, even under "(DE)"', async () => {
    expect(await countries(raw('1', ['Kassel (DE)'], german, { title: 'Elektriker*in (m/w/d) Smart Meter' }))).toEqual(['intl']);
    expect(await countries(raw('2', ['Wilmington (DE)'], FILL, { title: 'Store Manager' }))).toEqual(['us']);
  });
  it('a board for one country', async () => {
    expect(await countries(raw('3', ['ALMERE CENTRUM'], FILL, { company: 'JD Sports Netherlands' }), raw('4', ['Headquarters'], FILL, { title: 'Engineer (m/f/d)' }))).toEqual(['intl', 'intl']);
    expect(await countries(raw('5', ['Headquarters'], `${FILL} We offer a 401(k).`, { company: 'Acme Canada' }), raw('6', ['Headquarters'], FILL, { title: 'Engineer (M&A)' }))).toEqual(['unknown', 'unknown']);
  });
  it('a county, or the country in its title', async () => {
    expect(await countries(raw('7', ['Banbury, Oxfordshire'], FILL), raw('8', ['Lasalle'], FILL, { title: 'Mapping Driver in Lasalle, France (Company Car Provided)' }))).toEqual(['intl', 'intl']);
    expect(await countries(raw('9', ['Lasalle'], `${FILL} We offer a 401(k).`, { title: 'Sales Manager, Canada' }), raw('10', ['Roseland'], FILL, { title: 'Teacher, French' }))).toEqual(['unknown', 'unknown']);
  });
  it('a remote job for people in another country', async () => {
    const sdr = (title: string, place = 'United States') => raw(title.length.toString(), [place], FILL, { title, workplace: 'remote' });
    expect(await countries(sdr('SDR (Contract, Remote within South Africa)'), sdr('SDR (Remote, US or Canada)'), sdr('SDR (Contract, Remote)'))).toEqual(['intl', 'us', 'us']);
  });
  it('a job done from home says so where the board has no field for it', async () => {
    const [home, office] = await toJobs([raw('11', ['Work From Home'], FILL), raw('12', ['Austin, TX'], FILL)], '2026-12-23');
    expect([home!.workplace, home!.location, office!.workplace]).toEqual(['remote', 'Remote', 'onsite']);
  });
});
