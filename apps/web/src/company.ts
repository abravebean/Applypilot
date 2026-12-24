/**
 * The company pages' facts, worked out at build time from the same public postings the site lists: what the company
 * says it does, how many people it says it has, where and for what it hires, the pay it lists, how old its postings
 * are, and which companies hire for the same work. Every fact is counted or quoted; with too little to go on it is
 * left out. Nothing here judges a company: old postings are counted, and the page says why that can be normal.
 */
import { dedupeKey, normalizeCompany } from '@applypilot/core/discovery/dedupe.ts';
import { isCompanyBlurb, sentences } from '@applypilot/core/ranking/sections.ts';
import { daysAgo, FLAG, isRankOnly, roleOf, type Job } from './shared.ts';

export interface CompanyFacts {
  name: string;
  logo?: string;
  /** Open jobs in the US or remote, and those only elsewhere. */
  jobs: number;
  abroad: number;
  /** A sentence about the company, word for word from its postings. */
  about?: string;
  /** "5,000+", as its postings say it. */
  people?: string;
  /** Most common first: [name, jobs]. */
  fields: Array<[Job['field'], number]>;
  places: Array<[string, number]>;
  remote: number;
  pay?: UsualPay;
  /** How many of its jobs list pay. */
  paid: number;
  /** Posted in the last 30 days, and how many have a date at all. */
  recent: number;
  dated: number;
  /** Still on its board after more than 60 days; the site leaves these out. */
  old: number;
  /** Open jobs it had taken down and put up again as new postings. */
  reposted: number;
  similar: SimilarCompany[];
  /** Its newest jobs. */
  newest: Job[];
}

export interface UsualPay {
  min: number;
  max: number;
  period: 'year' | 'hour';
  /** How many jobs it is from. */
  jobs: number;
}

export interface SimilarCompany {
  name: string;
  logo?: string;
  jobs: number;
  /** Roles both hire for. */
  roles: string[];
}

// ------------------------------------------------------------------ in its own words

/** A sentence that sells the job or states a policy says nothing about what the company does. */
const NOT_ABOUT = /\b(equal|applicants?|values?|culture|passion|mission is|inclusive|diverse|in support of|supporting an?|opportunit(?:y|ies)|employer|employment|discriminat\w*|accommodat\w*|candidates?|hiring|seeking|looking|recruit\w*|join|career|position|role|job|salary|compensation|benefits?|committed|commitment|proud|excited|believe|you|your|e-?verify|i-9|drug|background check|visa|agenc(?:y|ies) (?:submissions?|resumes?)|click|apply|please|copyright|trademark)\b/i;
/** "Acme is a ...", or "Acme makes ...": what it is or does, right after its name. */
const IS_A = /^[^.;]{2,80}? (?:is|are) (?:an?|the|one of)\b/i;
const DOES = /^(?:(?!(?:will|to|and|that|which)\b)[^\s,.;]+ ){1,6}?(?:provides?|builds|makes|designs|develops|manufactures|offers|delivers|helps|creates|specializes|supplies|sells)\b/i;
const SHORTEST = 45;
const LONGEST = 260;
/** Postings read per company: its story is the same in all of them. */
export const TEXTS_READ = 40;

