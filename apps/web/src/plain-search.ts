/**
 * "remote nurse jobs in Texas over $80k" → the filters the list already has, plus the words left over ("nurse").
 * Fixed rules in the page: no model, and nothing typed leaves the browser. Only words with one plain meaning are
 * read; anything else stays in the text search. The list offers the result and never swaps a search that works.
 */
import { STATE_NAMES } from '@applypilot/core/config/states.ts';
import { MILES, NEARBY } from './near.ts';
import { readSpanish } from './spanish.ts';
import { NEAR_ME, PAY_LISTED, PAY_STEPS, LEVEL_LABELS, type Filters, type Kind, type Shift } from './shared.ts';
import type { Level } from '@applypilot/crawler/src/types.ts';

export type Plain = Partial<Pick<Filters, 'workplaces' | 'levels' | 'kinds' | 'states' | 'places' | 'within' | 'posted' | 'payMin' | 'visa' | 'noDegree' | 'noExperience' | 'quickApply' | 'willTrain' | 'shifts' | 'hiringNow' | 'offers'>> & { q: string };

const NAMES = Object.entries(STATE_NAMES).sort((a, b) => b[1].length - a[1].length); // West Virginia before Virginia
const HIRING_NOW = / (?:(?:now|urgently|immediately|currently|actively) hiring|hiring (?:now|immediately|asap|urgently|today)|immediate(?:ly)? (?:start|hire|hiring|openings?)|start(?:ing)? (?:immediately|asap|today))(?= )/i;
const TEENS = / (?:(?:my |a |your )?(?:very )?first(?:[- ]time)?(?= jobs? )|for (?:teen(?:ager)?s?|high school(?:ers| students?)|(?:a )?(?:14|15|16|17)[- ]years?[- ]olds?)|(?:teen(?:ager)?|high school student|(?:14|15|16|17)[- ]years?[- ]old)(?= jobs?))(?= )/i;
const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** "Anything", "any job", "not sure": every job, not a job called that. */
export const isAnyJob = (text: string): boolean =>
  /^(?:(?:just |literally )?any(?:thing|where)?(?: (?:kind|type) of)?(?: (?:jobs?|work|position|thing))?|all(?: jobs)?|everything|jobs?|work|whatever|idk|i (?:don'?t|do not) know|(?:i'?m )?not sure(?: yet)?|no preference|open to anything|n\/?a|none|cualquier(?:a| cosa| trabajo)?|lo que sea|trabajos?)[.!?]*$/i.test(text.replace(/’/g, "'").trim());

