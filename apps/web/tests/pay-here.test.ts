import { expect, it } from 'vitest';
import type { IndexedJob } from '@applypilot/crawler/src/types.ts';
import { payHere } from '../src/pay-here.ts';
import { toJob } from '../src/to-job.ts';

/** The first range written is what the pay reader gives. */
const shown = (text: string, location: string, states: string[], first: [number, number], period: 'year' | 'hour' = 'year') => {
  const pay = payHere(text, { min: first[0], max: first[1], period }, states, location.split(' | '))!;
  return `${pay.min}-${pay.max}`;
};

const TWITCH = 'US, WA, Seattle - Annually\n$80,400—$129,800 USD\nUS, CA, San Francisco - Annually\n$81,600—$142,800 USD\nUS, CA, Irvine - Annually\n$79,500—$129,900 USD';
const TAX = 'California Range:\n$85,000 - $120,000\nNYC/Long Island Range:\n$86,000 - $120,000\nOhio Range:\n$71,000 - $75,000\nVirginia Range:\n$83,000 - $87,000';

it('shows the pay of the job’s own state or town', () => {
  expect(shown(TAX, 'Cleveland, OH', ['OH'], [85_000, 120_000])).toBe('71000-75000');
  expect(shown('The U.S. pay range for this position is $159,200 - $301,600 annually. Pay varies.\nIn California, the pay range for this position is $208,300 - $301,600', 'San Jose, CA', ['CA'], [159_200, 301_600])).toBe('208300-301600');
  expect(shown(TWITCH, 'San Francisco, CA', ['CA'], [80_400, 129_800])).toBe('81600-142800');
  expect(shown(TWITCH, 'Irvine, CA', ['CA'], [80_400, 129_800])).toBe('79500-129900');
  expect(shown('Remote Pay Range: $23.22-$40.67 per hour\nBethesda, MD Pay Range: $25.53-$43.13 per hour', 'Bethesda, MD', ['MD'], [23.22, 40.67], 'hour')).toBe('25.53-43.13');
  expect(shown('$138,720-$173,400 annually in San Jose, CA; $117,120-$146,400 annually in Denver, CO; and $98,400-$137,100 annually in Charlotte, NC.', 'Denver, CO', ['CO'], [138_720, 173_400])).toBe('117120-146400');
  expect(shown('For candidates living in Colorado, Illinois, or Washington states, the expected salary range is $148,800 - $192,500.\nPay in San Francisco: $164,900 - $213,400', 'Denver, CO', ['CO'], [164_900, 213_400])).toBe('148800-192500');
  expect(shown('San Francisco Bay Area: $252,890-$286,220\nSalt Lake City & all other U.S. locations: $220,500-$260,200', 'Salt Lake City, UT', ['UT'], [252_890, 286_220])).toBe('220500-260200');
});

it('leaves the pay alone when it isn’t plain which range is meant', () => {
  // A state no range names, a town whose label says more, and a job in two states.
  expect(shown(TAX, 'Austin, TX', ['TX'], [85_000, 120_000])).toBe('85000-120000');
  expect(shown('San Diego and Oakland: $90,000 - $110,000\nCalifornia pay range: $80,000 - $100,000', 'Oakland, CA', ['CA'], [90_000, 110_000])).toBe('90000-110000');
  expect(shown('New York City: $137,000 - $218,000\nNew York pay range: $121,000 - $199,000', 'New York, NY', ['NY'], [137_000, 218_000])).toBe('137000-218000');
  expect(shown('New York City, New York: $137,000 - $218,000\nPurchase, New York: $131,000 - $209,000', 'New York, NY | Purchase, NY', ['NY'], [137_000, 218_000])).toBe('137000-218000');
  expect(shown(TAX, 'Cleveland, OH | Richmond, VA', ['OH', 'VA'], [85_000, 120_000])).toBe('85000-120000');
  expect(shown('La Jolla: $90,000 - $100,000\nCharlotte: $85,000 - $95,000', 'La Jolla | Charlotte, NC', ['NC'], [90_000, 100_000])).toBe('90000-100000');
  // Outside the state, two levels of the job, and all its levels together.
  expect(shown('Pay range: $90,000 - $100,000\nPay range outside of Ohio: $70,000 - $80,000', 'Cleveland, OH', ['OH'], [90_000, 100_000])).toBe('90000-100000');
  expect(shown('Pay: $60,000 - $90,000\nOhio range: $60,000 - $70,000\nOhio range: $75,000 - $90,000', 'Cleveland, OH', ['OH'], [60_000, 90_000])).toBe('60000-90000');
  expect(shown('Buyer I: $73,964 - $104,992\nBuyer II: $88,806 - $126,061\nPay range for California: $73,964 - $152,949', 'Long Beach, CA', ['CA'], [73_964, 104_992])).toBe('73964-104992');
});

it('on the job itself, but not over a board’s own pay field', () => {
  const job = (ats: string) => toJob({ id: 'x1', board: 'b', ats, company: 'Example Tax', title: 'Tax Associate', url: 'https://example.com', locations: ['Cleveland, OH, United States'], workplace: 'onsite', description: TAX, pay: { min: 85_000, max: 120_000, period: 'year' }, posted: '2026-12-20', firstSeen: '2026-12-20', lastSeen: '2026-12-24', skills: [], yearsMin: null } as unknown as IndexedJob, '2026-12-24').pay;
  expect(job('greenhouse')).toEqual({ min: 71_000, max: 75_000, period: 'year' });
  expect(job('lever')).toEqual({ min: 85_000, max: 120_000, period: 'year' });
});
