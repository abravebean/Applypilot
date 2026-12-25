import { describe, expect, it } from 'vitest';
import type { IndexedJob } from '@applypilot/crawler/src/types.ts';
import { fitReport } from '../src/fit.ts';
import { hiresOnlyAbroad, mustLiveAbroad, mustLiveIn, placesToLive } from '../src/live-in.ts';
import { shutOut, type MatchProfile } from '../src/match.ts';
import { DEFAULT_FILTERS, FLAG, locationLabel, matches } from '../src/shared.ts';
import { toJob } from '../src/to-job.ts';

const shown = (text: string) => {
  const found = mustLiveIn(text);
  return found ? placesToLive(found).join('; ') : null;
};

describe('remote, but only for people in some places', () => {
  it.each([
    ['Candidates must reside in Ohio, Indiana, or Michigan. Key tasks', 'Remote in Indiana, Michigan or Ohio only'],
    ['You must reside in one of the following states: MA, NH, NJ, NY, PA, or RI. The annual base salary', 'Remote in 6 states only'],
    ['We are only hiring candidates located in the following states: - Alabama - California - Colorado', 'Remote in Alabama, California or Colorado only'],
    ['Must reside in the United States within one of the states listed below: Alabama, Delaware', 'Remote in Alabama or Delaware only'],
    ['You must live in one of the following Mid-Atlantic and Southeast locations: Georgia, Tennessee', 'Remote in Georgia or Tennessee only'],
    ['Must be located in the state of Texas and be willing to travel', 'Remote in Texas only'],
    ['Candidates must reside in Southern California to support the restaurants', 'Remote in California only'],
    ['The hired candidate must reside in the Nashville, TN. Key Responsibilities', 'Nashville, TN'],
    ['YOU MUST RESIDE IN CHICAGO, AUSTIN OR SAN FRANCISCO!', 'Chicago, IL; Austin, TX; San Francisco, CA'],
    ['Must currently reside in an eligible state: California, Florida, or Ohio. Benefits', 'Remote in California, Florida or Ohio only'],
    ['This person can work remotely from any of the following states: California (CA), Colorado (CO)', 'Remote in California or Colorado only'],
    ['The job is remote, but requires you to be located in one of the following states: RI, CO, AZ', 'Remote in Arizona, Colorado or Rhode Island only'],
    ['Must reside in Washington, DC or Virginia', 'Remote in Washington, DC or Virginia only'],
  ])('%s → %s', (text, want) => expect(shown(text)).toBe(want));
  it.each([
    'Candidates must reside in the United States and be authorized to work.',
    'Candidates must reside in the Eastern Time Zone.',
    'Remote applicants may not work from the following states: CA, HI or AK.',
    'Remote applicants must be based in the United States and may not work from the following states: CA, HI or AK.',
    'We currently do not hire in the following states: AK, HI, RI.',
    'You will travel to clinics in the following states: Ohio, Indiana.',
    'Must be based in the United States outside California.',
    'Must be based in New York or London.',
    'Must be located IN OR NEAR the office.',
    'If you are hired for the hybrid schedule you must live in Texas.',
    'Salary ranges for candidates in the following states: California, Colorado, New York.',
    'You must be licensed in Texas or Ohio.',
  ])('%s says nothing of the kind', (text) => expect(shown(text)).toBeNull());
  it('a job for people in another country', () => {
    expect(mustLiveAbroad('Candidates must reside in the Philippines. Although this')).toBe(true);
    expect(mustLiveAbroad('All applicants MUST currently reside in British Columbia, Canada.')).toBe(true);
    expect(mustLiveAbroad('You must live in Latin America (LATAM) or Europe.')).toBe(true);
    expect(mustLiveAbroad('Candidates must reside in the United States, Canada, or Mexico.')).toBe(false);
    expect(mustLiveAbroad('Must be located in Ontario, California.')).toBe(false);
  });
});

