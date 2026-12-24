/**
 * The state of a job whose posting leaves it out, from where its employer hires. "Mifflintown" at a company whose other
 * jobs are all in Pennsylvania is Mifflintown, PA, and a posting with no place at all from a school with thirty jobs in
 * one city is in that state. Without a state such a job was missing from every search for its state.
 */
import { countryOf, statesIn } from '@applypilot/core/config/places.ts';
import { STATE_NAMES } from '@applypilot/core/config/states.ts';
import type { IndexedJob } from '@applypilot/crawler/src/types.ts';
import { cityAbroad, known, likelyIn, withState } from './place.ts';

/** Enough openings with a state to say where an employer hires, and that it hires nowhere else. */
const SOME = 3;
const MANY = 5;
/** An employer in more states than this may have opened in one more, so a small town there proves less. */
const FEW_STATES = 2;
/** Work that moves around, or a place that isn't one: "(Multiple states)", "Worldwide", "Any station location". */
const NOWHERE = /\b(?:remote|hybrid|virtual|home|multiple|various|any|all|anywhere|nationwide|national|world ?wide|global|international|travel\w*|field|americas?|amer|emea|apac|latam|europe|asia|countries|states|regions?|online|tour(?:ing)?|roving|site specific|guantanamo|puerto rico|san juan|pr|virgin islands|usvi|guam|samoa|mariana\w*|saipan)\b/i;
const MOVES = /\b(?:remote|travel(?:ing|ling)?|national|nationwide|regional|territory|touring|overseas|abroad|international)\b/i;

interface Home { states: Map<string, number>; towns: Map<string, Set<string>>; placed: number; abroad: boolean }

const townOf = (location: string): string => location.replace(/\s*\([^)]*\)/g, '').split(/,|\s[-\u2013\u2014]\s/)[0]!.trim();
const inUs = (code: string): string => `${STATE_NAMES[code]!}, United States`;

export function homeStates<T extends Pick<IndexedJob, 'company' | 'title' | 'locations' | 'workplace' | 'description'>>(jobs: readonly T[]): T[] {
  const homes = new Map<string, Home>();
  const unplaced: number[] = [];
  jobs.forEach((j, i) => {
    let home = homes.get(j.company);
    if (!home) homes.set(j.company, (home = { states: new Map(), towns: new Map(), placed: 0, abroad: false }));
    const states = new Set<string>();
    for (const l of j.locations) {
      const at = statesIn(l);
      for (const s of at) states.add(s);
      if (at.length !== 1) continue;
      const town = townOf(l).toLowerCase();
      home.towns.set(town, (home.towns.get(town) ?? new Set()).add(at[0]!));
    }
    if (states.size) {
      home.placed++;
      for (const s of states) home.states.set(s, (home.states.get(s) ?? 0) + 1);
    } else if (countryOf(j.locations) === 'intl') home.abroad = true;
    else if (j.workplace !== 'remote' && j.locations.length <= 1) unplaced.push(i);
  });
  const out = [...jobs];
  for (const i of unplaced) {
    const j = jobs[i]!;
    const home = homes.get(j.company)!;
    const whole = (j.locations[0] ?? '').trim();
    const said = whole.replace(/,\s*(?:United States(?: of America)?|USA?)$|^(?:United States|USA) - (?=\p{Lu})/iu, '');
    const saysUs = said !== whole;
    if ((home.abroad && !saysUs) || home.placed < SOME) continue;
    // "United States" alone means it: the job is not in one place.
    if (said && (NOWHERE.test(said) || /^(?:United States|USA?)\b/i.test(said) || statesIn(withState(whole, j.description)).length)) continue;
    const at = stateOf(said, home, j.title, saysUs);
    if (at) out[i] = { ...j, locations: [at] };
  }
  return out;
}

function stateOf(said: string, home: Home, title: string, saysUs: boolean): string | null {
  // "PA" alone may be Panama, but not at an employer in Pennsylvania. "LA" is as often Los Angeles.
  if (/^[A-Z]{2}$/.test(said)) return home.states.has(said) && !(said === 'LA' && home.states.has('CA')) ? inUs(said) : null;
  const town = townOf(said);
  if (town) {
    // "School Security Officer - Charleston, SC" says it itself.
    const named = new RegExp(`(?<!\\p{L})${town.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}, ?([A-Z]{2})\\b`, 'iu').exec(title)?.[1]?.toUpperCase();
    if (named && STATE_NAMES[named]) return `${town}, ${named}`;
    const same = home.towns.get(town.toLowerCase());
    if (same?.size === 1) return `${town}, ${[...same][0]}`;
    const fits = [...home.states.keys()].filter((s) => known(town, s));
    if (fits.length === 1 && (home.states.size <= FEW_STATES || likelyIn(town, fits[0]!))) return `${town}, ${fits[0]}`;
    if (fits.length || saysUs) return null;
  }
  if (home.states.size !== 1 || home.placed < MANY || MOVES.test(title)) return null;
  const [state] = home.states.keys();
  // Nor is "Full Time Year Round" a place.
  if (!said || /\b(?:full|part)[ -]time\b|\bseasonal\b/i.test(said) || title.toLowerCase().includes(said.toLowerCase())) return inUs(state!);
  // The name of a building or a department says nothing of the town, so it stays and the state goes after it.
  // One word may be a town nobody here knows, or a region abroad: "Chihuahua".
  return /,/.test(said) || !/\S\s+\S/.test(said) || cityAbroad(said) ? null : `${said.replace(/^\W+/, '')}, ${state}`;
}
