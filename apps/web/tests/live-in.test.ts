import { describe, expect, it } from 'vitest';
import type { IndexedJob } from '@applypilot/crawler/src/types.ts';
import { fitReport } from '../src/fit.ts';
import { closedTo, hiresOnlyAbroad, mustLiveAbroad, mustLiveIn, openElsewhere, placesToLive } from '../src/live-in.ts';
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
    ['You must be a current resident of Colorado to be considered for this position.', 'Remote in Colorado only'],
    ['Candidates must reside in Southern California to support the restaurants', 'Remote in California only'],
    ['The hired candidate must reside in the Nashville, TN. Key Responsibilities', 'Nashville, TN'],
    ['YOU MUST RESIDE IN CHICAGO, AUSTIN OR SAN FRANCISCO!', 'Chicago, IL; Austin, TX; San Francisco, CA'],
    ['Must currently reside in an eligible state: California, Florida, or Ohio. Benefits', 'Remote in California, Florida or Ohio only'],
    ['This person can work remotely from any of the following states: California (CA), Colorado (CO)', 'Remote in California or Colorado only'],
    ['The job is remote, but requires you to be located in one of the following states: RI, CO, AZ', 'Remote in Arizona, Colorado or Rhode Island only'],
    ['Must reside in Washington, DC or Virginia', 'Remote in Washington, DC or Virginia only'],
    ['Must reside in one of the following states: ID, OR, WA', 'Remote in Idaho, Oregon or Washington only'],
    ['Applications from candidates residing outside of California, Colorado and New York will not be considered.', 'Remote in California, Colorado or New York only'],
    ['Candidates located outside of Texas are not eligible.', 'Remote in Texas only'],
    ['Applications from candidates outside the Washington, DC metropolitan area will not be considered.', null],
    ['Candidates outside of Texas are not eligible for relocation help.', null],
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

