/**
 * Landing pages for search engines: one static page per common role ("Registered Nurse jobs") and per common
 * role in a city ("Registered Nurse jobs in Austin, TX" or "Remote Registered Nurse jobs"). Each lists the newest
 * matching roles from the same public index every visitor downloads, so nothing about a visitor is revealed.
 */
import { filtersFromQuery, matches, roleOf, type Job } from './shared.ts';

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

/** Page address, the list's own filter, and how the page is called, everywhere and in a city. */
const THEMES = {
  remote: { query: 'workplace=remote', title: () => 'Remote jobs', cities: false },
  'part-time': { query: 'type=part', title: (place: string) => `Part-time jobs${place && ` in ${place}`}`, cities: true },
  'no-experience': { query: 'noexp=1', title: (place: string) => `Jobs${place && ` in ${place}`} with no experience needed`, cities: true },
  'no-degree': { query: 'nodegree=1', title: (place: string) => `Jobs${place && ` in ${place}`} that don’t ask for a degree`, cities: true },
  internships: { query: 'type=intern', title: (place: string) => `Internships${place && ` in ${place}`}`, cities: true },
} as const;
export type ThemeKey = keyof typeof THEMES;
/** First path parts these pages use, which no role page may take. */
export const THEME_SLUGS = ['in', ...Object.keys(THEMES)];


export const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export const REMOTE = 'Remote';

/**
 * Picks the pages worth having: roles with at least `minRole` US or remote jobs (at most `maxRoles` of them),
 * and each such role's cities with at least `minPlace` jobs, at most `maxPages` pages in all.
 */
export function landings(all: Job[], opts: { minRole?: number; minPlace?: number; maxRoles?: number; maxPages?: number; reserved?: string[] } = {}): Landing[] {
  const { minRole = 10, minPlace = 5, maxRoles = 200, maxPages = 800 } = opts;
  const byRole = new Map<string, Job[]>();
  for (const j of all) {
    if (j.country === 'intl') continue;
    const r = roleOf(j.title);
    if (!r || !slug(r)) continue;
    const list = byRole.get(r);
    if (list) list.push(j);
    else byRole.set(r, [j]);
  }
  const roles = [...byRole.entries()].filter(([, js]) => js.length >= minRole).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])).slice(0, maxRoles);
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
  for (const [key, t] of Object.entries(THEMES) as Array<[ThemeKey, (typeof THEMES)[ThemeKey]]>) {
    const f = filtersFromQuery(`?${t.query}`);
    const jobs = us.filter((j) => matches(j, f, today));
    if (jobs.length < minTheme) continue;
    out.push({ path: `/jobs/${key}/`, role: '', place: '', jobs, theme: key });
    if (t.cities) for (const [place, js] of byPlace(jobs, minTheme, 60)) out.push({ path: `/jobs/${key}/${slug(place)}/`, role: '', place, jobs: js, theme: key });
  }
  const paths = new Set<string>();
  return out.filter((l) => !paths.has(l.path) && paths.add(l.path));
}

/** "Registered Nurse jobs in Austin, TX", "Remote Registered Nurse jobs", "Registered Nurse jobs". */
export function landingTitle(l: Pick<Landing, 'role' | 'place' | 'theme'>): string {
  if (l.theme === 'all') return `Jobs in ${l.place}`;
  if (l.theme) return THEMES[l.theme].title(l.place);
  if (l.place === REMOTE) return `Remote ${l.role} jobs`;
  return l.place ? `${l.role} jobs in ${l.place}` : `${l.role} jobs`;
}

/** The jobs-page address that shows the same roles with every filter available. */
export function landingQuery(l: Pick<Landing, 'role' | 'place' | 'theme'>): string {
  const p = new URLSearchParams(l.theme && l.theme !== 'all' ? THEMES[l.theme].query : '');
  if (l.role) p.set('role', l.role);
  if (l.place === REMOTE) p.set('workplace', 'remote');
  else if (l.place) p.set('place', l.place);
  p.set('sort', 'new');
  return `?${p.toString()}`;
}
