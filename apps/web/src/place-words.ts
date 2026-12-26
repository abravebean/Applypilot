/**
 * Job systems add their own words to a place: "Seattle, WA, US, Washington, United States", "New York, NY (HQ), NY, USA",
 * "US-CA-Menlo Park, California", "Denver, Colorado, United States, AMER". Here each is written the way a person would,
 * and a line naming several towns becomes those towns.
 */
import { STATE_NAMES } from '@applypilot/core/config/states.ts';
import { cleanLocation } from '@applypilot/crawler/src/crawl.ts';
import { townInside, citiesIn, known } from './place.ts';
import { countryOf, statesIn } from '@applypilot/core/config/places.ts';

const CODE_OF = new Map(Object.entries(STATE_NAMES).map(([code, name]) => [name.toLowerCase(), code]));
const COUNTRY = /^(?:united states(?: of america)?(?: \(usa?\))?|usa?|u\.s\.(?:a\.?)?|états-unis(?: d['’]amérique)?|estados unidos)$/i;
const COUNTRY_INSIDE = /united states(?: of america)?|\bu\.?s\.?a?\b\.?/gi;
/** Said of the office or of the kind of work, which the site shows on its own. */
const NOTE = /\s*\((?:hybrid(?: workplace| schedule)?|(?:us[- ])?on-?site(?:, (?:full|part)[- ]time)?|in[- ](?:person|office)|hq|headquarters|\d{3,})\)/gi;
/** "Denver, CO - Hybrid", "Hybrid - San Francisco", "Santa Clara, CA or Remote", "Montgomery, AL - Remote". */
const NOTE_LAST = /\s*(?:[-–—/|_]|,? or)\s*(?:hybrid|on-?site|in[- ](?:person|office)|(?:fully )?remote)(?=$|,)/gi;
const NOTE_FIRST = /^(?:hybrid|on-?site|in[- ](?:person|office))\s*[-–—/:]\s*/i;
/** Another way to say the work is done from home. */
export const FROM_HOME = /^(?:virtual|virtually|work from home|wfh|home[- ]based|distributed|(?:fully )?remote anywhere|100% remote|anywhere(?: in the (?:us|u\.s\.|usa|united states))?)$/i;
/** A sales region or an empty ZIP next to a real place. */
const FILLER = /^(?:amer|namer|noam|na|0{5})$/i;
const NO_TOWN = /^(?:fully )?(?:remote|hybrid|on-?site|in[- ]person|work from home|wfh)$/i;

/** The state a part of a place is: "TX", "Texas", "TX.", "D.C.", "Dist. of Columbia". */
function stateOf(part: string): string | undefined {
  if (/^(?:d\.?c\.?|dist(?:rict|\.) of columbia)$/i.test(part)) return 'DC';
  const plain = part.replace(/^([A-Z])\. ?([A-Z])\.?$/, '$1$2').replace(/\.$/, '');
  return plain in STATE_NAMES ? plain : CODE_OF.get(plain.toLowerCase());
}

/** One letter missing, added or changed. */
function oneOff(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1 || a === b) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const rest = (s: string, from: number) => s.slice(from);
  return rest(a, i + 1) === rest(b, i + 1) || rest(a, i) === rest(b, i + 1) || rest(a, i + 1) === rest(b, i);
}
/** "Washinton", "Califonia": a long state name with one letter wrong. */
const misspelled = (part: string): string | undefined =>
  part.length < 7 ? undefined : [...CODE_OF.keys()].filter((name) => name.length > 7 && name[0] === part[0]!.toLowerCase()).find((name) => oneOff(part.toLowerCase(), name));

/** "Massachusetts - Boston", "Boston - Massachusetts", "Georgia: Atlanta", "CA - San Diego": the town, then its state. */
function wideFirst(text: string): string {
  const [, a, b] = /^([\p{L}. '’]+?)\s*(?:\s[-–—]\s|:\s|,\s)\s*([\p{L}. '’]+)$/u.exec(text) ?? [];
  if (!a || !b || a === 'US') return text;
  const [state, town] = stateOf(a) && !stateOf(b) ? [stateOf(a)!, b] : stateOf(b) && !stateOf(a) ? [stateOf(b)!, a] : [];
  return state && town && known(town, state) ? `${town}, ${state}` : text;
}

const capital = (s: string) => s.replace(/(^|[\s-])([a-z])/g, (_, before: string, letter: string) => before + letter.toUpperCase());

/** "CA - US", "California USA", "CO Office", "California - HQ", "NV 89117": the state, with what was hung on it taken off. */
function stateAlone(part: string): string | undefined {
  const bare = part.replace(/\s*(?:[-–]\s*)?(?:\busa?|\boffice|\bhq|\bheadquarters|\b\d{5}(?:-\d{4})?)$/i, '');
  return bare !== part && stateOf(bare) ? bare : undefined;
}

/** "San Francisco Office, California", "Hub - New York, New York", "USA - Portland, OR", "MN-Mankato": words around a town. */
const AROUND_TOWN = /\b(?:office|hub|hq|headquarters)\b|^(?:usa?|united states)\s*[-–:]\s|^[A-Z]{2}-\p{Lu}\p{Ll}/iu;
/** The one town such a place names, or null when it names none or several, a street, or work from home. */
function townOfOffice(text: string): string | null {
  if (!AROUND_TOWN.test(text) || /\d{2}|\b[Rr]emote\b|\bor\b|\//.test(text.replace(/\([^)]*\)/g, ''))) return null;
  const towns = citiesIn(text);
  const [, town, state] = /^(.+), ([A-Z]{2})$/.exec(towns[0] ?? '') ?? [];
  return towns.length === 1 && known(town!, state!) ? towns[0]! : null;
}

/** "Splendido (Tucson, AZ)", "Austin, TX (Central)", "Childress, TX - Onsite Yard": a town, and what the employer calls the spot. A street ("Oldsmar, FL: Tampa Rd") stays: it helps. */
function townInWords(whole: string): string | null {
  // "Robot Ranch (Austin, TX), Texas, United States"
  const [, spot, wide] = /^(.+?\)), (\p{Lu}[\p{L} ]+), United States$/u.exec(whole) ?? [];
  const text = wide && stateOf(wide) ? spot! : whole;
  const [, name, state] = /^[^,()]+\((\p{Lu}[\p{L}.'’ -]+), ([A-Z]{2})\)$/u.exec(text) ?? /^(\p{Lu}[\p{L}.'’ -]+?), ([A-Z]{2})(?:\s*\([^)]*\)|\s+[-–]\s.+)$/u.exec(text) ?? [];
  return name && !/\b(?:remote|hybrid)\b/i.test(text) && known(name, state!) && statesIn(text).length === 1 ? `${name}, ${state}` : null;
}

/** "TX-Plano Legacy", "IL Chicago", "Taylor (TX)": the town inside an employer's own name for the spot. */
function townInName(text: string): string | null {
  const [, behind, code] = /^(\p{Lu}[\p{L} .'’-]+?) \(([A-Z]{2})\)$/u.exec(text) ?? [];
  if (behind && code! in STATE_NAMES && known(behind, code!)) return `${behind}, ${code}`;
  const [, state, rest] = /^([A-Z]{2})(?:\s*[-–]\s*| )(\p{Lu}\p{Ll}[\p{L} .'’()-]*)$/u.exec(text) ?? [];
  if (!state || !(state in STATE_NAMES) || /\b(?:remote|hybrid)\b|\bAFB\b/i.test(text)) return null;
  const words = rest!.replace(/\s*\(.*$/, '').split(' ');
  // "OH - North Region" names no town.
  for (let n = words.length; n > 0; n--) if (known(words.slice(0, n).join(' '), state) && (n > 1 || words[0]!.length > 4)) return `${words.slice(0, n).join(' ')}, ${state}`;
  return null;
}
/** "Lark Baton Rouge, Baton Rouge, Louisiana, United States": the building stays, since two schools of one employer differ only by it, and the rest is written short. "Woodbury, Nassau County, New York" is Woodbury. */
function besideTown(text: string): string | null {
  const parts = text.split(/,\s*/).filter((p) => !COUNTRY.test(p));
  const state = parts.length === 3 ? stateOf(parts[2]!) : undefined;
  if (!state || /\d|\b(?:remote|hybrid|on[- ]?site)\b|[()]/i.test(text)) return null;
  if (THE_CAPITAL.test(parts[0]!)) return 'Washington, DC';
  const [name, town] = [parts[0]!, SHORT_NAME[parts[1]!] ?? parts[1]!];
  if (/ County$/.test(town)) return !/ County$/.test(name) && known(name, state) ? `${name}, ${state}` : null;
  return known(town, state) ? `${name}, ${town}, ${state}` : null;
}

/** "MILL VALLEY, CA", "DAYTON, OH, United States", "CHICAGO": a town in capitals, written as towns are. */
function calm(text: string): string {
  const [, town, rest] = /^(\p{Lu}[\p{Lu} .'’-]{3,}?)(,.*)?$/u.exec(text) ?? [];
  if (!town || (stateOf(town) && !rest) || /\b(?:REMOTE|HYBRID|USA|HQ|VIRTUAL|ONSITE)\b/.test(town)) return text;
  const lower = town.toLowerCase();
  const plain = lower.replace(/(^|[\s-])(\p{L})/gu, (_, before: string, letter: string) => before + letter.toUpperCase());
  const state = rest?.slice(1).split(',').map((p) => stateOf(p.trim())).find(Boolean);
  // "MCALLEN, TX" is McAllen: the list of towns knows how each is spelled.
  const spelled = (!state || known(plain, state) ? citiesIn(state ? `${plain}, ${state}` : plain)[0] : undefined)?.replace(/, [A-Z]{2}$/, '');
  if (spelled?.toLowerCase() === lower) return `${spelled}${rest ?? ''}`;
  // A short word in a name the list doesn't know may be initials ("NASA AMES, CA").
  return state && !/(?<!\p{Lu})\p{Lu}{1,4}(?!\p{Lu})/u.test(town) ? `${plain}${rest}` : text;
}

const US = String.raw`(?:united[- ]states(?: of america)?|u\.s\.(?:a\.?)?|usa?)`;
/** "Remote - US", "U.S. Remote", "Remote in the United States", "Work from Anywhere in the U.S.", "Remote - US: All locations". */
const US_FROM_HOME = new RegExp(
  String.raw`^(?:(?:work )?(?:fully |100% )?(?:remote(?: location)?|(?:from )?anywhere|virtual)(?:\s*[-–—:,(]\s*|\s+(?:in|within|across)\s+|\s+)(?:the )?${US}\)?(?:\s*[-:]\s*all locations)?|${US}[ -]+(?:based )?remote|${US}\s*\((?:any ?time ?zone|remote|anywhere)\))$`,
  'i',
);
const THE_CAPITAL = /^(?:remote, )?(?:washington,? d\.?\s?c\.?|d\.?c\.?, washington|district of columbia|dc)(?:,? (?:washington,? )?\(?d\.?\s?c\.?\)?|, district of columbia)*(?:, (?:united states|usa?))?$/i;
/** A part that is only an office: "HQ, California", "Nevada Office, Nevada". */
const ONLY_OFFICE = /^(?:hq|headquarters|(?:main|corporate|head) office)$/i;

/**
 * What a board adds without meaning a place. Ashby gives a job's place a name and an address, and for "Remote - US" the
 * address is the head office's: "Remote - United States, California, United States" is remote anywhere in the US.
 */
function meant(text: string): string {
  if (THE_CAPITAL.test(text)) return 'Washington, DC';
  // "Statewide, WI", "Various, VA", "Multiple Locations, TX", "Remote - MD, MD", "Remote (New York), NY"
  const [, whole, code] = /^(.+), ([A-Z]{2})$/.exec(text) ?? [];
  if (code && code in STATE_NAMES && (/^(?:state-?wide|various|multiple|all|several)(?: (?:locations?|sites?|cities|areas?|offices?|counties))?$/i.test(whole!) || stateOf(/^remote\s*(?:[-–—:]\s*|\()([^()]+?)\)?$/i.exec(whole!)?.[1] ?? '') === code)) return code === 'NY' ? 'New York, United States' : STATE_NAMES[code]!;
  text = text.replace(/^KCMO(?=,|$)/, 'Kansas City').replace(/^(Washington,? D\.? ?C\.?), (?:Maryland|MD|Virginia|VA)(?=,|$)/i, '$1').replace(/^remote \(national\)(?=,|$)/i, 'Remote').replace(/^remote or anywhere in the continental (?:us|u\.s\.|united states)$/i, 'Remote (United States)');
  text = text.replace(/^\(([^()]+)\)$/, '$1');
  // "Remote-Friendly (Travel-Required)", "Remote (Select Territories, USA)"
  text = text.replace(/^remote[- ]friendly(?:,? \(travel[- ]required\))?(?=,|$)/i, 'Remote').replace(/^remote \((?:select|certain|multiple) (?:states|territories|locations), (usa?|united states)\)/i, 'Remote ($1)').replace(/^US Virgin Islands, Virgin Islands$/, 'US Virgin Islands');
  // "Greater Houston, TX", "Denver Metropolitan Area, CO", "Boston Area, MA"
  text = text.replace(/^(?:(?:greater|metro)(?: |\s*-\s*))?(\p{Lu}[\p{L} .'’-]+?)(?: metro(?:politan)?)?(?: area| region)?, ([A-Z]{2})$/iu, (all, town: string, st: string) => (!known(all.slice(0, -4), st) && known(town, st) ? `${town}, ${st}` : all));
  // "Dallas, TX Area", "Greater Boston Area, MA"
  text = text.replace(/^(?:greater )?(\p{Lu}[\p{L} .'’-]+?), ([A-Z]{2}) (?:metro )?area$/iu, (all, town: string, st: string) => (known(town, st) ? `${town}, ${st}` : all));
  const parts = text.split(/,\s*/);
  const wide = parts.length > 1 && COUNTRY.test(parts.at(-1)!) ? parts.slice(0, -1) : parts;
  const state = wide.length > 1 ? stateOf(wide.at(-1)!) : undefined;
  const head = (state ? wide.slice(0, -1) : wide).join(', ');
  if (US_FROM_HOME.test(head) || (!state && wide !== parts && /^(?:anywhere|remote location)$/i.test(head))) return 'Remote (United States)';
  // "Remote - Illinois, Illinois, United States", "Fully Remote, Nevada", "Colorado Remote (USA)", "Remote South Carolina"
  const where = /^(?:[Ff]ully )?[Rr]emote(?:\s*[-–—,]\s*|\s+(?:in )?)(\p{Lu}[\p{L} ]{3,})$/u.exec(head)?.[1] ?? /^(\p{Lu}[\p{L} ]{3,}?)(?:\s*[-–—]\s*|\s+)remote(?: \(usa?\))?$/iu.exec(head)?.[1];
  const alone = where ? stateOf(where) : undefined;
  // "New York" alone would be read as the city.
  const named = (code: string) => (code === 'NY' ? 'New York, United States' : STATE_NAMES[code]!);
  if (alone && (!state || state === alone)) return alone === 'NY' && !state ? 'New York' : named(alone);
  if (state && (/^(?:fully )?remote$/i.test(head) || ONLY_OFFICE.test(head) || (state !== 'NY' && stateOf(head.replace(/ office$/i, '')) === state))) return head === 'New York' ? text : named(state);
  if (/\bremote\b|\banywhere\b/i.test(text)) return text.replace(/(?:,? or|\s*\/)\s*remote\s*\((?:usa?|united states)\)/i, '');
  text = text
    // "San Francisco (preferred), California", "New York, NY (US)"; "National (US)" says nothing without it.
    .replace(/\s+\((?:preferred|usa?|u\.s\.|united states)\)(?=$|,)/gi, (all) => (text.includes(',') ? '' : all))
    // "Scottsdale, Onsite", "New York City Hybrid, New York", "Hybrid, NYC", "Hybrid DC"
    .replace(/(?<=\p{L})(?:,\s*(?:hybrid|on[- ]?site)|\s+hybrid)(?=$|,)/giu, '')
    // "Hybrid (Boston, MA)", "San Mateo On-site, CA", "Omaha, NE Onsite, Nebraska"
    .replace(/^(?:hybrid|on-?site)\s*\((\p{Lu}[\p{L} .'’-]+, [A-Z]{2})\)$/iu, '$1')
    .replace(/(?<=\p{L}{2})\s+on-?site(?=,)/iu, '')
    .replace(/^(?:hybrid|on-?site)(?:,\s*|\s+)(?:in\s+)?(?=\p{Lu})/iu, '')
    // "London Hybrid, London, United Kingdom"
    .replace(/^(?!New York)([^,]+), \1(?=, )/i, '$1');
  if (THE_CAPITAL.test(text)) return 'Washington, DC';
  // "detroit, mi", "Fremont, ca, United States", "Houston-Tx"
  text = text.replace(/^(\p{L}[\p{L} .'’]+)(?:,\s*([a-z]{2})|-([A-Z][a-z]))(?=$|, )/u, (all, town: string, low?: string, mixed?: string) => {
    const code = (low ?? mixed)!.toUpperCase();
    return code in STATE_NAMES && known(capital(town), code) ? `${capital(town)}, ${code}` : all;
  });
  // "san francisco (dogpatch), California"
  return /^[a-z][a-z .'’-]+ \([^()]+\), /.test(text) ? capital(text) : text;
}

function onePlace(raw: string): string {
  let text = meant(calm(raw.replace(NOTE, '').replace(/^US-[A-Z]{2}-Remote,\s*/, '').trim()));
  text = text.replace(/美国/, 'United States');
  // "Remote (HOME)", "Remote Office, United States"
  text = text.replace(/^remote[ ,]*(?:\((?:home|home office)\)|(?:home )?office\b)/i, 'Remote');
  // "48085, Troy, United States", "77385, Texas"
  text = text.replace(/^\d{5}(?:-\d{4})?,\s*(?=\p{Lu}[\p{L} .'’-]+(?:,|$))/u, '');
  if (!text || /^(?:hq|headquarters|corporate office)$/i.test(text)) return text;
  if (FROM_HOME.test(text)) return COUNTRY_INSIDE.test(text) || /\bus\b/i.test(text) ? 'Remote (United States)' : 'Remote';
  // "US > Arizona > Phoenix"
  if (/^\S.* > /.test(text)) text = text.split(/\s*>\s*/).reverse().join(', ');
  // "541-RS-IL-Aurora": a store's number and kind before its town.
  const store = /^\d{2,4}-[A-Z]{2}-([A-Z]{2})-(\p{L}.+)$/u.exec(text);
  if (store && store[1]! in STATE_NAMES) return `${store[2]}, ${store[1]}`;
  const office = /^(.{3,}?)[ -]+(?:corporate |main )?office$/i.exec(text)?.[1];
  if (office && citiesIn(office).length) text = office;
  if (/^(?:sf )?bay area office$/i.test(text.replace(/, united states$/i, ''))) return 'San Francisco Bay Area';
  const own = townOfOffice(text);
  if (own) return own;
  const spot = townInWords(text) ?? townInName(text) ?? besideTown(text);
  if (spot) return spot;
  // "CA", "MD": a state's code alone. "IN" and "DE" could be a country, and `statesIn` knows.
  if (text in STATE_NAMES && statesIn(`${text}, US`).length && !/^(?:IN|DE|CO|ID|IL|MA|PA|AL|AR|GA|LA|ME|MT|SC|NE)$/.test(text)) return STATE_NAMES[text]!;
  // "Irvine, Ca"
  text = text.replace(/^([^,]+), ([A-Z])([a-z])$/, (all, name: string, a: string, b: string) => (known(name, a + b.toUpperCase()) ? `${name}, ${a}${b.toUpperCase()}` : all));
  // "california", "NEW YORK"
  if (text.length > 3 && stateOf(text) && /^\p{L}[\p{L} ]+$/u.test(text)) return STATE_NAMES[stateOf(text)!]!;
  text = text.replace(/^anywhere in,?\s+(?=\p{Lu})/iu, '');
  // "Florham Park - New Jersey - United States"
  const [, hung, wide] = /^(\p{Lu}[\p{L}.' ]+?) - (\p{Lu}[\p{L} ]+?) - (?:United States|USA?)$/u.exec(text) ?? [];
  if (hung && stateOf(wide!) && known(hung, stateOf(wide!)!)) return `${hung}, ${stateOf(wide!)}`;
  text = wideFirst(text);
  if (/^remote \([A-Z]{2}\)$/i.test(text) && !/US/.test(text) && !statesIn(text).length) return text;
  if (/\bremote\b/i.test(text)) {
    const left = text.replace(COUNTRY_INSIDE, '').replace(/\b(?:fully|remote|worker|employee|based|only|position|wfh|nationwide|anywhere|in|within|the|unspecified|n\/a|100%?)(?!\w)/gi, '').replace(/[^\p{L}\p{N}]+/gu, '');
    if (!left) return text.search(COUNTRY_INSIDE) >= 0 ? 'Remote (United States)' : 'Remote';
    // "Remote - CA", "Remote (Georgia)": the state. "Remote (IN)" is India, and `statesIn` knows.
    const only = /^remote\s*(?:[-–—:,]\s*|\()([^()]+?)\)?$/i.exec(text)?.[1];
    if (only && stateOf(only) && statesIn(text).length) return STATE_NAMES[stateOf(only)!]!;
    const place = text.replace(/\s*\((?:fully )?remote\)/gi, '').replace(NOTE_LAST, '').trim();
    if (/^(?:corporate|field|hq|headquarters)$/i.test(place)) return 'Remote';
    if (/^(?:global|worldwide|international)$/i.test(place)) return text;
    // "Texas, USA, Remote", "Remote, United States, California": the state, or the word alone would hide it.
    const parts = place.split(',').map((p) => p.trim());
    const other = parts.filter((p) => !/^remote$/i.test(p));
    if (/\bremote\b/i.test(other.join()) || (other.length < parts.length && !other.some(stateOf))) return text;
    text = other.join(', ');
  }
  text = text.replace(NOTE_FIRST, '').replace(NOTE_LAST, '').replace(/(?<=[A-Za-z]) (?:USA|United States)$/, (us, at: number, all: string) => (/,/.test(all.slice(0, at)) ? `,${us}` : us));
  text = text.replace(/^Washington,? D\.? ?C\.?$/i, 'Washington, DC').replace(/^(?:US-)?sf$/i, 'San Francisco');
  // "Irving Texas", then "Olathe KS"
  const [, town, spelledOut] = stateOf(text) ? [] : (/^(\p{Lu}[\p{L}.' -]+?) ([A-Z][a-z]+(?: [A-Z][a-z]+)?)$/u.exec(text) ?? []);
  if (town && CODE_OF.has(spelledOut!.toLowerCase()) && known(town, stateOf(spelledOut!)!)) text = `${town}, ${stateOf(spelledOut!)}`;
  text = text.replace(/^(\p{Lu}[\p{L}.'’-]+(?: \p{Lu}[\p{L}.'’-]+){0,3}),? ([A-Z]{2})$/u, (all, name: string, code: string) => (code in STATE_NAMES && known(name, code) ? `${name}, ${code}` : all));
  let parts = text.split(/,(?![^(]*\))/).map((p) => p.trim()).filter(Boolean);
  // "( )", ",": nothing is left of it.
  if (!parts.length) return '';
  // A street address keeps its ZIP.
  const street = /\d/.test(parts[0]!.replace(/^0+$/, ''));
  const saysUs = parts.some((p) => COUNTRY.test(p));
  // "US-CA-Menlo Park", "US - San Francisco"
  const led = /^US\s*[-–]\s*(?:([A-Z]{2})\s*[-–]\s*)?(?=\p{Lu}\p{Ll})(?!Remote|Hybrid)(.+)$/u.exec(parts[0]!);
  if (led && (!led[1] || led[1] in STATE_NAMES)) {
    parts[0] = led[2]!;
    if (led[1] && !parts.slice(1).some(stateOf)) parts.splice(1, 0, led[1]);
  }
  parts = parts.flatMap((p, i) => {
    if (parts.length > 1 && (FILLER.test(p) || (!street && /^\d{5}(?:-\d{4})?$/.test(p) && parts.some(stateOf)))) return [];
    if (i === 0) return parts.length > 1 && !/^(?:corporate|company|global|us|usa|regional|national|world|home|north america)\b/i.test(p) ? [p.replace(/\s*[-–]?\s*\b(?:HQ|headquarters)$/i, '') || p] : [p];
    const state = street ? undefined : stateAlone(p);
    if (state) return [state];
    return [/^(?:[A-Z]\. ?[A-Z]\.?|[A-Z]{2}\.)$/.test(p) && stateOf(p) ? stateOf(p)! : stateOf(p) === 'DC' ? 'DC' : stateOf(p) ? p.replace(/\.$/, '') : saysUs && misspelled(p) ? STATE_NAMES[CODE_OF.get(misspelled(p)!)!]! : p];
  });
  const country = parts.find((p) => COUNTRY.test(p));
  // "Atlanta, Georgia, United States, London, England": more than one place, so nothing here is said twice.
  const after = parts.slice(parts.findIndex((p) => COUNTRY.test(p)) + 1);
  if (new Set(parts.slice(1).map(stateOf).filter(Boolean)).size > 1 || (country && parts[0] !== country && after.some((p) => !COUNTRY.test(p) && !stateOf(p) && !/^\d{5}/.test(p)))) return text;
  const named = parts.filter((p) => !COUNTRY.test(p));
  if (!named.length) return country ? 'United States' : text;
  if (/^(?:new york city|nyc)$/i.test(named[0]!)) named[0] = 'New York';
  // "US, CA, Santa Clara" and "United States, Texas" start from the wide end.
  if (country && COUNTRY.test(parts[0]!) && named.length === 2 && stateOf(named[0]!) && !stateOf(named[1]!) && !NO_TOWN.test(named[1]!) && !/\d|remote/i.test(named[1]!)) named.reverse();
  // The first state counts; the same one again in other words does not. The first part is the town, even in "New York, NY".
  const at = named.findIndex((p, i) => (i > 0 || named.length === 1) && stateOf(p));
  const state = at < 0 ? undefined : stateOf(named[at]!);
  const out = named.filter((p, i) => i <= at || !state || stateOf(p) !== state);
  // "Los Angeles CA, California", "San jose, CA"
  const bare = state && at > 0 ? out[0]!.replace(new RegExp(`(?<=\\p{Ll})[ -]+${state}$`, 'u'), '') : '';
  if (bare && bare !== out[0] && stateOf(bare) === state && state !== 'NY') return STATE_NAMES[state!]!;
  if (state && at > 0) out[0] = (known(bare, state) ? bare : out[0]!).replace(/^(San|Los|Las|New|Santa|Fort|El|La) (?=[a-z]{3})(\p{Ll}+)$/u, (_, first: string, rest: string) => `${first} ${capital(rest)}`);
  // "cedar rapids, Iowa", "LIncoln, NE"
  if (state && at > 0) out[0] = /^[a-z][a-z .'’-]+$/.test(out[0]!) ? capital(out[0]!) : out[0]!.replace(/\b(\p{Lu})(\p{Lu})(?=\p{Ll}{4})/u, (_, a: string, b: string) => a + b.toLowerCase());
  return [...out, ...(country && !(street && state) ? ['United States'] : [])].join(', ');
}

/**
 * "Irvine, CA, Austin, TX", "New York, NY / San Francisco, CA", "Atlanta, Georgia, United States, Austin, Texas": a town
 * and its state, over and over, is that many places. Anything else is one.
 */
function severalIn(text: string): string[] {
  // "US-Chicago, US-Seattle, US-San Francisco"
  if (/^US-[^,]+(?:,\s*US-[^,]+)+$/.test(text)) return text.split(/,\s*/);
  // "New York, Chicago, San Francisco": cities that need no state said. "Brooklyn, New York" is one place.
  const cities = text.split(/,\s*/).map((p) => citiesIn(p).find((c) => c.startsWith(`${p},`)) ?? '');
  if (cities.length > 1 && cities.every((c, i) => c && (i === 0 || c !== 'New York, NY' || !cities[i - 1]!.endsWith(', NY')) && (c === 'New York, NY' || !stateOf(c.split(',')[0]!)))) return cities;
  const list = listed(text);
  if (list) return list;
  const parts = text.split(/,|\s\/\s|\s(?:or|and|&)\s/).map((p) => p.trim()).filter((p) => p && !COUNTRY.test(p));
  // "Georgia, North Carolina" is two states, or it reads as a town called Georgia. Nevada, Missouri is a town.
  const [a, b] = parts.map((p) => (/^[A-Z]{2}$/.test(p) ? undefined : stateOf(p)));
  if (parts.length === 2 && a && b && a !== b && a !== 'DC' && b !== 'DC' && !known(parts[0]!, b)) return [STATE_NAMES[a]!, STATE_NAMES[b]!];
  if (parts.length < 4 || parts.length % 2) return [text];
  const towns: string[] = [];
  for (let i = 0; i < parts.length; i += 2) {
    const [town, state] = [parts[i]!, stateOf(parts[i + 1]!)];
    // "California, New Mexico, Florida, Texas" is a list of states.
    if (!state || !/^\p{Lu}[\p{L} .'’-]+$/u.test(town) || (stateOf(town) && !(stateOf(town) === state || state === 'DC'))) return [text];
    towns.push(`${town}, ${state}`);
  }
  return towns;
}

const SHORT_NAME: Record<string, string> = { NYC: 'New York', 'New York City': 'New York', SF: 'San Francisco' };
const BY_LETTERS: Record<string, string> = { NY: 'New York, NY', DC: 'Washington, DC', LA: 'Los Angeles, CA' };
/** A city that needs no state said, with it: "NYC" is "New York, NY". */
const cityOf = (name: string): string | undefined => {
  const full = SHORT_NAME[name] ?? name;
  return citiesIn(full).find((c) => c.startsWith(`${full},`));
};
/**
 * "San Francisco or New York", "Seattle, WA & New York City", "Any Office (Fremont, CA, Salem, OR, or Pittsburgh, PA)",
 * "Emeryville, or Santa Clara, California": several places in words. Null when any part of it is something else.
 */
function listed(whole: string): string[] | null {
  const text = whole.replace(/^any office \((.+)\)$/i, '$1').replace(/,? or remote(?: (?:with)?in [\p{L} ]+)?$/iu, '').replace(/ or remote within canada$/i, '');
  const parts = text.split(/\s*,\s*(?:(?:or|and)\s+)?|\s*\/\s*|\s+(?:or|and|&)\s+/i).filter((p) => p && !COUNTRY.test(p));
  if (parts.length < 2 || !parts.every((p) => /^\p{Lu}[\p{L} .'’-]*$/u.test(p))) return null;
  const last = stateOf(parts.at(-1)!);
  const towns = parts.slice(0, -1);
  // "La Jolla, San Diego, CA" is one place.
  if (last && last !== 'NY' && towns.length > 1 && (towns.length > 2 || /\b(?:or|and)\b|[&/]/.test(text)) && towns.every((t) => !stateOf(t) && known(t, last))) return towns.map((t) => `${t}, ${last}`);
  const found: string[] = [];
  // "SF, NY, Seattle": letters that are a state's elsewhere, beside a city in short.
  const inShort = parts.some((p) => /^(?:SF|NYC)$/.test(p) || (p.length > 3 && !stateOf(p) && cityOf(p)));
  for (let i = 0; i < parts.length; i++) {
    const [town, next] = [parts[i]!, stateOf(parts[i + 1] ?? '')];
    const here = next && known(SHORT_NAME[town] ?? town, next) && (/^[A-Z]{2}$/.test(parts[i + 1]!) || !cityOf(parts[i + 1]!)) ? `${SHORT_NAME[town] ?? town}, ${next}` : undefined;
    const place = here ?? (stateOf(town) && town !== 'New York' ? undefined : cityOf(town)) ?? (inShort && (town !== 'LA' || parts.includes('SF')) ? BY_LETTERS[town] : undefined);
    if (!place) return null;
    found.push(place);
    if (here) i++;
  }
  return found.length > 1 && !(found.length === 2 && found.every((f) => f.endsWith(', NY'))) ? found : null;
}

/** "San Juan, PR, United States", "San Francisco Bay Area, United States", "Remote (US Timezones), United States": what is before the country says it already. */
const withoutCountry = (place: string): string => {
  const before = /^(.+), United States$/.exec(place)?.[1];
  if (!before) return place;
  // "Mountain View CA", then "Brooklyn, Kings" and "Jacksonville, Duval": a town and its county.
  const [, town, code] = /^(\p{Lu}[\p{L} .'’-]+?) ([A-Z]{2})$/u.exec(before) ?? [];
  if (town && code! in STATE_NAMES && known(town, code!)) return `${town}, ${code}`;
  const [, name, county] = /^(\p{Lu}[\p{L} .'’-]+), (\p{Lu}[\p{L} .'’-]+)$/u.exec(before) ?? [];
  const city = name && !stateOf(county!) && !citiesIn(county!).length && !citiesIn(name).some((c) => !c.startsWith(`${name},`)) ? citiesIn(name)[0] : undefined;
  if (city) return city;
  const said = /, (?:PR|GU|VI|MP|AS)$/.test(before) || (!/^[A-Z]{2}$|\bcanada\b/i.test(before) && !stateOf(before.split(',').at(-1)!.trim()) && countryOf([before]) === 'us');
  return said ? before : place;
};

/** "The base location of this position is at the individual's home office. …", "Open availability required": something about the job, no place. */
const A_SENTENCE = /\bthis (?:position|role|job)\b|\bsee below\b|\bwork location flexible\b|^open (?:role|availability required)$/i;

/** The same few thousand strings come back on every job, so each is read once. */
const READ = new Map<string, string[]>();

/** "12 Oak Ave Suite 5 Salt Lake City UT 84101": an address without commas is in the town before its state. */
const inTown = (address: string): string => {
  const [, before, state] = /^(.*\p{L}) ([A-Z]{2}),? \d{5}(?:-\d{4})?$/u.exec(address) ?? [];
  if (!before || !(state! in STATE_NAMES)) return address;
  const last = before.split(',').at(-1)!.trim();
  const town = known(last, state!) ? last : townInside(last, state!);
  return town ? `${town}, ${state}` : address;
};

/** "NY, US, CA, IL, US" is three states, and "Southern, California" one part of one. */
function inFull(raw: string): string {
  const codes = raw.split(', ');
  const states = codes.filter((c) => c !== 'US');
  if (states.length > 1 && states.length < codes.length && states.every((c) => Object.hasOwn(STATE_NAMES, c))) return states.map((c) => `${STATE_NAMES[c]!}, United States`).join('; ');
  const [part, state] = codes;
  return /^(?:(?:North|South|East|West)ern|Central)$/.test(part!) && CODE_OF.has(state?.toLowerCase() ?? '') ? raw.replace(', ', ' ') : raw;
}

/** The places one line of a posting names, each as a person writes it. None for a line that names nothing. */
export function placesIn(raw: string): string[] {
  let found = READ.get(raw);
  if (!found) {
    const pieces = inFull(raw).split(/\s*[;|•](?![^()]*\))\s*/).flatMap((p) => severalIn(p.trim())).map((p) => onePlace(inTown(cleanLocation(p)))).filter((p) => /[\p{L}\p{N}]/u.test(p) && !A_SENTENCE.test(p));
    const towns = pieces.filter((p) => !NO_TOWN.test(p) && p !== 'United States');
    const kept = towns.length ? towns : pieces.length > 1 && pieces.includes('United States') ? ['United States'] : pieces;
    // "Chicago", "Los Angeles, United States": a city that needs no more said gets its state. In a list of states, New York is one.
    const states = kept.some((p) => p !== 'New York' && stateOf(p.replace(/, United States$/, '')));
    found = [...new Set(kept.map((p) => (states || !/^[^,]+(?:, United States)?$/.test(p) ? p : (citiesIn(p).find((c) => c.startsWith(`${p.split(',')[0]},`)) ?? p))).map(withoutCountry))];
    READ.set(raw, found);
  }
  return found;
}

const WHERE_LINES = /^[^\p{L}\n]{0,6}(?:(?:job|work|office|position|primary) )?locations?(?:\(s\))?[ \t]*:[ \t]*([^\n]{3,90})$/gimu;
/** How the work is done, after or before the town: "Glendale, KY (Hybrid)", "Hybrid, New York", "New York City, in office, 5 days a week". */
const HOW = /\s*\([^)]*\)|(?:^|[\s,|–—-]+)(?:hybrid|on-?site|in[- ](?:the )?office|in[- ]person)\b(?:[\s,|–—-]+(?=\p{Lu})|.*$)|\s+\|.*$|\s+w\/ .*$|\.$/giu;
const NOT_ONE_TOWN = /\b(?:remote|metro\w*|area|region|territor\w*|near|surrounding|within|based|prefer\w*|travel\w*|counties|headquarter\w*|nationwide|open to|statewide)\b/i;
/**
 * The towns, four at most, on a posting's one "Location:" line, for a job whose board names a state, a department or nothing:
 * "Houston / Dallas / Austin, Texas", "Onsite – Glendale, KY". None when the line speaks of an area or of remote work.
 */
export function townsOnLine(text: string): string[] {
  const lines = [...text.matchAll(WHERE_LINES)].map((m) => m[1]!.trim());
  if (new Set(lines).size !== 1 || NOT_ONE_TOWN.test(lines[0]!.replace(/\([^)]*\)/g, ''))) return [];
  const said = lines[0]!.replace(HOW, '').trim();
  // "New York" may be the state.
  const towns = said === 'New York' ? [] : [...new Set(placesIn(said).flatMap(citiesIn))];
  return towns.length <= 4 && towns.every((t) => known(t.slice(0, -4), t.slice(-2))) ? towns : [];
}
