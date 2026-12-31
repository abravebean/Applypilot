/**
 * Landing pages for search engines: one static page per common role ("Registered Nurse jobs") and per common
 * role in a city ("Registered Nurse jobs in Austin, TX" or "Remote Registered Nurse jobs"). Each lists the newest
 * matching roles from the same public index every visitor downloads, so nothing about a visitor is revealed.
 */
import type { Field } from '@applypilot/crawler/src/types.ts';
import { filtersFromQuery, isRankOnly, jobsMatching, roleOf, type Job } from './shared.ts';

export interface Landing {
  /** Site path, like "/jobs/registered-nurse/austin-tx/". */
  path: string;
  role: string;
  /** City hub ("Austin, TX"), "Remote", or '' for the role page. */
  place: string;
  jobs: Job[];
  /** A way of working people search for ("Part-time jobs in Dallas, TX"), instead of a role; 'all' is every job in the city. */
  theme?: ThemeKey | 'all';
}

interface Theme {
  /** The list's own filter that shows the same jobs. */
  query: string;
  title: (place: string) => string;
  /** At most this many cities get a page. */
  cities: number;
  /** A page for the remote ones too, when there are enough. */
  remote?: boolean;
}

export const REMOTE = 'Remote';
const CITIES = 60;
const SOME_CITIES = 15;
const inPlace = (place: string) => (place ? ` in ${place}` : '');

/**
 * Work people search for by a word employers' titles say in several ways: any of these titles counts, whole words, as
 * in the list's Role filter. "Warehouse jobs" are material handlers too, and a role page holds one title only.
 */
const titled = (name: string, ...titles: string[]): Theme => ({
  query: new URLSearchParams({ role: titles.join('|') }).toString(),
  title: (place) => (place === REMOTE ? `Remote ${/^[A-Z]{2}/.test(name) ? name : name.toLowerCase()} jobs` : `${name} jobs${inPlace(place)}`),
  cities: SOME_CITIES,
  remote: true,
});

/**
 * The same, among these kinds of work only. A title's word alone let 370 jobs "$20/hr" onto the HR page, SQL Server
 * engineers onto the restaurant one and bank managers onto the retail one.
 */
const among = (fields: readonly Field[], theme: Theme): Theme => ({ ...theme, query: `${theme.query}&${new URLSearchParams({ field: fields.join(',') })}` });

