/**
 * "remote nurse jobs in Texas over $80k" → the filters the list already has, plus the words left over ("nurse").
 * Fixed rules in the page: no model, and nothing typed leaves the browser. Only words with one plain meaning are
 * read; anything else stays in the text search. The list offers the result and never swaps a search that works.
 */
import { STATE_NAMES } from '@applypilot/core/config/states.ts';
import { MILES, NEARBY } from './near.ts';
import { readSpanish } from './spanish.ts';
import { PAY_STEPS, LEVEL_LABELS, type Filters, type Kind } from './shared.ts';
import type { Level } from '@applypilot/crawler/src/types.ts';

export type Plain = Partial<Pick<Filters, 'workplaces' | 'levels' | 'kinds' | 'states' | 'places' | 'within' | 'posted' | 'payMin' | 'visa' | 'noDegree' | 'noExperience'>> & { q: string };

const NAMES = Object.entries(STATE_NAMES).sort((a, b) => b[1].length - a[1].length); // West Virginia before Virginia
const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** What a sentence asks for, or null when it holds nothing but search words. `places` are the site's cities, busiest first. */
export function readPlain(text: string, places: readonly string[]): Plain | null {
  let t = ` ${(readSpanish(text) ?? text).replace(/[’]/g, "'").replace(/\s+/g, ' ').trim()} `;
  const out: Plain = { q: '' };
  /** Takes a phrase out of the text; true when it was there. */
  const take = (re: RegExp): RegExpExecArray | null => {
    const m = re.exec(t);
    if (m) t = `${t.slice(0, m.index)} ${t.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ');
    return m;
  };

  const pay = take(/ (?:(?:that |which )?(?:pay(?:s|ing)?|making|earning) )?(?:(?:over|above|at least|more than|minimum(?: of)?|min|from|starting at) )?(\$ ?\d[\d,]*(?:\.\d+)?k?|(?!40[13]k)\d{2,3}k)(?: ?\+| or more| and up)?(?: ?(?:\/|per |an? )(hour|hr|year|yr))?(?= )/i);
  if (pay && !/\b(under|below|less than|up to|max)\s*$/i.test(t.slice(0, pay.index))) {
    let n = Number(pay[1]!.replace(/[$,k ]/gi, '')) * (/k$/i.test(pay[1]!) ? 1000 : 1);
    if (/^h/i.test(pay[2] ?? '') || (!pay[2] && n < 500)) n *= 2080;
    // The filter has fixed steps: the step at or below the ask, so no job that fits is lost.
    const step = [...PAY_STEPS].reverse().find((s) => s <= n);
    if (step) out.payMin = step;
  } else if (pay) return null; // "under $50k" has no filter: leave the whole search as typed

  // "High paying jobs" with no number: $100k and up, shown as a filter the person can change.
  if (!out.payMin && take(/ (?:high(?:est|er)?|well|good|best)[- ](?:pay(?:ing)?|paid)(?= )/i)) out.payMin = 100_000;

  if (take(/ (?:fully |100% )?(?:remote(?:ly)?|work(?:ing)? from home|wfh)(?= )/i)) out.workplaces = ['remote'];
  else if (take(/ hybrid(?= )/i)) out.workplaces = ['hybrid'];
  else if (take(/ (?:on-?site|in[- ]person)(?= )/i)) out.workplaces = ['onsite'];

  if (take(/ (?:(?:with |needing |requiring )?no|without(?: any)?) (?:prior |previous |work )?experience(?: needed| required| necessary)?(?= )/i)) out.noExperience = true;
  const level: Level | null = take(/ (?:entry[- ]level|junior|new grad(?:uate)?s?)(?= )/i) ? 'entry' : take(/ internships?(?= )/i) ? 'intern' : take(/ senior[- ]level(?= )/i) ? 'senior' : null;
  if (level && level in LEVEL_LABELS) out.levels = [level];

  const kind: Kind | null = take(/ part[- ]time(?= )/i) ? 'part' : take(/ full[- ]time(?= )/i) ? 'full' : take(/ (?:contract|temporary|temp)(?= )/i) ? 'contract' : null;
  if (kind) out.kinds = [kind];

  if (take(/ (?:posted )?(?:today|(?:in )?(?:the )?(?:last|past) (?:24 hours|day))(?= )/i)) out.posted = '1';
  else if (take(/ (?:posted )?(?:in )?(?:the )?(?:last|past) (?:3|three|few) days(?= )/i)) out.posted = '3';
  else if (take(/ (?:posted )?(?:in )?(?:the )?(?:this|last|past) (?:week|7 days)(?= )/i)) out.posted = '7';
  else if (take(/ (?:posted )?(?:in )?(?:the )?(?:this|last|past) (?:month|30 days)(?= )/i)) out.posted = '30';

  if (take(/ (?:with |that |who )?(?:offer(?:s|ing)? )?(?:visa sponsorship|sponsor(?:s|ing)? (?:visas?|h-?1b))(?= )/i)) out.visa = 'yes';
  if (take(/ (?:with(?:out)? |needing )?(?:no|a) (?:college )?degree(?: needed| required)?(?= )/i)) {
    if (/ with a? ?(college )?degree/i.test(` ${text} `) && !/without/i.test(text)) return null; // "with a degree" is not "no degree"
    out.noDegree = true;
  }

  // Place: a city the site knows after "in" or "near" (or "City, ST" anywhere), then a state.
  const near = / (in|near|around|(?:within )?\d+ mi(?:les?)? (?:of|from|around)) ([a-z .'-]+?),?(?: ([a-z]{2}))?(?= (?:over|above|for|that|with|paying|posted|or)\b| $)/i.exec(t);
  const cityOf = (name: string, st?: string) => places.find((p) => (st ? p.toLowerCase() === `${name}, ${st}`.toLowerCase() : p.toLowerCase().startsWith(`${name.toLowerCase()}, `)));
  const typed = near && !NAMES.some(([, n]) => n.toLowerCase() === near[2]!.toLowerCase()) ? near[2]!.replace(/^(?:nyc|new york city)$/i, 'New York') : null;
  const city = typed ? (cityOf(typed, near![3]) ?? (/^washington,? d\.?c\.?$/i.test(typed) ? undefined : near![3] ? undefined : cityOf(typed))) : undefined;
  if (city) {
    out.places = [city];
    // "near Dallas" and "within 30 miles of Dallas": the filter's step at or above the ask.
    const miles = Number(/\d+/.exec(near![1]!)?.[0]) || (/^in$/i.test(near![1]!) ? 0 : NEARBY);
    if (miles) out.within = MILES.find((m) => m >= miles) ?? MILES.at(-1)!;
    t = t.replace(near![0], ' ');
  } else {
    if (take(/ (?:in |near )?washington,? d\.?c\.?(?= )/i)) out.states = ['DC'];
    for (const [code, name] of NAMES) if (take(new RegExp(` (?:in |near )?(?:the state of )?${escRe(name)}(?= |,)`, 'i'))) out.states = [...(out.states ?? []), code];
    // A code only in capitals and after "in": "in" and "or" are words.
    const code = / (?:in|near) ([A-Z]{2})(?= )/.exec(t);
    if (code && code[1]! in STATE_NAMES) {
      out.states = [...(out.states ?? []), code[1]!];
      t = t.replace(code[0], ' ');
    }
  }

  if (Object.keys(out).length === 1) return null;
  // Words that only hold the sentence together.
  out.q = t
    .replace(/[,.;!?]+(?= )/g, ' ')
    .replace(/ (?:(?:i(?:'m| am)?|want|need|looking|find|show|search|me|for|a|an|the|any|some|jobs?|roles?|positions?|openings?|work|in|near|at|with|that|which|and|or|please|pay|paying|posted)(?= ))+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return out;
}
