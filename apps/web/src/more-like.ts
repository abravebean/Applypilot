/**
 * "More … jobs near …" on a job page. Asking for the job's own title around its town led to nothing but the job itself on
 * nearly half the pages: titles are as different as the people who write them ("Phlebotomist III Territory"), and many
 * towns are small. So the build counts first, and picks what other employers do list: the title, else the usual name
 * inside it ("Phlebotomist"), else the kind of work; and beside that the title in the whole state.
 */
import { milesBetween, NEARBY, type Spot } from './near.ts';
import { isRankOnly, roleOf, type Job, type More } from './shared.ts';

/** A list is worth a click when at least this many other employers are in it. */
const OTHERS = 2;
/** A name used by fewer employers than this is not what the work is usually called. */
const USUAL = 5;
/** Longer names inside a title are never the usual one. */
const LONGEST = 6;
/** Words that say someone works, not at what: as a search on their own they find everything. */
const SAYS_LITTLE = /^(?:advisor|adviser|agent|aide|ambassador|analyst|apprentice|assistant|associate|attendant|clerk|consultant|contractor|coordinator|crew|developer|employee|engineer|expert|facilitator|foreman|fellow|generalist|head|helper|instructor|intern|laborer|lead|leader|liaison|member|officer|operator|owner|partner|planner|professional|provider|representative|specialist|staff|supervisor|support|team|tech|technician|trainee|trainer|volunteer|worker)s?$/;
/** A title that ends in who someone is ("Registered Nurse Recruiter") is that job, not the one named before it. */
const WHO = /(?:er|or|ist|ian|ant|ent|yst|man|men|ive|ate|ary|nurse|clerk|cook|chef|aide|coach|guard|tech|lead|intern|head|staff|crew|team|rn|lpn|cna|pro|rep)s?$/;

/** What is asked about a job: enough for one that has left the list too. */
export type Asked = Pick<Job, 'title' | 'company' | 'place' | 'states' | 'workplace' | 'field' | 'country'>;
type Places = { all: Array<{ name: string; spot: Spot | undefined; listed: Map<string, Set<string>> }>; by: Map<string, number> };

const words = (text: string): Array<[from: number, to: number]> => [...text.matchAll(/[\p{L}\p{N}]+/gu)].map((m) => [m.index, m.index + m[0].length]);

/** Every run of whole words in a text, longest first, those at the end before the others. */
function runs(text: string): Array<{ said: string; atEnd: boolean }> {
  const w = words(text);
  const found: Array<{ said: string; atEnd: boolean }> = [];
  for (let n = Math.min(w.length, LONGEST); n; n--) for (let i = w.length - n; i >= 0; i--) found.push({ said: text.slice(w[i]![0], w[i + n - 1]![1]), atEnd: i === w.length - n });
  return found;
}