/** Page address, the list's own filter, and how the page is called, everywhere and in a city. */
const THEMES: Record<string, Theme> = {
  remote: { query: 'workplace=remote', title: () => 'Remote jobs', cities: 0 },
  'part-time': { query: 'type=part', title: (place) => `Part-time jobs${inPlace(place)}`, cities: CITIES },
  'no-experience': { query: 'noexp=1', title: (place) => `Jobs${inPlace(place)} with no experience needed`, cities: CITIES },
  'no-degree': { query: 'nodegree=1', title: (place) => `Jobs${inPlace(place)} that don’t ask for a degree`, cities: CITIES },
  internships: { query: 'type=intern', title: (place) => `Internships${inPlace(place)}`, cities: CITIES },
  'entry-level': { query: 'level=entry', title: (place) => `Entry level jobs${inPlace(place)}`, cities: CITIES },
  'remote-entry-level': { query: 'workplace=remote&level=entry', title: () => 'Remote entry level jobs', cities: 0 },
  'remote-part-time': { query: 'workplace=remote&type=part', title: () => 'Remote part-time jobs', cities: 0 },
  'remote-no-experience': { query: 'workplace=remote&noexp=1', title: () => 'Remote jobs with no experience needed', cities: 0 },
  'remote-no-degree': { query: 'workplace=remote&nodegree=1', title: () => 'Remote jobs that don’t ask for a degree', cities: 0 },
  contract: { query: 'type=contract', title: (place) => `Contract and temp jobs${inPlace(place)}`, cities: SOME_CITIES },
  'summer-internships': { query: 'type=intern&term=summer', title: (place) => `Summer internships${inPlace(place)}`, cities: SOME_CITIES },
  seasonal: titled('Seasonal', 'Seasonal'),
  'night-shift': { ...titled('Night shift'), query: 'shift=night' },
  weekend: { ...titled('Weekend'), query: 'shift=weekend' },
  'paid-training': { query: 'train=1', title: (place) => `Jobs${inPlace(place)} that train you`, cities: SOME_CITIES },
  'federal-government': { query: 'q=federal+government+jobs', title: (place) => `Federal government jobs${inPlace(place)}`, cities: CITIES },
  'hiring-now': { query: 'now=1', title: (place) => `Jobs${inPlace(place)} hiring right away`, cities: SOME_CITIES },
  apprenticeships: { ...titled('Apprentice', 'Apprentice', 'Apprenticeship'), title: (place) => `Apprenticeships${inPlace(place)}`, remote: false },
  warehouse: among(['trades', 'operations', 'hospitality', 'admin'], titled('Warehouse', 'Warehouse', 'Material Handler', 'Forklift', 'Order Picker', 'Order Selector', 'Package Handler')),
  retail: among(['sales', 'hospitality', 'support'], titled('Retail', 'Retail', 'Cashier', 'Sales Associate', 'Store Associate', 'Stocker')),
  'customer-service': among(['support', 'sales', 'hospitality', 'healthcare', 'admin'], titled('Customer service', 'Customer Service', 'Customer Support', 'Call Center')),
  'data-entry': titled('Data entry', 'Data Entry'),
  office: titled('Office', 'Administrative Assistant', 'Office Assistant', 'Office Manager', 'Receptionist'),
  restaurant: among(['hospitality'], titled('Restaurant', 'Restaurant', 'Server', 'Cook', 'Dishwasher', 'Bartender', 'Barista', 'Busser')),
  barista: titled('Barista', 'Barista'),
  hotel: among(['hospitality', 'trades'], titled('Hotel', 'Hotel', 'Front Desk', 'Room Attendant')),
  driver: among(['trades', 'hospitality'], titled('Driver', 'Driver')),
  'delivery-driver': titled('Delivery driver', 'Delivery Driver', 'Route Driver'),
  'truck-driver': among(['trades'], titled('Truck driver', 'Truck Driver', 'CDL')),
  cleaning: among(['trades', 'hospitality', 'healthcare', 'education'], titled('Cleaning', 'Cleaner', 'Housekeeper', 'Housekeeping', 'Janitor', 'Custodian')),
  construction: among(['trades', 'engineering', 'product', 'operations'], titled('Construction', 'Construction', 'Carpenter', 'Roofer', 'Concrete')),
  electrician: among(['trades', 'engineering'], titled('Electrician', 'Electrician')),
  hvac: among(['trades', 'engineering', 'product'], titled('HVAC', 'HVAC')),
  plumbing: among(['trades', 'engineering', 'product'], titled('Plumbing', 'Plumber', 'Plumbing')),
  welding: among(['trades', 'engineering'], titled('Welding', 'Welder', 'Welding')),
  mechanic: titled('Mechanic', 'Mechanic', 'Automotive Technician', 'Diesel Technician'),
  maintenance: among(['trades', 'engineering', 'operations'], titled('Maintenance', 'Maintenance')),
  manufacturing: among(['trades', 'engineering', 'operations', 'qa', 'hospitality'], titled('Manufacturing', 'Manufacturing', 'Production', 'Machine Operator', 'Assembler')),
  'security-guard': titled('Security guard', 'Security Guard', 'Security Officer'),
  landscaping: among(['trades', 'engineering', 'design'], titled('Landscaping', 'Landscaper', 'Landscaping', 'Landscape', 'Groundskeeper')),
  nursing: among(['healthcare', 'education'], titled('Nursing', 'Nurse', 'Nursing', 'RN', 'LPN', 'LVN')),
  cna: titled('CNA', 'CNA', 'Nursing Assistant', 'Nurse Aide'),
  caregiver: among(['healthcare'], titled('Caregiver', 'Caregiver', 'Home Health Aide', 'Direct Support Professional')),
  'medical-assistant': titled('Medical assistant', 'Medical Assistant'),
  dental: among(['healthcare'], titled('Dental', 'Dental')),
  pharmacy: among(['healthcare'], titled('Pharmacy', 'Pharmacy', 'Pharmacist')),
  'social-worker': titled('Social worker', 'Social Worker'),
  teacher: among(['education', 'healthcare'], titled('Teacher', 'Teacher')),
  'child-care': among(['education', 'healthcare'], titled('Child care', 'Child Care', 'Childcare', 'Daycare', 'Preschool', 'Nanny')),
  accounting: among(['finance', 'admin', 'healthcare'], titled('Accounting', 'Accountant', 'Accounting', 'Bookkeeper')),
  'human-resources': among(['people'], titled('HR', 'Human Resources', 'HR', 'Recruiter')),
  cybersecurity: among(['security', 'it', 'operations'], titled('Cybersecurity', 'Cybersecurity', 'Cyber Security', 'Security Analyst', 'Security Engineer')),
  'it-support': titled('IT support', 'IT Support', 'Help Desk', 'Desktop Support', 'Service Desk'),
  'data-analyst': titled('Data analyst', 'Data Analyst'),
  'social-media': titled('Social media', 'Social Media'),
  writing: among(['marketing', 'healthcare', 'design'], titled('Writing', 'Writer', 'Copywriter', 'Editor')),
  'graphic-design': titled('Graphic design', 'Graphic Designer', 'Graphic Design'),
  paralegal: titled('Paralegal', 'Paralegal', 'Legal Assistant'),
};
export type ThemeKey = string;
/** First path parts these pages use, which no role page may take. */
export const THEME_SLUGS = ['in', ...Object.keys(THEMES)];
/** The plain searches first: how to work, before what work. */
export const isPlainSearch = (key: string) => !THEMES[key]?.query.startsWith('role=');

