/**
 * The state of a job whose posting leaves it out, from where its employer hires. "Mifflintown" at a company whose other
 * jobs are all in Pennsylvania is Mifflintown, PA, and a posting with no place at all from a school with thirty jobs in
 * one city is in that state. Without a state such a job was missing from every search for its state.
 */
import { readFileSync } from 'node:fs';
import { countryOf, statesIn } from '@applypilot/core/config/places.ts';
import { STATE_NAMES } from '@applypilot/core/config/states.ts';
import type { IndexedJob } from '@applypilot/crawler/src/types.ts';
import { cityOfZip, type CityFile } from './near.ts';
import { citiesIn, cityAbroad, known, likelyIn, likelyStates, respelled, stateNamed, withState, onlyTownIn } from './place.ts';

/** Enough openings with a state to say where an employer hires, and that it hires nowhere else. */
const SOME = 3;
const MANY = 4;
/** An employer with this many openings in the US and none abroad means the US town when it names one. */
const NATIONAL = 20;
/** An employer in more states than this may have opened in one more, so a small town there proves less. */
const FEW_STATES = 2;
/** Work that moves around, or a place that isn't one: "(Multiple states)", "Worldwide", "Any station location". */
const NOWHERE = /\b(?:remote|hybrid|virtual|home|multiple|various|any|all|anywhere|nationwide|national|world ?wide|global|international|travel\w*|field|americas?|amer|emea|apac|latam|europe|asia|countries|states|regions?|online|tour(?:ing)?|roving|site specific|guantanamo|puerto rico|san juan|pr|virgin islands|usvi|guam|samoa|mariana\w*|saipan)\b/i;
const MOVES = /\b(?:remote|travel(?:ing|ling)?|national|nationwide|regional|territory|touring|overseas|abroad|international)\b/i;

