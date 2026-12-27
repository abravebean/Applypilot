/**
 * The US cities a posting's location names, as "Austin, TX". Boards write the same city a dozen ways ("Austin, Texas,
 * United States", "US-TX-Austin", "Austin TX 78701", "Austin"), and a job whose city isn't read is missing from every
 * search for that city. Used by the build only: it reads the city list from disk.
 */
import { readFileSync } from 'node:fs';
import { countryOf, namesUs, statesIn } from '@applypilot/core/config/places.ts';
import { STATE_NAMES } from '@applypilot/core/config/states.ts';
import { cityKey, milesBetween, readCities, spotOf, type CityFile } from './near.ts';

const CITIES = readCities(JSON.parse(readFileSync(new URL('../data/us-cities.json', import.meta.url), 'utf8')) as CityFile);
/** Where a town on the list is; undefined for a place no list has. */
export const townSpot = (place: string) => spotOf(CITIES, place);
const CODE = new Map(Object.entries(STATE_NAMES).flatMap(([code, name]) => [[code.toLowerCase(), code], [name.toLowerCase(), code]] as Array<[string, string]>));

/** Names people use for a city that the list has under another. */
const ALIAS: Record<string, string> = { nyc: 'New York, NY', newyork: 'New York, NY', manhattan: 'New York, NY', 'new york city': 'New York, NY', 'the bronx': 'Bronx, NY', 'washington dc': 'Washington, DC', 'washington d c': 'Washington, DC' };
/** Never a city, though a small town may have the name (Remote, OR; Home, KS; United, PA). */
const NOT_CITY = /\b(?:remote|hybrid|on-?site|in-?office|home|virtual|anywhere|nationwide|statewide|various|locations?|office|headquarters|hq|all|united|states|usa?|region|area|county|state|north|south|east|west|central|northern|southern|eastern|western)$|\bremote\b|^(?:all|any|greater)\b/i;