export const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/**
 * A rank with no work in it ("Director", "Senior Manager") that nobody looks for by itself. A store manager is a job.
 */
const noJob = (role: string) => isRankOnly(role) && !/^(?:assistant |associate )?(?:store|general|branch|shift|district|regional|restaurant) |^team member$|^executive (?:director|assistant)$/i.test(role);

/** A hundred ads under one title from one or two employers ("T-Mobile", "Aerie"): their name for it, not a search. */
const oneChain = (jobs: Job[]) => jobs.length >= 100 && new Set(jobs.map((j) => j.company)).size < 3;

/**
 * Picks the pages worth having: roles with at least `minRole` US or remote jobs (at most `maxRoles` of them),
 * and each such role's cities with at least `minPlace` jobs, at most `maxPages` pages in all.
 */
export function landings(all: Job[], opts: { minRole?: number; minPlace?: number; maxRoles?: number; maxPages?: number; reserved?: string[] } = {}): Landing[] {
  const { minRole = 10, minPlace = 5, maxRoles = 200, maxPages = 3000 } = opts;
  const byRole = new Map<string, Job[]>();
  for (const j of all) {
    if (j.country === 'intl') continue;
    const r = roleOf(j.title);
    if (!r || !slug(r)) continue;
    const list = byRole.get(r);
    if (list) list.push(j);
    else byRole.set(r, [j]);
  }
  const roles = [...byRole.entries()].filter(([r, js]) => js.length >= minRole && !noJob(r) && !oneChain(js)).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])).slice(0, maxRoles);
  const out: Landing[] = [];
  const subs: Landing[] = [];
  const seen = new Set<string>(opts.reserved ?? []);
  for (const [role, js] of roles) {
    const rs = slug(role);
    if (seen.has(rs)) continue; // "C++ Engineer" and "C Engineer" share a slug: the bigger role keeps it
    seen.add(rs);
    out.push({ path: `/jobs/${rs}/`, role, place: '', jobs: js });
    const byPlace = new Map<string, Job[]>();
    for (const j of js) {
      for (const p of new Set([j.place, ...j.otherPlaces, j.workplace === 'remote' ? REMOTE : ''])) {
        if (!p) continue;
        const list = byPlace.get(p);
        if (list) list.push(j);
        else byPlace.set(p, [j]);
      }
    }
    for (const [place, pjs] of byPlace) if (pjs.length >= minPlace && slug(place)) subs.push({ path: `/jobs/${rs}/${slug(place)}/`, role, place, jobs: pjs });
  }
  subs.sort((a, b) => b.jobs.length - a.jobs.length || a.path.localeCompare(b.path));
  const paths = new Set(out.map((l) => l.path));
  for (const s of subs) {
    if (out.length >= maxPages) break;
    if (paths.has(s.path)) continue;
    paths.add(s.path);
    out.push(s);
  }
  return out.slice(0, maxPages);
}

