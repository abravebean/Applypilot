import { seedKey, type Seed } from './types.ts';

/**
 * Company job boards come from links in public, community-kept job lists on GitHub. Only the board
 * address is taken from them (which company uses which job system); the jobs themselves are read from
 * the company's own board.
 */
export const SEED_LISTS = [
  'SimplifyJobs/New-Grad-Positions/dev/.github/scripts/listings.json',
  'SimplifyJobs/Summer2027-Internships/dev/.github/scripts/listings.json',
  'SimplifyJobs/Summer2026-Internships/dev/.github/scripts/listings.json',
  'SimplifyJobs/Summer2025-Internships/dev/.github/scripts/listings.json',
  'vanshb03/Summer2026-Internships/dev/.github/scripts/listings.json',
  'vanshb03/New-Grad-2027/dev/README.md',
  'zapplyjobs/Internships-2027/main/README.md',
  'zapplyjobs/New-Grad-Jobs-2027/main/README.md',
  'zapplyjobs/underclassmen-internships/main/README.md',
  'speedyapply/2026-SWE-College-Jobs/main/README.md',
  'speedyapply/2026-AI-College-Jobs/main/README.md',
  'negarprh/Canadian-Tech-Internships-2027/main/README.md',
  'zshah101/Automated-List-Of-Summer-2027-and-Fall-2026-Tech-Internships/main/README.md',
  'workopia/US-New-Grad-Internship-Jobs/main/README.md',
  'jaegeral/companies-hiring-security-remote/master/README.md',
  'remote-es/remotes/master/README.md',
].map((p) => `https://raw.githubusercontent.com/${p}`);

/** Path segments that are not board names ("boards.greenhouse.io/embed/job_app?for=x" is handled separately). */
const NOT_A_BOARD = new Set(['embed', 'j', 'jobs', 'v1', 'api', 'careers', 'job_app', 'oneclick-ui', 'share', 'job', 'apply', 'en-us', 'en', 'search', 'login', 'details', 'www', 'app', 'docs', 'support', 'blog', 'help',
  // BambooHR's own sites, not company boards.
  'marketplace', 'partners', 'status', 'staticfe', 'images', 'get', 'learn', 'go', 'community', 'developers', 'documentation', 'info', 'resources',
  // Breezy's and Personio's own sites.
  'developer', 'developers', 'blog', 'pricing', 'hrdocs', 'support', 'status', 'static', 'cdn',
  // Gem's, Teamtailor's and JazzHR's own sites.
  'partner', 'partners', 'assets', 'media', 'mail', 'email', 'admin', 'login',
  // iSolved's own.
  'feeds', 'feed']);

const PATTERNS: Array<[Seed['ats'], RegExp]> = [
  ['greenhouse', /(?:job-)?boards(?:\.eu)?\.greenhouse\.io\/(?:embed\/job_app\?for=)?([a-z0-9_-]+)/gi],
  ['greenhouse', /greenhouse\.io\/embed\/job_app\?for=([a-z0-9_-]+)/gi],
  ['lever', /jobs\.lever\.co\/([a-z0-9_.-]+)/gi],
  ['ashby', /jobs\.ashbyhq\.com\/([a-z0-9_.%-]+)/gi],
  ['smartrecruiters', /(?:jobs|careers)\.smartrecruiters\.com\/([a-z0-9_-]+)/gi],
  ['workable', /apply\.workable\.com\/([a-z0-9_-]+)/gi],
  ['recruitee', /\b([a-z0-9][a-z0-9-]{0,62})\.recruitee\.com\b/gi],
  ['bamboohr', /\b([a-z0-9][a-z0-9-]{0,62})\.bamboohr\.com\b/gi],
  ['breezy', /\b([a-z0-9][a-z0-9-]{0,62})\.breezy\.hr\b/gi],
  ['gem', /jobs\.gem\.com\/([a-z0-9_-]+)/gi],
  ['teamtailor', /\b([a-z0-9][a-z0-9-]{0,62})\.teamtailor\.com\b/gi],
  ['paylocity', /recruiting\.paylocity\.com\/recruiting\/jobs\/all\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})/gi],
  ['applitrack', /\bapplitrack\.com\/([a-z0-9][a-z0-9_-]{0,59})\/onlineapp\b/gi],
  ['jazzhr', /\b([a-z0-9][a-z0-9-]{0,62})\.applytojob\.com\b/gi],
];
/** Personio career sites: <company>.jobs.personio.de or .com. The host is kept, since the two are separate sites. */
const PERSONIO = /\b([a-z0-9][a-z0-9-]{0,62})\.jobs\.personio\.(de|com)\b/gi;
/** iSolved careers sites, on its own address or the one from when it was ApplicantPro. */
const ISOLVED = /\b([a-z0-9][a-z0-9-]{0,62})\.(isolvedhire|applicantpro)\.com\b/gi;
const WORKDAY = /([a-z0-9-]+)\.(wd\d+)\.myworkdayjobs\.com\/(?:[a-z]{2}-[a-z]{2}\/)?([a-z0-9_-]+)/gi;

/**
 * Oracle's careers sites: <employer's code>.fa.<region>.oraclecloud.com/hcmUI/CandidateExperience/en/sites/<site>.
 * Test copies of a site ("acme-test.fa…") hold old or made-up jobs.
 */