/** One spelling: "AUSTIN" and "Austin", "Saint Louis" and "St. Louis", "New York City" and "New York". */
const SHORT_NAMES = new Map([['la, CA', 'Los Angeles, CA'], ['okc, OK', 'Oklahoma City, OK'], ['philly, PA', 'Philadelphia, PA'], ['mount view, CA', 'Mountain View, CA'], ['fll, FL', 'Fort Lauderdale, FL'], ['mt view, CA', 'Mountain View, CA'], ['pt charlotte, FL', 'Port Charlotte, FL']]);
function spelled(city: string, state: string): string {
  const alias = state === 'NY' ? ALIAS[cityKey(city)] : state === 'CA' && /^sf$/i.test(city) ? 'San Francisco, CA' : SHORT_NAMES.get(`${cityKey(city)}, ${state}`);
  if (alias) return alias;
  if (state === 'NY' && MORE.get(`${cityKey(city)}, NY`) === 'new york') return 'New York, NY'; // Upper East Side
  let c = city.replace(/\s+/g, ' ').replace(/^[\s.,–-]+|[\s.,–-]+$/g, '');
  c = c.replace(/^(\p{Lu}\p{Ll}{2,})(\p{Lu}\p{Ll}+)$/u, (all, a: string, b: string) => (/^(?:Mac|Sea)$/.test(a) || !CITIES.has(`${cityKey(`${a} ${b}`)}, ${state}`) ? all : `${a} ${b}`)); // SanJose
  if (/^[A-Z]{3,5}$/.test(c) && MORE.has(`${c.toLowerCase()}, ${state}`)) return `${c}, ${state}`; // DFW
  if (c === c.toUpperCase() || c === c.toLowerCase()) c = c.toLowerCase().replace(/(^|[\s.'-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
  // "New orleans", "Silver bay": the filter for New Orleans must find it.
  c = c.replace(/(?<=^\p{Lu}[\p{L}.]* (?:\p{Lu}[\p{L}.]* )?)(?!(?:of|the|and|on|in|by|at|du|des|del|de|la|le|upon|aux)\b)\p{Ll}(?=\p{Ll}{2})/gu, (l) => l.toUpperCase());
  c = c.replace(/^Mc(?!bh\b)([a-z])/, (_, l: string) => `Mc${l.toUpperCase()}`).replace(/^(?:Saint|St\.?) (?=[A-Z])/, 'St. ').replace(/^Ft\.? /, 'Fort ').replace(/^Mt\.? /, 'Mount ').replace(/ Afb$/, ' AFB');
  return `${c}, ${state}`;
}

/** The place as a job shows it, with the town written out the way its filter has it: "N Charleston, SC, United States", "St louis, MO". */
export function writtenOut(location: string, place: string): string {
  const [town, name] = [location.split(',')[0]!, place.split(',')[0]!];
  if (!place || town === name || town.length === location.length) return location;
  const rest = (s: string) => s.replace(/^\S+ /, '').toLowerCase();
  const short = /^(?:N|S|E|W|No|So|St|Ft|Mt|Pt|Saint)\.? \S/i.test(town) && town[0]!.toLowerCase() === name[0]!.toLowerCase() && name.includes(' ') && rest(town) === rest(name);
  return short || town.toLowerCase() === name.toLowerCase() ? `${name}${location.slice(town.length)}` : location;
}

/** "1616 Camden Rd Charlotte": the city at the end of a street address. */
function cityOf(text: string, state: string): string {
  if (!/^\d|\b(?:suite|ste|street|avenue|road|boulevard|blvd|hwy|highway)\b/i.test(text) || known(text, state)) return text;
  const words = text.split(' ');
  return [3, 2, 1].map((n) => words.slice(-n).join(' ')).find((c) => words.length > 2 && c !== text && known(c, state)) ?? text;
}

function memoOf<V>(fn: (k: string) => V): (k: string) => V {
  const seen = new Map<string, V>();
  return (k) => {
    if (!seen.has(k)) seen.set(k, fn(k));
    return seen.get(k)!;
  };
}
/** Townships, bases, neighborhoods and counties a job names as its town, at the town beside them. They are in us-cities.json too. */
const MORE = new Map<string, string>(Object.entries(JSON.parse(readFileSync(new URL('../data/more-places.json', import.meta.url), 'utf8')) as CityFile).flatMap(([state, places]) => places.split(';').map((p) => { const [name, beside] = p.split('='); return [`${name}, ${state}`, beside!] as const; })));
/** Towns whose name looks like no town's. */
const TOWNS_AFTER_ALL = new Set(['key west, FL', 'mountain home, AR', 'mountain home, ID', 'mountain home, TX', 'mountain home, NC', 'north east, MD', 'north east, PA', 'sun city west, AZ', 'george west, TX', 'pueblo west, CO', 'sweet home, OR', 'farr west, UT', 'viera east, FL', 'central, LA', 'rotonda west, FL', 'town and country, MO']);
export const known = (city: string, state: string): boolean => {
  const key = `${cityKey(city)}, ${state}`;
  return MORE.has(key) || ((!NOT_CITY.test(city) || TOWNS_AFTER_ALL.has(key)) && spotOf(CITIES, `${city}, ${state}`) !== undefined);
};

const SHORT: Array<[RegExp, string]> = [
  [/^N(?:o)?\.? (?=\p{Lu})/u, 'North '], [/^S(?:o)?\.? (?=\p{Lu})/u, 'South '], [/^E\.? (?=\p{Lu})/u, 'East '], [/^W\.? (?=\p{Lu})/u, 'West '], [/^Pt\.? (?=\p{Lu})/u, 'Port '],
  [/ T(?:wp|WP)\.?$/, ' Township'], [/ Hts\.?$/, ' Heights'], [/ Bch\.?$/, ' Beach'], [/ Pk\.?$/, ' Park'], [/ Vlg\.?$/, ' Village'], [/^(St|Ft|Mt)\.(?=\p{Lu})/u, '$1. '],
];
/** Many townships share a name, often far from the town of that name in the same state. */
const TWO_OF_THEM = /^(?:washington|franklin|hanover|union|clinton|jackson|springfield|robinson|covington|fairfield|lawrence|liberty|hamilton|mansfield|monroe|greenwich|chester|chesterfield|oakland|waterford|oxford|harrison|perry|salem|lincoln|marion|center|green|berlin|middletown|wayne|warren|madison|jefferson|concord|plain|richland) township$/;
/**
 * The town a longer name is a part of: "South Austin", "Columbia South", "Kansas City Metro", "Boston Hub", "Lubbock #5 (2602 50th St.)",
 * "Moon Twp". Undefined when it is no town we know.
 */
function townWithin(name: string, state: string): string | undefined {
  let at = name.replace(/\s*#\s?\d.*$/, '');
  for (const [short, long] of SHORT) at = at.replace(short, long);
  const said = (town: string) => (name === name.toUpperCase() ? town.toLowerCase() : town);
  if (at !== name && known(at, state)) return said(at);
  if (TWO_OF_THEM.test(cityKey(at))) return undefined;
  const bare = at
    .replace(/^(?:Downtown|Uptown|Midtown|Central|Metro|Greater|(?:North|South)(?:ern|east|west|eastern|western)?|East(?:ern)?|West(?:ern)?) (?=\p{Lu})/u, '')
    .replace(/ (?:(?:Charter )?Township|Boro(?:ugh)?|Village|Metro|Hub|On-?site|Downtown|Midtown|North|South|East|West)$/i, '');
  return bare !== at && bare.length > 3 && known(bare, state) ? said(bare) : undefined;
}

/** One letter too many, missing, wrong or swapped with the next. */
function oneOff(a: string, b: string): 'spelled' | 'other' | null {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.slice(i + 1) === b.slice(i) || a.slice(i) === b.slice(i + 1)) return 'spelled';
  if (a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))) return 'other';
  return null;
}
/** At most two letters off, as in "Cincinatti" and "Pheonxix". */
function twoOff(a: string, b: string): boolean {
  let [before, row] = [[] as number[], Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1;
      next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + same);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j]!, before[j - 2]! + 1);
    }
    [before, row] = [row, next];
  }
  return row[b.length]! <= 2;
}
const TOWNS_OF = new Map<string, string[]>();
const ALL_TOWNS = new Set<string>();
for (const place of CITIES.keys()) {
  const [name, state] = [place.slice(0, -4), place.slice(-2)];
  TOWNS_OF.set(state, [...(TOWNS_OF.get(state) ?? []), name]);
  ALL_TOWNS.add(name);
}
/** "Charlottee, NC" and "Pheonix, AZ": the one town of that state a letter away, unless the name is a town's somewhere else and only one letter differs. A long name may be two off: "Cincinatti". */
export const respelled = memoOf((place: string): string | undefined => {
  const [, town, state] = /^(.+), ([A-Z]{2})$/.exec(place) ?? [];
  const key = town && cityKey(town);
  if (!key || !state || key.length < 6 || /\d/.test(key) || NOT_CITY.test(town) || known(town, state) || townWithin(town, state)) return undefined;
  const near = (TOWNS_OF.get(state) ?? []).filter((t) => t[0] === key[0] && Math.abs(t.length - key.length) < 2 && !MORE.has(`${t}, ${state}`)).flatMap((t) => { const how = oneOff(key, t); return how ? [[t, how] as const] : []; });
  // "de witt" and "dewitt" are one town in two spacings: the spaced one comes first in the list.
  const names = near.filter((n, i) => near.findIndex((o) => o[0].replace(/ /g, '') === n[0].replace(/ /g, '')) === i);
  // Two letters off only in a long name that is no town's anywhere and ends as the town does: Quintana, TX is not Quinlan.
  if (!near.length && key.length > 7 && !/\s/.test(key) && !ALL_TOWNS.has(key)) {
    const far = (TOWNS_OF.get(state) ?? []).filter((t) => t[0] === key[0] && t.length > 6 && t.slice(-2) === key.slice(-2) && Math.abs(t.length - key.length) < 3 && !MORE.has(`${t}, ${state}`) && twoOff(key, t));
    return far.length === 1 ? spelled(far[0]!, state) : undefined;
  }
  if (names.length !== 1 || (names[0]![1] === 'other' && ALL_TOWNS.has(key))) return undefined;
  return spelled(names[0]![0], state).replace(/ (Of|On|The|Du|Upon) /g, (w) => w.toLowerCase());
});

/** "Orange County, CA", "SF Bay Area, California", "Town and Country, MO": known before "Area", "County" and "and" are taken for no part of a name. */
function asItStands(text: string): string | undefined {
  const [, name, end] = /^([^,()]+),\s*([^,]+?)(?:,\s*(?:USA?|United States(?: of America)?))?$/.exec(text.trim()) ?? [];
  const state = end && CODE.get(end.trim().toLowerCase());
  const key = state && `${cityKey(name!)}, ${state}`;
  // "Truth or Consequences" and "King and Queen Court House" are one town each.
  return key && (MORE.has(key) || TOWNS_AFTER_ALL.has(key) || (/ (?:and|or|&) /i.test(name!) && known(name!, state))) ? spelled(name!.trim(), state) : undefined;
}