/**
 * Pages for the plain searches: every job in a city ("Jobs in Dallas, TX"), and each theme across the country and in the
 * cities with enough of them. A page holds exactly what its filter link shows.
 */
export function themePages(all: Job[], today: string, opts: { minCity?: number; minTheme?: number; maxCities?: number } = {}): Landing[] {
  const { minCity = 30, minTheme = 10, maxCities = 250 } = opts;
  const us = all.filter((j) => j.country !== 'intl');
  const byPlace = (jobs: Job[], min: number, max: number) => {
    const places = new Map<string, Job[]>();
    for (const j of jobs) {
      for (const p of new Set([j.place, ...j.otherPlaces])) {
        const list = places.get(p);
        if (list) list.push(j);
        else if (p) places.set(p, [j]);
      }
    }
    return [...places].filter(([p, js]) => js.length >= min && slug(p)).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])).slice(0, max);
  };
  const out: Landing[] = byPlace(us, minCity, maxCities).map(([place, jobs]) => ({ path: `/jobs/in/${slug(place)}/`, role: '', place, jobs, theme: 'all' }));
  for (const [key, t] of Object.entries(THEMES)) {
    const f = filtersFromQuery(`?${t.query}`);
    const jobs = jobsMatching(us, f, today);
    if (jobs.length < minTheme) continue;
    out.push({ path: `/jobs/${key}/`, role: '', place: '', jobs, theme: key });
    const away = t.remote ? jobs.filter((j) => j.workplace === 'remote') : [];
    if (away.length >= minTheme) out.push({ path: `/jobs/${key}/remote/`, role: '', place: REMOTE, jobs: away, theme: key });
    if (t.cities) for (const [place, js] of byPlace(jobs, minTheme, t.cities)) out.push({ path: `/jobs/${key}/${slug(place)}/`, role: '', place, jobs: js, theme: key });
  }
  const paths = new Set<string>();
  return out.filter((l) => !paths.has(l.path) && paths.add(l.path));
}

/** "Registered Nurse jobs in Austin, TX", "Remote Registered Nurse jobs", "Registered Nurse jobs". */
export function landingTitle(l: Pick<Landing, 'role' | 'place' | 'theme'>): string {
  if (l.theme === 'all') return `Jobs in ${l.place}`;
  if (l.theme) return THEMES[l.theme]!.title(l.place);
  if (l.place === REMOTE) return `Remote ${l.role} jobs`;
  return l.place ? `${l.role} jobs in ${l.place}` : `${l.role} jobs`;
}

/** The jobs-page address that shows the same roles with every filter available. */
export function landingQuery(l: Pick<Landing, 'role' | 'place' | 'theme'>): string {
  const p = new URLSearchParams(l.theme && l.theme !== 'all' ? THEMES[l.theme]!.query : '');
  if (l.role) p.set('role', l.role);
  if (l.place === REMOTE) p.set('workplace', 'remote');
  else if (l.place) p.set('place', l.place);
  p.set('sort', 'new');
  return `?${p.toString()}`;
}