// 370 remote jobs said it only this way, and their pages said "Remote" and no more.
describe('remote, and the states stand in a row', () => {
  it.each([
    ['We can only employ people living in California, Texas, Florida or Ohio, with an existing right to work in the US.', 'CA FL OH TX'],
    ['Candidates residing in the following states will be considered for this role: AL, AZ, CT, DC, FL', 'AL AZ CT DC FL'],
    ['The following states are approved as remote work locations for this position: AR, AZ, CO, IN, OK\n- All other states are not in consideration.', 'AR AZ CO IN OK'],
    ['Eligible Hiring States: AL, AZ, CT, IL\nStep Off the Floor', 'AL AZ CT IL'],
    ['Approved States for Remote Work:\nAL, AZ, CA, and WI.\nAbout us', 'AL AZ CA WI'],
    ['We are currently hiring in these states:\n- Arizona\n- Colorado\n- Iowa\nBenefits\nTexas has none', 'AZ CO IA'],
    ['Location: Remote - New York, Texas, Pennsylvania\nReports to: Sales', 'NY PA TX'],
    ['We pay every one of us a yearly bonus, which grows with the company as long as you stay.\n- Must live full time in Florida, Georgia, Ohio, or Texas. You will answer calls.', 'FL GA OH TX'],
    ['- Based in Arizona, Florida, Texas or Wyoming\nWhy join us', 'AZ FL TX WY'],
    ['Candidates must reside in one of our five states to be considered: Texas, Oklahoma, Arkansas, Kansas, Missouri', 'AR KS MO OK TX'],
    ['Acme is approved to hire in Canada and 36 U.S. states, including Alabama, Arizona, California (excluding San Francisco), Colorado, Washington D.C., Iowa', 'AL AZ CA CO DC IA'],
    ['This remote position is open to people residing in Arizona, California, Colorado, the District of Colombia, Florida, and Georgia.', 'AZ CA CO DC FL GA'],
    ['The role is open to candidates residing in Massachusetts, Rhode Island, Connecticut\nIN THIS ROLE YOU WILL', 'CT MA RI'],
    ['United States: Alaska, Hawaii, Iowa\nCandidates must live in an eligible location.', 'AK HI IA'],
    ['This is a remote role in the DMV (DC/MD/VA).', 'DC MD VA'],
    ['This is a remote role for candidates based in either MO, IL, IN, or TX with 30 - 45% travel', 'IL IN MO TX'],
    ['Currently, Acme hires in Idaho, Utah, Texas, and Ohio for exempt roles and hires in Idaho, Utah, Texas, and Iowa for others.', 'IA ID OH TX UT'],
  ])('%s', (text, want) => expect(mustLiveIn(text)?.states.join(' ')).toBe(want));
  it.each([
    'For candidates in California, Colorado, New York and Illinois, the base pay is $130,000 to $145,000.',
    'CA, WA, NY, NJ, CT states: $118,750 - $150,000',
    'Zone 1 (New York, California, Washington): $200,600',
    'Territories: WA, OR, CA, NV, ID',
    'This role covers Michigan, Indiana, Ohio and Kentucky.',
    'We have offices in Illinois, Texas and Ohio and hire remote staff.',
    'Our remote employees serve patients in New York, New Jersey and Florida.',
    'Clinicians licensed in CA, MD, VA and TX are welcome to work remotely.',
    'The ideal candidate lives in Ohio, Texas or Iowa.',
    'Candidates in Texas, Utah, Georgia or Iowa are preferred.',
    'Candidates located in Washington, Oregon, Idaho, or surrounding states are encouraged to apply.',
    'US residents in Illinois, Nebraska, New Hampshire, and New Jersey are also excluded.',
    'We participate in E-Verify for employees in AL, GA, NC and SC.',
    'Remote employees come together in Phoenix, AZ, Louisville, KY, or Troy, MI.',
    'Notice to Arizona, Georgia, Indiana applicants: we do not hire smokers.',
    'Must reside in one of the following states, or a bordering state: AZ, NM, UT, NV.',
    'Territory includes:\n- United States: Montana, Wyoming, Colorado, Utah',
    'The role is remote, but is not eligible to be hired in CA, CT, NJ or NY.\n- Based in New York, New Jersey, Washington State, or California (outside of the San Francisco Bay area):\n$145,000',
    'The incumbent may be remote in any state other than Colorado; California; Connecticut; Montana, Maine',
    'We are currently NOT hiring in the following geographies, including but not limited to:\nStates: AK, CA, HI, MA, IL',
    'Preferred Qualifications (Major Plus)\n- Speaks Spanish\n- Resident of Georgia (GA), Maryland (MD), Kentucky (KY), or Mississippi',
    'We hire remote staff in the Bay Area, San Diego, Denver, Phoenix and the Mountain West (Idaho, Wyoming and Montana).',
    'A remote role for candidates near Austin TX, Seattle WA, Washington DC, San Francisco CA, or Boston MA.',
    'Candidates currently residing in the Northeast corridor (NY, NJ, CT, or the Greater Philadelphia area).',
    'Remote Nurse Care Manager - NY, NV, MI, MN\nAn active RN license in one of the following states required: NY, NV, MI, MN',
    'The estimated pay ranges for this role are as follows:\n- Based in Colorado, Hawaii, Illinois, or Maryland: $138,000 - $172,000',
    '- Based in New York, New Jersey, Washington State, or California (outside of the San Francisco Bay area): $145,000',
    'This information is only provided for candidates in California, Colorado, New York and Washington.',
    'We are currently set up to hire in California, Colorado, Connecticut, Florida, …',
    'You may work remotely from the states of AZ, CO, DC and IL with a preference for Phoenix. We may consider remote candidates in CA, FL, and MA.',
  ])('%s says nothing of the kind', (text) => expect(mustLiveIn(text)).toBeNull());
  it('a long line of capitals takes no time', () => {
    const at = performance.now();
    mustLiveIn(`Hiring in AL, AZ, CA ${'ABCDEFGH-'.repeat(4000)}! ${'Washington '.repeat(4000)}`);
    expect(performance.now() - at).toBeLessThan(500);
  });
});