/** The sentence about itself that most of a company's postings share, or undefined. */
export function aboutOf(company: string, texts: readonly string[]): string | undefined {
  const seen = new Map<string, number>();
  for (const text of texts) {
    const here = new Set<string>();
    for (const line of text.split('\n')) for (const s of sentences(line.trim())) if (s.length >= SHORTEST && s.length <= LONGEST && /[.!]$/.test(s) && startsWithName(s, company) && isCompanyBlurb(s, company) && (IS_A.test(s) || DOES.test(s)) && !NOT_ABOUT.test(s)) here.add(s);
    for (const s of here) seen.set(s, (seen.get(s) ?? 0) + 1);
  }
  const [best] = [...seen].sort((a, b) => b[1] - a[1] || Number(IS_A.test(b[0])) - Number(IS_A.test(a[0])));
  // One posting of many may be about a client or one office.
  return best && best[1] >= Math.min(2, texts.length) ? best[0] : undefined;
}
const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** The sentence names the company first, so it can be read on its own. "Acme's team ..." is about something else. */
function startsWithName(s: string, company: string): boolean {
  const first = letters(company.replace(/^the /i, '').split(/\s+/)[0]!);
  const [start = ''] = s.replace(/^the /i, '').split(/\s+/);
  return first.length > 1 && !/[’']s$/.test(start) && letters(s.replace(/^the /i, '')).startsWith(first);
}

const PEOPLE = /(?<![\d.,$€£][-–\s]{0,3}|\bto )\b((?:\d{1,3}(?:,\d{3})+|\d{2,6})(?:\s?\+)?|\d{1,3}(?:\.\d)?\s?k\+?)\s+(?:(?!(?:years?|plus|million|billion)\b)[a-z-]+\s+){0,3}?(?:employees|team members|associates|teammates|colleagues|coworkers)\b/gi;
/** Someone else's people, a team this job leads, or a legal threshold. */
const NOT_OURS = /\b(manag\w+|supervis\w+|oversee\w*|lead|leading|clients?|customers?|businesses|employers?|members of|serv(?:e|es|ing)|support(?:s|ing)?|organizations with|companies with|or more|fewer|less than|under|between|up to|at least|minimum|experience|fmla|law|site|location|plant|facility|department|store|per|each|hired?|hiring|added?|access|impact\w*|invest\w*|train\w*|users?|benefit(?:s|ed)?|students?|patients?)\b/i;
const OURS = /\b(we|our|us|company|team of|family of)\b/i;

/** How many people the company says it has, when its postings agree on it. */
export function peopleOf(company: string, texts: readonly string[]): string | undefined {
  const seen = new Map<string, number>();
  for (const text of texts) {
    const here = new Set<string>();
    for (const line of text.split('\n')) {
      if (!/employees|team members|associates|teammates|colleagues|coworkers/i.test(line)) continue;
      for (const s of sentences(line.trim())) {
        if (s.length > 400 || NOT_OURS.test(s) || !(OURS.test(s) || startsWithName(s, company) || s.includes(company))) continue;
        for (const m of s.matchAll(PEOPLE)) {
          const raw = m[1]!.toLowerCase().replace(/\s/g, '');
          const n = raw.includes('k') ? parseFloat(raw) * 1000 : Number(raw.replace(/\D/g, ''));
          if (n < 20 || (n >= 1900 && n <= 2035 && !/[,+]/.test(raw))) continue;
          here.add(`${n.toLocaleString('en-US')}${raw.endsWith('+') || /\b(?:over|more than|exceeding)\s*$/i.test(s.slice(0, m.index)) ? '+' : ''}`);
        }
      }
    }
    for (const x of here) seen.set(x, (seen.get(x) ?? 0) + 1);
  }
  const said = [...seen].sort((a, b) => b[1] - a[1]);
  if (!said.length || said[0]![1] < Math.min(2, texts.length)) return undefined;
  // Two numbers said about as often: no telling which one holds.
  return said[1] && said[1][1] * 2 > said[0]![1] ? undefined : said[0]![0];
}

// ------------------------------------------------------------------ pay

const at = (sorted: number[], q: number) => {
  const i = (sorted.length - 1) * q;
  const lo = sorted[Math.floor(i)]!;
  return lo + (sorted[Math.ceil(i)]! - lo) * (i % 1);
};
/** Fewer jobs than this say what those jobs pay, not what the company does. */
export const MIN_PAID = 3;
const MIN_SHARE_PAID = 0.1;

/** The middle half of the pay its jobs list, by the hour or the year, whichever most of them use. */
export function usualPay(jobs: readonly Job[]): UsualPay | undefined {
  const paid = jobs.filter((j) => (j.pay?.period === 'hour' || j.pay?.period === 'year') && !((j.flags ?? 0) & (FLAG.payMost | FLAG.commission | FLAG.notAllBase)) && j.level !== 'intern').map((j) => j.pay!);
  const period = paid.filter((p) => p.period === 'hour').length * 2 > paid.length ? 'hour' : 'year';
  const mid = paid.filter((p) => p.period === period).map((p) => (p.min + p.max) / 2).sort((a, b) => a - b);
  // Five jobs of a thousand don't show what the company usually pays.
  if (mid.length < MIN_PAID || mid.length < jobs.length * MIN_SHARE_PAID) return undefined;
  const round = (n: number) => (period === 'hour' ? Math.round(n) : Math.round(n / 1000) * 1000);
  return { min: round(at(mid, 0.25)), max: round(at(mid, 0.75)), period, jobs: mid.length };
}

// ------------------------------------------------------------------ old postings

/** Pointed out on the page only when it is a fair number of jobs and a large part of them. */
const MANY = { jobs: 5, old: 0.6, reposted: 0.3 };
export const manyOld = (c: Pick<CompanyFacts, 'old' | 'dated'>): boolean => c.old >= MANY.jobs && c.old >= (c.old + c.dated) * MANY.old;
export const manyReposted = (c: Pick<CompanyFacts, 'reposted' | 'jobs'>): boolean => c.reposted >= MANY.jobs && c.reposted >= c.jobs * MANY.reposted;

// ------------------------------------------------------------------ companies that hire for the same work

const SIMILAR = 6;
/** Some of the closest share no role, or are the same employer. */
const LOOK_AT = 60;
/** A role or skill this many companies share tells little about any of them, and would take the build long to compare. */
const TOO_COMMON = 1500;
/** What a company is compared by: its most telling roles and skills. */
const TELLING = 30;

/** "Interim HealthCare of Fort Myers" and "Interim HealthCare, Tampa" are one brand: the first two words. */
const brandOf = (name: string) => normalizeCompany(name.replace(/^the /i, '').split(/\s+/).slice(0, 2).join(' ').replace(/[ ,-]+(?:of|at|and|&|-)$/i, ''));

/** For each company, those whose open jobs are most like its own: the same roles and skills, rare ones counting most, and in the same states. */
export function similarCompanies(jobsOf: ReadonlyMap<string, readonly Job[]>): Map<string, Array<{ name: string; roles: string[] }>> {
  const names = [...jobsOf.keys()];
  const roles: Array<Map<string, number>> = [];
  const states: Array<Set<string>> = [];
  const counts = names.map((name) => {
    const f = new Map<string, number>();
    const r = new Map<string, number>();
    const where = new Set<string>();
    for (const j of jobsOf.get(name)!) {
      const role = roleOf(j.title);
      if (role && !isRankOnly(role)) r.set(role, (r.get(role) ?? 0) + 1);
      for (const s of j.skills.slice(0, 12)) f.set(`s:${s}`, (f.get(`s:${s}`) ?? 0) + 1);
      for (const s of j.states) where.add(s);
      if (j.workplace === 'remote') where.add('remote');
    }
    for (const [role, n] of r) f.set(`r:${role}`, n);
    roles.push(r);
    states.push(where);
    return f;
  });
  const holders = new Map<string, number>();
  for (const f of counts) for (const key of f.keys()) holders.set(key, (holders.get(key) ?? 0) + 1);
  const weight = (key: string, n: number) => Math.sqrt(n) * Math.log(names.length / holders.get(key)! + 1) * (key.startsWith('r:') ? 2 : 1);
  // By feature, the companies that have it and how much it weighs for each (a share of that company's whole).
  const byFeature = new Map<string, { who: number[]; weight: number[] }>();
  const features = counts.map((f, c) => {
    const mine = [...f].map(([key, n]) => [key, weight(key, n)] as const).sort((a, b) => b[1] - a[1]);
    const whole = Math.hypot(...mine.slice(0, 200).map(([, w]) => w)) || 1;
    const telling = mine.filter(([key]) => holders.get(key)! > 1 && holders.get(key)! <= TOO_COMMON).slice(0, TELLING).map(([key, w]) => [key, w / whole] as const);
    for (const [key, w] of telling) {
      let list = byFeature.get(key);
      if (!list) byFeature.set(key, (list = { who: [], weight: [] }));
      list.who.push(c);
      list.weight.push(w);
    }
    return telling;
  });
  const scores = new Float64Array(names.length);
  const out = new Map<string, Array<{ name: string; roles: string[] }>>();
  names.forEach((name, c) => {
    const touched: number[] = [];
    for (const [key, w] of features[c]!) {
      const { who, weight } = byFeature.get(key)!;
      for (let i = 0; i < who.length; i++) {
        const o = who[i]!;
        if (scores[o] === 0) touched.push(o);
        scores[o]! += w * weight[i]!;
      }
    }
    const here = [...states[c]!];
    const near = (o: number) => (here.some((s) => states[o]!.has(s)) ? 1 : 0.6);
    // The best few by score, without sorting the thousands that share one skill.
    const best: Array<[company: number, score: number]> = [];
    for (const o of touched) {
      const raw = scores[o]!;
      scores[o] = 0;
      if (o === c || (best.length === LOOK_AT && raw <= best.at(-1)![1])) continue;
      const score = raw * near(o);
      if (best.length === LOOK_AT && score <= best.at(-1)![1]) continue;
      let i = best.length;
      while (i > 0 && best[i - 1]![1] < score) i--;
      best.splice(i, 0, [o, score]);
      if (best.length > LOOK_AT) best.pop();
    }
    const picked: Array<{ name: string; roles: string[] }> = [];
    // One branch of a chain is enough, and none of its own.
    const brands = new Set([brandOf(name)]);
    // One title in common says little about a company that hires for many.
    const need = Math.min(2, roles[c]!.size);
    for (const [o] of best) {
      if (picked.length === SIMILAR) break;
      const brand = brandOf(names[o]!);
      if (!brand || brands.has(brand)) continue;
      const both = [...roles[c]!].filter(([r]) => roles[o]!.has(r)).sort((a, b) => b[1] - a[1]).map(([r]) => r);
      if (!both.length || both.length < need) continue;
      brands.add(brand);
      picked.push({ name: names[o]!, roles: both.slice(0, 3) });
    }
    if (picked.length) out.set(name, picked);
  });
  return out;
}

// ------------------------------------------------------------------ all of it

const top = <K>(m: Map<K, number>, n: number): Array<[K, number]> => [...m].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))).slice(0, n);
const NEWEST = 5;

