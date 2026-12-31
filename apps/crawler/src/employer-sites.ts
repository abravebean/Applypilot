import { disneyJob, walmartJob, type JobPostingData } from './sources/site-data.ts';

/**
 * Careers sites employers run themselves, for kinds of work the shared job systems hardly have: on Dec 25, 2026 the
 * whole crawl held 270 hair stylist jobs, 49 dog groomers and 184 bus drivers. Each was checked by hand: its robots.txt
 * allows its job pages and asks for no slower pace, its sitemap lists them, and each page carries schema.org JobPosting
 * data with a real posting day. Looked at and left out: Great Clips and the sites run on NLX (SCI, 24 Hour Fitness,
 * Cintas), whose pages hold no such data; Bath & Body Works, whose "posted" day is always today.
 */
export interface EmployerSite {
  /** The employer's name as the list shows it. */
  name: string;
  /** Its sitemap, or an index of sitemaps on the same host. */
  sitemap: string;
  /** Addresses of single jobs, in English; the first group is the job's own id. */
  job: RegExp;
  /** Brands with openings here: a job is listed under the first one its posting names. */
  brands?: readonly string[];
  /** Milliseconds between its pages, when it needs a slower pace than one a second. */
  everyMs?: number;
  /** Its US jobs of the last 60 days listed here at most: a chain with the same job in 9,000 stores would crowd out the rest. */
  most?: number;
  /** Its sitemap stops at its newest jobs, so one that is no longer named there may well be open. */
  newestOnly?: true;
  /** Reads its pages, when they carry a job's facts in a form of their own. */
  read?: (html: string) => JobPostingData | undefined;
}

/** Jobs of one big employer at most, and a page every two seconds: about three hours for the first read, a few new pages a day after it. */
const BIG = { most: 5000, everyMs: 2000 } as const;
/** Sites that answered 403 after some 50 pages a visit at two seconds a page, and after 10 at four: they get four pages a minute. */
const SLOWER = { most: 5000, everyMs: 15_000 } as const;
/** Careers sites built on the same three systems, whose sitemaps and addresses look alike. */
const phenom = (host: string, name: string, at: 'us' | 'global' = 'us', index = 'sitemap_index.xml', pace: typeof BIG | typeof SLOWER = BIG): [string, EmployerSite] => [
  host,
  { name, sitemap: `https://${host}/${at}/en/${index}`, job: new RegExp(String.raw`/${at}/en/job/([^/]+)/`), ...pace },
];
const radancy = (host: string, name: string, at: '' | 'en/' = ''): [string, EmployerSite] => [host, { name, sitemap: `https://${host}/${at}sitemap.xml`, job: /\/job\/[^/]+\/[^/]+\/\d+\/(\d+)$/, ...BIG }];
const paradox = (host: string, name: string): [string, EmployerSite] => [host, { name, sitemap: `https://${host}/sitemap.xml`, job: /^https:\/\/[^/]+\/[^/]+\/job\/([\w-]+)$/, ...BIG }];
const eightfold = (host: string, name: string, domain: string): [string, EmployerSite] => [
  host,
  { name, sitemap: `https://${host}/careers/sitemap.xml?domain=${domain}`, job: /\/careers\/job\/(\d+)-.*united-states/, ...BIG },
];

/**
 * The employers people look for by name (Dec 25, 2026): most were missing, because their Workday or own systems can't be
 * read. Of 200 tried, these allow their job pages in robots.txt and give each job's text, places and posting day. Left out:
 * Verizon (asks for a person), Gap (no job data in the page), Ross (most posting days are months ago), Home Depot and Wendy's (posting days from years ago), Spectrum
 * (one posting day for everything), Bank of America (its sitemap names a test site), Dick's (asks for ten seconds a page),
 * and Amazon, Costco, McDonald's, Best Buy, Google, Apple and Microsoft (no sitemap, or robots.txt says no).
 */