/** Without the words that only hold a sentence together. */
const searchWords = (t: string): string =>
  ` ${t.trim()} `
    .replace(/[,.;!?]+(?= )/g, ' ')
    .replace(/ (?:(?:with )?(?:good |great |full )?benefits(?= $)|hiring (?:now|immediately)(?= )|(?:now|urgently|immediately) hiring(?= ))/gi, (m) => (/^ benefits$/i.test(m) ? m : ' '))
    .replace(/ (?:(?:i(?:'m| am)?|want|need|looking|find|show|search|me|for|a|an|the|any|some|jobs?|roles?|positions?|openings?|work|in|near|at|with|that|which|and|or|please|pay|paying|posted)(?= ))+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
/** "Part time jobs near me" asks for a place without naming it: the filters and words it holds besides. Null when it doesn't ask. */
export function readNearMe(text: string, places: readonly string[]): Plain | null {
  if (!NEAR_ME.test(text)) return null;
  const rest = text.replace(NEAR_ME, ' ');
  return readPlain(rest, places) ?? { q: searchWords(rest) };
}

/** "No degree", "without a degree", "that don't need a degree", "a degree not required". */
const NO_DEGREE = new RegExp(
  [
    " (?:(?:with|needing|requiring|needs?|requires?) )?no (?:college )?degree(?: (?:needed|required|necessary))?(?= )",
    ' without (?:an? |any )?(?:college )?degree(?= )',
    " (?:that |which |who )?(?:do(?:es)?(?: not|n['’]?t)|not) (?:need|require|needing|requiring)(?: an?| any)? (?:college )?degree(?= )",
    ' (?:where )?(?:an? )?(?:college )?degree (?:is )?(?:not (?:needed|required|necessary)|optional)(?= )',
  ].join('|'),
  'i',
);

/** "No weekends", "weekends off", "Monday to Friday". */
const WEEKENDS_OFF = new RegExp(
  [
    String.raw` (?:with )?(?:no|without) (?:(?:nights?|evenings?)(?: (?:or|and|&) | ))?weekends?(?: (?:work|shifts?))?(?= )`,
    String.raw` (?:with )?weekends (?:off|free)(?= )`,
    String.raw` (?:mon(?:day)?(?: ?- ?| to | through | thru )fri(?:day)?|m ?- ?f|weekdays?(?: only)?(?= (?:jobs? |work )?$))(?= )`,
  ].join('|'),
  'i',
);
/** "Not remote", "no hybrid": the other two. */
const NOT_THERE = / (?:no|not|non|isn't|aren't)[- ](?:fully |a |in )?(remote|work(?:ing)? from home|wfh|hybrid|on-?site|in[- ]person)(?= )/i;
/** "No nights", "not part time": no filter leaves those out, and the one for them would show just what the person doesn't want. */
const REFUSED = /(?:^| )(?:no|not|non|never|without|except|isn't|don't want)(?: (?:a|an|any|the))?$/i;

/** What a sentence asks for, or null when it holds nothing but search words. `places` are the site's cities, busiest first. */
export function readPlain(text: string, places: readonly string[]): Plain | null {
  let t = ` ${(readSpanish(text) ?? text).replace(/[’]/g, "'").replace(/\s+/g, ' ').trim()} `;
  const out: Plain = { q: '' };
  let refused = false;
  /** Takes a phrase out of the text; true when it was there. */
  const take = (re: RegExp): RegExpExecArray | null => {
    const m = re.exec(t);
    if (m && REFUSED.test(t.slice(0, m.index))) refused = true;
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

  // "with pay listed", "that show salary": any pay, as long as the posting says it.
  if (!out.payMin && take(/ (?:(?:with |that )?(?:pay|salary|salaries|wages?) (?:is |are )?(?:listed|shown|posted)|(?:with|that|which) (?:a )?(?:list(?:s|ed)?|shows?|posted|states?) (?:the |a |their )?(?:pay|salary|wage|salaries))(?= )/i)) out.payMin = PAY_LISTED;

  const notThere = take(NOT_THERE);
  if (notThere) out.workplaces = (['remote', 'hybrid', 'onsite'] as const).filter((x) => x !== (/^h/i.test(notThere[1]!) ? 'hybrid' : /^(?:o|i)/i.test(notThere[1]!) ? 'onsite' : 'remote'));
  else if (take(/ (?:fully |100% )?(?:remote(?:ly)?|work(?:ing)? from home|wfh)(?= )/i)) out.workplaces = ['remote'];
  else if (take(/ hybrid(?= )/i)) out.workplaces = ['hybrid'];
  else if (take(/ (?:on-?site|in[- ]person)(?= )/i)) out.workplaces = ['onsite'];

  // Teenagers ask for a first job: nothing says a posting takes them, but one that asks for no experience is where to look.
  if (take(/ (?:with )?(?:easy|quick)[- ]apply(?= )/i)) out.quickApply = true;
  if (take(TEENS)) out.noExperience = true;
  if (take(/ (?:(?:with |needing |requiring )?no|without(?: any)?) (?:prior |previous |work )?experience(?: needed| required| necessary)?(?= )/i)) out.noExperience = true;
  if (take(/ (?:(?:that |who |we )?will train|with (?:paid |on[- ]the[- ]job )?training|(?:paid|on[- ]the[- ]job) training|training (?:provided|included))(?= )/i)) out.willTrain = true;
  const offers = (
    [
      ['weekendsoff', WEEKENDS_OFF],
      ['experience', / (?:with )?(?:work )?experience (?:instead|in place|in lieu) of (?:an? |the )?(?:college )?degree(?= )/i],
      ['health', / (?:with |offering )?(?:health|medical)(?: insurance| benefits)(?= (?:$|jobs? |and |in |near ))/i],
      ['retirement', / (?:with )?(?:a )?(?:401 ?\(?k\)?|pension)(?: match(?:ing)?| plan)?(?= (?:$|jobs? |and |in |near ))/i],
      ['record', / (?:(?:felons?|felony|background|record)[- ]friendly|(?:(?:that |who )?(?:hire |hiring |for )?(?:ex[- ])?felons?)|(?:second|fair)[- ]chance(?: employers?| hiring)?|with (?:a )?(?:criminal )?(?:record|felony))(?= )/i],
    ] as const
  ).flatMap(([x, re]) => (take(re) ? [x] : []));
  if (offers.length) out.offers = offers;
  // "Night auditor" and "weekend anchor" are jobs; "night shift", "nights" and "weekend jobs" are hours.
  const shifts: Shift[] = [];
  if (take(/ (?:(?:on |the )?(?:over-?night|night|graveyard|3rd|third)[- ]shifts?|nights|overnights?(?= (?:jobs?|work|positions?) | $)|night(?= (?:jobs?|work) ))(?= )/i)) shifts.push('night');
  if (take(/ (?:and |or |& )?(?:(?:on |the )?weekend[- ]shifts?|weekends(?: only)?|weekend(?= (?:jobs?|work|positions?) | $))(?= )/i)) shifts.push('weekend');
  if (shifts.length) out.shifts = shifts;
  const level: Level | null = take(/ (?:entry[- ]level|junior|new grad(?:uate)?s?)(?= )/i) ? 'entry' : take(/ internships?(?= )/i) ? 'intern' : take(/ senior[- ]level(?= )/i) ? 'senior' : null;
  if (level && level in LEVEL_LABELS) out.levels = [level];

  const kind: Kind | null = take(/ part[- ]time(?= )/i) ? 'part' : take(/ full[- ]time(?= )/i) ? 'full' : take(/ (?:contract|temporary|temp)(?= )/i) ? 'contract' : null;
  if (kind) out.kinds = [kind];

  if (take(/ (?:posted )?(?:today|(?:in )?(?:the )?(?:last|past) (?:24 hours|day))(?= )/i)) out.posted = '1';
  else if (take(/ (?:posted )?(?:in )?(?:the )?(?:last|past) (?:3|three|few) days(?= )/i)) out.posted = '3';
  else if (take(/ (?:posted )?(?:in )?(?:the )?(?:this|last|past) (?:week|7 days)(?= )/i)) out.posted = '7';
  else if (take(/ (?:posted )?(?:in )?(?:the )?(?:this|last|past) (?:month|30 days)(?= )/i)) out.posted = '30';

  if (take(/ (?:with |that |who )?(?:offer(?:s|ing)? )?(?:visa sponsorship|sponsor(?:s|ing)? (?:visas?|h-?1b))(?= )/i)) out.visa = 'yes';
  if (take(NO_DEGREE)) out.noDegree = true;
  // "Jobs that need a degree" asks for something no filter does: its words are searched as typed.
  else if (/ (?:with|needs?|needing|requires?|requiring|wants?|asks? for) (?:an? )?(?:college )?degree(?= )/i.test(t)) return null;

  // "Columbus, Ohio" is a city, as "Columbus, OH" is; not "Columbus Ohio State University".
  const inState = NAMES.find(([, n]) => new RegExp(` ${escRe(n)}(?=,? |$)(?! (?:state|university|college)\\b)`, 'i').test(t));
  const spelledOut = inState && places.filter((p) => p.endsWith(`, ${inState[0]}`)).map((p) => ({ p, re: new RegExp(` (?:(in|near|around) )?${escRe(p.slice(0, -4))},? ${escRe(inState[1])}(?=,? |$)`, 'i') })).sort((a, b) => b.p.length - a.p.length).find((x) => x.re.test(t));
  if (spelledOut) t = `${t.replace(spelledOut.re, ' ').replace(/^[ ,]+| [ ,]+/g, ' ').trimEnd()} ${spelledOut.re.exec(t)![1] ?? 'in'} ${spelledOut.p.slice(0, -4)}, ${inState[0]} `;

  // Place: a city the site knows after "in" or "near" (or "City, ST" anywhere), then a state.
  const near = / (in|near|around|(?:within )?\d+ mi(?:les?)? (?:of|from|around)) ([a-z .'-]+?),?(?: ([a-z]{2}))?(?= (?:over|above|for|that|with|paying|posted|or)\b| $)/i.exec(t);
  const cityOf = (name: string, st?: string) => places.find((p) => (st ? p.toLowerCase() === `${name}, ${st}`.toLowerCase() : p.toLowerCase().startsWith(`${name.toLowerCase()}, `)));
  const typed = near && (near[3] || !NAMES.some(([, n]) => n.toLowerCase() === near[2]!.toLowerCase())) ? near[2]!.replace(/^(?:nyc|new york city)$/i, 'New York') : null;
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

  if (refused) return null;
  // "Jobs hiring immediately" and nothing else: the ones that say so.
  if (Object.keys(out).length === 1 && HIRING_NOW.test(t) && !searchWords(t.replace(HIRING_NOW, ' '))) return { q: '', hiringNow: true };
  if (Object.keys(out).length === 1) return null;
  out.q = searchWords(t);
  return out;
}

/**
 * The filters say what the words said, with no other reading: "part time", "$20 an hour", "near Dallas". Not sure:
 * "contract administrator" and "hybrid technician" are job titles, "Texas Roadhouse" is a company, "remote sensing" is a
 * field. Those stay an offer.
 */
export function isSure(text: string, p: Plain): boolean {
  if (p.workplaces?.includes('hybrid') || p.kinds?.includes('contract')) return false;
  if (/\bremote(?:ly)?[- ](?:sens|pilot|patient|site|access|operat|start|control)|\busa today\b/i.test(text)) return false;
  if (p.q && TEENS.test(` ${text} `)) return false; // "tutor for high school students"
  // A state's name with no "in" or "near" may be part of a company's or a school's name.
  return (p.states ?? []).every((s) => p.q === '' || new RegExp(`\\b(?:in|near|en|cerca de) (?:the state of )?(?:${s === 'DC' ? 'washington' : escRe(STATE_NAMES[s] ?? s)}|${s})\\b`, 'i').test(text));
}
