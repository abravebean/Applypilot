/**
 * The US cities a posting's location names, as "Austin, TX". Boards write the same city a dozen ways ("Austin, Texas,
 * United States", "US-TX-Austin", "Austin TX 78701", "Austin"), and a job whose city isn't read is missing from every
 * search for that city. Used by the build only: it reads the city list from disk.
 */
import { readFileSync } from 'node:fs';
import { statesIn } from '@applypilot/core/config/places.ts';
import { STATE_NAMES } from '@applypilot/core/config/states.ts';
import { cityKey, readCities, spotOf, type CityFile } from './near.ts';

const CITIES = readCities(JSON.parse(readFileSync(new URL('../data/us-cities.json', import.meta.url), 'utf8')) as CityFile);
const CODE = new Map(Object.entries(STATE_NAMES).flatMap(([code, name]) => [[code.toLowerCase(), code], [name.toLowerCase(), code]] as Array<[string, string]>));

/** Names people use for a city that the list has under another. */
const ALIAS: Record<string, string> = { nyc: 'New York, NY', manhattan: 'New York, NY', 'new york city': 'New York, NY', 'the bronx': 'Bronx, NY', 'washington dc': 'Washington, DC', 'washington d c': 'Washington, DC' };
/** Never a city, though a small town may have the name (Remote, OR; Home, KS; United, PA). */
const NOT_CITY = /\b(?:remote|hybrid|on-?site|in-?office|home|virtual|anywhere|nationwide|statewide|various|locations?|office|headquarters|hq|all|united|states|usa?|region|area|county|state|north|south|east|west|central|northern|southern|eastern|western)$|\bremote\b|^(?:all|any|greater)\b/i;

/** One spelling: "AUSTIN" and "Austin", "Saint Louis" and "St. Louis", "New York City" and "New York". */
function spelled(city: string, state: string): string {
  const alias = state === 'NY' ? ALIAS[cityKey(city)] : undefined;
  if (alias) return alias;
  let c = city.replace(/\s+/g, ' ').trim();
  if (c === c.toUpperCase() || c === c.toLowerCase()) c = c.toLowerCase().replace(/(^|[\s.'-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
  c = c.replace(/^(?:Saint|St\.?) (?=[A-Z])/, 'St. ').replace(/^Ft\.? /, 'Fort ').replace(/^Mt\.? /, 'Mount ');
  return `${c}, ${state}`;
}

/** "1616 Camden Rd Charlotte": the city at the end of a street address. */
function cityOf(text: string, state: string): string {
  if (!/^\d/.test(text) || known(text, state)) return text;
  const words = text.split(' ');
  return [3, 2, 1].map((n) => words.slice(-n).join(' ')).find((c) => words.length > 3 && known(c, state)) ?? text;
}

const known = (city: string, state: string) => !NOT_CITY.test(city) && spotOf(CITIES, `${city}, ${state}`) !== undefined;

function placesInPart(part: string): string[] {
  const text = part
    .replace(/\((?:[^)]*)\)/g, ' ')
    .replace(/\bD\.\s?C\.?/g, 'DC')
    .replace(/\bWashington,?\s*(?:DC\b|Dist(?:rict|\.) of Columbia)/gi, 'Washington, DC')
    .replace(/^District of Columbia\b/i, 'Washington, DC')
    .replace(/\s+(?:HQ|Headquarters|Office)\b/gi, '')
    .replace(/\s*>\s*/g, ', ')
    .replace(/\b\d{5}(?:-\d{4})?\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const bits = text.split(',').map((b) => b.trim()).filter(Boolean);
  // "Austin, TX", "Austin, Texas": a city with its state right after it, as many as there are.
  const states = statesIn(part);
  const pairs: string[] = [];
  for (let i = 0; i < bits.length; i++) {
    // "240 Dividend Drive, Coppell TX, 75019"
    const own = /^(.+) ([A-Z]{2})$/.exec(bits[i]!);
    if (own && CODE.has(own[2]!.toLowerCase()) && known(cityOf(own[1]!, own[2]!), own[2]!)) {
      pairs.push(spelled(cityOf(own[1]!, own[2]!), own[2]!));
      continue;
    }
    if (i + 1 === bits.length) break;
    const state = CODE.get(bits[i + 1]!.toLowerCase().replace(/\s+(?:usa?|united states)$/, ''));
    // "Remote - Austin, TX", "Main office: Austin, TX"
    const said = bits[i]!.split(/\s[-–—]\s|:\s*/).at(-1)!.trim();
    const city = state ? cityOf(said, state) : said;
    // The state has to be read as one there: "Perth, WA, Australia" is not in Washington.
    if (state && states.includes(state) && known(city, state)) {
      pairs.push(spelled(city, state));
      i++;
    }
  }
  if (pairs.length) return pairs;
  if (states.length !== 1) return [];
  const state = states[0]!;
  // "US-TX-Austin", "Austin TX", "123 Main St, Austin TX", "Chicago": any piece that is a city of that state.
  for (const bit of bits.flatMap((b) => [b, ...b.split(/\s*[-–—/:]\s*/)])) {
    const words = bit.split(' ');
    const city = CODE.get(words.at(-1)!.toLowerCase()) === state && words.length > 1 ? words.slice(0, -1).join(' ') : bit;
    if (state === 'NY' && ALIAS[cityKey(city)]) return [ALIAS[cityKey(city)]!];
    // "New York" alone is the city on job boards; any other state's name alone is the state.
    if (CODE.has(city.toLowerCase()) && !(state === 'NY' && /^new york$/i.test(city))) continue;
    if (known(city, state)) return [spelled(city, state)];
  }
  // A place the list doesn't have, plainly written: "Research Triangle Park, NC", but not "West Texas, TX".
  const plain = /^([A-Za-z .'’-]{2,40}?),\s*([A-Za-z ]+?)(?:,|$)/.exec(text);
  if (!plain || CODE.get(plain[2]!.toLowerCase()) !== state) return [];
  const name = plain[1]!.trim();
  return NOT_CITY.test(name) || CODE.has(name.toLowerCase()) || CODE.has(name.split(' ').at(-1)!.toLowerCase()) ? [] : [spelled(name, state)];
}

/** The same few thousand strings come back on every job, so each is read once. */
const READ = new Map<string, string[]>();

/** Every US city a location names, first one first; none for "Texas", "Remote - US" or a city abroad. */
export function citiesIn(location: string): string[] {
  let found = READ.get(location);
  if (!found) {
    found = [...new Set(location.split(/[;|•]|\s\/\s|\s(?:or|and|&)\s/).flatMap(placesInPart))];
    READ.set(location, found);
  }
  return found;
}
