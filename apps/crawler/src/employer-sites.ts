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
}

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
};

export const employerSite = (host: string): EmployerSite | undefined => (Object.hasOwn(EMPLOYER_SITES, host) ? EMPLOYER_SITES[host] : undefined);