describe('remote, but not in some states', () => {
  it.each([
    ['Remote applicants may not work from the following states: CA, HI or AK.', 'AK,CA,HI'],
    ['We currently do not hire in the following states: AK, HI, RI.', 'AK,HI,RI'],
    ['The following states/districts are excluded from this job ad: AK, CA, CO, CT, DC, DE', 'AK,CA,CO,CT,DC,DE'],
    ['Location: Remote (US, excluding California and New York)', 'CA,NY'],
    ['Remote - Anywhere in the U.S. except CA, NY, and NJ', 'CA,NJ,NY'],
    ['We are unable to hire residents of Colorado at this time.', 'CO'],
    ['We cannot consider applicants from: Alaska; Hawaii; Montana', 'AK,HI,MT'],
    ['Please note at this time, we are not accepting applications from candidates based in Alaska (AK), Connecticut (CT), and South Dakota (SD)', 'AK,CT,SD'],
    ['due to employment and tax compliance considerations, we are currently unable to hire employees in the following states: California, New York, Illinois, Oregon and Minnesota.', 'CA,IL,MN,NY,OR'],
    ['Acme cannot consider applicants who live in, or would work from, any of the following locations: California, Colorado, the District of Columbia, Hawaii', 'CA,CO,DC,HI'],
    ['This role is not eligible to be performed in California or New York. Up to 50% travel.', 'CA,NY'],
    ['The position may not be performed remotely from AK, CA, HI, or outside of the United States.', 'AK,CA,HI'],
    ['Acme is not currently considering candidates for this role in California, Seattle, or NYC.', 'CA'],
    ['we are currently unable to hire in the Quebec Province, Northern Ireland, and Hawaii.', 'HI'],
    ['not eligible to be hired in San Francisco, CA, Oakland, CA, or the surrounding areas.', ''],
    ['We are unable to hire residents of the following U.S. states at this time: California, Oregon, or Washington.', 'CA,OR,WA'],
    ['Team members can live and work anywhere in the United States, except Hawaii.', 'HI'],
    ['not hiring in the following geographies, including but not limited to States: AK, AZ, WA. Metro Areas: Denver', 'AK,AZ,WA'],
    ['we are unable to hire employees located in Quebec or Ontario Provinces, Alaska, Hawaii, Puerto Rico, Louisiana, and Oklahoma.', 'AK,HI,LA,OK'],
    ['This position is not eligible to be performed in Alaska, Mississippi, North Dakota, or the Virgin Islands.', 'AK,MS,ND'],
    ["We currently don't hire in California or New York metro", 'CA'],
    ['Not eligible for candidates residing in: MN, NH, NY, OK, OR, SD, VT', 'MN,NH,NY,OK,OR,SD,VT'],
    ['We are unable to accommodate remote work from Hawaii, Alaska or Puerto Rico at this time.', 'AK,HI'],
    ['open to candidates residing in the US except Alaska, Austin Metro, Boulder Metro, California, Chicago Metro, and Washington, D.C. Metro Area.', 'AK,CA'],
    ['open to candidates residing in the US except the San Francisco Bay Metro Area, NYC Metro Area, and Washington, D.C. Metro Area.', ''],
    ["What works in Kentucky won't necessarily work in Arizona", ''],
    ["we're open to remote providers who don't live in Austin, TX.", ''],
    ['Not for you if: You aren’t based in Texas or Georgia', ''],
    ['You do not need to be based in the Houston, TX area to apply', ''],
    ['Not required to live in GA or NY', ''],
    ['Health Worker certification (for states other than Ohio, and California, where it is required)', ''],
    ['The role is remote, except in New York (in office 4 days a week).', ''],
    ['We are unable to offer relocation assistance to California.', ''],
    ['The range for candidates located in California (excluding San Francisco Bay Area), Colorado, Illinois', ''],
    ['You are not licensed in Texas', ''],
    ['Must be based in the United States outside California.', ''],
    ['Candidates in California are not required to share their pay.', ''],
    ['Salary ranges are not available in Colorado.', ''],
    ['The work is remote. However, candidates from CA, CO, IL, MN, NJ, NY, OH, OR, or WA will not be considered.', 'CA,CO,IL,MN,NJ,NY,OH,OR,WA'],
    ['Applicants residing in California, New York or Washington are not eligible for this role.', 'CA,NY,WA'],
    ['Residents of California cannot be hired at this time.', 'CA'],
    ['Candidates from agencies in Texas will not be considered.', ''],
    ['Candidates in California are not eligible for the signing bonus.', ''],
    ['Applicants from California will not be considered for relocation help.', ''],
    ['Individuals in New York may not be asked about their pay history.', ''],
  ])('%s → %s', (text, want) => expect(closedTo(text).join()).toBe(want));
  it('says so when they are few, and counts the others when they are many', () => {
    expect(placesToLive(openElsewhere('We do not hire in California or New York.')!)).toEqual(['Remote, not in California or New York']);
    expect(placesToLive(openElsewhere('The following states are excluded: AK, CA, CO, CT, DC, DE')!)).toEqual(['Remote in 45 states only']);
    expect(openElsewhere('We hire everywhere.')).toBeNull();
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
    'Location: Open to freelancers based outside the U.S.', 'We are only hiring contractors located outside of the United States.', '🚨 Location: Remote — South Africa',
    'We are looking for an experienced account manager based in South Africa to own our key accounts.', 'CSG is seeking a Senior IT Specialist based in Argentina to serve as a core technical anchor.',
    'Interdependence is hiring a Content Writer based in Southeastern Europe to create polished content',
    'We are looking for a Senior Engineer based in Georgia (Tbilisi) to join our growing team'])('%s', (text) => expect(hiresOnlyAbroad(text)).toBe(true));
  it.each(['For candidates based in Brazil/Argentina, the estimated total compensation',
    'We have a strong preference for candidates based in Africa',
    'We are open to candidates based in Europe or in the Eastern time zone.',
    'open to candidates based in the US or Canada',
    'Location: Remote, United States',
    'Location: Remote (US or Canada)',
    'Location: Austin, TX',
    'We are looking for an account executive to grow our clients based in Germany.', 'We are seeking a Counsel based in San Francisco, who loves making deals', 'We are hiring a recruiter for our team based in India.',
    'We are looking for an engineer based in the US or Canada.', 'We are looking for an Account Executive based in Montreal, Toronto, Denver, Austin or Miami.',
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
    'We cannot hire people based outside the U.S.', '- Remote: open to strong candidates based outside the United States. $72,000 to $96,000 a year', 'If you are located outside the US, a visa is needed.', 'The role is also open to candidates based outside the US.', 'Location: Melbourne, FL'])('not: %s', (text) => expect(hiresOnlyAbroad(text)).toBe(false));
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
    expect(fitReport(ohio, null, me).gaps).toContain('Remote, but only in Michigan or Ohio');
  });
  it('a board’s own state stands, and other work is left as it was', () => {
    expect(toJob(raw('You must live in Ohio.', { locations: ['Remote, Texas'] }), today).states).toEqual(['TX']);
    const office = toJob(raw('You must live in Ohio.', { locations: ['Dallas, TX'], workplace: 'onsite' }), today);
    expect([office.location, (office.flags ?? 0) & FLAG.livesThere]).toEqual(['Dallas, TX', 0]);
  });
  it('a job in London stays there, whatever the text says of jobs in the US', () => {
    const text = 'For US-based roles open to remote work, you must live in one of these states: AL, AR, AZ, CO, FL.';
    expect(toJob(raw(text, { locations: ['United Kingdom - Remote'] }), today)).toMatchObject({ country: 'intl', states: [] });
  });
  it('a job only for people abroad leaves the US list', () => expect(toJob(raw('Candidates must reside in the Philippines.'), today).country).toBe('intl'));
});