const WELL_KNOWN: ReadonlyArray<[string, EmployerSite]> = [
  // Shops.
  ['careers.walmart.com', { name: 'Walmart', sitemap: 'https://careers.walmart.com/sitemap.xml', job: /\/us\/en\/jobs\/([\w-]+)$/, brands: ["Sam's Club"], read: walmartJob, ...BIG }],
  ['corporate.target.com', { name: 'Target', sitemap: 'https://corporate.target.com/sitemapjob.xml', job: /\/jobs\/w\d+\/\d+\/([^/]+)$/, ...BIG }],
  phenom('jobs.cvshealth.com', 'CVS Health', 'us', 'sitemap_index.xml', SLOWER),
  phenom('talent.lowes.com', "Lowe's"),
  phenom('careers.dollartree.com', 'Dollar Tree', 'us', 'sitemap_index.xml', SLOWER),
  // Its shops go by other names, which people search for.
  phenom('jobs.tjx.com', 'TJX: TJ Maxx, Marshalls, HomeGoods', 'global', 'sitemap_index.xml', SLOWER),
  ['careers.kohls.com', { name: "Kohl's", sitemap: 'https://careers.kohls.com/stores/sitemap_index.xml', job: /\/job\/([^/]+)\//, ...SLOWER }],
  phenom('careers.michaels.com', 'Michaels'),
  ['jobs.walgreens.com', { ...radancy('jobs.walgreens.com', 'Walgreens', 'en/')[1], newestOnly: true }],
  radancy('careers.aldi.us', 'ALDI'),
  radancy('jobs.wegmans.com', 'Wegmans', 'en/'),
  paradox('careers.wholefoods.com', 'Whole Foods Market'),
  paradox('careers.nordstrom.com', 'Nordstrom'),
  paradox('careers.nike.com', 'Nike'),
  paradox('careers.7-eleven.com', '7-Eleven'),
  paradox('jobs.loves.com', "Love's Travel Stops"),
  phenom('careers.wawa.com', 'Wawa', 'us', 'sitemap_index.xml', SLOWER),
  // Food.
  eightfold('apply.starbucks.com', 'Starbucks', 'starbucks.com'),
  radancy('jobs.chipotle.com', 'Chipotle'),
  phenom('careers.panerabread.com', 'Panera Bread', 'global'),
  paradox('careers.compass-usa.com', 'Compass Group'),
  radancy('careers.sysco.com', 'Sysco', 'en/'),
  phenom('careers.usfoods.com', 'US Foods', 'us', 'sitemap_index.xml', SLOWER),
  // Parcels, security and fun.
  paradox('careers.fedex.com', 'FedEx'),
  phenom('www.jobs-ups.com', 'UPS', 'us', 'sitemap.xml'),
  ['jobs.aus.com', { ...radancy('jobs.aus.com', 'Allied Universal')[1], newestOnly: true }],
  radancy('jobs.sixflags.com', 'Six Flags'),
  ['www.disneycareers.com', { ...radancy('www.disneycareers.com', 'Disney', 'en/')[1], read: disneyJob }],
  phenom('careers.united.com', 'United Airlines', 'us', 'sitemap.xml'),
  // Banks and cards.
  radancy('www.capitalonecareers.com', 'Capital One'),
  radancy('jobs.citi.com', 'Citi'),
  phenom('careers.pnc.com', 'PNC', 'global', 'sitemap_index.xml', SLOWER),
  phenom('careers.truist.com', 'Truist'),
  phenom('careers.usbank.com', 'U.S. Bank', 'global', 'sitemap_index.xml', SLOWER),
  radancy('www.schwabjobs.com', 'Charles Schwab'),
  phenom('careers.mastercard.com', 'Mastercard', 'us', 'sitemap.xml'),
  // Health.
  radancy('www.kaiserpermanentejobs.org', 'Kaiser Permanente'),
  radancy('www.commonspirit.careers', 'CommonSpirit Health'),
  ['careers.unitedhealthgroup.com', { ...radancy('careers.unitedhealthgroup.com', 'UnitedHealth Group')[1], brands: ['Optum', 'UnitedHealthcare'] }],
  phenom('careers.humana.com', 'Humana', 'us', 'sitemap_index.xml', SLOWER),
  phenom('jobs.thecignagroup.com', 'The Cigna Group', 'us', 'sitemap.xml'),
  phenom('jobs.sutterhealth.org', 'Sutter Health', 'us', 'sitemap_index.xml', SLOWER),
  phenom('jobs.ascension.org', 'Ascension'),
  phenom('jobs.bswhealth.com', 'Baylor Scott & White Health'),
  phenom('www.jobs.abbott', 'Abbott', 'us', 'sitemap_index.xml', SLOWER),
  phenom('careers.lilly.com', 'Eli Lilly'),
  phenom('jobs.merck.com', 'Merck', 'us', 'sitemap.xml'),
  // Making things.
  radancy('jobs.boeing.com', 'Boeing'),
  phenom('careers.rtx.com', 'RTX', 'global'),
  eightfold('jobs.northropgrumman.com', 'Northrop Grumman', 'ngc.com'),
  radancy('careers.l3harris.com', 'L3Harris', 'en/'),
  phenom('jobs.baesystems.com', 'BAE Systems', 'global', 'sitemap_index.xml', SLOWER),
  phenom('careers.geaerospace.com', 'GE Aerospace', 'global', 'sitemap_index.xml', SLOWER),
  paradox('careers.gevernova.com', 'GE Vernova'),
  eightfold('careers.deere.com', 'John Deere', 'johndeere.com'),
  phenom('careers.toyota.com', 'Toyota', 'us', 'sitemap.xml'),
  phenom('careers.honda.com', 'Honda', 'us', 'sitemap.xml'),
  phenom('www.pgcareers.com', 'Procter & Gamble', 'us', 'sitemap.xml'),
  radancy('careers.chevron.com', 'Chevron'),
  // Tech, media and consulting.
  phenom('careers.adobe.com', 'Adobe', 'us', 'sitemap.xml'),
  phenom('careers.cisco.com', 'Cisco', 'global'),
  ['explore.jobs.netflix.net', { name: 'Netflix', sitemap: 'https://explore.jobs.netflix.net/careers/sitemap.xml?domain=netflix.com&microsite=netflix.com', job: /\/careers\/job\/(\d+)-.*united-states/, ...BIG }],
  phenom('careers.wbd.com', 'Warner Bros. Discovery', 'global', 'sitemap.xml'),
  radancy('jobs.comcast.com', 'Comcast'),
  ['www.accenture.com', { name: 'Accenture', sitemap: 'https://www.accenture.com/us-en/jobpostings-sitemap.xml', job: /\/us-en\/careers\/jobdetails\?id=([\w-]+)/, ...BIG }],
];

export const EMPLOYER_SITES: Readonly<Record<string, EmployerSite>> = {
  // Hair.
  'jobs.sportclips.com': {
    name: 'Sport Clips',
    sitemap: 'https://jobs.sportclips.com/feeds/xml-sitemap',
    job: /\/jobs\/details\/.+\/(\d+)$/,
    // At one page a second it answers about 36 a minute and sends the rest empty, with status 200.
    everyMs: 2000,
  },
  'careers.regiscorp.com': {
    name: 'Regis',
    sitemap: 'https://careers.regiscorp.com/sitemap.xml',
    // The same job is there in French too, under /fr/.
    job: /\.com\/[^/]+\/job\/([0-9A-F]{32})$/,
    brands: ['Supercuts', 'SmartStyle', 'Cost Cutters', 'First Choice Haircutters', "Rooster's Men's Grooming Center", 'Roosters', 'Holiday Hair'],
  },
  // Pet grooming, dog training and vet techs.
  'careers.petco.com': { name: 'Petco', sitemap: 'https://careers.petco.com/sitemap.xml', job: /\/job\/.+\/(\d+)$/ },
  // Trainers, instructors, lifeguards, massage, nails and hair.
  'careers.lifetime.life': { name: 'Life Time', sitemap: 'https://careers.lifetime.life/sitemap_index.xml', job: /\/job\/(R-\d+)\// },
  'careers.equinox.com': { name: 'Equinox', sitemap: 'https://careers.equinox.com/sitemap.xml', job: /\/job\/.+\/(\d+)$/ },
  // School bus drivers and aides.
  'jobs.firststudentinc.com': { name: 'First Student', sitemap: 'https://jobs.firststudentinc.com/sitemap.xml', job: /\/jobs\/view\/.+-US\/([0-9a-f]+)\/$/ },
  // Child care.
  'careers.brighthorizons.com': { name: 'Bright Horizons', sitemap: 'https://careers.brighthorizons.com/us/en/sitemap_index.xml', job: /\/us\/en\/job\/([^/]+)\// },
  // Corrections.
  'jobs.corecivic.com': { name: 'CoreCivic', sitemap: 'https://jobs.corecivic.com/us/en/sitemap.xml', job: /\/us\/en\/job\/([^/]+)\// },
  // Solar installers and electricians.
  'careers.sunrun.com': { name: 'Sunrun', sitemap: 'https://careers.sunrun.com/sitemap.xml', job: /\/job\/.+\/(\d+)$/ },
  ...Object.fromEntries(WELL_KNOWN),
};

export const employerSite = (host: string): EmployerSite | undefined => (Object.hasOwn(EMPLOYER_SITES, host) ? EMPLOYER_SITES[host] : undefined);
