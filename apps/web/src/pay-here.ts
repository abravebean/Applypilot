/**
 * A posting with one pay range per state or city ("Ohio Range: $71,000 - $75,000", "In California, the pay range for this
 * position is …", "US, CA, Irvine - Annually"): the range of the job's own place, not the first one written.
 */
import { STATE_NAMES } from '@applypilot/core/config/states.ts';
import { parsePay } from '@applypilot/core/discovery/pay.ts';
import { statesIn } from '@applypilot/crawler/src/classify.ts';
import { citiesIn } from './place.ts';
import type { Job } from './shared.ts';

const AMOUNT = String.raw`\$\s?\d[\d,]*(?:\.\d+)?\s?k?`;
const RANGE = new RegExp(String.raw`${AMOUNT}(?:\s?(?:\/|per )\s?(?:hr|hour|yr|year))?\s*(?:-|–|—|to)\s*\$?\s?\d[\d,]*(?:\.\d+)?\s?k?`, 'gi');
/** What stands right after an amount and belongs to it, not to the next range's label. */
const UNIT = /^\s*(?:USD\b)?\s*(?:\(?\s*(?:(?:\/|per|an?)\s*(?:hr|hour|yr|year|annum)|annually|annual|hourly|yearly)\b\s*\)?)?\s*(?:USD\b)?[\s.;,|)]*/i;
/** Every word a label may hold beside its places. Anything else ("excluding", "outside", "level II", "all other") and it isn't one. */
const LABEL_WORDS = new Set(
  'a an and annual average averages bay area bid greater live lives living metro reside resides residing annually any applicants approximate base based be between cash candidates compensation currently estimated expected following for from full-time hiring hourly in is job located location locations of offered only or pay position range ranges rate residents role salaries salary state states states’ target the this time to us usa united typical wage wages who will work working in-office anticipated applicable at posting by'.split(' '),
);
const PAY_SAID = /\b(?:pay|salary|salaries|wages?|compensation|ranges?|rate|annually|hourly)\b/i;
const NAMES = Object.entries(STATE_NAMES).filter(([code]) => code !== 'DC').sort((a, b) => b[1].length - a[1].length);
const CODES = new Set(Object.keys(STATE_NAMES));

/** The states and own towns a label names; null when it says anything beyond places and pay. */
function placesNamed(label: string, towns: readonly string[]): { states: Set<string>; town: boolean } | null {
  const states = new Set<string>();
  let town = false;
  let rest = ` ${label.replace(/\s+/g, ' ')} `.replace(/\b(?:Washington,? )?D\.?C\b\.?|\bDistrict of Columbia\b/g, () => (states.add('DC'), ' '));
  for (const t of towns) if (rest.includes(t)) [rest, town] = [rest.replaceAll(`${t} City`, ' ').replaceAll(t, ' '), true];
  // "Salt Lake City & all other U.S. locations".
  if (town) rest = rest.replace(/\ball other (?:(?:U\.?S\.?A?\.?|United States) )?(?:locations|cities|cites|states|markets)\b/i, ' ');
  for (const [code, name] of NAMES) if (rest.includes(name)) [rest] = [rest.replaceAll(name, ' '), states.add(code)];
  for (const word of rest.split(/[\s,;:()&/•*|–—-]+/)) {
    if (!word) continue;
    if (CODES.has(word) && word !== 'IN') states.add(word);
    else if (!LABEL_WORDS.has(word.toLowerCase().replace(/[.’']+$/, ''))) return null;
  }
  return states.size || town ? { states, town } : null;
}

const oneLine = (s: string) => s.slice(s.lastIndexOf('\n') + 1).trim();
/** The label before a range: its own line, or the line above when the range opens the line. */
function labelBefore(text: string): string {
  const t = text.trimEnd();
  const line = /\n\s*$/.test(text) ? oneLine(t) : oneLine(text);
  // Its last sentence: "Pay depends on experience. In Ohio, the pay range is".
  return line.split(/(?<!\b(?:D|U|St|S))[.;] (?=[A-Z])/).at(-1)!;
}

/** The pay of the job's own place, when the posting gives several and it is plain which one that is. */
export function payHere(description: string, pay: NonNullable<Job['pay']>, states: readonly string[], locations: readonly string[]): Job['pay'] {
  if ((pay.period !== 'year' && pay.period !== 'hour') || states.length !== 1) return pay;
  // "La Jolla | Charlotte": a place no list knows may be the one meant.
  if (!locations.every((l) => statesIn(l).length || /\bremote\b|^united states$/i.test(l))) return pay;
  const ranges = [...description.matchAll(RANGE)];
  if (ranges.length < 2 || ranges.length > 60) return pay;
  const towns = [...new Set(locations.flatMap(citiesIn).map((p) => p.split(',')[0]!.trim()))].filter((t) => t.length > 3 && !Object.values(STATE_NAMES).includes(t));
  const own = states[0]!;
  // The state's name is the city's too: "New York City" and "New York" may be two labels.
  const city = [...towns, ...(own === 'NY' ? ['New York City', 'NYC', 'New York Metro', 'New York metro'] : [])];
  let best = 0;
  /** A label names the job's town and something more: its state's range may not be its own. */
  let townUnclear = false;
  let found = new Map<string, NonNullable<Job['pay']>>();
  let end = 0;
  for (const [i, m] of ranges.entries()) {
    const before = description.slice(Math.max(end, m.index - 260), m.index);
    end = m.index + m[0].length;
    const after = description.slice(end, ranges[i + 1]?.index ?? end + 90).slice(0, 90);
    const label = labelBefore(i ? before.replace(UNIT, '') : before);
    // "$117,120 - $146,400 annually in Denver, CO;"
    const trailing = /^\s*(?:USD\s*)?(?:annually|per year|per hour|\/\s?(?:year|yr|hour|hr))?,? (?:in|for) ([^;\n$]{3,60}?)(?:[;\n]|\.(?:\s|$)|$)/i.exec(after)?.[1];
    const said = (PAY_SAID.test(label) || /:\s*$/.test(label) ? placesNamed(label, towns) : null) ?? (trailing ? placesNamed(trailing, towns) : null);
    if (!said) {
      townUnclear ||= (PAY_SAID.test(label) || /:\s*$/.test(label)) && city.some((t) => label.includes(t));
      continue;
    }
    // Its own town beats its state; another town of the state is no label for it (`placesNamed` gave null).
    const fit = said.town ? 2 : said.states.has(own) ? 1 : 0;
    if (!fit || fit < best) continue;
    const unit = pay.period === 'hour' ? ' per hour' : ' per year';
    const read = parsePay(`Pay range: ${m[0]}${/hour|hr|year|yr/i.test(m[0]) ? '' : unit}`);
    if (!read || read.period !== pay.period || read.min === read.max) continue;
    if (fit > best) [best, found] = [fit, new Map()];
    found.set(`${read.min}-${read.max}`, { min: read.min, max: read.max, period: read.period });
  }
  // Two ranges for the same place are two levels of the job: which one is meant isn't said.
  const [one] = found.values();
  if (!one || found.size > 1 || (townUnclear && (best === 1 || own === 'NY')) || one.min > pay.max * 1.6 || one.max < pay.min * 0.6) return pay;
  // The same range with one end further out is all levels of the job together: "Buyer I: $73,964 - $104,992", then "up to $152,949".
  if ((one.min === pay.min && one.max > pay.max) || (one.max === pay.max && one.min < pay.min)) return pay;
  return one;
}