const ZIPS = JSON.parse(readFileSync(new URL('../data/us-zips.json', import.meta.url), 'utf8')) as CityFile;
/** States as people misspell them after a comma. */
const MISSPELLED: Array<[RegExp, string]> = [
  [/\bPenn?s(?:yl|ly)?v?(?:an|ann)+[iy]?a?\b(?<!Pennsylvania)/, 'Pennsylvania'],
  [/\bMiss?iss?ip+i?\b(?<!Mississippi)/, 'Mississippi'],
  [/\b(South|North) Caroline\b/, '$1 Carolina'],
  [/\bMass?achuss?et+e?s?\b(?<!Massachusetts)/, 'Massachusetts'],
  [/\bTenn?ess?ee?\b(?<!Tennessee)/, 'Tennessee'],
  [/\bCali(?:fronia|forna|foria|fornai)\b/, 'California'],
  [/\bIllin(?:ios|os|iois)\b/, 'Illinois'],
  [/^Forth Worth\b/, 'Fort Worth'],
  [/^Hunstville\b/, 'Huntsville'],
  [/\bFl(?:ordia|orda|oirda)\b/, 'Florida'],
  // Its school district's own page leaves out half of the town's name.
  [/^Way(?=, (?:WA|Washington)\b)/, 'Federal Way'],
  // Short names people type for a city, beside its own state.
  [/^SF(?= Bay Area\b|, (?:CA|California)\b|$)/, 'San Francisco'],
  [/^LA(?=, (?:CA|California)\b)/, 'Los Angeles'],
  [/^OKC(?=, OK\b)/, 'Oklahoma City'],
  [/^SLC(?=, UT\b)/, 'Salt Lake City'],
  [/^FLL(?=, FL\b)/, 'Fort Lauderdale'],
  [/^U[WE]S(?=, NY\b)/, 'New York'],
  [/^VA Beach(?=, VA\b)/, 'Virginia Beach'],
  // The capital and what is around it, as government contractors write it.
  [/^(?:National Capital Region(?: \(NCR\))?|NCR|DMV)(?: ?- ?Hybrid)?$/, 'Washington, DC'],
  // "West Hartford (WHF)": a campus and its short name; "London (GBR)" is a country.
  [/^(\p{Lu}[\p{L} .'’-]+?) \((?!UAE|USA|GBR|CAN|FRA|DEU|ESP|IND|AUS|IRL|POL|ITA|MEX|BRA|NLD|JPN|SGP)[A-Z]{3}\)$/u, '$1'],
  // "KUSA KTVD-TV Denver", "USA (Phoenix)"
  [/^[KW][A-Z]{2,3}(?: [A-Z]{3,4})*-TV (?=\p{Lu}\p{Ll})/u, ''],
  [/^USA \((\p{Lu}\p{Ll}[\p{L} ]+)\)$/u, '$1'],
];
/**
 * "78741, United States" and "USA, 78741" are Austin, "1400 Rail Head Blvd Naples FL, 34110" is Naples, and "Middletown, Pennslyvania" is
 * in Pennsylvania: read before anything asks for the state.
 */
export function mended(location: string): string {
  // "O\'Fallon, IL": the mark a computer puts before a quote.
  location = location.replace(/\\(?=['’])/g, '');
  // "La CaÃ±ada, CA": letters read in the wrong alphabet.
  if (/Ã[\u0080-\u00bf]/.test(location)) location = location.replace(/Ã([\u0080-\u00bf])/g, (_, c: string) => String.fromCharCode(c.charCodeAt(0) + 0x40));
  // "PA_Philadelphia_Depot", "Texas_Remote_Central", "Washington DC_Office": an employer's own code for its sites.
  if (/^[^\s_][^_]*_[^_]+(?:_[^_]+)?$/.test(location)) {
    const [state, town] = location.split('_') as [string, string];
    const code = state.length === 2 ? (Object.hasOwn(STATE_NAMES, state) ? state : undefined) : Object.entries(STATE_NAMES).find(([, name]) => name === state)?.[0];
    if (code && known(town, code)) return `${town}, ${code}`;
    if (code && /^remote$/i.test(town)) return `Remote, ${STATE_NAMES[code]!}`;
    const itself = /^(\p{Lu}[\p{L} ]+?),? ([A-Z]{2})$/u.exec(state);
    if (itself && known(itself[1]!, itself[2]!)) return `${itself[1]!}, ${itself[2]!}`;
  }
  // "2nd Floor, Phoenix, Arizona 85003, AZ" and "Tyler 75701, TX": the state twice, or a ZIP before it.
  const [, before, last] = /^(.*\p{L}),? (?:- )?\d{5}(?:-\d{4})?, ([A-Z]{2})$/u.exec(location) ?? [];
  if (before && Object.hasOwn(STATE_NAMES, last!)) {
    const town = before.replace(new RegExp(`,? (?:${STATE_NAMES[last!]}|${last})$`, 'i'), '').replace(/[\s,–-]+$/, '');
    if (known(town.split(',').at(-1)!.trim(), last!)) return `${town}, ${last}`;
  }
  const zip = /^(?:(?:United States|USA?),\s*)?(\d{5})(?:-\d{4})?(?:,\s*(?:United States|USA?))?$|^(.*?),?\s([A-Z]{2}),\s*(\d{5})$/.exec(location.trim());
  const town = zip?.[2]?.split(',').at(-1)!.trim();
  if (town && known(town, zip![3]!)) return `${town}, ${zip![3]}`;
  const at = zip && cityOfZip(ZIPS, zip[1] ?? zip[4]!);
  if (at && (zip[1] || zip[3] === at[1])) return `${at[0].replace(/(?<![\p{L}'\u2019])\p{L}/gu, (c) => c.toUpperCase())}, ${at[1]}`;
  // A gym chain's own code, then the town and its street corner: "TXBG1 - Baytown: Garth Rd I-10", "FLB1C - Bradenton 14th St. W".
  const [, its1, corner] = /^([A-Z]{2})[A-Z0-9]{2,4} - (\p{Lu}[^,]{4,80})$/u.exec(location) ?? [];
  if (corner && Object.hasOwn(STATE_NAMES, its1!)) {
    const words = corner.split(':')[0]!.split(' ');
    for (let n = Math.min(words.length, 4); n > 0; n--) if (known(words.slice(0, n).join(' '), its1!)) return `${words.slice(0, n).join(' ')}, ${its1}`;
  }
  for (const [wrong, right] of MISSPELLED) if (wrong.test(location)) return mended(location.replace(wrong, right));
  // "Ideal Dental Waxahachie, TX", "US Houston, TX"
  const [, its, code] = /^(?:Ideal Dental|Samet|Strava|US|In Office in|South of) (\p{Lu}[^,]+), ([A-Z]{2})$/u.exec(location) ?? [];
  if (its && known(its, code!)) return `${its}, ${code}`;
  // "TX - Austin, TX", "NJ - Bridgeport (Uptown)"
  const [, state, inIt] = /^([A-Z]{2}) - (\p{Lu}[\p{L} .'\u2019-]+?)(?: \([^()]*\))?(?:, \1)?$/u.exec(location) ?? [];
  if (inIt && known(inIt, state!)) return `${inIt}, ${state}`;
  // "Charlottee, NC", "Pittsburg, Pennsylvania, United States"
  const said = /^([\p{L}][\p{L}\p{M} .'\u2019-]{4,40}), ?([^,;|]+?)(?:, ?(?:USA?|United States))?$/u.exec(location);
  const states = said ? statesIn(`${said[1]!}, ${said[2]!}`) : [];
  // "Minnesota" is a letter away from the town of Minneota.
  const right = states.length === 1 && said![1]!.trim() !== STATE_NAMES[states[0]!] && /^(?:[A-Z]{2}|\p{Lu}[\p{L} ]+)(?: \d{5})?$/u.test(said![2]!) ? respelled(`${said![1]!.trim()}, ${states[0]!}`) : undefined;
  if (right) return location.replace(said![1]!, right.slice(0, -4));
  return location.replace(/, ([A-Z])([a-z])\.?$/, (all, a: string, b: string) => (known(location.split(',')[0]!, a + b.toUpperCase()) ? `, ${a}${b.toUpperCase()}` : all));
}
/** "Redesign Health, NY" at Redesign Health and "Cosmic, CA" at Cosmic Robotics: the employer stands where the town belongs, so only the state is known. */
function ownName(location: string, brand: string): boolean {
  const letters = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '');
  const said = location.split(',')[0]!.replace(/,? (?:Inc|LLC|Corp|Co|HQ|Headquarters|Office)\.?$/i, '').trim();
  const [place, name] = [letters(said), letters(brand.replace(/^(?:The|With) /, ''))];
  if (place.length < 5 || !(place === name || (!/\s/.test(said) && name.startsWith(place) && /^\W/.test(brand.replace(/^(?:The|With) /, '').slice(said.length))))) return false;
  const states = statesIn(location);
  // "Newberry Health, SC" is in Newberry, which is read later on.
  return states.length === 1 && location.includes(',') && !known(said, states[0]!) && !known(said.split(' ')[0]!, states[0]!) && !citiesIn(location).some((c) => known(c.slice(0, -4), states[0]!));
}

/** "Ideal Dental McDonough, Georgia, United States", "Campus Austin, TX", "Alloy New York": the employer's own name in front of the town. "Westfield Center, OH" is a town. */
export function withoutEmployer(location: string, company: string): string {
  // "Samet Charlotte" at Samet Corporation, "Omen East - Cambridge, MA" at Omen AI
  const brand = company.replace(/,? (?:Inc|LLC|Corp|Corporation|Company|Co|Ltd|AI|Group)\.?$/i, '');
  if (ownName(location, brand)) return inUs(statesIn(location)[0]!);
  if (brand.length < 3 || !location.startsWith(`${brand} `)) return location;
  const rest = location.slice(brand.length).replace(/^[\s:–—-]+/, '');
  if (/^(?:US )?remote\b/i.test(rest)) return rest;
  // "Strava SF, CA", "Campus NYC, NY"
  const city = /^(SF|NYC)(?:, (?:[A-Z]{2}|California|New York))?(?:, (?:USA?|United States))?$/.exec(rest)?.[1];
  if (city) return city === 'SF' ? 'San Francisco, CA' : 'New York, NY';
  const states = statesIn(location);
  const town = rest.split(',')[0]!;
  if (states.length === 1 && rest.includes(',')) return known(town, states[0]!) && !known(location.split(',')[0]!, states[0]!) ? rest : location;
  return !rest.includes(',') && !citiesIn(location).some((c) => c.startsWith(`${location},`)) && citiesIn(rest).some((c) => c.startsWith(`${rest},`)) ? rest : location;
}
/** "The City of Fort Worth" and its "Water" department. City of Hope is a hospital. */
const TOWN_OFFICE = /^(?:the )?(?:city|town|village|borough) of (?!hope\b|refuge\b|god\b)(\p{Lu}[\p{L} .'\u2019-]+)$/iu;

const US_SYSTEMS: ReadonlySet<string> = new Set(['paylocity', 'isolved', 'hireology']);

interface Home { states: Map<string, number>; towns: Map<string, Set<string>>; placed: number; abroad: boolean; learned: boolean }

/** What follows the town in a school district's name: "Novi Community School District", "Hazel Park Schools", "Graham ISD", "Rockford Public Schools". */
const DISTRICT_AFTER =
  /^(?:(?:public|community|city|ind(?:ependent|\.)?|unified|area|central|consolidated|local|elementary|union|exempted|special|municipal|regional|joint|separate|charter|comm(?:unity|\.)?|cons\.?|unit|village|high|board of education|no\.?|#?\d[\w-]*)\s+)*(?:schools?|sch(?:ool)? (?:district|dist|corporation|system)|[CUI]*SD|CCSD)\b(?! of)/i;
const DISTRICT_OF = /^(?:the )?(?:(?:community |charter |public )?schools?|(?:(?:independent|unified|public) )?school (?:district|city)) of (?:the )?(?:(?:city|town|village|borough) of )?(\p{Lu}[\p{L} .'\u2019-]+?)(?: (?:area|schools?)\b.*)?$/iu;
/** Names of towns that districts elsewhere in the state carry too, after a township, a founder or a tree. "Hamilton City Schools" is in Hamilton. */
const NOT_THE_TOWN = /^(?:bethel|clay|franklin|green|hamilton|highland|jackson|jefferson|lake|liberty|lincoln|madison|monroe|northwest|perry|plain|pleasant valley|riverside|springfield|sycamore|union|washington|wayne|westwood)$/i;
const SCHOOLS = /\b(?:schools?|sch|[CUI]*SD|CCSD)\b/i;

/** The town a school district is named after, for a board that gives only its state: "Novi, MI". Undefined when its name says none. */
export function schoolTown(company: string, state: string): string | undefined {
  if (!SCHOOLS.test(company)) return undefined;
  const of = DISTRICT_OF.exec(company)?.[1];
  if (of) return known(of, state) && !/\bcounty$/i.test(of) ? `${of}, ${state}` : undefined;
  const words = company.replace(/^the /i, '').split(/\s+/);
  for (let n = Math.min(4, words.length - 1); n > 0; n--) {
    const rest = words.slice(n).join(' ');
    if (!DISTRICT_AFTER.test(rest)) continue;
    // "Kettering City Schools" are in Kettering, "Garden City Public Schools" in Garden City.
    const short = n > 1 && /^city$/i.test(words[n - 1]!) && /^(?:schools?|exempted)\b/i.test(rest) ? words.slice(0, n - 1).join(' ') : '';
    const town = short && known(short, state) ? short : words.slice(0, n).join(' ');
    if (known(town, state) && (short || /^city\b/i.test(rest) || !NOT_THE_TOWN.test(town))) return `${town}, ${state}`;
  }
  return undefined;
}
/** The one state a location gives and nothing more: "Michigan, United States", "Indiana, IN". */
function stateOnly(location: string): string | undefined {
  const [state, ...more] = statesIn(location);
  if (!state || more.length) return undefined;
  const name = STATE_NAMES[state]!;
  return location.split(',').every((p) => [name, state, 'United States', 'USA', 'US'].includes(p.trim())) ? state : undefined;
}
/** School divisions are Canadian; their boards leave the country out. */
const CANADIAN_SCHOOLS = /\bschool division\b|^(?:saskatoon|regina) (?:public|catholic)\b/i;
/** Where a school's job is when its board gives no town. */
function atSchool(location: string, company: string): string {
  if (location === 'United States' && CANADIAN_SCHOOLS.test(company)) return 'Canada';
  const state = stateOnly(location);
  return (state && schoolTown(company, state)) ?? location;
}

/** "NY-Licensed Behavior Analyst Professional Services, PLLC", "Empire ABA": which of its companies hires, in the list of places. */
const A_COMPANY = /\b(?:PLLC|LLC|Inc\.?|Corp\.?|Ltd\.?|ABA)$/;
const namesCompany = (location: string): boolean => {
  const name = location.replace(/^[A-Z]{2}-(?=\p{Lu})/u, '');
  return A_COMPANY.test(name) && !statesIn(name).length && !citiesIn(name).length;
};
/** The places without the names of companies among them. "Hamden, CT" in the title then settles a list that starts at the head office in another state. */
function withoutCompanies(locations: string[], title: string): string[] {
  const left = locations.filter((l) => !namesCompany(l));
  if (!left.length || left.length === locations.length) return locations;
  // "Newark, NJ; Remote, New Jersey; Spring, TX" in one line
  const places = left.flatMap((l) => l.split(/;\s*/).filter(Boolean));
  const state = stateNamed(title);
  // A place without a state ("Rye Brook") finds its own later on.
  const there = state ? places.filter((l) => !statesIn(l).length || statesIn(l).includes(state)) : places;
  return there.length ? there : [inUs(state)];
}

/** "Federal Services Division", "Fire Department": a part of the employer, with people in many towns. */
const A_TEAM = /\b(?:division|department|dept|business unit)$/i;

const townOf = (location: string): string => location.replace(/\s*\([^)]*\)/g, '').split(/,|\s[-\u2013\u2014]\s/)[0]!.trim();
const inUs = (code: string): string => `${STATE_NAMES[code]!}, United States`;

export function homeStates<T extends Pick<IndexedJob, 'ats' | 'company' | 'title' | 'locations' | 'workplace' | 'description'>>(raw: readonly T[]): T[] {
  const read = (l: string, company: string) => mended(withoutEmployer(l, company));
  const jobs = raw.map((j) => {
    const places = withoutCompanies(j.locations, j.title);
    const locations = places.map((l) => (places.length === 1 && j.workplace !== 'remote' ? atSchool(read(l, j.company), j.company) : read(l, j.company)));
    return locations.length !== j.locations.length || locations.some((l, i) => l !== j.locations[i]) ? { ...j, locations } : j;
  });
  const homes = new Map<string, Home>();
  const unplaced: number[] = [];
  jobs.forEach((j, i) => {
    let home = homes.get(j.company);
    if (!home) homes.set(j.company, (home = { states: new Map(), towns: new Map(), placed: 0, abroad: false, learned: false }));
    const states = new Set<string>();
    for (const l of j.locations) {
      // "Eatontown" with a 401(k) is in New Jersey, which then says where this employer's "Ramsey" is.
      let at = statesIn(l);
      if (!at.length) {
        // A clinic's or a school's own name says nothing, but its posting may name the one town it is in.
        at = statesIn(withState(l, j.description));
        if (!at.length && j.workplace !== 'remote' && l && !NOWHERE.test(l) && countryOf([l]) === 'unknown') at = statesIn(onlyTownIn(j.description));
        home.learned ||= at.length > 0;
      }
      for (const s of at) states.add(s);
      if (at.length !== 1) continue;
      const town = townOf(l).toLowerCase();
      if (!A_TEAM.test(town)) home.towns.set(town, (home.towns.get(town) ?? new Set()).add(at[0]!));
    }
    if (states.size) {
      home.placed++;
      for (const s of states) home.states.set(s, (home.states.get(s) ?? 0) + 1);
    } else if (countryOf(j.locations) === 'intl') home.abroad = true;
    else if (j.workplace !== 'remote') unplaced.push(i);
  });
  const out = [...jobs];
  for (const i of unplaced) {
    const j = jobs[i]!;
    const home = homes.get(j.company)!;
    if (j.locations.length > 1) {
      // "Water/WW; City Hall" at the City of Fort Worth.
      const town = cityOwn(j, home);
      if (town && !j.locations.some((l) => statesIn(withState(l, j.description)).length || NOWHERE.test(l))) {
        out[i] = { ...j, locations: [town] };
        continue;
      }
      const locations = j.locations.map((l) => placed(l.trim(), j, home, false) ?? l);
      if (locations.some((l, k) => l !== j.locations[k])) out[i] = { ...j, locations };
      continue;
    }
    const at = placed((j.locations[0] ?? '').trim(), j, home, true);
    if (at) out[i] = { ...j, locations: [at] };
  }
  return out;
}

/** The town whose own office is hiring, or ''. */
function cityOwn(j: Pick<IndexedJob, 'company' | 'description'>, home: Home): string {
  const own = TOWN_OFFICE.exec(j.company)?.[1];
  if (!own || home.abroad || home.states.size > 1) return '';
  const at = statesIn(withState(`${own}, United States`, j.description));
  return at.length === 1 && known(own, at[0]!) ? `${own}, ${at[0]}` : '';
}

/** Where a place without a state is, or null. `alone`: it is the job's only place, so its employer's one state is its state too. */
function placed(whole: string, j: Pick<IndexedJob, 'ats' | 'company' | 'title' | 'description'>, home: Home, alone: boolean): string | null {
  // These systems sell to US employers only, so two capitals are a state there. "LA" may still be Los Angeles.
  if (US_SYSTEMS.has(j.ats) && whole !== 'LA' && Object.hasOwn(STATE_NAMES, whole)) return inUs(whole);
  const own = alone ? cityOwn(j, home) : '';
  if (own && !statesIn(withState(whole, j.description)).length) return own;
  const said = whole.replace(/,\s*(?:United States(?: of America)?|USA?)$|^(?:United States|USA) - (?=\p{Lu})/iu, '');
  const saysUs = said !== whole;
  const named = said && !NOWHERE.test(said) ? stateInTitle(townOf(said), j.title) : '';
  if (named) return `${townOf(said)}, ${named}`;
  if ((home.abroad && !saysUs) || home.placed < SOME || (!saysUs && countryOf([whole]) === 'intl')) return null;
  // "Hawthorne - Maui" is an office of Hawthorne Machinery, not the town of Hawthorne.
  if (/\s[-\u2013]\s/.test(said) && j.company.toLowerCase().startsWith(`${townOf(said).toLowerCase()} `)) return null;
  // "United States" alone means it: the job is not in one place.
  if (said && (NOWHERE.test(said) || /^(?:United States|USA?)\b/i.test(said) || statesIn(withState(whole, j.description)).length)) return null;
  return stateOf(said, home, j.title, saysUs, alone);
}

/** "School Security Officer - Charleston, SC" under "Charleston" says the state itself. */
function stateInTitle(town: string, title: string): string {
  if (!town) return '';
  const code = new RegExp(`(?<!\\p{L})${town.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}, ?([A-Z]{2})\\b`, 'iu').exec(title)?.[1]?.toUpperCase();
  return code && STATE_NAMES[code] ? code : '';
}

function stateOf(said: string, home: Home, title: string, saysUs: boolean, alone: boolean): string | null {
  // "PA" alone may be Panama, but not at an employer in Pennsylvania. "LA" is as often Los Angeles.
  if (/^[A-Z]{2}$/.test(said)) return home.states.has(said) && !(said === 'LA' && home.states.has('CA')) ? inUs(said) : null;
  // "Old Orchard, Skokie": the shopping center first.
  const [first, second, ...more] = said.split(/,\s*/);
  const town = second && !more.length && !likelyStates(first!).length && likelyStates(second).some((s) => home.states.has(s)) ? second : townOf(said);
  if (town) {
    const named = stateInTitle(town, title);
    if (named) return `${town}, ${named}`;
    const same = home.towns.get(town.toLowerCase());
    if (same?.size === 1) return `${town}, ${[...same][0]}`;
    const fits = [...home.states.keys()].filter((s) => known(town, s));
    if (fits.length === 1 && ((home.states.size <= FEW_STATES && !home.learned) || likelyIn(town, fits[0]!))) return `${town}, ${fits[0]}`;
    const likely = home.placed >= MANY ? likelyStates(town) : [];
    const here = likely.filter((s) => home.states.has(s));
    if (here.length === 1) return `${town}, ${here[0]}`;
    if (likely.length === 1 && home.placed >= NATIONAL && home.states.size >= MANY) return `${town}, ${likely[0]}`;
    if (fits.length || saysUs) return null;
  }
  if (!alone || home.states.size !== 1 || home.placed < MANY || MOVES.test(title)) return null;
  const [state] = home.states.keys();
  // Nor is "Full Time Year Round" a place.
  if (!said || /\b(?:full|part)[ -]time\b|\bseasonal\b/i.test(said) || title.toLowerCase().includes(said.toLowerCase())) return inUs(state!);
  // The name of a building or a department says nothing of the town, so it stays and the state goes after it.
  // One word may be a town nobody here knows, or a region abroad: "Chihuahua".
  return /,/.test(said) || !/\S\s+\S/.test(said) || cityAbroad(said) ? null : `${said.replace(/^\W+/, '')}, ${state}`;
}
