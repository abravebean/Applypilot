/**
 * One spelling for each town. Boards write "Saint Louis", "St Louis" and "ST. LOUIS", or "Coeur d Alene" and "Coeur d'Alene":
 * a list then shows one town as three, and a search for one spelling misses the jobs under the others. The spelling most
 * postings use wins, among those written the way a name is. Used by the build, on all postings at once.
 */
import { STATE_NAMES } from '@applypilot/core/config/states.ts';

const CODE = new Map(Object.entries(STATE_NAMES).flatMap(([code, name]) => [[code.toLowerCase(), code], [name.toLowerCase(), code]] as Array<[string, string]>));
/** The town's name as `spelled` in place.ts has it too: "St. Louis", "Fort Worth", "Mount Pleasant". */
const written = (town: string): string =>
  town.replace(/[\u200b\u200e\ufeff]/g, '').replace(/\\(?=['’])/g, '').replace(/’/g, "'").replace(/\s+/g, ' ').trim()
    .replace(/^[\s.–-]+/, '').replace(/(?<=\p{L}{2})[.\s–-]+$/u, '')
    .replace(/^st\.? college$/i, 'State College').replace(/(^|[ -])(?:saint|st\.?) (?=\p{L}{2})/giu, '$1St. ').replace(/(^|[ -])ft\.? (?=\p{L}{2})/giu, '$1Fort ').replace(/^mt\.? (?=\p{L}{2})/iu, 'Mount ').replace(/ twp\.?$/i, ' Township');
const letters = (town: string): string => town.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '');
const SMALL = /^(?:of|the|in|on|by|du|de|del|la|le|and|at|upon|d'\p{Lu}.*)$/u;
/** "Salt Lake CIty", "Colorado springs" and "Mckinney" lose to any better one, however many write them. */
const wellMade = (town: string): boolean =>
  !/\p{Lu}{2}\p{Ll}/u.test(town) && !/\bMc\p{Ll}/u.test(town) && !/^\p{Ll}/u.test(town) && (town !== town.toUpperCase() || town.length < 4) && !/\b(?:Afb|Jbsa)\b|'\p{Ll}{3}|\S- /u.test(town)
  && town.split(/[ -]/).every((w, i) => (i > 0 && SMALL.test(w)) || !/^\p{Ll}/u.test(w));

interface Found { parts: string[]; at: number; key: string; town: string }
/** The part of "1 Main St, Saint Louis, MO 63101, United States" that is the town, and the state after it. */
function townOf(location: string): Found | null {
  const parts = location.split(',');
  for (let i = 1; i < parts.length; i++) {
    const state = CODE.get(parts[i]!.replace(/\s+\d{5}(?:-\d{4})?\s*$/, '').trim().toLowerCase());
    if (!state) continue;
    const raw = parts[i - 1]!;
    // A state before a state is no town: "New York, New York" is, "United States, Ohio" isn't.
    if (!/\p{L}{2}/u.test(raw) || /\d|[();:/|&]| [-–] \S|\bunited states\b|\bstate ?wide\b|hq\b|\bheadquarters\b|\boffice\b|\bd\.? ?c\b|^\s*mt\.? view$/i.test(raw)) return null;
    const town = written(raw);
    return { parts, at: i - 1, key: `${letters(town)} ${state}`, town };
  }
  return null;
}

export function oneSpelling<T extends { locations: string[] }>(jobs: readonly T[]): T[] {
  const seen = new Map<string, Found | null>();
  const counts = new Map<string, Map<string, number>>();
  for (const j of jobs) for (const l of j.locations) {
    let found = seen.get(l);
    if (found === undefined) seen.set(l, (found = townOf(l)));
    if (!found) continue;
    const of = counts.get(found.key) ?? counts.set(found.key, new Map()).get(found.key)!;
    of.set(found.town, (of.get(found.town) ?? 0) + 1);
  }
  const best = new Map<string, string>();
  for (const [key, of] of counts) {
    const all = [...of].filter(([town]) => wellMade(town));
    // No good one to follow: the job page's own tidying does what it can.
    if (!all.length) continue;
    all.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    // "Winston Salem" is as common as "Winston-Salem", but people don't add a mark that isn't in the name, or write "Fond du Lac" by accident.
    const marked = all.find(([town, n]) => (/[-']/.test(town) && n * 3 >= all[0]![1]) || (/ (?:of|du|de|del|in|the|on) /.test(town) && n * 5 >= all[0]![1]));
    best.set(key, (marked ?? all[0]!)[0]);
  }
  const say = new Map<string, string>();
  for (const [l, found] of seen) {
    const town = found && best.get(found.key);
    if (!town || found.parts[found.at]!.trim() === town) continue;
    say.set(l, found.parts.map((p, i) => (i === found.at ? `${i ? ' ' : ''}${town}` : p)).join(','));
  }
  return jobs.map((j) => (j.locations.some((l) => say.has(l)) ? { ...j, locations: [...new Set(j.locations.map((l) => say.get(l) ?? l))] } : j));
}
