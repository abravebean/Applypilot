import { statesIn } from '../config/places.ts';
import { STATE_NAMES } from '../config/states.ts';

/**
 * "Do you live in the Dallas area?", "Are you in commuting distance of Plano, TX?", "Are you able to commute to our
 * Irving office?": asked on most forms for a local job. Setup holds the answer: their own city, and the other cities
 * they said they could commute to. Nothing here ever says No: a far place stays theirs to answer.
 */
export interface Home {
  city: string;
  state: string;
  /** Other cities they could commute to, "Hoboken, NJ" when in another state. */
  nearby: readonly string[];
}

const DISTANCE = String.raw`(?:with)?in (?:an? |the )?(?:(?:reasonable|daily|easy|local|commutable|commuting) )*(?:commut\w*|driving|distance|range|radius)(?: (?:distance|range|radius|area))?`;
const NEAR = String.raw`(?:in or near|in|near|within|around|close to)`;
/** Asks whether they live there now. */
const ASKS_HOME = new RegExp(String.raw`\b(?:are|do) you (?:(?:currently|presently|already|now|both) )*(?:(?:located|based|living|residing|live|reside) (?:${NEAR}|${DISTANCE})|local\b|${DISTANCE})`, 'i');
/** Asks whether they can get there each day. */
const ASKS_COMMUTE = /\b(?:are|would|will|can|could) you (?:be )?(?:(?:able|willing|and|or|comfortable|reliably|to)[ /]+)*commut(?:e|ing) (?:in)?to\b/i;
/** The job's place, then a question about "this location". */
const ASKS_DAILY = /\b(?:would|is) (?:this|that)(?: location)? (?:be )?(?:an? )?(?:reasonable|manageable|doable) (?:daily )?commute for you\b/i;
/** "What city do you live in?" takes the place, not a Yes. */
const ASKS_WHERE = /\b(?:what|which|where)\b[^.?!]*\b(?:are|do) you\b/i;
/** Moving, or either of two things: the rules for relocating answer those. */
const OTHER_RULES = /\breloc|\bmov(?:e|ing) to\b|\bor (?:are |would |can )?(?:you )?(?:willing|able|open)\b/i;
/** Miles or minutes need a map, "near a train station" is no town, "not" turns it around, "and have a car" is a second question. */
const NOT_OURS = /\b\d+\W*(?:miles?|mi|min\w*|hours?)\b|\b(?:miles?|minutes?) (?:of|from)\b|\bnot (?:local|located|based|live|living|reside|within|able)\b|\bdon['’]t\b|\boutside\b|\b(?:near|around|close to) (?:an?|any|public)\b|\bhow (?:far|long)\b|\band (?:do |are )?(?:you )?(?:have|hold|own|possess|agree|authori[sz]ed|legally|an? )\b/i;
/** Comes to a workplace there as well: only for someone who takes on-site or hybrid work. */
export const COMES_IN = /\bcommut(?:e|ing) (?:in)?to\b|\b(?:come|work|be|report)\b.{0,20}\b(?:on-?site|in(?:to)?(?: the| our)? (?:\w+ )?(?:office|hq)|in-?office|hybrid)\b/i;
const AROUND = /\b(?:area|metro\w*|region|vicinity|near|around|close to|local|commut\w*)\b/i;
const LIVES_IN_STATE = new RegExp(String.raw`^(?:do you|are you) (?:currently |presently )?(?:live|living|reside|residing|located|based) in (?:the state of )?(${Object.values(STATE_NAMES).join('|')})\W*$`, 'i');

const plain = (s: string) => ` ${s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

/** 'yes': they live there. 'unsure': it asks whether they do, and setup can't say so. Null: another question. */
export function livesNear(label: string, home: Home, jobPlaces: readonly string[] = []): 'yes' | 'unsure' | null {
  const state = home.state.trim().toUpperCase();
  const asked = LIVES_IN_STATE.exec(label)?.[1];
  // "New York" and "Washington" are cities too.
  if (asked && !/^(new york|washington)$/i.test(asked)) return asked.toLowerCase() === (STATE_NAMES[state] ?? '').toLowerCase() ? 'yes' : 'unsure';
  const asksHome = ASKS_HOME.test(label);
  if (!asksHome && !ASKS_COMMUTE.test(label) && !ASKS_DAILY.test(label)) return null;
  if (ASKS_WHERE.test(label) || OTHER_RULES.test(label)) return null;
  const no = asksHome ? 'unsure' : null;
  if (NOT_OURS.test(label)) return no;
  const cities = [home.city, ...home.nearby]
    .map((c, i) => {
      const [, name, own] = /^(.*?)(?:,\s*([A-Za-z]{2}))?\s*$/.exec(c)!;
      return { name: plain(name!), state: (own ?? state).toUpperCase(), own: i === 0 };
    })
    .filter((c) => c.name.trim());
  // Which of their cities a text names. "Arlington" alone may be Virginia's, so another city needs its state, or the posting's word.
  const named = (text: string, bareIsFine: boolean): 'own' | 'nearby' | null => {
    const states = statesIn(text);
    const hits = cities.filter((c) => plain(text).includes(c.name) && (states.length ? states.includes(c.state) : c.own || bareIsFine));
    return hits.some((c) => c.own) ? 'own' : hits.length ? 'nearby' : null;
  };
  const jobIsNear = jobPlaces.some((p) => named(p, false));
  const place = named(label, jobIsNear);
  if (place === 'own' || (place === 'nearby' && AROUND.test(label))) return 'yes';
  // "Are you within commuting distance of this job?": the posting says where, when it names one place.
  const thisJob = /\b(?:this|the) (?:job|role|position|location|office|site)\b/i.test(label) && !/\b(?:in|to|at|near|of|from) (?!The\b|Our\b|This\b)[A-Z][a-z]/.test(label);
  return thisJob && AROUND.test(label) && jobPlaces.length === 1 && !/[;|\n]|\bor\b|\bmultiple\b/i.test(jobPlaces[0]!) && jobIsNear ? 'yes' : no;
}
