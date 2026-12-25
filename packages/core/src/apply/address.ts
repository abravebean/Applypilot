import { STATE_NAMES } from '../config/states.ts';
import type { Answer, FormField } from './questions.ts';

/**
 * The person's own address in the wordings the ordered rules in questions.ts pass over: "What is your full mailing
 * address?" in one box, "Please provide your City", "Which state do you permanently reside in?" with the state
 * written as "TX - Texas" or "US-TX", "I currently reside in the United States". Only what the profile says.
 */
export interface Address {
  street?: string | undefined;
  city: string;
  state: string;
  postal_code?: string | undefined;
  country: string;
}

const US = /^(?:the )?(?:u\.?s\.?(?:a\.?)?|united states(?: of america)?)$/i;
const START = "^(?:(?:please )?(?:provide|enter|list|select|choose|confirm|share|state) |what (?:is|'s) |what’s )?(?:your |the )?";
/** A whole address in one box. An e-mail, a web or an old address is something else. */
const WHOLE = new RegExp(
  `${START}(?:(?:full|complete|current|legal|permanent|physical|residential|mailing|home|primary) )*(?:mailing |home |residential )?address(?: \\((?:street,? )?city,? (?:and )?state,?(?: and| &)? zip(?: code)?\\))?$`,
  'i',
);
const JUST_CITY = new RegExp(`${START}(?:current )?(?:city(?: ?\\/ ?town)?(?: of residence)?|address \\(city\\))$`, 'i');
const JUST_STATE = new RegExp(
  `${START}(?:current )?(?:state|state ?\\/ ?province(?: ?\\/ ?(?:region|district|territory))?|address \\(state\\))(?: of residence)?$`,
  'i',
);
const ASKS_STATE =
  /^(?:if you (?:reside|live) in the us,? )?(?:what|which)(?: is your)? (?:current )?(?:legal )?(?:u\.?s\.? )?state (?:of residenc[ey]|(?:do|are) you (?:(?:currently|permanently|presently) )?(?:live|reside|residing|living|located|based)(?: in)?|is your (?:permanent |current )?residence in)(?: \([^)]*\)| usa)?$/i;
const CITY_AND_STATE =
  /^what is your current location,? city and state$|^(?:what|which) city(?: and |, ?|\/)state(?: \([^)]*\))? (?:do you (?:currently )?(?:live|reside)|are you (?:currently )?(?:located|based|living))(?: in)?$/i;
const IN_THE_US =
  /^(?:(?:this [^.?!]*\b(?:limited|open)\b[^.?!]*\bunited states\. )?(?:are|do) you (?:currently |presently )?(?:located|living|live|based|reside|residing) in|i (?:currently )?(?:reside|live) in) (?:the )?(?:u\.?s\.?(?:a\.?)?|united states(?: of america)?)$/i;

/** The list's choice for their state: "TX", "Texas", "TX - Texas", "US-TX", "Texas (TX)". */
function stateChoice(options: readonly string[], abbr: string): string | null {
  const name = STATE_NAMES[abbr];
  if (!name) return null;
  const re = new RegExp(`^(?:USA?\\s*[-–]\\s*)?(?:${abbr}|(?:${abbr}\\s*[-–:]\\s*)?${name}(?:\\s*[-–]\\s*${abbr}|\\s*\\(${abbr}\\))?)$`, 'i');
  const fits = options.filter((o) => re.test(o.trim()));
  return fits.length === 1 ? fits[0]! : null;
}

export function addressAnswer(f: FormField, at: Address): Answer | null {
  const label = f.label
    .replace(/\s+/g, ' ')
    .replace(/[\s*?:.]+$/, '')
    .trim();
  const abbr = at.state.toUpperCase();
  const text = (value: string, key: string): Answer => ({ kind: 'text', value, key });
  if (f.type === 'text' || f.type === 'textarea') {
    if (f.combobox) return null; // picks from its own list, which a whole address may not be on
    if (WHOLE.test(label)) return at.street && at.postal_code ? text(`${at.street}, ${at.city}, ${at.state} ${at.postal_code}`, 'full_address') : null;
    if (CITY_AND_STATE.test(label)) return text(`${at.city}, ${at.state}`, 'location');
    if (JUST_CITY.test(label)) return text(at.city, 'location');
    if (JUST_STATE.test(label) || ASKS_STATE.test(label)) return text(STATE_NAMES[abbr] ?? at.state, 'state');
    return null;
  }
  const options = f.options ?? [];
  if ((f.type !== 'select' && f.type !== 'radio') || !US.test(at.country.trim())) return null;
  if (JUST_STATE.test(label) || ASKS_STATE.test(label)) {
    const value = stateChoice(options, abbr);
    return value ? { kind: 'option', value, key: 'state' } : null;
  }
  if (IN_THE_US.test(label)) {
    const yes = options.filter((o) => /^\s*yes\W*$/i.test(o));
    return yes.length === 1 && options.length === 2 ? { kind: 'option', value: yes[0]!, key: 'in_country' } : null;
  }
  return null;
}

/** The only words a label may be made of for `namedParts`: anything else ("previous", "move to", "your school") is not this. */
const ADDRESS_WORDS =
  /^(?:please|provide|enter|list|share|state|what|is|are|where|which|your|you|the|a|an|do|in|of|and|or|including|with|full|complete|current|currently|present|legal|permanent|physical|residential|mailing|home|primary|live|reside|based|located|residence|location|place|address|street|city|town|zip|zipcode|postal|post|code|out)$/i;

/**
 * A box that names two or more parts of an address, or only the ZIP: "Mailing Address (Street Address, City, State, Zip
 * Code)", "What is your City, State and Zip Code?", "What city/state do you currently reside in?". Asked before the
 * ordered rules, which match on one of the words and would write that part alone.
 */
export function namedParts(f: FormField, at: Address): Answer | null {
  if ((f.type !== 'text' && f.type !== 'textarea') || f.combobox) return null;
  const words = f.label.match(/[\p{L}\p{N}'’]+/gu) ?? [];
  if (!words.length || !words.every((w) => ADDRESS_WORDS.test(w))) return null;
  const has = (re: RegExp) => re.test(f.label);
  const zip = has(/\b(?:zip|zipcode|postal|post code)\b/i);
  const city = has(/\bcity\b/i);
  // "Please state your city" asks for no state.
  const state = has(/\bstate\b/i) && !has(/\bstate your\b/i);
  const key = zip ? 'zip' : 'location';
  if (!city && !state) {
    if (!zip || has(/\b(?:address|street|location)\b/i)) return null;
    return at.postal_code ? { kind: 'text', value: at.postal_code, key } : null;
  }
  if (!city || !state) return null;
  const whole = has(/\bstreet\b/i) || has(/\b(?:full|complete|mailing|home|legal|permanent|physical|residential) address\b/i);
  if ((zip && !at.postal_code) || (whole && !at.street)) return { kind: 'unknown', reason: 'asks for more of your address than your profile has', key };
  const town = `${at.city}, ${at.state}${zip || whole ? ` ${at.postal_code ?? ''}`.trimEnd() : ''}`;
  return { kind: 'text', value: whole ? `${at.street}, ${town}` : town, key: whole ? 'full_address' : key };
}