const ORACLE = /\b([a-z0-9-]+(?:\.[a-z0-9-]+){1,4})\.oraclecloud\.com(?::443)?\/hcmui\/candidateexperience\/[a-z-]+\/sites\/([a-z0-9_-]{1,60})/gi;
const ORACLE_TEST = /-(dev|test|uat|stg|stage|staging|sandbox)\d*[-.]/;
const MAX_SITES = 6;
export const joinSites = (a: readonly string[] = [], b: readonly string[] = []): string[] => {
  const out = [...a];
  for (const s of b) if (out.length < MAX_SITES && !out.some((x) => x.toLowerCase() === s.toLowerCase())) out.push(s);
  return out;
};

/**
 * Hireology numbers its jobs in the order they are posted. Numbers below this one were posted before November 2026
 * and are never read: about 7 in 10 of its open listings, some from 2022.
 */
export const HIREOLOGY_FIRST_RECENT = 2_900_000;

/** Hireology's boards that have a recent job, from the sitemap its careers site publishes (named in its robots.txt). */
export function hireologySeeds(sitemap: string): Seed[] {
  const boards = new Set<string>();
  for (const m of sitemap.matchAll(/\/\/careers\.hireology\.com\/([a-z0-9][a-z0-9_-]{0,99})\/(\d+)\//gi)) if (Number(m[2]) >= HIREOLOGY_FIRST_RECENT) boards.add(m[1]!.toLowerCase());
  return [...boards].map((slug) => ({ ats: 'hireology', slug }));
}

/** An address part as text; '' when it is malformed ("caf%E9"), so one bad link never stops a whole read. */
export function decoded(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return '';
  }
}

/** Every board linked from a piece of text, with the company name when the caller knows it. */
export function seedsFromText(text: string, name?: string): Seed[] {
  const out: Seed[] = [];
  for (const [ats, re] of PATTERNS) {
    re.lastIndex = 0;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      const slug = decoded(m[1]!).toLowerCase().replace(/\.+$/, '');
      if (!slug || NOT_A_BOARD.has(slug) || slug.length > 60) continue;
      out.push({ ats, slug, ...(name ? { name } : {}) });
    }
  }
  PERSONIO.lastIndex = 0;
  for (let m = PERSONIO.exec(text); m; m = PERSONIO.exec(text)) {
    const slug = m[1]!.toLowerCase();
    if (NOT_A_BOARD.has(slug) || slug.length > 60) continue;
    out.push({ ats: 'personio', slug, host: `${slug}.jobs.personio.${m[2]!.toLowerCase()}`, ...(name ? { name } : {}) });
  }
  ORACLE.lastIndex = 0;
  for (let m = ORACLE.exec(text); m; m = ORACLE.exec(text)) {
    const slug = m[1]!.toLowerCase();
    if (!ORACLE_TEST.test(`${slug}.`)) out.push({ ats: 'oracle', slug, sites: [m[2]!], ...(name ? { name } : {}) });
  }
  ISOLVED.lastIndex = 0;
  for (let m = ISOLVED.exec(text); m; m = ISOLVED.exec(text)) {
    const slug = m[1]!.toLowerCase();
    if (!NOT_A_BOARD.has(slug)) out.push({ ats: 'isolved', slug, host: `${slug}.${m[2]!.toLowerCase()}.com`, ...(name ? { name } : {}) });
  }
  WORKDAY.lastIndex = 0;
  for (let m = WORKDAY.exec(text); m; m = WORKDAY.exec(text)) {
    const tenant = m[1]!.toLowerCase();
    const site = m[3]!;
    if (NOT_A_BOARD.has(site.toLowerCase())) continue;
    out.push({ ats: 'workday', slug: `${tenant}/${site}`, host: `${tenant}.${m[2]!.toLowerCase()}.myworkdayjobs.com`, ...(name ? { name } : {}) });
  }
  return out;
}

/** Simplify-style listings.json: one entry per job with company_name and url. */
export function seedsFromListings(data: unknown): Seed[] {
  if (!Array.isArray(data)) return [];
  const out: Seed[] = [];
  for (const item of data as Array<{ url?: unknown; company_name?: unknown }>) {
    if (typeof item?.url !== 'string') continue;
    const name = typeof item.company_name === 'string' ? item.company_name.trim() : undefined;
    out.push(...seedsFromText(item.url, name || undefined));
  }
  return out;
}

/** One seed per board; a named seed wins over an unnamed one; the most common name wins among names. */
export function mergeSeeds(...lists: Seed[][]): Seed[] {
  const byKey = new Map<string, { seed: Seed; names: Map<string, number> }>();
  for (const s of lists.flat()) {
    // Workday site names keep their case in URLs, but tenants and boards are case-insensitive.
    const key = seedKey(s);
    let e = byKey.get(key);
    if (!e) {
      e = { seed: { ats: s.ats, slug: s.slug, ...(s.host ? { host: s.host } : {}) }, names: new Map() };
      byKey.set(key, e);
    }
    if (s.sites) e.seed.sites = joinSites(e.seed.sites, s.sites);
    if (s.name) e.names.set(s.name, (e.names.get(s.name) ?? 0) + 1);
  }
  return [...byKey.values()]
    .map(({ seed, names }) => {
      const best = [...names.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0];
      return best ? { ...seed, name: best } : seed;
    })
    .sort((a, b) => seedKey(a).localeCompare(seedKey(b)));
}