/** What a board writes in the town's box when it means none. */
const NO_TOWN = /^(?:state ?wide|canada|upstate(?: new york)?|surrounding areas?|varies|(?:customer|client|contractor) site\b.*|multiple cities|flexible|preserve|field|federal|headquarters?|independently contracted|(?:eastern|central|mountain|pacific) time zone|(?:east|west) coast|dmv|pnw|apac|emea|hotel|events|socal|norcal|hospital systems|other|amer|.* division)$/i;
/** What stands behind a town in an office's name: "Dearborn Center", "Montclair Warehouse", "Phoenix Premium Outlet". */
const OFFICE_AFTER = /^(?:(?:surgery |premium |distribution )?(?:center|outlets?)|branch|lab|campus|warehouse|colocation|factory|city|surroundings|local|hq|north|south|east|west|midtown|downtown)$/i;
/** Towns whose name is the last word of many other names: "Dinosaur National Monument", "Yakima Valley", "Little Havana". */
const LAST_WORD = /^(?:monument|valley|mills|battlefield|havana|beach|springs?|grove|creek|lake|falls|heights|village|station|centers?|junction|park|harbor|river|island|point|crossing|corners?|plains?|prairie|summit|forest|garden|college|industry|commerce|church|bridge|canyon|campus|enterprise)$/i;
/** "San Marco" isn't Marco, "McRae Helena" isn't Helena, and "Upstate New York" isn't the city. */
const PART_OF_NAME = /(?:^|\s)(?:St\.?|Saint|San|Santa|Upstate|Mc\p{Lu}\p{L}+)$/iu;
/**
 * The town in a name that says more: "Samet Charlotte", "In-Office in San Francisco", "Dearborn Center", "Austin-", "Minneapolis.".
 * The longest one at its end, else at its start before a word for an office. Undefined when there is none.
 */
export function townInside(name: string, state: string): string | undefined {
  const at = name.replace(/^[\s.),(–-]+|[\s.),(–-]+$/g, '').replace(/(?<=\p{Ll})HQ$/u, '');
  if (at !== name && known(at, state)) return at;
  const words = at.split(/\s+/);
  const sure = (town: string) => known(town, state) && town.length > 4 && !LAST_WORD.test(town) && !TWO_OF_THEM.test(cityKey(town)) && !MORE.has(`${cityKey(town)}, ${state}`);
  for (let n = 1; n < words.length; n++) {
    const [front, town] = [words.slice(0, n).join(' '), words.slice(n).join(' ')];
    // "Raleigh Durham" and "Dallas Fort Worth" name two: the first leads.
    if (!PART_OF_NAME.test(front) && sure(town)) return sure(front) ? front : town;
  }
  for (let n = words.length - 1; n > 0; n--) if (OFFICE_AFTER.test(words.slice(n).join(' ')) && sure(words.slice(0, n).join(' '))) return words.slice(0, n).join(' ');
  return undefined;
}