describe('a job closed to a few states, on the site', () => {
  const posting = (locations: string[]): IndexedJob => ({ id: 'x', ats: 'greenhouse', company: 'Oakline', title: 'Support Specialist', url: 'https://example.com', locations, workplace: 'remote', description: 'You will answer customers by email. We do not hire in California or New York.', postedAt: '2026-12-20', firstSeen: '2026-12-20' }) as unknown as IndexedJob;
  it('says where not, is open to the others, and is not found under "California"', () => {
    const job = toJob(posting(['Remote (United States)']), '2026-12-26');
    expect(locationLabel(job)).toBe('Remote, not in California or New York');
    expect(job).toMatchObject({ country: 'us', workplace: 'remote', otherPlaces: [] });
    expect([job.states.length, job.states.includes('CA'), job.states.includes('OH'), (job.flags ?? 0) & FLAG.livesThere]).toEqual([49, false, true, FLAG.livesThere]);
    expect(matches(job, { ...DEFAULT_FILTERS, liveIn: 'CA' }, '2026-12-26')).toBe(false);
    expect(matches(job, { ...DEFAULT_FILTERS, liveIn: 'OH' }, '2026-12-26')).toBe(true);
    expect(matches(job, { ...DEFAULT_FILTERS, q: 'support california' }, '2026-12-26')).toBe(false);
    expect(shutOut(job, { states: ['CA'], near: '' } as unknown as MatchProfile)).toBe(true);
  });
  it('a job its board puts in one state stays there', () => {
    const job = toJob(posting(['Austin, TX', 'Remote (United States)']), '2026-12-26');
    expect([job.states, (job.flags ?? 0) & FLAG.livesThere]).toEqual([['TX'], 0]);
  });
});
