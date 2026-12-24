/** Short questions with ready answers: "Which kind?" under a broad search, "Why not?" after hiding a job. Pure rules. */
import { DEFAULT_FILTERS, FIELD_LABELS, isRankOnly, LEVEL_LABELS, matches, namesSearch, roleOf, type Filters, type Job } from './shared.ts';

/** Fewer jobs than this can simply be read. */
const BROAD = 60;
/** The question reads the jobs at the top of the list: those are what the person would scroll through. */
const READ = 4000;
const ANSWERS = 5;
/** A kind of job is offered from this share of the jobs up, and never for a handful. */
const SHARE = 0.03;
const FEWEST = 5;
/** A kind that finds this much of the list is the search under another name ("CNA" for "nurse assistant"), and one that is this much inside a kind already offered adds nothing. */
const SAME = 0.75;
/** Longer names are one employer's own ("Customer Service Delivery Driver"). */
const LONGEST = 3;

export interface Narrower {
  label: string;
  set: Partial<Filters>;
}

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/s\b/g, '');

/**
 * The kinds of job a broad search holds, most common first: "driver" → Delivery Driver, CDL Truck Driver … A search for
 * a rank alone ("manager") asks for the field, as its roles are ranks too. [] when there is nothing worth asking.
 */
export function narrowers(list: readonly Job[], f: Filters): Narrower[] {
  if (!f.q || f.exact || f.company || f.roles.length || list.length < BROAD) return [];
  const named = list.slice(0, READ).filter((j) => namesSearch(j, f.q));
  if (named.length < BROAD) return [];
  const enough = (n: number) => n >= FEWEST && n >= named.length * SHARE;
  const count = <K extends string>(of: (j: Job) => K | '') => {
    const n = new Map<K, number>();
    for (const j of named) {
      const k = of(j);
      if (k) n.set(k, (n.get(k) ?? 0) + 1);
    }
    return [...n].filter(([, c]) => enough(c)).sort((a, b) => b[1] - a[1]);
  };
  let out: Narrower[];
  if (isRankOnly(f.q.trim())) {
    if (f.fields.length) return [];
    out = count((j) => (j.field === 'other' ? '' : j.field)).map(([x]) => ({ label: FIELD_LABELS[x], set: { fields: [x] } }));
  } else {
    // "Delivery Driver" and "delivery drivers" are one kind; the search itself is no narrower kind of itself.
    const asked = plain(f.q);
    const label = new Map<string, string>();
    const kinds = count((j) => {
      const role = roleOf(j.title);
      const k = plain(role);
      if (!k || k === asked || isRankOnly(role) || role.includes('/') || k.split(' ').length > LONGEST) return '';
      if (!label.has(k)) label.set(k, role);
      return k;
    });
    out = [];
    const taken: Array<Set<Job>> = [];
    for (const [k] of kinds) {
      const q = label.get(k)!;
      // "Python" must not turn into every software engineer: the kind's own name has to say what was searched for.
      const alone: Job = { ...named[0]!, title: q, company: '', location: '', place: '', otherPlaces: [], states: [], skills: [] };
      if (!namesSearch(alone, f.q) || !matches(alone, { ...DEFAULT_FILTERS, region: 'any', q: f.q }, '')) continue;
      const g: Filters = { ...DEFAULT_FILTERS, region: 'any', q };
      const found = new Set(named.filter((j) => matches(j, g, '')));
      if (found.size >= named.length * SAME) continue;
      const both = (o: Set<Job>) => [...found].reduce((c, j) => c + (o.has(j) ? 1 : 0), 0);
      if (taken.some((o) => both(o) >= found.size * SAME)) continue;
      taken.push(found);
      out.push({ label: q, set: { q } });
      if (out.length === ANSWERS) break;
    }
  }
  return out.length > 1 ? out.slice(0, ANSWERS) : [];
}

export type Reason = 'role' | 'senior' | 'junior' | 'intern' | 'far' | 'company';
const LEVELS = Object.keys(LEVEL_LABELS) as Job['level'][];

/** The levels left once `j`'s own, and those past it, are not wanted. */
export function levelsWithout(j: Job, why: 'senior' | 'junior' | 'intern', now: Filters['levels']): Filters['levels'] {
  const at = LEVELS.indexOf(j.level);
  return (now.length ? now : LEVELS).filter((x) => (why === 'senior' ? LEVELS.indexOf(x) < at : why === 'junior' ? LEVELS.indexOf(x) > at : x !== 'intern'));
}

/** The reasons that could be true of this job, and that would change the list. "Mid level" also holds jobs that state no level, so it is never called too much or too little. */
export function whyNot(j: Job, f: Filters): Array<{ id: Reason; label: string }> {
  const out: Array<{ id: Reason; label: string }> = [];
  const role = roleOf(j.title);
  if (role && !isRankOnly(role)) out.push({ id: 'role', label: 'Not this kind of job' });
  const level: Reason | '' = j.level === 'senior' || j.level === 'lead' ? 'senior' : j.level === 'entry' ? 'junior' : j.level === 'intern' ? 'intern' : '';
  if (level && levelsWithout(j, level, f.levels).length) out.push({ id: level, label: { senior: 'Too senior', junior: 'Too junior', intern: 'No internships' }[level] });
  if (j.workplace !== 'remote' && !f.places.length && !f.states.length && !f.company) out.push({ id: 'far', label: 'Too far' });
  if (!f.company) out.push({ id: 'company', label: 'Not this company' });
  return out;
}
