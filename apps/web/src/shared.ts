/**
 * The jobs index the site ships to browsers, and everything the jobs page does with it: decode, filter,
 * count, sort and match. Pure functions, shared by the build (server-rendered first page) and the browser.
 */
import { FIELD_LABELS } from '@applypilot/crawler/src/classify.ts';
import type { Field, Level, Workplace } from '@applypilot/crawler/src/types.ts';

export { FIELD_LABELS };
export const FIELDS = Object.keys(FIELD_LABELS) as Field[];
export const LEVEL_LABELS: Record<Level, string> = { intern: 'Internship', entry: 'Entry level', mid: 'Mid level', senior: 'Senior', lead: 'Lead & manager' };
export const WORKPLACE_LABELS: Record<Workplace, string> = { remote: 'Remote', hybrid: 'Hybrid', onsite: 'Onsite' };

export interface Job {
  id: string;
  title: string;
  company: string;
  /** First location as the board wrote it, or '' when unknown. */
  location: string;
  /** Number of other locations. */
  moreLocations: number;
  states: string[];
  country: 'us' | 'intl' | 'mixed' | 'unknown';
  workplace: Workplace;
  field: Field;
  level: Level;
  pay: { min: number; max: number; period: 'year' | 'hour' } | null;
  /** yyyy-mm-dd, or '' when the board gives no date and the index can't vouch for one. */
  posted: string;
  skills: string[];
  yearsMin: number | null;
  /** City hub ("Austin, TX") the first location names, or ''. */
  place: string;
}

/** Column order of one job row in index.json; keep in step with encodeJob/decodeJob. */
type Row = [string, string, number, string, number, string, number, string, string, string, number, number, number, number, string, number, number];
const COUNTRIES = ['us', 'intl', 'mixed', 'unknown'] as const;
const WP: Record<Workplace, string> = { remote: 'r', hybrid: 'h', onsite: 'o' };
const WP_BACK: Record<string, Workplace> = { r: 'remote', h: 'hybrid', o: 'onsite' };

export interface IndexFile {
  v: 1;
  /** Day the index was built (yyyy-mm-dd). */
  day: string;
  companies: string[];
  places: string[];
  jobs: Row[];
}

const DAY = 86_400_000;
const dayNum = (d: string) => (d ? Math.round(Date.parse(`${d}T00:00:00Z`) / DAY) : -1);
const numDay = (n: number) => (n < 0 ? '' : new Date(n * DAY).toISOString().slice(0, 10));

export function encodeIndex(jobs: Job[], day: string): IndexFile {
  const companies: string[] = [];
  const companyIdx = new Map<string, number>();
  const places: string[] = [];
  const placeIdx = new Map<string, number>();
  const idx = (map: Map<string, number>, list: string[], v: string) => {
    let i = map.get(v);
    if (i === undefined) {
      i = list.length;
      list.push(v);
      map.set(v, i);
    }
    return i;
  };
  const rows: Row[] = jobs.map((j) => [
    j.id,
    j.title,
    idx(companyIdx, companies, j.company),
    j.location,
    j.moreLocations,
    j.states.join(' '),
    COUNTRIES.indexOf(j.country),
    WP[j.workplace],
    j.field,
    j.level,
    j.pay?.min ?? 0,
    j.pay?.max ?? 0,
    j.pay ? (j.pay.period === 'year' ? 1 : 2) : 0,
    dayNum(j.posted),
    j.skills.join('|'),
    j.yearsMin ?? -1,
    j.place ? idx(placeIdx, places, j.place) : -1,
  ]);
  return { v: 1, day, companies, places, jobs: rows };
}