function placesInPart(part: string): string[] {
  const whole = asItStands(part);
  if (whole) return [whole];
  const text = part
    .replace(/\((?:[^)]*)\)/g, ' ')
    .replace(/\bD\.\s?C\.?/g, 'DC')
    .replace(/\bWashington,?\s*(?:DC\b|Dist(?:rict|\.) of Columbia)/gi, 'Washington, DC')
    .replace(/^District of Columbia\b/i, 'Washington, DC')
    .replace(/(?:\s+[-–—])?\s+(?:HQ|Headquarters|Office)\b/gi, '')
    // A region named after its city: "Greater Boston Area", "San Francisco Bay Area", "Chicago Metro Area".
    .replace(/\bGreater (?=[A-Z])/g, '')
    .replace(/(?<=[a-z]{2,}) (?:Bay|Metro|Metropolitan)? ?Area\b/gi, '')
    .replace(/\s*>\s*/g, ', ')
    // The ZIP code; five digits at the start are a house number.
    .replace(/(?<=\S.*)\b\d{5}(?:-\d{4})?\b/g, ' ')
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
    if (state === 'CA' && /^sf$/i.test(city)) return [spelled(city, state)];
    if (state === 'NY' && ALIAS[cityKey(city)]) return [ALIAS[cityKey(city)]!];
    // "New York" alone is the city on job boards; any other state's name alone is the state.
    if (CODE.has(city.toLowerCase()) && !(state === 'NY' && /^new york$/i.test(city))) continue;
    if (known(city, state)) return [spelled(city, state)];
  }
  // "US California (Redwood City) - Office, CA"
  const inside = [...part.matchAll(/\(([\p{Lu}][^(),]{2,30})\)/gu)].map((m) => m[1]!).find((c) => known(c, state));
  if (inside) return [spelled(inside, state)];
  const within = bits[0] && townWithin(bits[0], state);
  if (within) return [spelled(within, state)];
  if (/\barea\b/i.test(part)) return [];
  // A place the list doesn't have, plainly written: "Research Triangle Park, NC", but not "West Texas, TX".
  const plain = /^([A-Za-z .'’-]{2,40}?),\s*([A-Za-z ]+?)(?:,|$)/.exec(text);
  if (!plain || CODE.get(plain[2]!.toLowerCase()) !== state) return [];
  const name = plain[1]!.trim();
  if (NO_TOWN.test(name)) return [];
  const its = townInside(name, state);
  if (its) return [spelled(its, state)];
  return NOT_CITY.test(name) || CODE.has(name.toLowerCase()) || CODE.has(name.split(' ').at(-1)!.toLowerCase()) ? [] : [spelled(name, state)];
}

/** The same few thousand strings come back on every job, so each is read once. */
const READ = new Map<string, string[]>();

/** Every US city a location names, first one first; none for "Texas", "Remote - US" or a city abroad. */
export function citiesIn(location: string): string[] {
  let found = READ.get(location);
  if (!found) {
    const read = (text: string) => [...new Set(text.split(/[;|•]|\s\/\s|\s(?:or|and|&)\s/).flatMap(placesInPart))];
    const whole = asItStands(location);
    found = whole ? [whole] : read(location);
    // The city may be only in brackets: "Hybrid (Burbank, CA)".
    if (!found.length) found = read([...location.matchAll(/\(([^()]+, ?[A-Z]{2})\)/g)].map((m) => m[1]).join(';'));
    READ.set(location, found);
  }
  return found;
}

/** Which state a city is in when a posting leaves it out (made by scripts/city-states.cjs). */
const STATE_OF = JSON.parse(readFileSync(new URL('../data/city-states.json', import.meta.url), 'utf8')) as { likely: CityFile; anywhere: CityFile; counties: CityFile; abroad: string };
/** City names to the states they are in: every state with a sizable one, and the one state of a name that needs no more said. */
const byName = (file: CityFile) => {
  const states = new Map<string, string[]>();
  for (const [state, names] of Object.entries(file)) for (const n of names.split(';')) states.set(n, [...(states.get(n) ?? []), state]);
  return states;
};
const LIKELY = byName(STATE_OF.likely);
const ANYWHERE = byName(STATE_OF.anywhere);
const only = (states: string[] | undefined): string | undefined => (states?.length === 1 ? states[0] : undefined);
const COUNTIES = readCities(STATE_OF.counties);
const COUNTY_IN = new Map<string, string[]>();
for (const key of COUNTIES.keys()) COUNTY_IN.set(key.slice(0, -4), [...(COUNTY_IN.get(key.slice(0, -4)) ?? []), key.slice(-2)]);
/** Whether a town of this name alone, at an employer in many states, would be taken for one in this state. */
export const likelyIn = (town: string, state: string): boolean => only(LIKELY.get(cityKey(town))) === state;
/** The states where a town of this name is large enough to be meant. */
export const likelyStates = (town: string): readonly string[] => (OTHER_MEANING.has(cityKey(town)) || ABROAD.has(cityKey(town)) || NOT_CITY.test(town) ? [] : (LIKELY.get(cityKey(town)) ?? []));
/** From the middle of a county to a city in it, at most. */
const COUNTY_MILES = 60;
const ABROAD = new Set(STATE_OF.abroad.split(';'));
/** Large cities whose name alone says something else on a job board. */
const OTHER_MEANING = new Set(['mobile', 'normal', 'union', 'uptown', 'paradise', 'plantation', 'central city', 'financial district', 'south shore', 'near north side']);

/** The state of "Manhasset, Nassau" (a city and its county), when only one state has both. */
function stateWithCounty(city: string, county: string): string | undefined {
  const name = cityKey(county.replace(/ county$/i, ''));
  const states = Object.keys(STATE_OF.counties).filter((state) => COUNTIES.has(`${name}, ${state}`) && known(city, state));
  if (states.length < 2) return states[0];
  const near = states.filter((state) => milesBetween(COUNTIES.get(`${name}, ${state}`)!, spotOf(CITIES, `${city}, ${state}`)!) < COUNTY_MILES);
  return near.length === 1 ? near[0] : undefined;
}

const NAMED_STATE = new RegExp(`\\b(${Object.values(STATE_NAMES).join('|')})\\b`, 'g');
/** The state the posting's text gives a city: "our Columbus, OH store", or the only one of its states that is named. */
function stateInText(city: string, text: string): string | undefined {
  if (!text || !/^[A-Za-z][A-Za-z .'’-]{2,30}$/.test(city)) return undefined;
  const written = new RegExp(`\\b${city.replace(/\./g, '\\.')},? ([A-Z]{2}\\b|[A-Z][a-z]+(?: [A-Z][a-z]+)?)`).exec(text)?.[1];
  const state = written && (CODE.get(written.toLowerCase()) ?? CODE.get(written.split(' ')[0]!.toLowerCase()));
  const likely = LIKELY.get(cityKey(city)) ?? [];
  // "Offices in Geneva, Washington and Boston" is a list of cities.
  if (state && known(city, state) && (likely.includes(state) || !/^(?:Washington|New York)/.test(written))) return state;
  if (ABROAD.has(cityKey(city))) return undefined;
  // A long list of states is the fine print on pay, not where the job is.
  const named = [...new Set([...text.matchAll(NAMED_STATE)].map((m) => CODE.get(m[1]!.toLowerCase())!))];
  const fit = named.length > 3 ? [] : named.filter((s) => likely.includes(s));
  return fit.length === 1 ? fit[0] : undefined;
}

/** "Lincoln" is a city in Nebraska and a town in Rhode Island: an employer's other jobs may say which, its benefits can't. */
const inOneState = (city: string): boolean => Object.keys(STATE_NAMES).filter((s) => known(city, s)).length === 1;
/** "Hanscom AFB", "Fort Meade": named alone everywhere, and each in one state. */
const BASE = /\b(?:AFB|Air Force Base|JBSA|Joint Base|Naval (?:Base|Air Station)|Arsenal|Proving Ground)\b|^(?:Fort|Ft\.?|Camp) \p{Lu}/iu;
const stateOfBase = (name: string): string | undefined => {
  if (!BASE.test(name)) return undefined;
  const states = Object.keys(STATE_NAMES).filter((s) => known(name, s));
  return states.length === 1 ? states[0] : undefined;
};
/** Benefits and programs only a job in the US speaks of. */
const ONLY_HERE = /\b401\s?\(?k\)?|\bW-?2\b|\bFMLA\b|\bFLSA\b|\bE-Verify\b|\bMedica(?:re|id)\b/;
/**
 * A US place written without its state, or with it in small letters, as "Manhasset, NY". Some job systems send
 * "Manhasset, Nassau, United States" or "Spokane, United States", and those jobs were missing from every search for
 * their state and city. A name that means one place is settled by itself, and "Columbus" or "Springfield" only by the
 * posting's own words (`text`): "Columbus, Ohio" written there, or one of its states and few others. "Eatontown" with no
 * country counts as a US town when the posting offers a 401(k) or the like, and no larger place abroad has the name.
 */
export function withState(location: string, text = ''): string {
  if (location.includes(';')) return location.split(/\s*;\s*/).map((l) => withState(l, text)).join('; ');
  if (/[|•]/.test(location) || statesIn(location).length) return location;
  // "United States - Wayne", "USA NC": the country first.
  const usFirst = /^(?:United States|USA)(?:\s*[-\u2013,]\s*|\s+(?=[A-Z]{2}$))(\p{Lu}[\p{L} .'\u2019-]+)$/u.exec(location)?.[1];
  if (usFirst && !NOT_CITY.test(usFirst)) {
    const read = withState(`${usFirst}, United States`, text);
    return statesIn(read).length ? read : location;
  }
  if (/^(?:Dist\.? of Columbia|(?:Washington,? )?DC Metro(?: Area)?)(?:, United States)?$/i.test(location)) return 'Washington, DC';
  const mode = /\s\((?:hybrid|remote|on-?site)\)$/i.exec(location)?.[0] ?? '';
  const said = location.slice(0, location.length - mode.length).trim();
  const code = /^([A-Z]{2})(?:[ -]+(?:office|address|location|area|metro|market|hq))?$/i.exec(said)?.[1];
  // "GA", "MD": also the codes of countries, so the posting has to say it is in the US.
  if (code && CODE.has(code.toLowerCase()) && code === code.toUpperCase()) return namesUs(text) || ONLY_HERE.test(text) || new RegExp(`\\b${STATE_NAMES[code]}\\b`).test(text) ? `${code}, United States${mode}` : location;
  // "AZ_Mesa_HQ"
  const joined = /^([A-Z]{2})_([A-Za-z. ]+?)(?:_.*)?$/.exec(said);
  if (joined && known(joined[2]!, joined[1]!)) return `${spelled(joined[2]!, joined[1]!)}${mode}`;
  // "El paso tx", "Pewaukee, Wi"
  const small = /^([A-Za-z .'’-]+?),? ([A-Za-z]{2})$/.exec(said);
  if (small && known(small[1]!, small[2]!.toUpperCase())) return `${spelled(small[1]!.toLowerCase(), small[2]!.toUpperCase())}${mode}`;
  const saidUs = /,\s*(?:united states(?: of america)?|usa?|u\.s\.a?\.?)$/i.exec(said);
  const bits = (saidUs ? said.slice(0, saidUs.index) : said).split(',').map((b) => b.trim());
  const city = bits[0]!;
  // "Broward County", "Harford, United States": a county only one state has, and no town of that name.
  const county = bits.length === 1 && (/ county$/i.test(city) || (saidUs && !Object.keys(STATE_NAMES).some((s) => known(city, s)))) ? cityKey(city.replace(/ county$/i, '')) : '';
  const countyState = county && only(COUNTY_IN.get(county));
  if (countyState) return `${city.replace(/ county$/i, '')} County, ${countyState}${mode}`;
  if (!saidUs && countryOf([said]) !== 'unknown') return location;
  if (bits.length > 2 || NOT_CITY.test(city) || CODE.has(city.toLowerCase()) || OTHER_MEANING.has(cityKey(city))) return location;
  // "Southampton, Hampshire" is in England: a county counts only next to "United States", or called a county.
  if (bits.length === 2 && !saidUs && !/ county$/i.test(bits[1]!)) return location;
  const state = bits.length === 2 ? stateWithCounty(city, bits[1]!) : (stateInText(city, text) ?? stateOfBase(city) ?? only((saidUs || (ONLY_HERE.test(text) && !ABROAD.has(cityKey(city)) && inOneState(city)) ? LIKELY : ANYWHERE).get(cityKey(city))));
  return state ? `${spelled(city, state)}${mode}` : location;
}

/** A place with no country whose name belongs to a much larger city abroad: "Bristol", "Oxford", "Liverpool, Merseyside". */
export const cityAbroad = (location: string): boolean => countryOf([location]) === 'unknown' && !namesUs(location) && ABROAD.has(cityKey(location.replace(/\s*\([^)]*\)/g, '').split(',')[0]!));

/** "Palo Alto; Zurich, California" leaves "Zurich, CA": a city abroad with the state of the one beside it. */
export const borrowsState = (town: string): boolean => ABROAD.has(cityKey(town.slice(0, -4))) && !known(town.slice(0, -4), town.slice(-2));

/** City names that are also words of a title ("Account Executive, Enterprise"): the title has to give the state too. */
const ALSO_WORDS = new Set(['mobile', 'enterprise', 'commerce', 'industry', 'normal', 'union', 'energy', 'media', 'independence', 'liberty', 'home', 'golf', 'price', 'pharr', 'reading', 'bath', 'orange', 'surprise', 'university', 'university park', 'college park', 'college station', 'universal city', 'temple', 'sales', 'hospital', 'early', 'central', 'gas city', 'steelton', 'midway', 'plant city', 'defiance', 'hope', 'grace', 'bishop', 'chef', 'baker', 'mason', 'butler', 'cook', 'ranger', 'page', 'king']);
const RE = memoOf((place: string): { end: RegExp; start: RegExp } | null => {
  const [, city, state] = /^(.+), ([A-Z]{2})$/.exec(place) ?? [];
  if (!city || !state) return null;
  const said = `${city.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/^St\\\. /, '(?:St\\.?|Saint) ')}${place === 'New York, NY' ? '|NYC|New York City' : ''}`;
  const name = `(?:${said})(?:,? ?(?:${state}|${STATE_NAMES[state]})(?: \\d{5})?(?:, ?(?:USA?|United States))?)`;
  const whole = `${name}${ALSO_WORDS.has(cityKey(city)) ? '' : '?'}`;
  return {
    end: new RegExp(`(?:\\s*[-–—|:]\\s*|,\\s*|\\s+in\\s+(?=\\S))${whole}$|\\s*[([]\\s*${whole}\\s*[)\\]]$|(?<=[a-z)])\\s+${name}$`, 'i'),
    // "CT, Winsted - Store Manager" in Winsted, CT: the state first.
    start: new RegExp(`^(?:${whole}\\s*(?:[-–—|:])\\s*|${state}, (?:${said})\\s*[-–—|:]\\s*|[([]\\s*${whole}\\s*[)\\]]\\s*[-–—|:]?\\s*)(?=\\p{L})`, 'iu'),
  };
});
/**
 * "Emergency Veterinarian - Albuquerque, NM" in Albuquerque: the place is beside the title already, and without it the
 * same job in forty towns is one row in the list. Only the job's own place is taken off, never another.
 */
export function withoutPlace(title: string, place: string): string {
  const re = RE(place);
  if (!re) return title;
  // "Accountant | Austin, TX (Hybrid)": the label beside the place goes with it.
  const bare = title.replace(/\s*[([](?:on-?site|in[- ](?:person|office)|hybrid)[)\]]$/i, '');
  const left = (re.end.test(bare) ? bare : title).replace(re.end, '').replace(re.start, '').replace(/[\s,|:–—-]+$/, '');
  // "Jobs in Dallas" or "RN": something that names a job has to be left.
  return /\p{L}{2}/u.test(left) && !/^(?:jobs?|careers?|openings?|now hiring|hiring|work)$/i.test(left) && !/\b(?:in|at|of|for|the|and|or|near|to)$/i.test(left) ? left : title;
}

const TITLE_END = /(?:\s[-–—|]\s*|[,(|[]\s*|\sin\s+)(\p{Lu}[\p{L} .'’-]+,\s*[A-Z]{2})\s*[)\]]?$/u;
const TITLE_START = /^[([]?(\p{Lu}[\p{L} .'’-]+,\s*[A-Z]{2})\s*(?:[)\]]|\s[-–—|:]|[-–—|:]\s)/u;
/** The city a title gives with its state, "Field Service Technician - Tulsa, OK", for a posting whose own place names no city. */
export function cityInTitle(title: string): string {
  for (const said of [TITLE_END.exec(title)?.[1], TITLE_START.exec(title)?.[1]]) {
    const [city, state] = said?.split(/,\s*/) ?? [];
    if (city && state && CODE.has(state.toLowerCase()) && known(city, state)) return spelled(city, state);
  }
  return '';
}

const TOWN_ANYWHERE = /(?<![\p{L}-])(\p{Lu}[\p{L}.'’-]*(?: \p{Lu}[\p{L}.'’-]*){0,3})(,)? ?([A-Z]{2})(?!\p{L}|['’]\p{L}|\/\p{Lu}{2}\b)/gu;
/** "Washington DC", "Frederick MD": without the comma, letters that are a license or a word more often than a state don't count. */
const UNSURE_CODE = /^(?:MD|PA|IN|OR|ME|OK|HI|LA|CO|DE|MA|MS|MT|AL|ID|CT)$/;
const BEFORE_TOWN = /(\p{Lu}[\p{L}.'’-]+(?: \p{Lu}[\p{L}.'’-]+){0,2})(?:\/|,? (?:&|and) )$/u;
const AND_BEFORE = /(\p{Lu}[\p{L}.'’-]+(?: \p{Lu}[\p{L}.'’-]+){0,2})(?:\/|,? (?:&|and) |, )$/u;
/** "Pampa, Texas" → "Pampa, TX". Not "Nevada, Missouri": in a title that is two states. */
const STATE_IN_FULL = new RegExp(`(\\p{Lu}[\\p{L}.'’-]*(?: \\p{Lu}[\\p{L}.'’-]*)*), (${Object.values(STATE_NAMES).sort((a, b) => b.length - a.length).join('|')})(?![\\p{L}-]| (?:\\p{Lu}\\p{Ll}|&|D\\.?C|- [A-Z]{2}\\b)|, D\\.?C)`, 'gu');
const inCodes = (title: string): string => title.replace(STATE_IN_FULL, (all, name: string, state: string) => (CODE.has(name.toLowerCase()) && name !== 'New York' ? all : `${name}, ${CODE.get(state.toLowerCase())}`));
/** Every town a title names with its state, "Store Manager - Toledo, OH Store", "Rep (Asheville, NC/Greenville, SC)". */
export function townsInTitle(said: string): string[] {
  const title = inCodes(said);
  const towns = new Set<string>();
  for (const m of title.matchAll(TOWN_ANYWHERE)) {
    const [whole, name, comma, state] = m;
    if (!CODE.has(state!.toLowerCase()) || !whole.includes(' ') || (!comma && UNSURE_CODE.test(state!)) || /^ (?:is )?preferred|^\)? or [^|–-]{0,20}\bremote\b/i.test(title.slice(m.index + whole.length))) continue;
    const words = name!.split(' ');
    const town = words.map((_, i) => words.slice(i).join(' ')).find((w) => known(w, state!) && !NOT_CITY.test(w));
    if (!town) continue;
    // "Cincinnati/Dayton, OH", "Great Neck, East Meadow and Baldwin, NY"
    const list = [town];
    for (let before = title.slice(0, m.index + name!.length - town.length), at = BEFORE_TOWN.exec(before); at; at = AND_BEFORE.exec(before)) {
      if (!known(at[1]!, state!) || NOT_CITY.test(at[1]!)) break;
      list.unshift(at[1]!);
      before = before.slice(0, at.index);
    }
    for (const t of list) towns.add(spelled(t, state!));
  }
  return [...towns];
}

/** "Pastry Cook - The Langham, Chicago" under "United States": a city at the end that is in one state only, and is nothing else. */
const CITY_LAST = /(?:\s[-–—|]\s*|,\s+|\()(\p{Lu}[\p{L}.'’-]+(?: \p{Lu}[\p{L}.'’-]+){0,2})\)?$/u;
export function cityAlone(title: string): string {
  const city = CITY_LAST.exec(title)?.[1] ?? '';
  const key = cityKey(city);
  if (!city || NOT_CITY.test(city) || CODE.has(city.toLowerCase()) || OTHER_MEANING.has(key) || ALSO_WORDS.has(key) || /^(?:lead|willow|montgomery)$/.test(key)) return '';
  const state = only(LIKELY.get(key));
  return state ? spelled(city, state) : '';
}

const TOWN_IN_TEXT = new RegExp(`(\\p{Lu}[\\p{L}.'’-]*(?: \\p{Lu}[\\p{L}.'’-]*){0,3}),? (${Object.values(STATE_NAMES).join('|')}|[A-Z]{2})\\b`, 'gu');
/** The employer's own seat or history, not where this job is. */
const NOT_HERE = /\b(?:headquarter\w*|based|founded|offices?|born|started|corporate|hq|main campus|locations? in)\b[^.\n]{0,40}$/i;
/** The one US town a posting's text names with its state, for a place that is only a school's or an office's name ("West Park Bilingual Academy"); '' when it names more or none. */
export function onlyTownIn(text: string): string {
  const towns = new Set<string>();
  for (const m of text.matchAll(TOWN_IN_TEXT)) {
    const state = CODE.get(m[2]!.toLowerCase());
    if (!state || (m[2]!.length === 2 && text[m.index + m[0].length - 3] !== ' ')) continue;
    const words = m[1]!.split(' ');
    for (let i = 0; i < words.length; i++) {
      const city = words.slice(i).join(' ');
      if (!known(city, state)) continue;
      // Any other town in the text, the head office's too, leaves the question open.
      if (NOT_HERE.test(text.slice(Math.max(0, m.index - 60), m.index))) return '';
      towns.add(spelled(city, state));
      break;
    }
    if (towns.size > 1) return '';
  }
  return [...towns][0] ?? '';
}

const TOWN_STATE = /(\p{Lu}[\p{L}.'’-]*(?: \p{Lu}[\p{L}.'’-]*){0,4}), ([A-Z]{2})\b/gu;
/** The first town an ad names anywhere, "Be the First Technician on a New Case: Odessa, TX | 15 hrs": the longest name that is a real town. */
export function townIn(title: string): string {
  for (const [, said, state] of title.matchAll(TOWN_STATE)) {
    if (!CODE.has(state!.toLowerCase())) continue;
    const words = said!.split(' ');
    for (let i = 0; i < words.length; i++) if (known(words.slice(i).join(' '), state!)) return spelled(words.slice(i).join(' '), state!);
  }
  return '';
}

/** Every town a title or a line names with its state. */
function townsNamed(line: string): string[] {
  return [...new Set([...line.matchAll(TOWN_STATE)].map((m) => townIn(m[0])).filter(Boolean))];
}
/** "Sales Director - Relocate to Charlottesville, VA!", "Washington, DC Metro", "near Omaha, NE": not the town the work is in. */
const AROUND = /\brelocat|\b(?:metro|area|region|territory|near|surrounding|outside|remote)\b/i;
/** "Northern Colorado & Cheyenne, WY", "Toledo, OH or nearby": one of several. */
const ONE_OF_SEVERAL = /(?:&|\/|\band\b|\bor\b)\s*\p{Lu}[^|(–—]*, [A-Z]{2}\b|, [A-Z]{2}\s*(?:&|\/|\band\b|\bor\b)/u;
const LOCATION_LINE = /^\W*(?:(?:job|work|position|office|primary) )?location\s*:\s*([^\n]{4,60}?)\s*(?:\|\s*[a-z][a-z &/-]{2,30}:[^\n]*)?$/gim;
const ONLY_DC = /^(?:\d{5}, )?(?:washington, )?(?:d\.?c\.?|dist(?:rict|\.)? of columbia)(?:, (?:united states|usa?))?$/i;
/** Miles between two towns nobody would call one place to work. */
const APART = 50;
/** "Pro Trainer, Pennsylvania", and Whole Foods' store in the Fairfax part of Los Angeles. */
const NO_TOWN_HERE = /^(?:Trainer, PA|Fairfax, CA)$/;
const letters = (text: string): string => text.toLowerCase().replace(/[^a-z]/g, '');
const nameOf = (town: string): string => letters(town.split(',')[0]!);

/**
 * The town a posting itself gives when its board says another. "Security Officer - Jackson, MS" on the board of the
 * Birmingham office is in Jackson, so Jackson leads and the board's place stays behind it. "Bowling Green, TX" with
 * "Location: Bowling Green, KY" in the text is a wrong state picked from a list, and is put right.
 */
export function asPosted(from: string[], title: string, text: string): string[] {
  // "Charlotte, IA" on "Sales Representative | Charlotte, NC / Houston, TX": the same town, in the state the title says.
  const said = townsInTitle(title);
  const listed = said.length < 2 ? from : from.map((l) => {
    const [town, ...more] = citiesIn(l);
    const right = town && !more.length && !said.includes(town) ? said.filter((t) => nameOf(t) === nameOf(town)) : [];
    return right.length === 1 ? right[0]! : l;
  });
  const towns = new Set(listed.flatMap(citiesIn));
  const named = AROUND.test(title) || title.split(/\s-\s|[|(–—]/).some((part) => ONE_OF_SEVERAL.test(part)) ? [] : townsNamed(inCodes(title)).filter((t) => !NO_TOWN_HERE.test(t));
  const lines = [...text.matchAll(LOCATION_LINE)].flatMap((m) => (AROUND.test(m[1]!) ? [''] : townsNamed(inCodes(m[1]!.replace(/\bD\.\s?C\.?(?!\w)/g, 'DC')))));
  const told = named.length === 1 ? named[0]! : new Set(lines).size === 1 && listed.length === 1 ? lines[0]! : '';
  if (!told) return listed;
  // "DC", "20002, Dist. of Columbia, United States" and "Washington, DC" are one place.
  if (told === 'Washington, DC' && listed.some((l) => ONLY_DC.test(l))) return [...new Set(listed.map((l) => (ONLY_DC.test(l) ? told : l)))];
  // "Samet Raleigh, North Carolina" is an office in Raleigh.
  if (towns.has(told)) return listed.map((l) => (townInside(l.split(',')[0]!, told.slice(-2)) === told.slice(0, -4) ? told : l));
  // "Polk County, FL" says less than the board's Lakeland, and "Tysons Corner, VA" is next to its Vienna.
  const spot = MORE.has(`${cityKey(told.slice(0, -4))}, ${told.slice(-2)}`) && spotOf(CITIES, told);
  if (spot && [...towns].some((c) => { const at = spotOf(CITIES, c); return at && milesBetween(at, spot) < 60; })) return listed;
  // "Wilkes Barre" and "Wilkes-Barre", "Brick" and "Brick Township": the board's own spelling stands.
  const [name, state] = [nameOf(told), told.slice(-2)];
  if ([...towns].some((c) => c.slice(-2) === state && (nameOf(c).startsWith(name) || (nameOf(c).includes(name) && known(c.split(',')[0]!, state))))) return listed;
  // "Samet Raleigh, North Carolina" is an office in Raleigh.
  const others = listed.filter((l) => !citiesIn(l).some((c) => nameOf(c) === name) && !(stateNamed(l) === state && letters(l).includes(name)));
  if (named.length === 1 || others.length < listed.length) return [told, ...others];
  if (listed.some((l) => citiesIn(l).some((c) => title.toLowerCase().includes(c.split(',')[0]!.toLowerCase())))) return listed;
  if (named.length) return listed;
  // "Grand Junction, CO" for "Direct Support Professional - Grand Junction", which the board has in Fort Collins.
  const at = spotOf(CITIES, told);
  const miles = [...towns].map((c) => { const from = spotOf(CITIES, c); return at && from ? milesBetween(at, from) : 0; });
  const apart = miles.length > 0 && Math.min(...miles) >= APART;
  if (apart && letters(title).includes(name)) return [told, ...listed];
  // Only the text says so: both are shown when they are in different states or too far apart to drive, with the board's own first.
  return [...towns].some((c) => c.slice(-2) === told.slice(-2)) && !apart ? listed : [...listed, told];
}

/** One item of a list of places, a pay range, a sales area or the employer's own seat: not where this job is done. */
const NOT_THIS_JOB = /\b(?:headquarter\w*|hq|administrative office|founded|born|started|history|regional|range|travel\w*|relocat\w*|cover(?:s|ing)?|across|serv(?:es|ing)|clients?|customers? in|distributor|affiliate|formerly|residents? of|excluding|except|outside|offices in|locations in|sites in|company based|firm based|(?:company|firm|manufacturer|contractor|startup|provider|system|leader|agency|organi[sz]ation|nonprofit|non-profit|university|college|business|headquarters)[^.\n]{0,20} (?:based|located))\b[^.\n]{0,60}$/i;
const WIDER = /^[\s:-]*(?:-? ?based (?:company|firm)|[Mm]etro\w*|greater|[Rr]egions?|[Aa]reas?|(?:[Pp]ay |[Ss]alary )?[Rr]ange|[Mm]arket|[Hh]eadquarter\w*|HQ|and surrounding|or\b|and (?=\p{Lu})|&|\/|,? (?:and|or) \p{Lu})/u;
const ROAMS = /\b(?:regional|territor(?:y|ies)|travel(?:ing|ling)?|nationwide|national|district|area (?:sales )?(?:manager|director)|multiple|various|field sales|outside sales|remote)\b/i;
const LISTED_BEFORE = /(\p{Lu}[\p{L}.'’-]*(?: \p{Lu}[\p{L}.'’-]*){0,3})(?:, [A-Z]{2})?\s*(?:,|&|\/|;|,? and|,? or)\s*$/u;
/** "Licensed Clinician (Ontario Area)", listed in "California". */
const TITLE_AREA = /[-–—|(]\s*(?:Greater )?(\p{Lu}[\p{L}.'’]+(?: \p{Lu}[\p{L}.'’]+){0,2}) [Aa]rea\)?\s*$/u;
/**
 * The town a posting's text gives for a job whose board names only a state or "United States": its "Location:" line, or
 * the one town in the whole text. '' when the text names several, or speaks of an office, a sales area or a pay range.
 */
export function townToldIn(title: string, text: string, states: readonly string[]): string {
  if (ROAMS.test(title)) return '';
  const here = (town: string) => !states.length || states.includes(town.slice(-2));
  const lines = [...text.matchAll(LOCATION_LINE)].map((m) => m[1]!);
  const inLines = [...new Set(lines.filter((l) => !AROUND.test(l)).flatMap(townsNamed))];
  if (inLines.length) return inLines.length === 1 && lines.length === 1 && !ONE_OF_SEVERAL.test(lines[0]!) && here(inLines[0]!) ? inLines[0]! : '';
  const area = TITLE_AREA.exec(title)?.[1];
  if (area && states.length === 1 && !NOT_CITY.test(area) && known(area, states[0]!)) return spelled(area, states[0]!);
  const towns = new Set<string>();
  for (const m of text.matchAll(TOWN_IN_TEXT)) {
    const state = CODE.get(m[2]!.toLowerCase());
    const comma = m[0].slice(0, -m[2]!.length).trimEnd().endsWith(',');
    if (!state || (!comma && m[2]!.length > 2)) continue;
    const words = m[1]!.split(' ');
    const at = words.findIndex((_, i) => known(words.slice(i).join(' '), state));
    if (at < 0 || /^\p{Lu}{2,4}$/u.test(words.slice(at).join(' '))) continue; // "DOJ/DHS, VA"
    const start = m.index + words.slice(0, at).join(' ').length;
    const [before, after] = [text.slice(Math.max(0, start - 90), start).split('\n').at(-1)!, text.slice(m.index + m[0].length, m.index + m[0].length + 30).split('\n')[0]!];
    const beside = LISTED_BEFORE.exec(before)?.[1]?.split(' ');
    const several = beside?.some((_, i) => known(beside.slice(i).join(' '), state) || CODE.has(beside.slice(i).join(' ').toLowerCase()));
    // "San Francisco, and Washington, DC", "New Jersey, Vermont, and Washington State, and Washington DC laws"
    const list = several || (beside && ALL_TOWNS.has(cityKey(beside.join(' ')))) || (beside?.at(-1) === 'State' && CODE.has(beside.slice(0, -1).join(' ').toLowerCase()));
    // "Boston, New York City or Los Angeles" is no Boston in New York.
    const cities = m[2] === 'New York' && /^(?: City\b|,? (?:and|or)\b|, \p{Lu}|\/)/u.test(after);
    if (list || cities || WIDER.test(after) || NOT_THIS_JOB.test(before) || /\bnot\s*$/i.test(before)) return '';
    towns.add(spelled(words.slice(at).join(' '), state));
    if (towns.size > 1) return '';
  }
  const [town] = towns;
  return town && here(town) ? town : '';
}

const NAMES = new RegExp(`\\b(${Object.values(STATE_NAMES).sort((a, b) => b.length - a.length).join('|')})\\b`);
/** The state an ad names, "BCBA Across New York", "in Rockland County, NY": its code, or ''. */
export function stateNamed(title: string): string {
  const code = /, ([A-Z]{2})\b/.exec(title)?.[1];
  return code && CODE.has(code.toLowerCase()) ? code : (CODE.get(NAMES.exec(title)?.[1]?.toLowerCase() ?? '') ?? '');
}

const TITLE_MIDDLE = /\bin (\p{Lu}[\p{L} .'’-]+,\s*[A-Z]{2})(?=\s*[:–—|(,-]|\s+(?:[Ww]ith|for|at)\b)/u;
/** The city in the middle of a title that is a sentence: "Now Hiring in Willingboro, NJ: Behavior Technician". */
export function cityInWords(title: string): string {
  const [city, state] = TITLE_MIDDLE.exec(title)?.[1]?.split(/,\s*/) ?? [];
  return city && state && CODE.has(state.toLowerCase()) && known(city, state) ? spelled(city, state) : '';
}