/**
 * `textsOf` is each company's postings, `old` the listings left out for their age (by the name the site shows), and
 * `reposted` the ids of jobs put up again.
 * Jobs come newest first, as the build has them.
 */
export function companyFacts(jobs: readonly Job[], textsOf: ReadonlyMap<string, readonly string[]>, old: ReadonlyArray<{ company: string; title: string; locations: string[]; country: Job['country'] }>, reposted: ReadonlySet<string>, today: string): CompanyFacts[] {
  const all = new Map<string, Job[]>();
  for (const j of jobs) {
    const list = all.get(j.company);
    if (list) list.push(j);
    else all.set(j.company, [j]);
  }
  const oldOf = new Map<string, Set<string>>();
  for (const o of old) {
    if (o.country === 'intl' || !all.has(o.company)) continue;
    const key = dedupeKey(o.company, o.title, [...o.locations].sort().join('|').toLowerCase());
    const set = oldOf.get(o.company);
    if (set) set.add(key);
    else oldOf.set(o.company, new Set([key]));
  }
  const us = new Map([...all].map(([name, js]) => [name, js.filter((j) => j.country !== 'intl')]));
  const similar = similarCompanies(new Map([...us].filter(([, js]) => js.length)));
  const logo = new Map([...all].map(([name, js]) => [name, js.find((j) => j.logo)?.logo]));
  return [...all].map(([name, js]) => {
    const here = us.get(name)!;
    const texts = textsOf.get(name) ?? [];
    const about = aboutOf(name, texts);
    const people = peopleOf(name, texts);
    const pay = usualPay(here);
    const fields = new Map<Job['field'], number>();
    const places = new Map<string, number>();
    for (const j of here) {
      if (j.field !== 'other') fields.set(j.field, (fields.get(j.field) ?? 0) + 1);
      for (const p of new Set([j.place, ...j.otherPlaces])) if (p) places.set(p, (places.get(p) ?? 0) + 1);
    }
    const dated = here.filter((j) => j.posted);
    const newest = [...(here.length ? here : js)].sort((a, b) => b.posted.localeCompare(a.posted)).slice(0, NEWEST).map((j) => ({ ...j, skills: [], otherPlaces: [] }));
    return {
      name,
      ...(logo.get(name) ? { logo: logo.get(name)! } : {}),
      jobs: here.length,
      abroad: js.length - here.length,
      ...(about ? { about } : {}),
      ...(people ? { people } : {}),
      fields: top(fields, 4),
      places: top(places, 6),
      remote: here.filter((j) => j.workplace === 'remote').length,
      ...(pay ? { pay } : {}),
      paid: here.filter((j) => j.pay).length,
      recent: dated.filter((j) => daysAgo(j.posted, today) <= 30).length,
      dated: dated.length,
      old: oldOf.get(name)?.size ?? 0,
      reposted: here.filter((j) => reposted.has(j.id)).length,
      similar: (similar.get(name) ?? []).map((s) => ({ ...s, jobs: us.get(s.name)!.length, ...(logo.get(s.name) ? { logo: logo.get(s.name)! } : {}) })),
      newest,
    };
  });
}
