/**
 * "Remote", but only for people in some places. Boards list such a job as "Remote (United States)", and the posting says
 * "you must reside in Ohio, Indiana or Michigan" far down: someone elsewhere applies for nothing. One in a hundred
 * remote jobs says so, and a few take people only in another country.
 */
import { countryOf, namesUs, statesIn } from '@applypilot/core/config/places.ts';
import { STATE_NAMES } from '@applypilot/core/config/states.ts';
import { citiesIn, known } from './place.ts';
import { inWords } from './shared.ts';

/** "must currently reside in", "required to be based in", "candidates need to live within". */
const MUST =
  /\b(?:must|required to|needs? to|ha(?:s|ve) to|requires\s+you\s+to)\b(?:\s+(?:currently|physically|also|already|permanently|legally|be able to|be willing to))*\s+(?:live|reside|be\s+(?:(?:currently|physically|permanently|a|an|legal)\s+)*(?:based|located|living|residing|residents?))\s+(?:with)?(?:in|of)\b/gi;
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
const BETWEEN = /^(?:\s|[,;/|•·*&()\]–—-]|\b(?:and|or)\b)+/i;
const NAMES = Object.entries(STATE_NAMES).map(([code, name]) => [name.toLowerCase(), code] as const);
const CODES = new Map(NAMES);
const STATE = new RegExp(`^(${NAMES.map(([n]) => n).sort((a, b) => b.length - a.length).join('|')})\\b(?!\\s+(?:beach|valley|city|county|springs|falls)\\b)(?:\\s+state\\b)?`, 'i');
const DC = /^(?:washington,?\s*)?(?:d\.\s?c\.?|DC\b|district of columbia)/i;
const CODE = /^([A-Z]{2})\b(?!\.\w)/;
const TOWN = new RegExp(`^(\\p{Lu}[\\p{L}.'’-]*(?: \\p{Lu}[\\p{L}.'’-]*){0,2}),?\\s+(${Object.values(STATE_NAMES).join('|')}|[A-Z]{2})\\b(?:\\s+(?:metro(?:politan)?\\s+)?area)?`, 'u');
/** Two letters that are more often a word, or Los Angeles, when they stand alone. */
const ALSO_A_WORD = /^(?:IN|OR|ME|OK|HI|LA)$/;
/** After "Texas or": more of the same rule, not another place that is let in. */
const SAME_RULE = /^(?:be|willing|able|relocat\w*|surrounding|near\w*|within|adjacent|commut\w*|have|has|must)\b/i;

export interface LivesIn { states: string[]; towns: string[] }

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
      if (m[1]! in STATE_NAMES) bare = code = m[1]!;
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
  return states.size && states.size <= MOST_STATES ? { states: [...states].sort(), towns: [...towns] } : null;
}

const PART_OF_WORLD = /^(?:latin america|latam|south america|europe|the eu|eu|emea|apac|asia|africa)\b/i;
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
/** "Location: 100% Remote, South Africa", "Work Setup: Remote – Philippines", as a line of its own. */
const PLACE_LINE = /^[^\p{L}\n]*(?:job |work )?(?:location|set-?up|arrangement)\s*:\s*([^\n]{4,120})$/gimu;
const REMOTE_FIRST = /^(?:(?:100 ?%|fully)\s*)?(?:remote)?[\s,:|(–—-]*/i;
/** "seeking offshore independent contractors" */
const OFFSHORE = /\b(?:seeking|hiring|recruiting) (?:\w+ )?offshore (?:\w+ )?(?:contractors?|talent|candidates|professionals|assistants|staff)\b/i;
/** "Europe or the Eastern time zone" takes in part of the US. */
const HERE_TOO = /\b(?:eastern|pacific|mountain) (?:time|standard)|\bnorth america\b|\bthe americas\b|\bworldwide\b|\banywhere (?:in the world|else)\b/i;
const abroadOnly = (where: string): boolean => !namesUs(where) && !HERE_TOO.test(where) && !placesAhead(where) && !statesIn(where).length && (PART_OF_WORLD.test(where) || countryOf([where.split(/[,/&|()]|\bor\b|\band\b/)[0]!.replace(/\b(?:candidates?|applicants?|residents?|only)\b.*$/i, '').trim()]) === 'intl');
/**
 * "This position is only available for candidates based in LATAM", on a board that says just "Remote". Staffing firms that
 * hire abroad for American clients speak of the US all through the posting, so only such a line gives them away.
 */
export function hiresOnlyAbroad(text: string): boolean {
  if (OFFSHORE.test(text)) return true;
  for (const m of text.matchAll(ONLY_FROM)) {
    if (NOT_THIS.test(before(text, m.index))) continue;
    if (abroadOnly(/^[^.;\n•]*/.exec(text.slice(m.index + m[0].length, m.index + m[0].length + 90))![0].trim().replace(/^(?:the|either|one of)\s+/i, ''))) return true;
  }
  const lines = [...text.matchAll(PLACE_LINE)].map((m) => m[1]!.replace(REMOTE_FIRST, '').trim()).filter(Boolean);
  return lines.length > 0 && lines.every(abroadOnly);
}

const FEW = 3;
/** The place such a job shows: "Remote in Ohio or Michigan only", "Remote in 18 states only", or its towns. */
export function placesToLive({ states, towns }: LivesIn): string[] {
  if (states.every((s) => towns.some((t) => t.endsWith(`, ${s}`)))) return towns;
  return [`Remote in ${states.length > FEW ? `${states.length} states` : inWords(states)} only`];
}
