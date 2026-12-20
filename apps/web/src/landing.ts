/**
 * Landing pages for search engines: one static page per common role ("Registered Nurse jobs") and per common
 * role in a city ("Registered Nurse jobs in Austin, TX" or "Remote Registered Nurse jobs"). Each lists the newest
 * matching roles from the same public index every visitor downloads, so nothing about a visitor is revealed.
 */
import { roleOf, type Job } from './shared.ts';

export interface Landing {
  /** Site path, like "/jobs/registered-nurse/austin-tx/". */
  path: string;
  role: string;
  /** City hub ("Austin, TX"), "Remote", or '' for the role page. */
  place: string;
  jobs: Job[];
}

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

/** "Registered Nurse jobs in Austin, TX", "Remote Registered Nurse jobs", "Registered Nurse jobs". */
export function landingTitle(l: Pick<Landing, 'role' | 'place'>): string {
  if (l.place === REMOTE) return `Remote ${l.role} jobs`;
  return l.place ? `${l.role} jobs in ${l.place}` : `${l.role} jobs`;
}

/** The jobs-page address that shows the same roles with every filter available. */
export function landingQuery(l: Pick<Landing, 'role' | 'place'>): string {
  const p = new URLSearchParams();
  p.set('role', l.role);
  if (l.place === REMOTE) p.set('workplace', 'remote');
  else if (l.place) p.set('place', l.place);
  p.set('sort', 'new');
  return `?${p.toString()}`;
}
