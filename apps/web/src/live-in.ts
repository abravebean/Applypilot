/**
 * "Remote", but only for people in some places. Boards list such a job as "Remote (United States)", and the posting says
 * "you must reside in Ohio, Indiana or Michigan" far down: someone elsewhere applies for nothing. One in a hundred
 * remote jobs says so, and a few take people only in another country.
 */
import { countryOf, namesUs, statesIn } from '@applypilot/core/config/places.ts';
import { STATE_NAMES } from '@applypilot/core/config/states.ts';
import { citiesIn, known } from './place.ts';
import { closedStates, inWords } from './shared.ts';

/** "must currently reside in", "required to be based in", "candidates need to live within". */
const MUST =
  /\b(?:must|required to|needs? to|ha(?:s|ve) to|requires\s+you\s+to)\b(?:\s+(?:currently|physically|also|already|permanently|legally|be able to|be willing to))*\s+(?:live|reside|be\s+(?:(?:current(?:ly)?|physically|permanently|a|an|legal)\s+)*(?:based|located|living|residing|residents?))\s+(?:with)?(?:in|of)\b/gi;
/** "We are only hiring candidates located in the following states", "able to hire in these states:", "open to residents of the following states". */
const HIRES_IN =
  /\b(?:hir(?:e|ing)|candidates?|applicants?|residents?|employees?|individuals|open|eligible|available|considering|work(?:ing)?|remote(?:ly)?)\b[^.\n]{0,60}\b(?:in|from|within|of)\s+(?:(?:one|any)\s+of\s+)?(?:the\s+following|these)(?:\s+(?:eligible|approved|u\.?s\.?|united))?\s+(?:states|locations)\b(?:\s+only)?|\b(?:only\s+(?:hiring|hire|accepting|considering|open\s+to)|(?:open|limited|restricted)\s+(?:only\s+)?to)\s+(?:candidates|applicants|residents|people|individuals)\s+(?:(?:who\s+)?(?:currently\s+)?(?:living|residing|located|based|live|reside)\s+)?(?:in|of|from)\b/gi;
