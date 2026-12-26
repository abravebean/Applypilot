import { countryOf } from '@applypilot/core/config/places.ts';
import type { IndexedJob } from '@applypilot/crawler/src/types.ts';
import { describe, expect, it } from 'vitest';
import { abroadByText, namesPlace, titleCityAbroad } from '../src/abroad.ts';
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

  it('a German title, a European job system, a "Ltd" or an "EMEA" title in a city abroad says it when the place doesn\u2019t', async () => {
    const [title, us] = ['Service Techniker (m/w/d)', `${FILL} We also have stores in the United States, with a 401(k).`];
    expect(await countries(raw('1', ['Witten, NW'], us, { title }), raw('2', ['Montfoort'], '', { ats: 'personio', board: 'personio:b' }), raw('3', ['Harwell'], FILL, { company: 'Refeyn Ltd', board: 'greenhouse:c' }), raw('4', ['Geneva'], us, { title: 'Account Executive - EMEA East', board: 'lever:d' }), raw('5', ['IN_Bangalore'], us, { board: 'lever:e' }))).toEqual(['intl', 'intl', 'intl', 'intl', 'intl']);
    // An American "Ltd" pays in dollars, and offers a 401(k).
    expect(await countries(raw('6', ['Harwell'], `${FILL} We offer a 401(k).`, { company: 'Armada Ltd', board: 'greenhouse:f' }), raw('7', ['Berlin, MD'], us, { title, board: 'greenhouse:g' }))).toEqual(['unknown', 'us']);
  });

  it('leads with the place whose state is known', async () => {
    const [job] = await toJobs([raw('1', ['Garth Rd I-10', 'Houston, TX'], `${FILL} We offer a 401(k).`)], '2026-12-23');
    expect(job!.location).toBe('Houston, TX');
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

  it('an employer with only jobs abroad has this one there too, whatever its fine print says', async () => {
    const there = Array.from({ length: 5 }, (_, i) => raw(`2${i}`, ['Giza, Egypt']));
    const last = async (j: IndexedJob, n = 5) => (await countries(...there.slice(0, n), j)).at(-1);
    expect(await last(raw('1', ['Millfield'], `${FILL} We are an equal opportunity employer.`))).toBe('intl');
    expect(await last(raw('1', ['Millfield'], `${FILL} We offer a 401(k).`))).toBe('unknown');
    expect(await last(raw('1', ['Millfield'], `${FILL} Pay: $18 an hour.`), 2)).toBe('unknown');
    // No place at all: only when the posting never speaks of the US, and never a remote job, which may be open to anyone.
    expect(await last(raw('1', [], FILL), 3)).toBe('intl');
    expect(await last(raw('1', [], `${FILL} We offer a 401(k).`))).toBe('unknown');
    expect(await last(raw('1', ['Remote'], FILL, { workplace: 'remote' }))).toBe('unknown');
    expect((await countries(...there, raw('3', ['Austin, TX']), raw('1', ['Millfield'], `${FILL} We offer a 401(k).`))).at(-1)).toBe('unknown');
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
    expect(at('Blainville, QC, CA')).toBe('intl');
    expect(at('Ontario, CA')).toBe('us');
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
  it('a job abroad that Greenhouse also files under a US office', async () => {
    // Each its own opening: under one title, the copy posted for the US would be the only one kept (see below).
    const job = (id: string, locations: string[], text = '', title = `Product Manager, Team ${id}`) => raw(`20${id}`, locations, `${FILL} ${text}`, { title, workplace: 'remote' });
    expect(
      await countries(
        job('1', ['Remote - Chile', 'US']),
        job('2', ['London, United Kingdom', 'Chicago', 'London', 'New York']),
        job('3', ['Toronto, Ontario', 'United States'], 'The range is $142,800 - $184,800 CAD.'),
      ),
    ).toEqual(['intl', 'intl', 'intl']);
    // It takes people here, pays in US dollars, or its own place names both.
    expect(
      await countries(
        job('4', ['Canada, Remote', 'United States, Remote'], 'This is a remote role based in the United States or Canada.'),
        job('5', ['Toronto, Ontario', 'United States'], 'The range is $115,000 - $150,000 USD.'),
        job('7', ['Austin, TX', 'London, United Kingdom']),
        job('9', ['Belgium', 'United States'], 'The salary range for this role is $130,000 - $190,000.'),
        job('8', ['Remote - Canada', 'US'], '', 'Account Executive, US'),
      ),
    ).toEqual(['mixed', 'mixed', 'mixed', 'mixed', 'mixed']);
    expect(await countries(job('6', ['Mexico, San Francisco', 'San Francisco']))).not.toEqual(['intl']);
  });
  it('a place that names no country, paid only in money from elsewhere', async () => {
    expect(await countries(raw('30', ['Warrington, Cheshire'], `${FILL} You will call shops across the UK and US. £35,000 a year.`), raw('31', ['Remote'], `${FILL} €45,000 a year. WHY WORK WITH US`, { workplace: 'remote' }))).toEqual(['intl', 'intl']);
    expect(
      await countries(raw('32', ['Remote'], `${FILL} Open to people in the US. €45,000 a year.`, { workplace: 'remote' }), raw('33', ['Roseland'], `${FILL} $20 an hour at a €2bn company.`), raw('34', ['Roseland'], `${FILL} We are a €2bn company in the US.`)),
    ).toEqual(['unknown', 'unknown', 'unknown']);
    // The title says where, whatever money the text talks about.
    expect(await countries(raw('35', ['Statistician Network'], `${FILL} Paid in GBP 20 a match.`, { title: 'Sports Data Collector - Brookings, South Dakota' }))).not.toEqual(['intl']);
  });
  it('a town abroad stays abroad when the posting mentions a US office', async () => {
    const office = `${FILL} Our offices are in London and the US. We are an equal opportunity employer.`;
    expect(
      await countries(raw('50', ['Guildford, Surrey'], `${office} $4bn in sales.`), raw('51', ['Manchester'], office), raw('52', ['Banbury, Oxfordshire'], `${FILL} Paid in $32 vouchers.`), raw('53', ['Baku'], office), raw('54', ['Panama City, Panama'], office)),
    ).toEqual(['intl', 'intl', 'intl', 'intl', 'intl']);
    // Pay in plain dollars, a state, or a town that is only American.
    expect(await countries(raw('55', ['Manchester'], `${FILL} $20 an hour in our Manchester, NH shop.`), raw('56', ['Middlebury'], office), raw('57', ['Panama City, FL'], office))).toEqual(['us', 'unknown', 'us']);
  });
  it('Georgia beside Poland and Ukraine is the country', async () => {
    expect(await countries(raw('40', ['Poland', 'Georgia', 'Ukraine'], FILL), raw('41', ['Georgia', 'Ontario, Canada'], FILL), raw('42', ['Georgia', 'Alabama'], FILL))).toEqual(['intl', 'mixed', 'us']);
  });
});

it('a title in other letters on a "Remote" job is for people elsewhere, unless the posting speaks of the US', async () => {
  expect(await countries(raw('a1', ['Remote'], '', { title: 'Վարորդ' }), raw('a2', ['Remote'], '', { title: 'Αρχιτέκτων BIM Expert' }))).toEqual(['intl', 'intl']);
  expect(await countries(raw('a3', ['Remote'], `${FILL} 401(k) match.`, { title: 'Russian Interpreter (Переводчик)' }), raw('a4', ['Remote'], '', { title: 'Μ Engineer' }))).not.toContain('intl');
});

it('work in another country is not listed in the recruiter’s own town', async () => {
  expect(await countries(raw('c1', ['Seattle, WA'], FILL, { title: 'Licensed Clinical Social Worker in Okinawa, Japan' }))).toEqual(['intl']);
  expect(await countries(raw('c2', ['Seattle, WA'], FILL, { title: 'Country Manager, Japan' }), raw('c3', ['Santa Fe, NM'], FILL, { title: 'Teacher in New Mexico' }))).toEqual(['us', 'us']);
  const listed = (ts: string[]) => countries(...ts.map((title, i) => raw(`d${i}`, ['San Diego, CA'], FILL, { title })));
  const there = ['Pharmacy Technician On Site Okinawa Japan', 'Labor and Delivery Registered Nurse Onsite in Misawa Japan', 'Clinical Psychologist On Site Iwakuni or Sasebo, Japan', 'Physical Therapist (Position Located at Kunsan Air Base, Republic of Korea)', 'Warehouse Specialist (Relocation to Djibouti)', 'Registered Nurse - Mental Health - Kadena, Japan - DHA Contract', 'Clinical Psychologist - Japan - DHA Contract', 'Port Engineer (Alexandria, Egypt)', 'Generator Technician (Overseas: Saudi Arabia)', 'Construction Technician (CST) - OCONUS', 'Mobile Engineer - Session Replay | Canada | Remote'];
  expect(await listed(there)).toEqual(there.map(() => 'intl'));
  const here = ['Server Systems Engineer 2 - OCONUS Alaska', 'Senior Customer Engineer - Brazil (US based)', 'Cook - Turkey Creek', 'Wedding Coordinator - Paris Chapel - Full Time', 'Special Education Teacher Poland, Bowdoin, Wales, ME', 'Operations Integrator - Sumter, SC, South Korea, HI', 'Network Engineer (Hybrid Cloud + OCONUS Connectivity)', 'Host - Mercado Little Spain'];
  expect(await listed(here)).toEqual(here.map(() => 'us'));
});

it('a "Video Editor (LATAM)" lives there; a "Sales Manager, LATAM" may live here', async () => {
  const US = `${FILL} Our team in the United States pays $4,000 a month.`;
  const remote = (id: string, title: string) => raw(id, ['Remote'], US, { title });
  const there = ['Digital Production Designer (LATAM)', 'Graphic Designer (Africa/Europe) (DTC)', 'Growth Lead - Europe (Fully remote, time zones UTC to UTC +1)', 'Non-US - Technical Product Owner', 'Business Development Representative (UK)'];
  expect(await countries(...there.map((t, i) => remote(`e${i}`, t)))).toEqual(there.map(() => 'intl'));
  expect(await countries(remote('e6', 'Regional Sales Manager - LATAM'), remote('e7', 'Clinical Trial Manager - EMEA'), remote('e8', 'Writer - Asia House, Dallas, TX'), remote('e9', 'Hmong: US - Based Interpreter and Non-US Based'))).not.toContain('intl');
});

it('a title that says where its people are settles a place that only says "Remote"', async () => {
  const remote = (id: string, title: string, text = FILL) => raw(id, ['Remote'], text, { title });
  expect(await countries(remote('b1', 'Staff Software Engineer (LatAm Only)'), remote('b2', 'Provider Engagement Specialist (Mexico)', `${FILL} Pay: $12 an hour.`), remote('b3', 'Principal Data Engineer - Canada'), remote('b4', 'Credentialing Analyst', `${FILL} Location: Philippines Only`))).toEqual(['intl', 'intl', 'intl', 'intl']);
  // A region's manager may well sit in the US; "GRC" is governance, not Greece; "US and Canada" takes people here.
  expect(await countries(remote('b5', 'Director of Growth, APAC', `${FILL} $203,000 - $285,000`), remote('b6', 'Security Engineer, GRC'), remote('b7', 'Enrollment Counselor - Remote (US and Canada)'), remote('b8', 'Account Manager - Ohio'))).not.toContain('intl');
});

describe('a title that names a city abroad', () => {
  it.each([
    ['Product Manager - London', ['New York, NY', 'London, United Kingdom']],
    ['Strategic Account Director - São Paulo', ['Remote (United States)']],
    ['(Toronto) RF Engineer, DAS and 5G', ['Remote']],
    ['Legal Counsel (Live Productions) Madrid based', ['New York, NY', 'Madrid, Spain']],
    ['Senior Support Engineer(Singapore; 12pm-9pm shift)', ['Remote - International']],
  ])('is there: %s', (title, locations) => expect(titleCityAbroad({ title, locations })).toBe(true));
  it.each([
    ['Cook - Vancouver', ['Vancouver, WA']],
    ['Crew Member - Dublin', ['Columbus, OH']],
    ['Assistant Teacher, Childtime on London Bridge Road', ['Virginia Beach, VA']],
    ['Partner Manager (Dublin, CA or USA Remote)', ['Dublin, CA', 'London, UK']],
    ['Slot Attendant (Paris LV)', ['Las Vegas, NV']],
  ])('is not: %s', (title, locations) => expect(titleCityAbroad({ title, locations })).toBe(false));
});

describe('one opening posted once for each country', () => {
  // Elastic's "Senior Product Manager" stood nine times under "United States": the copies for Portugal, Romania and Greece are
  // filed under the US office, and their shared text speaks of people "residing in the United States" and a 401(k).
  const SHARED = `${FILL} Benefits include a 401(k). Export rules apply to nationals residing in the United States.`;
  const title = { title: 'Senior Product Manager' };
  it('the copy whose own place is the US is the one shown here', async () => {
    const jobs = await toJobs(
      [raw('1', ['United States'], `${SHARED} Pay: $158,000 - $203,000 USD.`, title), raw('2', ['Portugal', 'United States'], `${SHARED} Pay: 71,200 - 92,400 EUR.`, title), raw('3', ['Romania', 'United States'], `${SHARED} Pay: 272,000 lei.`, title)],
      '2026-12-23',
    );
    expect(jobs.map((j) => j.country)).toEqual(['us', 'intl', 'intl']);
    expect(jobs[1]!.pay).toBeNull();
  });
  it('with no copy of its own for the US, a job abroad that takes people here stays', async () => {
    expect(await countries(raw('4', ['Portugal', 'United States'], `${SHARED} Pay: $158,000 - $203,000 USD.`, title), raw('5', ['United States'], SHARED, { title: 'Staff Engineer' }))).toEqual(['mixed', 'us']);
  });
  it('"Georgia" among copies for other countries is the country; among states it is the state', async () => {
    const t = { title: 'Senior Product Manager (Remote, Contract)', workplace: 'remote' as const };
    expect(await countries(raw('8', ['Georgia', 'US'], SHARED, t), raw('9', ['Armenia', 'US'], SHARED, t), raw('10', ['Estonia', 'US'], SHARED, t), raw('11', ['Latvia', 'US'], SHARED, t))).toEqual(['intl', 'intl', 'intl', 'intl']);
    expect(await countries(raw('12', ['Georgia', 'US'], SHARED, t), raw('13', ['Ohio', 'US'], SHARED, t), raw('14', ['Armenia', 'US'], SHARED, t), raw('15', ['Latvia', 'US'], SHARED, t))).toEqual(['us', 'us', 'intl', 'intl']);
  });
  it('another system’s second place is not an office', async () => {
    expect(await countries(raw('6', ['United States'], SHARED, { ...title, ats: 'lever', board: 'lever:acme' }), raw('7', ['Portugal', 'United States'], SHARED, { ...title, ats: 'lever', board: 'lever:acme' }))).toEqual(['us', 'mixed']);
  });
});

describe('a job abroad filed under a US office, with a US employer’s fine print', () => {
  const FINE = `${FILL} Benefits include a 401(k). We are an E-Verify company.`;
  const gh = (id: string, locations: string[], title: string, text = FINE) => raw(`40${id}`, locations, text, { title, workplace: 'remote' });
  it.each([
    [['Kouvola, Finland', 'Kouvola, Finland - DC'], 'Data Center Technician - Kouvola, Finland'],
    [['Cairo, Egypt', 'Cairo, Egypt (US Operations)'], 'Planning Engineer'],
    [['Remote - Canada', 'Remote - USA'], 'Senior Software Developer (R&D) - Canada'],
    [['London, England, United Kingdom', 'Los Angeles, CA'], 'MSOC Product Support Engineer (UK)'],
    [['Remote - EMEA', 'Remote - United States'], 'Incident Operations Commander - EMEA'],
  ])('%j "%s" is abroad', async (locations, title) => expect(await countries(gh('1', locations, title))).toEqual(['intl']));
  it('the text gives the job’s own place as its location', async () => {
    expect(await countries(gh('2', ['Lesser, Poland, Krakow', 'United States'], 'Senior Software Engineer', `${FINE}\nLocation: Lesser, Poland, Krakow`))).toEqual(['intl']);
  });
  it('Canadian dollars beside the names of US cities are not US pay', async () => {
    const text = `${FILL} In select locations (including Seattle WA and the San Francisco Bay Area CA), an alternate range may apply. The typical starting salary range for this role is: $154,000—$243,600 CAD`;
    expect(await countries(gh('3', ['Canada', 'United States'], 'Principal Software Developer', text))).toEqual(['intl']);
    expect(await countries(gh('4', ['Canada', 'United States'], 'Principal Software Developer', text.replace('CAD', 'USD')))).toEqual(['mixed']);
  });
  it.each([
    // The title names the US, the job's own place holds the US town too, or nothing but the fine print speaks.
    [['Remote - Canada', 'Remote - USA'], 'Account Executive, US or Canada'],
    [['Mexico, San Francisco', 'San Francisco'], 'Country Manager, Mexico'],
    [['Remote - Canada', 'San Francisco - SF9'], 'Manager II, Software Engineering'],
  ])('%j "%s" stays', async (locations, title) => expect(await countries(gh('5', locations, title))).not.toEqual(['intl']));
});

it('"Amsterdam, NH" is Noord-Holland, and an Arabic title under "Alexandria, United States" is not in Virginia', async () => {
  expect(await countries(raw('1', ['Amsterdam, NH'], FILL))).toEqual(['intl']);
  expect(await countries(raw('2', ['Manchester, NH'], FILL))).toEqual(['us']);
  const arabic = 'مطلوب اخصائي شؤون عاملين للعمل في مكتب الشركة '.repeat(6);
  expect(await countries(raw('3', ['Alexandria, United States'], arabic, { title: 'Personnel Specialist - أخصائي شؤون عاملين' }))).toEqual(['intl']);
  expect(await countries(raw('4', ['Dearborn, MI'], arabic, { title: 'Personnel Specialist - أخصائي شؤون عاملين' }))).toEqual(['us']);
});

it('a remote job paid in Australian dollars, or titled "UK - ...", is not in the US', async () => {
  const pays = `${FILL} Salary: $115,000 - $130,000 AUD per year, depending on experience.`;
  expect(await countries(raw('1', ['Remote'], pays, { title: 'Customer Success Manager', workplace: 'remote' }))).toEqual(['intl']);
  expect(await countries(raw('2', ['Remote'], FILL, { title: 'UK - Account Manager', workplace: 'remote' }))).toEqual(['intl']);
  expect(await countries(raw('3', ['Remote'], `${FILL} Salary: $115,000 - $130,000 per year in the US, $130,000 AUD in Australia.`, { title: 'Customer Success Manager', workplace: 'remote' }))).not.toEqual(['intl']);
});

it('a region, code or town that is only abroad settles it, whatever the American employer says of itself', async () => {
  const text = `${FILL} We are an equal opportunity employer in the United States.`;
  const abroad = ['Frankston, Victoria', 'GB', 'Wallingford, OX', 'St Helier, Jersey', 'Seef, 16, BH', '2720 Steels Ave W', 'León, Guanajuato'];
  expect(await countries(...abroad.map((l, i) => raw(String(i), [l], text)))).toEqual(abroad.map(() => 'intl'));
  const here = ['Victoria, TX', 'Victoria', 'Lebanon', 'Lebanon, NJ', 'Jersey City', 'GA', 'IL'];
  expect(await countries(...here.map((l, i) => raw(`1${i}`, [l], text)))).not.toContain('intl');
  expect(await countries(raw('2', ['Barrie'], text, { title: 'Associate Dentist – Barrie, ON' }), raw('4', ['Ontario, CA'], text, { title: 'Clerk - Ontario, CA' }))).toEqual(['intl', 'us']);
});