/** Reads every job once; the function it returns says which searches to offer beside a job, or nothing when its own title will do. */
export function moreLikes(jobs: readonly Job[], spotOf: (place: string) => Spot | undefined): (j: Asked) => More[] | undefined {
  const here = jobs.filter((j) => j.country !== 'intl');
  const usual = new Map<string, { companies: Set<string>; fields: Map<string, number> }>();
  for (const j of here) {
    const role = roleOf(j.title).toLowerCase();
    if (!role) continue;
    let u = usual.get(role);
    if (!u) usual.set(role, (u = { companies: new Set(), fields: new Map() }));
    u.companies.add(j.company);
    u.fields.set(j.field, (u.fields.get(j.field) ?? 0) + 1);
  }
  const isUsual = (role: string, field: string): boolean => {
    const u = usual.get(role);
    if (!u || u.companies.size < USUAL || isRankOnly(role) || SAYS_LITTLE.test(role)) return false;
    return (u.fields.get(field) ?? 0) * 2 > [...u.fields.values()].reduce((a, b) => a + b, 0);
  };
  const inside = new Map<string, string[]>();
  /** The usual names inside a role, the longest first: "Retail Sales Assistant" is a "Sales Assistant". */
  const usualIn = (role: string, field: string): string[] => {
    const key = `${field}|${role}`;
    let names = inside.get(key);
    if (!names) {
      const who = WHO.test(role.toLowerCase());
      names = [...new Set(runs(role).filter((r) => (r.atEnd || !who) && r.said !== role && isUsual(r.said.toLowerCase(), field)).map((r) => r.said))];
      inside.set(key, names);
    }
    return names;
  };

  const asked = new Set<string>();
  for (const j of here) {
    const role = roleOf(j.title);
    if (!role || isRankOnly(role)) continue;
    asked.add(role.toLowerCase());
    for (const name of usualIn(role, j.field)) asked.add(name.toLowerCase());
  }
  const saidIn = new Map<string, string[]>();
  /** The asked-for roles a title names, as the list's own filter finds them. */
  const rolesIn = (title: string): string[] => {
    let roles = saidIn.get(title);
    if (!roles) saidIn.set(title, (roles = [...new Set(runs(title.toLowerCase().replace(/\s+/g, ' ')).map((r) => r.said))].filter((r) => asked.has(r))));
    return roles;
  };
  const places: Places = { all: [], by: new Map() };
  const states = new Map<string, Map<string, Set<string>>>();
  const remote = new Map<string, Set<string>>();
  const everywhere = new Map<string, Set<string>>();
  const list = (into: Map<string, Set<string>>, what: string, company: string) => void (into.get(what)?.add(company) ?? into.set(what, new Set([company])));
  for (const j of here) {
    const at = [j.place, ...j.otherPlaces].filter(Boolean).map((name) => {
      let n = places.by.get(name);
      if (n === undefined) {
        places.by.set(name, (n = places.all.length));
        places.all.push({ name, spot: spotOf(name), listed: new Map() });
      }
      return places.all[n]!.listed;
    });
    for (const s of j.states) at.push(states.get(s) ?? states.set(s, new Map()).get(s)!);
    at.push(everywhere);
    if (j.workplace === 'remote') at.push(remote);
    for (const what of [`field ${j.field}`, 'any', ...rolesIn(j.title)]) for (const into of at) list(into, what, j.company);
  }

  /** Towns by the square of a degree they are in, so only the squares around one are measured. */
  const squares = new Map<string, number[]>();
  const square = ([lat, lon]: Spot, up = 0, right = 0) => `${Math.floor(lat) + up},${Math.floor(lon) + right}`;
  places.all.forEach(({ spot }, n) => spot && void (squares.get(square(spot))?.push(n) ?? squares.set(square(spot), [n])));
  const around = new Map<string, Array<Map<string, Set<string>>>>();
  const near = (place: string): Array<Map<string, Set<string>>> => {
    let lists = around.get(place);
    if (lists) return lists;
    // A job that has left the list can be the only one its town had.
    const n = places.by.get(place);
    const me = n === undefined ? { name: place, spot: spotOf(place), listed: new Map<string, Set<string>>() } : places.all[n]!;
    const { spot } = me;
    const towns = spot ? [-1, 0, 1].flatMap((up) => [-1, 0, 1].flatMap((right) => squares.get(square(spot, up, right)) ?? [])).map((n) => places.all[n]!).filter((t) => t !== me && milesBetween(spot, t.spot!) <= NEARBY) : [];
    around.set(place, (lists = [me, ...towns].map((t) => t.listed).sort((a, b) => b.size - a.size)));
    return lists;
  };
  const enough = (lists: ReadonlyArray<Map<string, Set<string>>>, what: string, company: string): boolean => {
    const others = new Set<string>();
    for (const l of lists) for (const c of l.get(what) ?? []) if (c !== company && others.add(c).size >= OTHERS) return true;
    return false;
  };

  return (j) => {
    if (j.country === 'intl') return undefined;
    const said = roleOf(j.title);
    const role = isRankOnly(said) ? '' : said;
    const kind = j.field === 'other' ? 'any' : `field ${j.field}`;
    const where = j.workplace === 'remote' ? [remote] : j.place ? near(j.place) : [(j.states.length === 1 && states.get(j.states[0]!)) || everywhere];
    if (enough(where, role ? role.toLowerCase() : kind, j.company)) return undefined;
    const names = role ? usualIn(role, j.field) : [];
    const name = names.find((n) => enough(where, n.toLowerCase(), j.company));
    const more: More[] = [];
    if (name) more.push({ role: name });
    else if (enough(where, kind, j.company)) more.push({ field: true });
    const state = j.workplace !== 'remote' && j.place ? states.get(j.place.slice(-2)) : undefined;
    if (state) {
      const wide = [...(role ? [role] : []), ...(name ? [] : names)].find((n) => enough([state], n.toLowerCase(), j.company));
      if (wide) more.push(wide === role ? { wide: true } : { role: wide, wide: true });
      else if (!more.length && enough([state], kind, j.company)) more.push({ field: true, wide: true });
    }
    return more.length ? more : undefined;
  };
}