/** Said of where one can't live, of licenses, pay laws and customers, or only as a wish. */
const NOT_THIS = /\b(?:not|cannot|can['’]t|unable|except\w*|exclud\w*|outside|unless|if|prefer\w*|ideal\w*|licen[sc]\w*|pay|salary|compensation|disclos\w*|benefits?|customers?|clients|patients|members|bonus\w*|travel\w*|offices?|clinics?|stores?|projects?|sites?|registered|leave|privacy|rights?)\b/i;
const A_WISH = /^[^.\n]{0,40}\b(?:preferred|a plus|desired|not required)\b/i;

/** Words between "in" and the first state: "one of the following states:", "the state of", "or near". */
const FILLER = /^(?:[\s:*•·([–—-]|\b(?:one|any|either|the|following|these|eligible|approved|listed|below|our|states?|locations?|areas?|u\.?s\.?a?\b\.?|united|of|in|near|or(?= near)|within|and(?= within)|greater|metro|metropolitan|only|(?:north|south|east|west)(?:ern)?(?= \p{Lu})|central|middle|upstate|downtown)\b)+/iu;
/** "in one of the following Mid-Atlantic and Southeast locations: Georgia, Tennessee". */
const UP_TO_LIST = /^(?:an?\s+)?(?:(?!not\b|may\b|except\b|excluding\b)[\w/&-]+\s+){0,5}(?:states?|locations)\s*:\s*/i;
const BETWEEN = /^(?:\s|[,;/|•·*&()\]–—-]|\b(?:[Aa]nd|AND|[Oo]r|OR(?!\s*[,;.)]))\b)+/;
const NAMES = Object.entries(STATE_NAMES).map(([code, name]) => [name.toLowerCase(), code] as const);
const CODES = new Map(NAMES);
const STATE = new RegExp(`^(${NAMES.map(([n]) => n).sort((a, b) => b.length - a.length).join('|')})\\b(?!\\s+(?:beach|valley|city|county|springs|falls)\\b)(?:\\s+state\\b)?`, 'i');
const DC = /^(?:washington,?\s*)?(?:d\.\s?c\.?|DC\b|(?:the )?district of col[uo]mbia)/i;
const CODE = /^([A-Z]{2})\b(?!\.\w)/;
const TOWN = new RegExp(`^(\\p{Lu}[\\p{L}.'’-]*(?: \\p{Lu}[\\p{L}.'’-]*){0,2}),?\\s+(${Object.values(STATE_NAMES).join('|')}|[A-Z]{2})\\b(?:\\s+(?:metro(?:politan)?\\s+)?area)?`, 'u');
/** Two letters that are more often a word, or Los Angeles, when they stand alone. */
const ALSO_A_WORD = /^(?:IN|OR|ME|OK|HI|LA)$/;
/** After "Texas or": more of the same rule, not another place that is let in. */
const SAME_RULE = /^(?:be|willing|able|relocat\w*|surrounding|near\w*|within|adjacent|commut\w*|have|has|must)\b/i;

/** `byName`: the posting names these states as closed; `states` are then all the others. */
export interface LivesIn { states: string[]; towns: string[]; byName?: string[] }

/** "Chicago", "SAN FRANCISCO": a large city with no state written. */
const BIG_CITY = /^(?:new york city|nyc\b|\p{Lu}[\p{L}.]+(?: \p{Lu}[\p{L}.]+){0,2})/u;
function bigCity(rest: string): { said: string; town: string; state: string } | null {
  const words = (/^new york city/i.exec(rest) ?? BIG_CITY.exec(rest))?.[0].split(' ') ?? [];
  for (let n = words.length; n > 0; n--) {
    const said = words.slice(0, n).join(' ');
    const [state, other] = CODES.has(said.toLowerCase()) ? [] : statesIn(said);
    const town = state && !other ? citiesIn(said)[0] : undefined;
    if (town) return { said, town, state: state! };
  }
  return null;
}

function placesAhead(text: string): LivesIn | null {
  let rest = text.replace(FILLER, '').replace(UP_TO_LIST, '');
  const [states, towns] = [new Set<string>(), new Set<string>()];
  let bare = '';
  let between = '';
  for (;;) {
    let m = DC.exec(rest);
    let code = m ? 'DC' : '';
    if (!m && (m = TOWN.exec(rest))) {
      const at = m[2]!.length === 2 ? m[2]! : CODES.get(m[2]!.toLowerCase())!;
      if (CODES.has(m[1]!.toLowerCase()) || !(at in STATE_NAMES) || !known(m[1]!, at)) m = null;
      else towns.add(citiesIn(`${m[1]}, ${(code = at)}`)[0] ?? `${m[1]}, ${at}`);
    }
    if (!m && (m = STATE.exec(rest))) code = CODES.get(m[1]!.toLowerCase())!;
    if (!m && (m = CODE.exec(rest))) {
      // "…Rhode Island, Connecticut" and "IN THIS ROLE YOU WILL" on the next line.
      if (m[1]! in STATE_NAMES && !(between.includes('\n') && ALSO_A_WORD.test(m[1]!) && /^[A-Z]{2} \p{Lu}/u.test(rest))) bare = code = m[1]!;
      else m = null;
    }
    let said = m?.[0] ?? '';
    if (!m) {
      const city = bigCity(rest);
      if (!city) break;
      ({ said, state: code } = city);
      towns.add(city.town);
    }
    states.add(code);
    rest = rest.slice(said.length);
    between = BETWEEN.exec(rest)?.[0] ?? '';
    rest = rest.slice(between.length);
    if (!between) break;
  }
  if (!states.size || (states.size === 1 && !towns.size && ALSO_A_WORD.test(bare))) return null;
  if (/\bor\s*$/i.test(between) && !SAME_RULE.test(rest)) return null;
  if (/\band\s*$/i.test(between) && /^(?:canada|mexico|other|any|elsewhere|parts)\b/i.test(rest)) return null;
  return A_WISH.test(rest) ? null : { states: [...states], towns: [...towns] };
}

/** What comes before in the same sentence. */
const before = (text: string, at: number): string => /[^.!?\n]*$/.exec(text.slice(Math.max(0, at - 120), at))![0];

/** More states than this, and it is the whole country with a few left out. */
const MOST_STATES = 45;
/** "Applications from candidates residing outside of California, Colorado and New York will not be considered". */
const OUTSIDE = /\b(?:candidates|applicants|applications|residents|individuals|people|those|anyone|persons)(?: (?:who|that))?(?: (?:are|live|lives|reside|resides))? (?:currently )?(?:(?:living|residing|located|based|from) )?outside (?:of )?/gi;
const OUT_AFTER = /^([^.;:\n]{2,300}?) (?:(?:will|can|are|is|may) ?not|cannot|can['’]t|won['’]t|aren['’]t|isn['’]t) (?:currently )?(?:be )?(?:considered|eligible|accepted|hired)\b(?! for (?!this\b|the (?:role|position|job)\b|hire\b|employment\b))/i;

/**
 * Three or more states in a row, and what the posting says right before them: "We can only employ people living in
 * California, Texas…", "Approved Remote States: AZ, CA…", "Location: Remote - NY, PA, OH". One in eighty remote jobs says
 * where one may live only this way.
 */
const STATE_WORD = `Washington,? D\\.?\\s?C\\b\\.?|D\\.C\\.|(?:${NAMES.map(([n]) => n.replace(/\b[a-z]/g, (c) => c.toUpperCase())).sort((a, b) => b.length - a.length).join('|')}|District of Col[uo]mbia)\\b`;
/** Two letters count with a comma, a bracket or another state behind them, so "IN THIS ROLE" and "CA OR Washington" don't. */
const STATE_LETTERS = `(?:${Object.keys(STATE_NAMES).filter((c) => c !== 'OR').join('|')}|DC)\\b(?=\\s*(?:[,;/|)&•*:.–—-]|and\\b|or\\b|only\\b|ONLY\\b|OR\\b|\\n|$)| [A-Z]{2}\\b)|(?<=, ?(?:and |or )?)(?:${Object.keys(STATE_NAMES).filter((c) => !ALSO_A_WORD.test(c) || c === 'LA').join('|')}|DC)\\b|OR\\b(?=\\s*(?:[,;/|)&.]|and\\b|\\n|$))`;
const ONE_STATE = new RegExp(`\\b(?:${STATE_WORD}|${STATE_LETTERS})`, 'g');
const IN_A_ROW = new RegExp(`(?<![A-Za-z]|, ?)(?:${STATE_WORD}|${STATE_LETTERS})(?:[\\s,;/|•·*()&-]+(?:(?:and|or|AND|OR) )?(?:${STATE_WORD}|${STATE_LETTERS})){2,}`, 'g');
/** Between two of them: a comma, "and", a place we don't know or a slip ("District of Colombia"), "(excluding San Francisco)". */
const SAME_LIST = /^(?:[\s,;:/|•·*()&–—-]|\.(?!\s)|\((?:excluding|except|outside)[^)]{0,60}\)|\b(?:and|or|the|states?|of|in)\b|\b\p{Lu}[\p{L}\d]*)*$/u;
const NEXT_IN_LIST = /^[\s,;•·*()&–—-]*(?:and\s+|or\s+)?$/;

const WHO_MAY = /\b(?:hires? (?:in|from|for|remote|fully|full|employees|candidates)|hire|hiring|employ|recruit|resid(?:e|es|ing|ents?|ence|ency)|live|living|approved|eligible|acceptable|open to|remote(?:ly)?|candidates?|applicants?|employees|accepting applications|work(?:ing)? (?:from|in)|someone in|can sit in)\b/i;
/** "- Based in Arizona, Florida or Texas", "United States: Arizona, Arkansas…", "📍 Location: You are based in". */
const WHO_MAY_SHORT = /^[^\p{L}]*(?:(?:location: )?(?:you(?:['’]re| are) )?based in|(?:united states|us states|states))[^\p{L}]*$/iu;
/** The states of pay, licenses, customers, offices, a sales territory, or only a wish. */
const OF_OTHER_THINGS =
  /\$|\b(?:pay|salar\w*|ranges?|compensation|rates?|wages?|bonus\w*|benefits?|licen[sc]\w*|certif\w*|regist\w*|psypact|insured|adjuster|offices?|headquarter\w*|hubs?|locations in|sites?|stores?|clinics?|communities|projects?|patients?|members|clients?|customers?|territor\w*|markets? (?:in|across)|cover\w*|regions?|zones?|tiers?|sales in|travel\w*|throughout|across|serv(?:e|es|ing|ices?)|operat(?:e|es|ing)(?! and hires?)|participat\w*|onboarding|practices|notice|laws?|tobacco|smok\w*|disclos\w*|prefer\w*|ideal\w*|primarily|targeting|priorit\w*|encourag\w*|plus|bordering|neighbou?ring|surrounding|information|staff|other than|hybrid|on-?site|such as|not|unable|cannot|except\w*|exclud\w*|outside|if you|part of)\b|can['’]t|don['’]t|aren['’]t|^[^a-z]*for (?:candidates|applicants|residents)\b/i;
const OF_OTHER_THINGS_AFTER = /^[^.\n]{0,70}(?:\$|\b(?:prefer\w*|encourag\w*|desir\w*|a plus|ideal\w*|salary|pay|range|licen[sc]\w*|exclud\w*|not (?:be )?(?:considered|eligible)|bordering|surrounding|neighbou?ring|provided|reimburs\w*)\b)|^[ )]*(?:applicants|residents|candidates|employees|territor\w*)\b/i;

/** "- Resident of Georgia, Maryland or Kentucky" under "Preferred Qualifications". */
const wished = (text: string, at: number): boolean =>
  /^(?=.{0,60}$).*\b(?:preferred|bonus|nice[- ]to[- ]have|a plus|major plus)\b/i.test(text.slice(Math.max(0, at - 900), at).split('\n').slice(0, -1).findLast((l) => l.trim() && !/^\s*[-•*·]/.test(l)) ?? '');
/** "Austin TX, Seattle WA, Washington DC", "San Diego, Denver, Phoenix and the Mountain West (Idaho, Wyoming": more places than the row of states. */
const amongTowns = (said: string): boolean => /(?:^|[^\p{L}])(?!(?:Remote|Location|States|Only)\s)\p{Lu}\p{Ll}+\s+$/u.test(said) || (said.match(/,\s+(?:the )?\p{Lu}/gu)?.length ?? 0) > 1;
/** "NY, NJ, CT, or the Greater Philadelphia area", "New York City, Philadelphia, and Minneapolis". */
const MORE_PLACES = /^(?: City)?,\s+(?:(?:or|and|the|[Gg]reater)\s+)*(?!Puerto|Canada|Please|This|The|We)\p{Lu}\p{Ll}+/u;

function inAList(text: string): string[] {
  const states = new Set<string>();
  // A nurse's states are those of the license.
  if (/\blicen\w*[^.\n]{0,40}\b(?:following|these) states\b/i.test(text) || closedTo(text).length) return [];
  for (const m of text.matchAll(IN_A_ROW)) {
    const ahead = text.slice(Math.max(0, m.index - 240), m.index).replace(/\bU\.\s?S\.(?:A\.)?/g, 'US');
    const line = /[^\n]*$/.exec(ahead)![0];
    // Under a heading, with nothing but a bullet before it on its own line.
    const heading = /\p{L}/u.test(line) ? null : (ahead.slice(0, ahead.length - line.length).trimEnd().split('\n').at(-1) ?? '');
    if (heading !== null && !/[:(–-]\s*$/.test(heading)) continue;
    // "Territory includes:" and "- United States: Montana, Wyoming…" under it; "The pay for this role is:" and "- Based in Colorado, Hawaii…".
    const above = WHO_MAY_SHORT.test(heading ?? line) ? (ahead.trimEnd().split('\n').filter((l) => l.trim() && l !== line.trimEnd() && l !== heading).at(-1) ?? '') : '';
    const said = /(?:[^.!?]|\.(?!\s))*$/.exec(heading ?? line)![0];
    if (!(WHO_MAY.test(said) || WHO_MAY_SHORT.test(said)) || OF_OTHER_THINGS.test(said) || /\$|\b(?:territor|pay|salar|ranges?\b|compensation|not\b)/i.test(above) || amongTowns(said.replace(ONE_STATE, '')) || wished(text, m.index)) continue;
    const here = new Set<string>();
    const rest = text.slice(m.index, m.index + 1500);
    let end = 0;
    for (const one of rest.matchAll(ONE_STATE)) {
      const between = rest.slice(end, one.index);
      if (between.length > 80 || !(between.includes('\n') ? NEXT_IN_LIST : SAME_LIST).test(between)) break;
      here.add(/^D|^Washington,? D/.test(one[0]) && one[0] !== 'DE' && one[0] !== 'Delaware' ? 'DC' : (CODES.get(one[0].toLowerCase()) ?? one[0]));
      end = one.index + one[0].length;
    }
    const after = rest.slice(end);
    // The list is cut short, goes on with places we can't read, or is one of two and the better one is a wish: naming only these would be wrong.
    if (/^[\s,;]*…/.test(after) || /^[^.\n]{0,40}\bpreference\b/i.test(after) || MORE_PLACES.test(after)) return [];
    if (here.size > 1 && !OF_OTHER_THINGS_AFTER.test(after) && !/^[^$]{0,160}:\s*\$/.test(after)) for (const s of here) states.add(s);
  }
  return [...states];
}

/** The states a remote job's posting says one has to live in, or null when it names none. */
export function mustLiveIn(text: string): LivesIn | null {
  const [states, towns] = [new Set<string>(), new Set<string>()];
  for (const re of [MUST, HIRES_IN]) {
    for (const m of text.matchAll(re)) {
      if (NOT_THIS.test(before(text, m.index)) || (re === HIRES_IN && NOT_THIS.test(m[0]))) continue;
      const found = placesAhead(text.slice(m.index + m[0].length, m.index + m[0].length + 900));
      for (const s of found?.states ?? []) states.add(s);
      for (const t of found?.towns ?? []) towns.add(t);
    }
  }
  for (const m of text.matchAll(OUTSIDE)) {
    const said = OUT_AFTER.exec(text.slice(m.index + m[0].length, m.index + m[0].length + 400))?.[1];
    // "outside the Washington, DC metropolitan area": its suburbs are in two more states.
    const found = said && !/\b(?:metro\w*|areas?|region|radius|miles)\b/i.test(said) ? placesAhead(said) : null;
    for (const s of found?.states ?? []) states.add(s);
    for (const t of found?.towns ?? []) towns.add(t);
  }
  if (!states.size) for (const s of inAList(text)) states.add(s);
  return states.size && states.size <= MOST_STATES ? { states: [...states].sort(), towns: [...towns] } : null;
}

/** "We are unable to hire in", "not accepting applications from", "excluding residents of", "is not eligible to be performed in". */
const HIRES_NOT = new RegExp(
  String.raw`\b(?:not|unable|cannot|can['’]?t|don['’]?t|won['’]?t|isn['’]?t|aren['’]?t|no longer)\b[^.\n]{0,60}?\b(?:hir(?:e|ed|ing)|employ(?:ing|ment)?|accept(?:ing)?|consider(?:ing|ed)?|recruit(?:ing)?|open|available|eligible|performed|accommodate|work with)(?!\w)` +
    // Not "candidates who don't live in Austin" or "not required to live in Georgia": nobody is kept out there.
    String.raw`|\b(?:may not|cannot|can['’]?t|must not|unable to|not able to)\b[^.\n]{0,40}?\b(?:reside|live|located|based|work(?:ing)?(?: remotely)?)(?= (?:in|from)\b)` +
    String.raw`|\b(?:following|these|certain) (?:[\w./]+ )?(?:states?\S*|locations|jurisdictions)[^.\n:]{0,40}\b(?:excluded|ineligible|not eligible)\b` +
    String.raw`|\b(?:remote|anywhere|united states|u\.s\.a?\.?|usa?|nationwide|all states|any state|states)(?!\w)[^.\n]{0,40}\b(?:exclud(?:ing|es?)|except(?:ing| for| in)?|with the exception of|other than)\b` +
    String.raw`|\b(?:excluded|ineligible|non-?hiring|restricted) (?:states|locations)\b`,
  'gi',
);
/** Said of licenses, sales areas, pay laws and travel rather than of who is hired. */
const OF_SOMETHING_ELSE = /\b(?:licen[sc]\w*|pay|salary|compensation|disclos\w*|customers?|clients?|patients|(?<!team )members|bonus\w*|travel\w*|territor\w*|stores?|sales?|products?|services?|arbitration|non-?compete|leave|PTO|vacation|marijuana|cannabis|criminal|convict\w*|arrest\w*|prefer\w*|ideal\w*|if|unless|visa|certif\w*)\b/i;
/** Between "not hiring" and the first state: no other rule, no other place, no end of a bracket. */
const TURNS = /[).!?]\s|\)|\b(?:outside|unless|if|until|but|because|licen[sc]\w*|insurance|office|relocation|pay|salary|sponsor\w*|visas?|customers?|clients?|patients)\b/i;
const FIRST_STATE = new RegExp(`(?:washington,? )?\\bd\\.\\s?c\\b|\\bdistrict of columbia\\b|\\b(?:${NAMES.map(([n]) => n).sort((a, b) => b.length - a.length).join('|')})\\b`, 'i');
const FIRST_CODE = new RegExp(`\\b(?:${Object.keys(STATE_NAMES).join('|')})\\b`);
/** "HI, or outside of the United States", "and other US territories": no state after it. */
const AND_MORE = /,?\s+(?:and\/or|and|or)\s+(?:outside|other|any|elsewhere|all)\b[\s\S]*$/i;
/** "Puerto Rico", "Austin Metro", "Washington, D.C. Metro Area" among the states: no state of their own, and the list goes on after them. */
const NO_STATE = /(?:,?\s*(?:\b(?:and\/or|and|or)\s+)?(?:\b[Tt]he )?(?:\b(?:Puerto Rico|PR|Guam|(?:U\.?S\.? )?Virgin Islands)\b|(?:\bWashington,? D\.?C\.?|\bNew York(?: City)?|\b(?!\p{Lu}{2}\b)\p{Lu}[\p{L}.]+(?: \p{Lu}[\p{L}.]+){0,2}) [Mm]etro\b(?:politan)?(?: [Aa]rea)?))+,?/gu;
/** "except in New York (in office 4 days a week)": hired there, only not from home. */
const IN_ITS_OFFICE = /^[^.,\n]{0,20}\(?(?:in[- ]office|hybrid|on-?site)\b/i;
/** "Candidates from CA, CO or WA will not be considered", "residents of New York are not eligible to apply": the states come first. */
const KEPT_OUT = /\b(?:candidates|applicants|applications|residents|individuals|people|those|anyone|persons)(?: (?:who|that))?(?: (?:are|live|is|lives|reside|resides))? (?:currently )?(?:(?:living|residing|located|based) )?(?:from|of|in) /gi;
const IS_OUT = /^(?:(?:will|can|are|is|may) ?not|cannot|can['’]t|won['’]t|aren['’]t|isn['’]t) (?:currently )?(?:be )?(?:considered|eligible|accepted|hired)\b(?! (?:for|to) (?!(?:this|the|apply|be|employment|hire|these|our)\b))/i;
function namedFirst(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(KEPT_OUT)) {
    if (OF_SOMETHING_ELSE.test(before(text, m.index))) continue;
    const ahead = /^[^.;:\n]*/.exec(text.slice(m.index + m[0].length, m.index + m[0].length + 400))![0];
    const at = ahead.search(/\b(?:(?:will|can|are|is|may) ?not|cannot|can['’]t|won['’]t|aren['’]t|isn['’]t)\b/i);
    if (at < 2 || !IS_OUT.test(ahead.slice(at)) || OF_SOMETHING_ELSE.test(ahead)) continue;
    const found = placesAhead(ahead.slice(0, at).replace(/^(?:the )?(?:following )?states? of /i, ''));
    if (found && !found.towns.length) out.push(...found.states);
  }
  return out;
}

/** The states a remote job's posting says it does not hire in. */
export function closedTo(text: string): string[] {
  const out = new Set<string>(namedFirst(text));
  for (const m of text.matchAll(HIRES_NOT)) {
    if (OF_SOMETHING_ELSE.test(before(text, m.index)) || OF_SOMETHING_ELSE.test(m[0])) continue;
    const rest = text.slice(m.index + m[0].length, m.index + m[0].length + 900).replace(NO_STATE, ',').replace(AND_MORE, '');
    const at = Math.min(...[FIRST_STATE, FIRST_CODE].map((re) => rest.search(re)).map((n) => (n < 0 ? 900 : n)));
    // "from any of the following locations: California": the list may start on the next line, after a colon.
    const gap = rest.slice(0, at).replace(/\bu\.s\.|\bbut not limited to\b/gi, ' ');
    // "in the Houston, TX area": a town.
    if (at > 160 || /\b(?:in|near|the) (?:\p{Lu}[\p{L}.]* ?)+,? ?$/u.test(gap) || TURNS.test(gap) || /[^:\s]\s*\n/.test(gap)) continue;
    const found = placesAhead(rest.slice(at));
    if (!found) continue;
    const of = new Set(found.towns.map((t) => t.slice(-2)));
    if (IN_ITS_OFFICE.test(rest.slice(at).replace(FIRST_STATE, ''))) continue;
    // "San Francisco, CA" is closed as a town, not the whole state.
    for (const s of found.states) if (!of.has(s)) out.add(s);
  }
  return [...out].sort();
}
/** Everyone but the people of those states. */
export function openElsewhere(text: string): LivesIn | null {
  const closed = closedTo(text);
  return closed.length && closed.length <= MOST_STATES ? { states: Object.keys(STATE_NAMES).filter((s) => !closed.includes(s)).sort(), towns: [], byName: closed } : null;
}

const PART_OF_WORLD = /^(?:(?:(?:south|north|east|west)(?:ern|-?eastern|-?western)?|central) )?(?:latin america|latam|south america|europe|the eu|eu|emea|apac|asia|africa)\b/i;
/** "Candidates must reside in the Philippines", on a job listed as remote in the United States. */
export function mustLiveAbroad(text: string): boolean {
  for (const m of text.matchAll(MUST)) {
    if (NOT_THIS.test(before(text, m.index))) continue;
    const where = /^[^.;\n•]*/.exec(text.slice(m.index + m[0].length, m.index + m[0].length + 90))![0].trim().replace(/^(?:the|either|one of)\s+/i, '');
    if (!where || namesUs(where) || placesAhead(where)) continue;
    if (PART_OF_WORLD.test(where) || countryOf([where]) === 'intl') return true;
  }
  return false;
}

/** People of a posting: "candidates currently based in", "applicants who are located in". */
const PEOPLE = String.raw`\b(?:candidates?|applicants?|people|talent|individuals|residents|professionals|contractors|those) (?:who are |that are )?(?:currently |physically )?(?:based|located|living|residing|from)\b(?: in)?`;
/** "This position is only available for candidates based in", "100% remote and open to candidates based in", "exclusively for". */
const ONLY_FROM = new RegExp(String.raw`\b(?:only|exclusively|solely)\b[^.\n]{0,60}${PEOPLE} |\b(?:open|seeking|looking for|hiring) (?:(?:only|exclusively) )?(?:to |for )?${PEOPLE} |\bexclusively for (?=[^.\n]{2,30} (?:candidates|applicants|residents)\b)`, 'gi');
/** "We are looking for an account manager based in South Africa to own …": of the person, not of the clients or the team. */
const ONE_FROM = /\b(?:looking for|seeking|hiring|recruiting) (?:an? |our (?:next|first) )(?:(?!\b(?:clients?|customers?|compan(?:y|ies)|teams?|partners?|offices?|accounts|brands?|organi[sz]ations?|firms?|who|that|to|if|or)\b)[^.\n;:]){3,90}?,? (?:based|located) (?:in|within|out of) /gi;
/** "Location: 100% Remote, South Africa", "Work Setup: Remote – Philippines", as a line of its own. */
const PLACE_LINE = /^[^\p{L}\n]*(?:job |work )?(?:location|set-?up|arrangement)\s*:\s*([^\n]{4,120})$/gimu;
const REMOTE_FIRST = /^(?:(?:100 ?%|fully)\s*)?(?:remote)?[\s,:|(–—-]*/i;
/** "seeking offshore independent contractors" */
const OFFSHORE = /\b(?:seeking|hiring|recruiting) (?:\w+ )?offshore (?:\w+ )?(?:contractors?|talent|candidates|professionals|assistants|staff)\b/i;
/** "Location: Open to freelancers based outside the U.S."; not "In our office, or remote: open to people based outside the US". */
const OUTSIDE_US = /\b(?:only|exclusively|solely|location: open to|seeking|looking for|hiring|must be|are|is)\b[^.;\n]{0,60}\b(?:based|located|living|residing|reside|live) (?:permanently )?outside (?:of )?(?:the )?(?:U\.?S\.?A?|United States)\b/gi;
/** "We cannot hire people based outside the U.S.", "if you are located outside the US", "also open to …": no such thing. */
const NOT_OUTSIDE = /\b(?:not|cannot|can['’]t|unable|won['’]t|never|no|if|unless|whether|when|for (?:applicants|candidates|those)|also|and|or|even|including|both|clients?|customers?|sponsor\w*|visa|please|privacy|recruit\w* agenc\w+)\b/i;
/** "Europe or the Eastern time zone" takes in part of the US. */
const HERE_TOO = /\b(?:eastern|pacific|mountain) (?:time|standard)|\bnorth america\b|\bthe americas\b|\bworldwide\b|\banywhere (?:in the world|else)\b/i;
/** The country, not the state. */
const GEORGIA_ABROAD = /^Georgia\b[ ,(]*(?:Tbilisi|Batumi)\b|^(?:Tbilisi|Batumi)\b/i;
const abroadOnly = (where: string): boolean => GEORGIA_ABROAD.test(where) || (!namesUs(where) && !HERE_TOO.test(where) && !placesAhead(where) && !statesIn(where).length && (PART_OF_WORLD.test(where) || countryOf([where.split(/[,/&|()]|\bor\b|\band\b/)[0]!.replace(/\b(?:candidates?|applicants?|residents?|only)\b.*$/i, '').trim()]) === 'intl'));
/**
 * "This position is only available for candidates based in LATAM", on a board that says just "Remote". Staffing firms that
 * hire abroad for American clients speak of the US all through the posting, so only such a line gives them away.
 */
export function hiresOnlyAbroad(text: string): boolean {
  if (OFFSHORE.test(text)) return true;
  if (/\boutside (?:of )?(?:the )?U/i.test(text)) for (const m of text.matchAll(OUTSIDE_US)) if (!NOT_OUTSIDE.test(before(text, m.index) + m[0])) return true;
  for (const re of [ONLY_FROM, ONE_FROM]) for (const m of text.matchAll(re)) {
    if (NOT_THIS.test(before(text, m.index))) continue;
    const where = /^[^.;\n•]*/.exec(text.slice(m.index + m[0].length, m.index + m[0].length + 90))![0].trim().replace(/^(?:the|either|one of)\s+/i, '');
    // "based in Montreal, Toronto, Denver or Miami" takes people here too.
    if (abroadOnly(where) && !where.split(/,|\/|\bor\b|\band\b/).some((part) => !GEORGIA_ABROAD.test(where) && statesIn(part.trim()).length > 0)) return true;
  }
  const lines = [...text.matchAll(PLACE_LINE)].map((m) => m[1]!.replace(REMOTE_FIRST, '').trim()).filter(Boolean);
  return lines.length > 0 && lines.every(abroadOnly);
}

const FEW = 3;
/** The place such a job shows: "Remote in Ohio or Michigan only", "Remote in 18 states only", or its towns. */
export function placesToLive({ states, towns }: LivesIn): string[] {
  if (closedStates(states).length) return [`Remote, not in ${inWords(closedStates(states))}`];
  if (states.every((s) => towns.some((t) => t.endsWith(`, ${s}`)))) return towns;
  return [`Remote in ${states.length > FEW ? `${states.length} states` : inWords(states)} only`];
}