export function decodeIndex(file: IndexFile): Job[] {
  return file.jobs.map((r) => ({
    id: r[0],
    title: r[1],
    company: file.companies[r[2]] ?? '',
    location: r[3],
    moreLocations: r[4],
    states: r[5] ? r[5].split(' ') : [],
    country: COUNTRIES[r[6]] ?? 'unknown',
    workplace: WP_BACK[r[7]] ?? 'onsite',
    field: r[8] as Field,
    level: r[9] as Level,
    pay: r[12] ? { min: r[10], max: r[11], period: r[12] === 1 ? 'year' : 'hour' } : null,
    posted: numDay(r[13]),
    skills: r[14] ? r[14].split('|') : [],
    yearsMin: r[15] < 0 ? null : r[15],
    place: r[16] >= 0 ? (file.places[r[16]] ?? '') : '',
  }));
}

/** "Austin, TX, United States" → "Austin, TX" when the location names a US city and state. */
export function hubOf(location: string, states: string[]): string {
  if (states.length !== 1) return '';
  const m = /^\s*([A-Za-z .'-]{2,40}?),\s*([A-Z]{2})\b/.exec(location);
  if (m && m[2] === states[0] && !/remote/i.test(m[1]!)) return `${m[1]!.trim()}, ${m[2]}`;
  return '';
}

// ------------------------------------------------------------------ filters

export type Sort = 'rel' | 'new' | 'pay';
export type Posted = '' | '1' | '7' | '30';

export interface Filters {
  q: string;
  fields: Field[];
  workplaces: Workplace[];
  levels: Level[];
  places: string[];
  posted: Posted;
  /** Minimum yearly pay (hourly × 2080); 0 for any, including jobs that state none. */
  payMin: number;
  company: string;
  /** 'us' hides jobs only outside the US. */
  region: 'us' | 'any';
  sort: Sort;
}

export const DEFAULT_FILTERS: Filters = { q: '', fields: [], workplaces: [], levels: [], places: [], posted: '', payMin: 0, company: '', region: 'us', sort: 'rel' };

const list = <T extends string>(v: string | null, allowed?: readonly T[], sep = ',') =>
  (v ? v.split(sep).map((x) => x.trim()).filter(Boolean) : []).filter((x) => !allowed || allowed.includes(x as T)) as T[];

export function filtersFromQuery(search: string): Filters {
  const p = new URLSearchParams(search);
  const sort = p.get('sort');
  const posted = p.get('posted');
  return {
    q: (p.get('q') ?? '').slice(0, 200),
    fields: list(p.get('field'), FIELDS),
    workplaces: list(p.get('workplace'), ['remote', 'hybrid', 'onsite'] as const),
    levels: list(p.get('level'), Object.keys(LEVEL_LABELS) as Level[]),
    places: list(p.get('place'), undefined, '|'),
    posted: posted === '1' || posted === '7' || posted === '30' ? posted : '',
    payMin: Math.max(0, Number(p.get('pay')) || 0),
    company: p.get('company') ?? '',
    region: p.get('region') === 'any' ? 'any' : 'us',
    sort: sort === 'new' || sort === 'pay' ? sort : 'rel',
  };
}

export function filtersToQuery(f: Filters): string {
  const p = new URLSearchParams();
  if (f.q) p.set('q', f.q);
  if (f.fields.length) p.set('field', f.fields.join(','));
  if (f.workplaces.length) p.set('workplace', f.workplaces.join(','));
  if (f.levels.length) p.set('level', f.levels.join(','));
  if (f.places.length) p.set('place', f.places.join('|'));
  if (f.posted) p.set('posted', f.posted);
  if (f.payMin) p.set('pay', String(f.payMin));
  if (f.company) p.set('company', f.company);
  if (f.region !== 'us') p.set('region', f.region);
  p.set('sort', f.sort);
  return `?${p.toString()}`;
}

export const yearlyPay = (p: Job['pay']) => (p ? (p.period === 'hour' ? p.max * 2080 : p.max) : 0);
/** Days since posted; Infinity when the date is unknown (so it never passes a "posted within" filter). */
export const daysAgo = (posted: string, today: string) => (posted ? Math.max(0, dayNum(today) - dayNum(posted)) : Infinity);

/** Lower-case words of a query; a job matches when every word is in its title, company or location. */
const words = (q: string) => q.toLowerCase().split(/[^a-z0-9+#.]+/).filter((w) => w.length > 0);
/** Search text, lower-cased once per job and remembered (filtering runs on every keystroke). */
const HAY = new WeakMap<Job, string>();
const haystack = (j: Job) => {
  let h = HAY.get(j);
  if (h === undefined) {
    h = `${j.title} ${j.company} ${j.location} ${j.states.join(' ')}`.toLowerCase();
    HAY.set(j, h);
  }
  return h;
};

type Facet = 'fields' | 'workplaces' | 'levels' | 'places' | 'posted';

/** Every filter except `skip`, so a facet's counts show what picking another option would give. */
export function matches(j: Job, f: Filters, today: string, skip?: Facet): boolean {
  if (f.region === 'us' && j.country === 'intl') return false;
  if (f.company && j.company !== f.company) return false;
  if (skip !== 'fields' && f.fields.length && !f.fields.includes(j.field)) return false;
  if (skip !== 'workplaces' && f.workplaces.length && !f.workplaces.includes(j.workplace)) return false;
  if (skip !== 'levels' && f.levels.length && !f.levels.includes(j.level)) return false;
  if (skip !== 'places' && f.places.length && !f.places.includes(j.place)) return false;
  // "Past 24h" means posted today or yesterday by date; "past week" within 7 days; "past month" within 30.
  if (skip !== 'posted' && f.posted && daysAgo(j.posted, today) > Number(f.posted)) return false;
  if (f.payMin && yearlyPay(j.pay) < f.payMin) return false;
  if (f.q) {
    const h = haystack(j);
    for (const w of words(f.q)) if (!h.includes(w)) return false;
  }
  return true;
}

export interface Counts {
  fields: Map<string, number>;
  workplaces: Map<string, number>;
  levels: Map<string, number>;
  places: Map<string, number>;
  posted: Map<string, number>;
}

/**
 * Facet counts in one pass: a job counts toward a facet's options when it passes every other filter.
 * (A job failing two facets counts nowhere; failing one, only in that one.)
 */
export function facetCounts(jobs: Job[], f: Filters, today: string): Counts {
  const c: Counts = { fields: new Map(), workplaces: new Map(), levels: new Map(), places: new Map(), posted: new Map() };
  const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
  const qWords = f.q ? words(f.q) : [];
  const company = f.company;
  for (const j of jobs) {
    if (f.region === 'us' && j.country === 'intl') continue;
    if (company && j.company !== company) continue;
    if (f.payMin && yearlyPay(j.pay) < f.payMin) continue;
    if (qWords.length) {
      const h = haystack(j);
      if (!qWords.every((w) => h.includes(w))) continue;
    }
    const age = daysAgo(j.posted, today);
    const failField = f.fields.length > 0 && !f.fields.includes(j.field);
    const failWp = f.workplaces.length > 0 && !f.workplaces.includes(j.workplace);
    const failLevel = f.levels.length > 0 && !f.levels.includes(j.level);
    const failPlace = f.places.length > 0 && !f.places.includes(j.place);
    const failPosted = f.posted !== '' && age > Number(f.posted);
    const fails = +failField + +failWp + +failLevel + +failPlace + +failPosted;
    if (fails > 1) continue;
    if (!fails || failField) bump(c.fields, j.field);
    if (!fails || failWp) bump(c.workplaces, j.workplace);
    if (!fails || failLevel) bump(c.levels, j.level);
    if (j.place && (!fails || failPlace)) bump(c.places, j.place);
    if (!fails || failPosted) {
      if (age <= 1) bump(c.posted, '1');
      if (age <= 7) bump(c.posted, '7');
      if (age <= 30) bump(c.posted, '30');
    }
  }
  return c;
}

/**
 * "Relevant" with no resume: fresh postings first, a little credit for stating pay and for
 * matching the search in the title. With a resume, the match score leads and freshness breaks ties.
 */
export function relevance(j: Job, f: Filters, today: string, match?: number): number {
  const age = daysAgo(j.posted, today);
  // No date, no freshness credit: an undated posting may be months old.
  const fresh = Number.isFinite(age) ? Math.max(0, 30 - age) / 30 : 0;
  const titleHit = f.q && words(f.q).every((w) => j.title.toLowerCase().includes(w)) ? 0.4 : 0;
  const base = fresh + (j.pay ? 0.15 : 0) + titleHit;
  return match === undefined ? base : match / 100 * 3 + base * 0.5;
}

/** Relevance a company's 2nd, 3rd … job gives up, so results mix companies. */
export const COMPANY_REPEAT_PENALTY = 0.12;

export function sortJobs(jobs: Job[], f: Filters, today: string, matchOf?: (j: Job) => number | undefined): Job[] {
  const out = [...jobs];
  if (f.sort === 'new') out.sort((a, b) => b.posted.localeCompare(a.posted) || a.title.localeCompare(b.title)); // '' (undated) sorts last
  else if (f.sort === 'pay') out.sort((a, b) => yearlyPay(b.pay) - yearlyPay(a.pay) || b.posted.localeCompare(a.posted));
  else {
    const score = new Map(out.map((j) => [j.id, relevance(j, f, today, matchOf?.(j))]));
    out.sort((a, b) => score.get(b.id)! - score.get(a.id)! || b.posted.localeCompare(a.posted));
    // Spread companies out: each further job from the same company drops a little, so one company with
    // forty fresh postings doesn't fill the first page. Filtering to one company is unaffected (same drop for all).
    const seen = new Map<string, number>();
    const adjusted = new Map<string, number>();
    for (const j of out) {
      const n = seen.get(j.company) ?? 0;
      seen.set(j.company, n + 1);
      adjusted.set(j.id, score.get(j.id)! - COMPANY_REPEAT_PENALTY * n);
    }
    out.sort((a, b) => adjusted.get(b.id)! - adjusted.get(a.id)! || b.posted.localeCompare(a.posted));
  }
  return out;
}

// ------------------------------------------------------------------ display

export function formatPay(p: Job['pay']): string {
  if (!p) return '';
  const f = (n: number) => (p.period === 'year' ? `$${Math.round(n / 1000)}k` : `$${Number.isInteger(n) ? n : n.toFixed(2)}`);
  const r = p.min === p.max ? f(p.min) : `${f(p.min)} - ${f(p.max)}`;
  return p.period === 'hour' ? `${r}/hr` : r;
}

export function postedLabel(posted: string, today: string): string {
  if (!posted) return 'date not listed';
  const d = daysAgo(posted, today);
  if (d === 0) return 'today';
  if (d === 1) return 'yesterday';
  if (d < 7) return `${d}d ago`;
  if (d < 30) return `${Math.floor(d / 7)}w ago`;
  if (d < 365) return `${Math.floor(d / 30)}mo ago`;
  return 'over a year ago';
}

/** Employment type from the title; most postings are full-time and say nothing. */
export function jobType(j: Pick<Job, 'title' | 'level'>): string {
  if (j.level === 'intern') return 'Internship';
  if (/\b(contract(or)?|temporary|temp|freelance|1099)\b/i.test(j.title)) return 'Contract';
  if (/\b(part[- ]time|prn|per diem|seasonal)\b/i.test(j.title)) return 'Part-time';
  return 'Full-time';
}

export function locationLabel(j: Job): string {
  const where = j.location || (j.workplace === 'remote' ? 'Remote' : 'Location not listed');
  return j.moreLocations ? `${where} +${j.moreLocations}` : where;
}

/** Links to postings come from job boards: only https is ever followed. */
export const safeUrl = (u: string) => (/^https:\/\//i.test(u) ? u : '#');

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