describe('a job that takes people abroad only, though the board says just "Remote"', () => {
  it.each(['This position is only available for candidates based in LATAM, and all nationalities are welcome!',
    'Role Details\n- Location: Remote, Latin America (Uruguay, Argentina, Brazil, or other locations with strong UK time-zone overlap)',
    'This role is fully remote and open only to candidates based in Latin America',
    'note: This position is 100% remote and open to candidates based in India',
    'The following information is applicable exclusively to applicants residing in Mexico',
    'Location: 100% remote, seeking candidates located in LATAM',
    '- Location: Remote, Philippines (Metro Manila preferred)',
    'Location: Remote, Colombia',
    '- Location: 100% Remote, South Africa',
    '— Note: This group is exclusively for LATAM candidates',
    '- Location: Remote – Philippines',
    'This position is open to candidates based in Argentina, Brazil, Colombia, Peru, and the Dominican Republic',
    'This is a remote position open to candidates based in Asia or Europe',
    'For this role, we can only consider candidates located in Latin America',
    'Work Setup: Remote – Philippines',
    '20four7VA is seeking offshore independent contractors to deliver',
    '- Location: LATAM or South Africa',
    '🚨 Location: Remote — South Africa'])('%s', (text) => expect(hiresOnlyAbroad(text)).toBe(true));
  it.each(['For candidates based in Brazil/Argentina, the estimated total compensation',
    'We have a strong preference for candidates based in Africa',
    'We are open to candidates based in Europe or in the Eastern time zone.',
    'open to candidates based in the US or Canada',
    'Location: Remote, United States',
    'Location: Remote (US or Canada)',
    'Location: Austin, TX',
    'Location: Remote\nLocation: Mexico\nLocation: Texas',
    'exclusively for our customers in Europe',
    'We only hire candidates located in Georgia',
    'Location: Birmingham',
    'Location: Remote',
    'Location: Hybrid',
    'Location: Lebanon, TN',
    'Location: Jordan, UT',
    'Offshore Drilling Engineer seeking offshore experience',
    'Location: Kansas City',
    'Location: 200 Peru Ave, Peru, IL',
    'Location: Peru, Indiana',
    'Location: Melbourne, FL'])('not: %s', (text) => expect(hiresOnlyAbroad(text)).toBe(false));
});

describe('on the site', () => {
  const raw = (description: string, over: Partial<IndexedJob> = {}) =>
    ({ id: 'a', title: 'Account Executive', company: 'Acme', board: 'lever:acme', ats: 'lever', url: 'https://jobs.lever.co/acme/1', locations: ['Remote (United States)'], description, workplace: 'remote', field: 'sales', level: 'mid', states: [], country: 'us', pay: null, yearsMin: null, postedAt: '2026-12-20', firstSeen: '2026-12-20', lastSeen: '2026-12-20', ...over }) as unknown as IndexedJob;
  const today = '2026-12-24';
  const ohio = toJob(raw('This is a remote role. You must live in Ohio or Michigan.'), today);
  const anywhere = toJob(raw('This is a remote role.'), today);

  it('the row says where, and the filters know', () => {
    expect(locationLabel(ohio)).toBe('Remote in Michigan or Ohio only');
    expect(ohio.states).toEqual(['MI', 'OH']);
    expect(ohio.flags! & FLAG.livesThere).toBeTruthy();
    const many = toJob(raw('You must reside in one of these states: AL, AR, AZ, CO, FL.'), today);
    expect([many.location, many.states.length]).toEqual(['Remote in 5 states only', 5]);
  });
  it('"also show remote" leaves out a job for people of other states', () => {
    const texas = { ...DEFAULT_FILTERS, states: ['TX'], orRemote: true };
    expect(matches(anywhere, texas, today)).toBe(true);
    expect(matches(ohio, texas, today)).toBe(false);
    expect(matches(ohio, { ...texas, states: ['OH'] }, today)).toBe(true);
    expect(matches(ohio, { ...DEFAULT_FILTERS, places: ['Dallas, TX'], within: 25, orRemote: true }, today)).toBe(false);
    expect(matches(ohio, { ...DEFAULT_FILTERS, places: ['Columbus, OH'], within: 25, orRemote: true }, today)).toBe(true);
    expect(matches(ohio, { ...DEFAULT_FILTERS, workplaces: ['remote'] }, today)).toBe(true);
  });
  it('the match says so to someone elsewhere', () => {
    const me = { v: 1, titles: ['Account Executive'], skillItems: [], skills: [], years: 3, states: ['TX'], remoteOk: true } as unknown as MatchProfile;
    expect(shutOut(ohio, me)).toBe(true);
    expect(shutOut(ohio, { ...me, states: ['OH'] })).toBe(false);
    expect(shutOut(ohio, { ...me, states: [] })).toBe(false);
    expect(fitReport(ohio, null, me).gaps).toContain('Remote, but only for people living in Michigan or Ohio');
  });
  it('a board’s own state stands, and other work is left as it was', () => {
    expect(toJob(raw('You must live in Ohio.', { locations: ['Remote, Texas'] }), today).states).toEqual(['TX']);
    const office = toJob(raw('You must live in Ohio.', { locations: ['Dallas, TX'], workplace: 'onsite' }), today);
    expect([office.location, (office.flags ?? 0) & FLAG.livesThere]).toEqual(['Dallas, TX', 0]);
  });
  it('a job only for people abroad leaves the US list', () => expect(toJob(raw('Candidates must reside in the Philippines.'), today).country).toBe('intl'));
});
