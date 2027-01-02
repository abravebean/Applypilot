import { collegeOption, diplomaOption } from '../onboard/education.ts';
import { addressAnswer as addressInOtherWords, namedParts } from './address.ts';
import { noClearanceAnswer } from './clearance.ts';
import { COMES_IN, livesNear } from './lives-near.ts';
import { partAnswer, type SplitPart } from './split-boxes.ts';
import { usStatusAnswer, type UsStatus } from './us-status.ts';
import type { BotConfig } from '../config/types.ts';
import type { SourceName } from '../discovery/types.ts';
import { countryOf, namesUs, statesIn } from '../config/places.ts';
import { STATE_NAMES } from '../config/states.ts';

/**
 * Maps one application-form field to an answer from the user's own config.
 * It never invents free text and never guesses. The one piece of prose it fills is a required cover letter
 * or "why are you interested" box, from a letter built only of resume lines (tailoring/cover-letter.ts).
 * A required field it cannot
 * answer from profile.yaml / answers.yaml / the master resume comes back as
 * `unknown`, which sends the job to the review queue.
 */
export interface FormField {
  label: string;
  type: 'text' | 'email' | 'tel' | 'url' | 'number' | 'date' | 'textarea' | 'select' | 'radio' | 'checkbox' | 'file';
  required: boolean;
  options?: string[];
  /** A type-to-search drop-down: its options list may be partial until you type. */
  combobox?: boolean;
  /** Several checkboxes answering one question ("select all that apply"): answered with one of `options`. */
  group?: boolean;
  /** The heading of the few boxes this one belongs with, and how much fits in it: only for a small box (form-scan.ts). */
  section?: string;
  maxLength?: number;
  /** One of three boxes for one start date or phone number (split-boxes.ts). */
  splitPart?: SplitPart;
}

/** Fields answered by picking one of their options: selects, radios, and checkbox groups. */
const pickable = (f: FormField) => f.type === 'select' || f.type === 'radio' || (f.type === 'checkbox' && f.group === true);

export type Answer =
  | { kind: 'text'; value: string; key: string }
  | { kind: 'option'; value: string; key: string }
  | { kind: 'check'; value: boolean; key: string }
  | { kind: 'file'; path: string; key: string }
  | { kind: 'skip'; reason: string; key?: string }
  | { kind: 'unknown'; reason: string; key?: string };

export interface AnswerContext {
  config: BotConfig;
  resumePath: string;
  source: SourceName;
  /** The posting's title, for "which position are you applying for?". */
  jobTitle?: string;
  /** Where the posting says the job is, one entry per place. Setup's answers are about the US (`US_ONLY_RULES`). */
  places?: string[];
  /** The page's title and address, to tell whether the employer is one from their resume. */
  page?: string;
  /** The form asks for the city in a box of its own, so "Address" is the street alone. */
  cityBox?: boolean;
  /** Today, for "date available". Tests set it. */
  now?: Date;
  /**
   * A cover letter built from the person's own tailored resume (tailoring/cover-letter.ts). Used only where a
   * form requires one: a cover-letter upload or box, or a required "why are you interested" question.
   */
  coverLetter?: { text: string; body: string; path: string | null; /** Written for the "why" question itself (tailoring/why-here.ts). */ why?: string };
}

// ---------------------------------------------------------------- answers.yaml access
interface AnswersShape {
  work_authorization: { authorized_to_work_in_us: boolean; requires_sponsorship_now_or_future: boolean; us_status?: UsStatus };
  compensation?: { expected_annual_salary_usd?: number; expected_hourly_usd?: number; answer_only_if_required?: boolean };
  availability?: { start_date_answer?: string; notice_period_weeks?: number };
  relocation?: { willing_to_relocate?: boolean };
  travel?: { willing?: boolean };
  work_arrangement?: { preferred?: string; accepts?: string[] };
  legal?: Partial<Record<
    'over_18' | 'background_check_ok' | 'drug_screen_ok' | 'bound_by_non_compete_or_non_solicit' | 'previously_employed_by_company' | 'previously_applied_to_company' | 'relative_employed_by_company' | 'drivers_license' | 'active_security_clearance',
    boolean
  >>;
  how_did_you_hear?: { by_source?: Record<string, string>; default?: string };
  experience?: { years_qa_text?: string; years_qa_for_ranges?: number };
  consent?: { data_processing?: boolean; text_messages?: boolean };
  /** Their standing answers to questions most forms ask. Unset: left for the person. */
  standing?: { worked_for_employers_before?: boolean; essential_duties_ok?: boolean; reliable_transportation?: boolean };
  /** Languages the person said they know, and how well. */
  languages?: Array<{ language: string; level?: string }>;
  /** Exactly as the resume states it; unset means education questions go to the person. */
  education?: { school?: string; degree?: string; discipline?: string };
}
const CERTIFICATIONS_ASKED = /^((please )?list )?((any|all|your|relevant|professional|current) )*(licen[sc]es?\W+(and |or )?)?certificat(ion|e)s?(\W+(and |or )?(licen[sc]es?|awards?|honors?|trainings?))*( (earned|held))?(\W+optional)?\W*$/i;
export const CERT_GROUP = /^(licen[sc]es?|certifications?)( (and|&) (licen[sc]es?|certifications?))?$/i;
/** Every certification the resume names, under its own heading or as a line of the skills, once each. */
export function certificationsOf(master: BotConfig['master']): string[] {
  const names = [...master.certifications, ...master.skills.filter((c) => CERT_GROUP.test(c.category.trim())).flatMap((c) => c.items)];
  return [...new Map(names.map((n) => [n.toLowerCase().replace(/\W/g, ''), n.trim()])).values()];
}
const answersOf = (c: BotConfig) => c.answers as unknown as AnswersShape;

/**
 * A box for the phone number itself. "Phone", "mobile" and "cell" are also in "excellent", "Phone interview availability" and
 * "Which mobile platforms…": the label must be only the phone's name, or say number, or ask how to reach them.
 */
const PHONE_WORD = String.raw`(?:(?:tele|cell|mobile )?-?phone|cell(?:ular)?(?: phone)?|mobile(?: phone)?)`;
const PHONE_ASKED = new RegExp(
  [
    String.raw`^\W*(?:(?:what is|what's|please|enter|provide|list|add|your|the|best|primary|preferred|main|personal|home|work|day(?:time)?|evening|alternate|secondary|other|contact|current|applicant|candidate|us|number|or|and|a|valid)\W+)*${PHONE_WORD}(?:\W+(?:or |and )?${PHONE_WORD})*(?:\W+contact)?\s*(?:$|[*:()?,/|]|-\s)`,
    String.raw`\b${PHONE_WORD}(?:\W+(?:or |and )?${PHONE_WORD})*[\s_-]*(?:numbers?\b|no\b|num\b|#)`,
    String.raw`^\W*(?:(?:your|the|best|primary|preferred|main|personal)\W+)*contact (?:number|no\.?|#)\s*(?:$|[*:(])|^\W*(?:what is |what's )?(?:the |your )?best number to (?:reach|call|contact) you(?: at| on)?\W*$`,
    String.raw`\breach you\b.*\b${PHONE_WORD}\b|\b${PHONE_WORD}\b.*\breach you\b`,
  ].join('|'),
  'i',
);

// ---------------------------------------------------------------- option helpers
const YES = /^\s*yes\b/i;
const NO = /^\s*no\b(?! (answer|response|preference)\b)/i;
const DECLINE = /decline|prefer not|don['’]?t wish|(do not|don['’]?t) want to (answer|disclose|say|share|self)|do not wish|not wish to|not to (answer|disclose|self)|choose not|rather not/i;

const PHONE_AND_EMAIL = new RegExp(
  String.raw`\b${PHONE_WORD}(?: numbers?)?(?: ?[&/,+] ?|,? and )(?:your )?e-?mail\b|\be-?mail(?: address)?(?: ?[&/,+] ?|,? and )(?:your )?${PHONE_WORD}\b`,
  'i',
);
/** Of "Yes", "Yes, with sponsorship" and "No", the plain one is right for someone who needs no sponsorship. */
const PLAIN_IS_ENOUGH = new Set(['work_without_sponsorship']);

function yesNo(field: FormField, yes: boolean | undefined, key: string): Answer {
  if (yes === undefined) return { kind: 'unknown', reason: `no "${key}" in answers.yaml`, key };
  if (field.type === 'checkbox' && !field.group) return { kind: 'check', value: yes, key };
  if (pickable(field)) {
    // "Yes, I'm a citizen" and "Yes, on a visa" are different answers: which one is the person's to say.
    const all = (field.options ?? []).filter((o) => (yes ? YES : NO).test(o));
    const plain = all.filter((o) => /^\s*(yes|no)\W*$/i.test(o));
    const fits = all.length > 1 && plain.length === 1 && PLAIN_IS_ENOUGH.has(key) ? plain : all;
    if (fits.length > 1) return { kind: 'unknown', reason: `more than one ${yes ? 'Yes' : 'No'} option`, key };
    const option = fits[0];
    return option ? { kind: 'option', value: option, key } : { kind: 'unknown', reason: `no ${yes ? 'Yes' : 'No'} option`, key };
  }
  return { kind: 'text', value: yes ? 'Yes' : 'No', key };
}

/** "2-3", "2 - 3 years", "6+", "Less than 1", "1 to 3", "$80,000 - $100,000", "80k-100k", "$80-100K" → [lo, hi]. */
export function parseRange(option: string): [number, number] | null {
  const found = [...option.replace(/,/g, '').matchAll(/(\d+(?:\.\d+)?)\s*(k)?/gi)];
  // In "$80-100K" the K is both numbers'.
  const shared = found.length === 2 && !found[0]![2] && !!found[1]![2] && Number(found[0]![1]) < 1000;
  const nums = found.map((m) => Number(m[1]) * (m[2] || shared ? 1000 : 1));
  if (nums.length === 0) return null;
  if (/less than|under|<|fewer than/i.test(option)) return [0, nums[0]!];
  if (/\+|or more|and above|over|more than/i.test(option) && nums.length === 1) return [nums[0]!, Infinity];
  if (nums.length >= 2) return [nums[0]!, nums[1]!];
  return [nums[0]!, nums[0]!];
}

/** Hourly/monthly pay, or what they earn or earned: not their yearly expected salary. */
const SALARY_OTHER_PERIOD_OR_PAST = /hour|monthly|per month|weekly|daily|current(?! (?:salary|compensation|pay) (?:requirements?|expectations?)\b)|present|previous|last (salary|job|position)|\bprior\b|\bvariable (pay|comp)|\b(?:salary|pay|compensation|wage) history\b|\b(?:ending|final)\b|^\W*(?:beginning|starting) (?:salary|pay|compensation)\W*$/i;
/** What they earn or earned. */
const PAST_PAY = /current|present|previous|last (salary|job|position)|\bprior\b|\b(starting|ending)\b/i;
/** A text box asking for a range or a minimum/maximum: one number would not answer it. */
const SALARY_RANGE_TO_ENTER = /\brange\b|minimum|maximum|\bmin\b|\bmax\b|\bfrom\b.*\bto\b/i;

function pickRange(field: FormField, value: number, key: string): Answer {
  const ranges = (field.options ?? []).map((o) => [o, parseRange(o)] as const);
  // A range that holds the value, else one whose whole-number top covers it ("1-3" for 3.5 when the next is "4-6").
  const option =
    ranges.find(([, r]) => r !== null && value >= r[0] && value <= r[1])?.[0] ??
    ranges.find(([, r]) => r !== null && r[1] !== r[0] && value >= r[0] && value < r[1] + 1)?.[0] ??
    // "0, 1, 2, 3, 4, 5+" for 3.5: the three full years they have.
    (ranges.some(([, r]) => r !== null && r[0] === Math.floor(value) + 1) ? ranges.find(([, r]) => r !== null && r[0] === Math.floor(value) && r[1] === r[0])?.[0] : undefined);
  return option ? { kind: 'option', value: option, key } : { kind: 'unknown', reason: `no option contains ${value}`, key };
}

/** What kind of place someone heard of a job, so "Job board" finds "Online job board" and "Company website" finds "Careers page". */
const HEAR_KINDS: Array<[string, RegExp]> = [
  ['company', /company'?s? (web)?site|careers? (page|site|website)|company careers|corporate (web)?site|our (web)?site|\bwebsite\b/i],
  ['google', /google|search engine|web search|internet search/i],
  ['linkedin', /linkedin/i],
  ['referral', /referr?al|employee|friend|colleague|word of mouth/i],
  ['social', /social|facebook|twitter|\bx\b|instagram|reddit|tiktok/i],
  // A named site ("Indeed") is never picked for "Job board": which site it was is the person's to say.
  ['board', /job ?(board|site|posting|listing|search)|online (job|posting|listing|ad)/i],
];
const hearKind = (s: string) => HEAR_KINDS.find(([, re]) => re.test(s))?.[0];

/** The option matching the person's chosen answer: same words, else the same kind of place. None fits: undefined, never "Other". */
function hearOption(wanted: string, options: string[]): string | undefined {
  const w = wanted.trim().toLowerCase();
  const kind = hearKind(wanted);
  return (
    options.find((o) => o.trim().toLowerCase() === w) ??
    options.find((o) => /^other\b/i.test(wanted) && /^other\b/i.test(o)) ??
    // "Ad on website" and "Shopping our website" are not how they found the job.
    (kind ? options.find((o) => hearKind(o) === kind && !/\b(ads?|advert\w*|shopping)\b/i.test(o)) : undefined)
  );
}

function decline(field: FormField, key: string): Answer {
  if (pickable(field)) {
    const option = field.options?.find((o) => DECLINE.test(o));
    if (option) return { kind: 'option', value: option, key };
    return field.required ? { kind: 'unknown', reason: 'no "decline to answer" option', key } : { kind: 'skip', reason: 'EEO: optional, left blank', key };
  }
  return field.required ? { kind: 'unknown', reason: 'EEO free-text field', key } : { kind: 'skip', reason: 'EEO: optional, left blank', key };
}

const text = (value: string | undefined, key: string, field: FormField): Answer =>
  value ? { kind: 'text', value, key } : field.required ? { kind: 'unknown', reason: `no ${key} on file`, key } : { kind: 'skip', reason: `no ${key} on file`, key };

/**
 * The role a "current employer" question means: the one marked present. "Current or previous" / "most recent"
 * also accepts the latest past role, since that is what such a question asks for.
 */
function latestRole(c: AnswerContext, label: string): { company: string; title: string } | undefined {
  const roles = c.config.master.experience;
  const present = roles.find((e) => e.end === 'present');
  if (present || !/previous|most recent|last|former/i.test(label)) return present;
  return [...roles].sort((a, b) => (b.end || '').localeCompare(a.end || ''))[0];
}

/** "US", "USA", "United States" (and Greenhouse's "United States +1"), not "United States Minor Outlying Islands". */
function countryOption(field: FormField, country: string): Answer {
  const us = /^(us|usa|u\.s\.a?\.?|united states( of america)?)$/i;
  const wanted = (o: string) => {
    const name = o.replace(/\s*\+\d+$/, '').trim();
    return us.test(country) ? us.test(name) : name.toLowerCase() === country.toLowerCase();
  };
  if (!field.options?.length) return { kind: 'text', value: country, key: 'country' };
  const option = field.options?.find(wanted);
  return option ? { kind: 'option', value: option, key: 'country' } : { kind: 'unknown', reason: `no option for ${country}`, key: 'country' };
}

/** A form's own box for the city. */
export const CITY_BOX = /^\W*((current|home) )?(city|town)\b.{0,14}$/i;

/** Everything a street-address box can ask for: the street alone, or the whole address in one box. */
function addressAnswer(f: FormField, c: AnswerContext): Answer {
  const { street, city, state, postal_code: zip } = c.config.profile.current_location;
  if (!street) return text(undefined, 'address', f);
  const whole = c.cityBox === false || /\bcity\b|\bzip\b|\bfull\b|\bcomplete\b/i.test(f.label);
  return text(whole ? `${street}, ${city}, ${state}${zip ? ` ${zip}` : ''}` : street, 'address', f);
}

/** The first day they could start if hired today: their notice from now, never a weekend. */
function firstDay(weeks: number, now: Date): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + weeks * 7);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return d;
}

/** "Immediately", "Two weeks", "3-4 weeks notice", "More than 4 weeks", "1 month" → weeks. */
function weeksOf(option: string): [number, number] | null {
  const words: Record<string, string> = { one: '1', two: '2', three: '3', four: '4', six: '6' };
  const o = option.toLowerCase().replace(/\b(one|two|three|four|six)\b/g, (w) => words[w]!);
  if (/^\W*(immediate(ly)?( available)?|now|right away|as soon as possible|asap)\W*$/.test(o)) return [0, 0];
  const unit = /month/.test(o) ? 4 : /week|wk/.test(o) ? 1 : 0;
  const range = unit ? parseRange(o) : null;
  if (!range || /day/.test(o)) return null;
  return [range[0] * unit + (/more than|over/.test(o) ? 0.1 : 0), range[1] * unit];
}

export const isUs = (country: string) => /^(us|usa|u\.s\.a?\.?|united states( of america)?)$/i.test(country.trim());

/** Their home state: the option naming it ("Texas", "TX", "TX - Texas"), or its full name typed. US only. */
function stateAnswer(field: FormField, c: BotConfig): Answer {
  const { state, country } = c.profile.current_location;
  const code = state.trim().toUpperCase();
  const name = STATE_NAMES[code];
  if (!name || !isUs(country)) return { kind: 'unknown', reason: 'no US state on file', key: 'state' };
  const same = (o: string) => {
    const t = o.toLowerCase().replace(/[^a-z]+/g, ' ').trim();
    const [n, k] = [name.toLowerCase(), code.toLowerCase()];
    return t === n || t === k || t === `${k} ${n}` || t === `${n} ${k}` || t === `us ${k}`;
  };
  const option = field.options?.find(same);
  if (option) return { kind: 'option', value: option, key: 'state' };
  if (pickable(field) && !field.combobox) return { kind: 'unknown', reason: `no option for ${name}`, key: 'state' };
  return { kind: 'text', value: name, key: 'state' };
}

/**
 * "Where do you live?" over a list of states or countries: theirs, never a city. Two US states or more make it a list
 * of states; with fewer, "Georgia" is the country.
 */
function widerPlace(f: FormField, c: BotConfig): Answer | null {
  const states = f.options!.filter((o) => Object.values(STATE_NAMES).includes(o.trim()) || o.trim() in STATE_NAMES);
  const a = states.length > 1 ? stateAnswer(f, c) : countryOption(f, c.profile.current_location.country);
  return a.kind === 'option' ? a : null;
}

/** An education answer: the option that names it (e.g. "Bachelor's Degree" for "Bachelor's"), or the text. */
function educationAnswer(field: FormField, value: string | undefined, key: string): Answer {
  if (!value) return field.required ? { kind: 'unknown', reason: `no education.${key} in answers.yaml`, key } : { kind: 'skip', reason: `no education.${key}`, key };
  const diploma = key === 'degree' && /^(?:High School|GED)$/.test(value) && diplomaOption(field.options ?? [], value);
  if (diploma) return { kind: 'option', value: diploma, key };
  if (diploma === null && pickable(field) && !field.combobox) return field.required ? { kind: 'unknown', reason: `no option like "${value}"`, key } : { kind: 'skip', reason: `no option like "${value}"`, key };
  if (field.combobox) {
    // Type-to-search: the list shown may be only the first page, so a value not in it is searched for.
    const v = value.toLowerCase();
    const option = field.options?.find((o) => o.toLowerCase() === v);
    return option ? { kind: 'option', value: option, key } : { kind: 'text', value, key };
  }
  if (pickable(field)) {
    const v = value.toLowerCase();
    const starts = (field.options ?? []).filter((o) => o.toLowerCase().startsWith(v));
    const option = field.options?.find((o) => o.toLowerCase() === v) ?? (starts.length === 1 ? starts[0] : undefined) ?? (key === 'degree' ? collegeOption(field.options ?? [], value) : null);
    if (option) return { kind: 'option', value: option, key };
    return field.required ? { kind: 'unknown', reason: `no option like "${value}"`, key } : { kind: 'skip', reason: `no option like "${value}"`, key };
  }
  return { kind: 'text', value, key };
}

/** Words that leave a years question about total experience. */
const GENERIC_YEARS = new Set(['relevant', 'professional', 'work', 'working', 'total', 'overall', 'related', 'industry', 'paid', 'full-time', 'full', 'time', 'post-graduate', 'experience', 'of', 'do', 'you', 'have', 'in', 'this', 'the', 'role', 'field', 'position', 'similar', 'a', 'an', 'your']);
const QA_TOPIC = /^(qa|quality assurance|(software |manual |qa )?testing|software qa|test(ing)? automation)$/i;

/**
 * What a years question is about, beyond experience in general: "Python" in "years of experience with Python",
 * "QA" in "years of QA experience". Empty when it asks total experience.
 */
export function yearsTopic(label: string): string {
  const l = label.toLowerCase().replace(/[?*:.]/g, ' ').replace(/\s+/g, ' ').trim();
  // "How many years of Java do you have?", "How many years have you managed people?": not about experience in general.
  if (!/\bexperience\b/.test(l)) return l.replace(/^.*?\byears?\b\s*/, '') || 'something other than experience';
  // "…do you have practicing family law": any kind of work named by what is done counts too.
  const after = l.match(/experience (?:do you have |have you had |you have )?(?:with|in|using|doing|working (?:with|in|as|for|on)|as an?|(?=(?!working|including|during)[a-z]+ing )) ?(.+)$/)?.[1] ?? '';
  const before = l.match(/years of (.+?) experience/)?.[1] ?? '';
  const words = `${before} ${after}`.split(' ').filter((w) => w && !GENERIC_YEARS.has(w));
  return words.join(' ');
}

/** The ways forms ask whether someone works, or has worked, at this company. */
const WORKED_HERE = [
  /(previously|ever|formerly|now|currently|presently) (been,? |or previously |or formerly )?,? ?(employed (for|at|by|with)|worked (for|at|by|with us))\b/,
  /\bformer employee/,
  /\b(are|were) you (now |currently |presently )?(or (have|were) you (ever |previously )?(been )?)?(an? )?((current|former|previous|past|active|existing|prior|present)( or |\/| and\/or |, )?)+ ([\w&'’.,()[\]+-]+ ){0,8}?(employee|team ?(member|mate)|associate|staff member)\b/,
  /\bare you (currently|presently|now) (an? )?([\w&'’.()-]+ ){0,5}?employee\b/,
  /\bcurrently,? or have you (ever |previously )?(been )?(an? )?([\w&'’.,()-]+ ){0,6}?(employed|employee|worked)\b/,
  /\bhave you (ever |previously )?(worked|been employed) (for|at|by|with) (us|our|this|the) /,
  /^have you (ever |previously )?worked (here|(for|with|at) us)\b/,
  /\bdo you (currently|presently) work (for|at)\b/,
  /^have you (ever |previously )?(worked|been employed) (for|at|by|with) [^?]{2,80}? or (any of |one of )?(its|their|our) (current |former )?(affiliate|subsidiar|parent|related|sister)/,
];

/** An employer's name without "Inc." and the like, for finding it in a question. */
const bareName = (s: string) => ` ${s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\b(the|inc|incorporated|llc|ltd|corp|corporation|co|company|group|plc|lp|llp)\b/g, ' ').replace(/\s+/g, ' ').trim()} `;

/**
 * "Have you ever worked here?" is No for someone who said so in setup, unless a company on their resume is named in
 * the question or on the page: then it is theirs to answer.
 */
function workedHere(f: FormField, c: AnswerContext): Answer {
  const key = 'previously_employed';
  const known = answersOf(c.config).legal?.previously_employed_by_company;
  const before = known ?? (answersOf(c.config).standing?.worked_for_employers_before === false ? false : undefined);
  if (before === undefined) return yesNo(f, undefined, key);
  if (known === undefined) {
    if (c.page === undefined) return { kind: 'unknown', reason: 'the company is not known', key };
    const around = `${bareName(f.label)}${bareName(c.page)}`;
    const squeezed = around.replace(/ /g, '');
    const own = c.config.master.experience.map((e) => bareName(e.company)).filter((n) => n.trim());
    if (own.some((n) => around.includes(n) || (n.trim().length > 5 && squeezed.includes(n.replace(/ /g, ''))))) return { kind: 'unknown', reason: 'a company on your resume is named here', key };
  }
  const no = (o: string) => NO.test(o) || /^\W*(never\b|neither\b|none\b|not applicable|n\/a\b|new to\b|i (have|am|was|do) (never|not)\b)/i.test(o);
  if (!before && pickable(f)) {
    const fits = (f.options ?? []).filter(no);
    if (fits.length === 1) return { kind: 'option', value: fits[0]!, key };
  }
  return yesNo(f, before, key);
}

// ---------------------------------------------------------------- rules (order matters)
type Rule = { key: string; test: RegExp; answer: (f: FormField, ctx: AnswerContext) => Answer };

/** Signing away a right to sue, a promise of secrecy, or what an employer may do later: more than a privacy policy. */
const MORE_THAN_PRIVACY = /\barbitrat|\b(confidentiality|non-?disclosure) agreement|\bdismiss(al|ed)\b|\bterminat(ed|ion)\b|\bat[- ]will\b/i;

/** The degree the resume shows, as a step on this ladder; -1 when it shows none. */
const LEVELS_UP = ['ged', 'high school', 'associate', 'bachelor', 'master'];
const levelHeld = (c: AnswerContext) => LEVELS_UP.findIndex((level) => answersOf(c.config).education?.degree?.toLowerCase().startsWith(level));

const dependsOnAnother = (f: FormField): Answer => ({ kind: f.required ? 'unknown' : 'skip', reason: 'depends on the question before it', key: 'follow_up' });
/** "If no, please type N/A": what the form itself says to write when there is nothing to tell. */
const wordForNone = (label: string): string | null =>
  /\bif (?:no|not|none|not applicable)\b[^.?!]{0,30}?\b(?:type|enter|write|put|state|indicate|answer|respond|list)\b(?: in| with)? ["']?(n\/a|none|no|not applicable)\b/i.exec(label)?.[1] ?? null;

const RULES: Rule[] = [
  // "If yes, give their name": about an answer to another question, never about the person's own details
  {
    // "If your response above is "Yes", what type of sponsorship do you require? If no, type N/A.": the form says what to write.
    key: 'sponsorship_type',
    test: /^(?=.*\bsponsor)\W*if (?:your|the) (?:response|answer)\b.{0,40}?\byes\b.*\b(?:type|kind|form|explain|describe|details?)\b/i,
    answer: (f, c) => {
      const none = f.type === 'text' || f.type === 'textarea' ? wordForNone(f.label) : null;
      if (answersOf(c.config).work_authorization.requires_sponsorship_now_or_future === false && none) return { kind: 'text', value: none, key: 'sponsorship_type' };
      return dependsOnAnother(f);
    },
  },
  { key: 'follow_up', test: /^\W*(required )?if (you )?(answered |selected |chose )?['"]?(yes|no|so|not|other)\b|^\W*if (?:your|the) (?:response|answer)\b.{0,40}?\b(?:yes|no)\b/i, answer: dependsOnAnother },
  // documents first, so "cover letter" is never mistaken for anything else
  {
    key: 'cover_letter',
    test: /cover letter|letter of (interest|motivation)/i,
    answer: (f, ctx) => {
      if (!f.required) return { kind: 'skip', reason: 'optional cover letter', key: 'cover_letter' };
      const cl = ctx.coverLetter;
      if (f.type === 'file' && cl?.path) return { kind: 'file', path: cl.path, key: 'cover_letter' };
      if ((f.type === 'textarea' || f.type === 'text') && cl) return { kind: 'text', value: cl.text, key: 'cover_letter' };
      return { kind: 'unknown', reason: 'cover letter required, and none could be built from the resume', key: 'cover_letter' };
    },
  },
  {
    // "Why are you interested in working at X?": answered with the short answer written for it, or the
    // cover letter's body (posting and resume facts only),
    // and only when required. Not "why are you leaving", gaps, or anything else that asks for new facts.
    key: 'why_interested',
    test: /^(?!.*\b(leav|left|gap|terminat|fired)).*(why (are you|do you want|would you like|did you apply|do you wish)\b.{0,60}\b(interest|work|join|apply|role|position|company|team|us\b)|what (interests|excites|attracts|draws|motivates) you|why .{0,40}\b(this (role|position|job|opportunity)|our (company|team|firm)))/i,
    answer: (f, ctx) => {
      if (!f.required) return { kind: 'skip', reason: 'optional motivation question', key: 'why_interested' };
      if ((f.type === 'textarea' || f.type === 'text') && ctx.coverLetter) return { kind: 'text', value: ctx.coverLetter.why ?? ctx.coverLetter.body, key: 'why_interested' };
      return { kind: 'unknown', reason: 'motivation question (no cover letter to answer it from)', key: 'why_interested' };
    },
  },
  {
    key: 'resume',
    test: /resume|résumé|\bcv\b|curriculum vitae/i,
    answer: (f, ctx) =>
      f.type === 'file'
        ? { kind: 'file', path: ctx.resumePath, key: 'resume' }
        : f.required
          ? { kind: 'unknown', reason: 'resume as pasted text', key: 'resume' }
          : { kind: 'skip', reason: 'optional pasted resume', key: 'resume' },
  },
  {
    // Texts about this application: what they said in setup, and No until they say otherwise.
    key: 'text_messages',
    test: /^(?!.*\b(marketing|promotion\w*|newsletter|whatsapp)\b).*(\bsms\b|\b(text|mobile)( |-|\/|\(sms\) )*(messag\w*|updates?|communications?)|\btext you\b|\b(via|by|through) text\b)/i,
    answer: (f, c) => {
      const ok = answersOf(c.config).consent?.text_messages === true;
      if (f.type === 'checkbox' && !f.group) return { kind: 'check', value: ok, key: 'text_messages' };
      if (pickable(f)) return yesNo(f, ok, 'text_messages');
      return f.required && /^(are|do|does|may|can|would|will)\b/i.test(f.label) ? { kind: 'text', value: ok ? 'Yes' : 'No', key: 'text_messages' } : f.required ? { kind: 'unknown', reason: 'mentions texts; not a yes/no question', key: 'text_messages' } : { kind: 'skip', reason: 'optional', key: 'text_messages' };
    },
  },
  // marketing channels (WhatsApp, texts, newsletters): always No, the most privacy-preserving answer
  {
    key: 'marketing_opt_in',
    test: /whatsapp|opt[- ]?in to (receive|get)|(receive|get) (text|sms|marketing)|marketing (communications|emails|messages)|newsletter/i,
    answer: (f) => {
      if (f.type === 'checkbox' && !f.group) return { kind: 'check', value: false, key: 'marketing_opt_in' };
      if (f.type === 'select' || f.type === 'radio') return yesNo(f, false, 'marketing_opt_in');
      // A text box ("Phone number (WhatsApp)") or a channel list is a different question: never "No".
      return f.required ? { kind: 'unknown', reason: 'mentions a messaging channel; not a yes/no question', key: 'marketing_opt_in' } : { kind: 'skip', reason: 'optional', key: 'marketing_opt_in' };
    },
  },
  {
    // Heard of it on a website is the answer to "Were you referred by an employee?" too.
    key: 'referred',
    test: /^(were|are) you (being )?(referred|a referral)\b.{0,80}$/i,
    answer: (f, c) => {
      const heard = answersOf(c.config).how_did_you_hear?.default;
      const kind = heard && hearKind(heard);
      return yesNo(f, kind && kind !== 'referral' && kind !== 'social' ? false : undefined, 'referred');
    },
  },
  // contact
  {
    key: 'how_did_you_hear',
    // Before the contact rules: "How did you hear about us? (LinkedIn, our website, a friend…)" is not asking for their LinkedIn.
    test: /how (?:did )?you (?:(?:first|initially) )?(hear|find out|find (us|this|the|our)|learn (about|of))|where did you (first )?(hear|find|learn|see) |referral source|^source$/i,
    answer: (f, c) => {
      const h = answersOf(c.config).how_did_you_hear;
      const bucket = c.source === 'google_jobs' ? 'google_jobs' : c.source === 'gmail_alert' ? 'linkedin_alert' : c.source === 'manual' ? 'default' : 'ats_board';
      const wanted = h?.by_source?.[bucket] ?? h?.default;
      if (!wanted) return { kind: 'unknown', reason: 'no how_did_you_hear in answers.yaml', key: 'how_did_you_hear' };
      if (!pickable(f)) return { kind: 'text', value: wanted, key: 'how_did_you_hear' };
      const match = hearOption(wanted, f.options ?? []);
      return match ? { kind: 'option', value: match, key: 'how_did_you_hear' } : { kind: 'unknown', reason: `no option like "${wanted}"`, key: 'how_did_you_hear' };
    },
  },
  {
    // Before the rules for names: "If yes, provide full name and relationship" asks for the relative's name, not their own.
    key: 'relative_at_company',
    // About a person ("a relative employed by", "related to anyone who works"), never "experience related to test work".
    test: /\b(relatives?|family members?)\b.{0,80}\b(employ|work)|\brelated to (anyone|someone|any(one)? (current )?employees?|an? (current )?employee)\b|^are you related to (?:any (?:current )?|an? )(?:[\w&.'’-]+ ){1,3}employees?\s*\??$|^do you have (?:any )?immediate family(?: members?)? (?:that|who) works? (?:at|for|here)\b/i,
    answer: (f, c) => {
      const has = answersOf(c.config).legal?.relative_employed_by_company;
      if (pickable(f) || f.type === 'checkbox' || has === undefined) return yesNo(f, has, 'relative_at_company');
      const none = wordForNone(f.label);
      if (!has) return none ? { kind: 'text', value: none, key: 'relative_at_company' } : yesNo(f, false, 'relative_at_company');
      return none || /\bnames?\b|\brelationship\b/i.test(f.label) ? { kind: 'unknown', reason: 'asks who the relative is', key: 'relative_at_company' } : yesNo(f, true, 'relative_at_company');
    },
  },
  {
    // "What is the best phone number and email to reach you?": one of the two is half an answer. "Email or phone" takes either.
    key: 'phone_and_email',
    test: PHONE_AND_EMAIL,
    answer: (f, c) => {
      const { phone, email } = c.config.profile.contact;
      if (pickable(f) || /\bnames?\b|\bzip\b|(?<!e-?mail )\baddress\b/i.test(f.label)) return { kind: 'unknown', reason: 'asks for several details at once', key: 'phone_and_email' };
      return text(phone && email ? `${phone}, ${email}` : undefined, 'phone_and_email', f);
    },
  },
  {
    // "First and last name" in one box, before the rules for either name alone.
    key: 'full_name',
    test: /\bfirst (name )?(and|&|\+|\/) (legal )?last\b|^\W*((first|given) )?names? ?(and|&|\+|\/|,) ?(your )?(last name|surname|family name)\b|^\W*(last|family)( name)? ?(and|&|\/|,) ?(first|given)\b|^\W*surname ?(and|&|\/|,) ?((first|given) )?name\b/i,
    answer: (f, c) => {
      const { legal_first_name: first, legal_last_name: last } = c.config.profile.contact;
      const lastFirst = /^\W*(last|family|surname)\b/i.test(f.label);
      return text(lastFirst ? `${last}${/^[^,]*,/.test(f.label) ? ',' : ''} ${first}` : `${first} ${last}`, 'full_name', f);
    },
  },
  { key: 'first_name', test: /first name|given name|legal first/i, answer: (f, c) => text(c.config.profile.contact.legal_first_name, 'first_name', f) },
  { key: 'last_name', test: /last name|surname|family name|legal last/i, answer: (f, c) => text(c.config.profile.contact.legal_last_name, 'last_name', f) },
  {
    key: 'preferred_name',
    test: /preferred (first )?name|nickname/i,
    // Someone who gave no other name goes by their first name.
    answer: (f, c) => text(c.config.profile.contact.preferred_name ?? (f.required ? c.config.profile.contact.legal_first_name : undefined), 'preferred_name', f),
  },
  {
    key: 'full_name',
    test: /^\s*(full |legal )?name\b(?! of (?!(the )?(applicant|candidate)\b))|your name|full (legal )?name|legal name|^\W*(?:applicant|candidate)(?:['’]?s)? name\W*$|^\W*print(?:ed)? (?:your )?name\W*$/i,
    answer: (f, c) => text(`${c.config.profile.contact.legal_first_name} ${c.config.profile.contact.legal_last_name}`, 'full_name', f),
  },
  { key: 'email', test: /e-?mail/i, answer: (f, c) => text(c.config.profile.contact.email, 'email', f) },
  { key: 'phone', test: PHONE_ASKED, answer: (f, c) => text(c.config.profile.contact.phone, 'phone', f) },
  { key: 'linkedin', test: /^do you have (?:a|an active) linkedin (?:profile|account|page)\W*$/i, answer: (f, c) => (pickable(f) ? yesNo(f, c.config.profile.contact.linkedin_url ? true : undefined, 'linkedin') : text(c.config.profile.contact.linkedin_url, 'linkedin', f)) },
  { key: 'linkedin', test: /linkedin/i, answer: (f, c) => text(c.config.profile.contact.linkedin_url, 'linkedin', f) },
  // "Certifications & Awards Earned": the ones on the resume, as it writes them. A number, a date or "which state?" is theirs.
  { key: 'certifications', test: CERTIFICATIONS_ASKED, answer: (f, c) => text(/^text/.test(f.type) ? certificationsOf(c.config.master).join('; ') : '', 'certifications', f) },
  { key: 'github', test: /github/i, answer: (f, c) => text(c.config.profile.contact.github_url, 'github', f) },
  { key: 'website', test: /portfolio|personal (web)?site|website/i, answer: (f, c) => text(c.config.profile.contact.portfolio_url ?? c.config.profile.contact.github_url, 'website', f) },
  {
    key: 'position_applied',
    test: /(what|which) (full[- ]time )?(job|position|role)\(?s?\)? (are you|you are) applying|^(?!.*\b(?:previous|prior|past|last|other)).*\bposition(?:\(s\)|s)? applied for|job title applying|^\W*(?:the )?(?:(?:title of|name of) )?(?:the )?(?:job|position|role)(?: title)?(?:\(s\))? (?:(?:that )?(?:you are|you're|i am) )?(?:applying for|desired|sought|of interest)\W*$|^(?:what|which) (?:job|position|role) (?:are you|you are) interested in\W*$/i,
    answer: (f, c) => text(c.jobTitle, 'position_applied', f),
  },
  {
    key: 'country',
    test: /^country$|^(?:current )?country of residence$|^(?:please select |what is )?your current country of residence\b|(which|what|select the) country (where |in which |do )?you (currently )?(reside|live)|country (where|in which) you (currently )?(reside|live)|^(?:what|which|in (?:what|which)) country are you (?:currently )?(?:a resident of|resident in|living in|based in|located in)\W*$/i,
    answer: (f, c) => countryOption(f, c.config.profile.current_location.country),
  },
  {
    // Where the person expects to work: the country they live in (answers.yaml covers authorization there only).
    key: 'work_country',
    test: /countr(y|ies) (that )?you (anticipate|plan|expect|intend) (to )?(be )?work(ing)? in/i,
    answer: (f, c) => countryOption(f, c.config.profile.current_location.country),
  },
  {
    // The whole question, so "…in the US and within 50 miles of Dallas?" stays with the person.
    key: 'lives_in_us',
    test: /^(are you|do you) (currently |presently )?(physically )?(located|based|residing|living|reside|live) (in|within) the (united states( of america)?|u\.?s\.?(a\.?)?)\s*\??$/i,
    answer: (f, c) => yesNo(f, isUs(c.config.profile.current_location.country) ? true : undefined, 'lives_in_us'),
  },
  {
    // Alaska and Hawaii are outside it.
    key: 'lives_in_us',
    test: /^(are you|do you) (currently |presently )?(physically )?(located|based|residing|living|reside|live) (in|within) the (continental|contiguous|lower 48) (united states( of america)?|u\.?s\.?(a\.?)?|states)\s*\??$/i,
    answer: (f, c) => {
      const { country, state } = c.config.profile.current_location;
      return yesNo(f, isUs(country) && state && !/^(ak|hi|pr|gu|vi|as|mp|alaska|hawaii|puerto rico|guam)$/i.test(state.trim()) ? true : undefined, 'lives_in_us');
    },
  },
  {
    key: 'address_2',
    test: /^((street )?address( line)? ?(2|two)|apt\b.*|apartment\b.*|(suite|unit)( number| #)?)$/i,
    answer: (f) => (f.required ? { kind: 'unknown', reason: 'no apartment or suite on file', key: 'address_2' } : { kind: 'skip', reason: 'no apartment or suite on file', key: 'address_2' }),
  },
  {
    key: 'zip',
    test: /^(your |current |home |mailing )?(zip|postal|post)([ -]?code)?( ?\/ ?(zip|postal)([ -]?code)?)?$|^(what is|please (enter|provide|list)) your (current |home )?(zip|postal)([ -]?code)?\s*\??$|^zip(?: ?code)? \((?:current|home)(?: location| address)?\)\W*$/i,
    answer: (f, c) => text(c.config.profile.current_location.postal_code, 'zip', f),
  },
  {
    key: 'city_state_zip',
    test: /^(current )?city,? (and )?state,? (and |& )?(zip|postal)( code)?$/i,
    answer: (f, c) => {
      const { city, state, postal_code: zip } = c.config.profile.current_location;
      return text(zip ? `${city}, ${state} ${zip}` : undefined, 'zip', f);
    },
  },
  {
    key: 'address',
    test: /^((what is|please (enter|provide|list)) )?(your )?(full |complete |current |home |street |mailing |physical |residential |permanent )*(street|address)( line)?( ?(1|one))?( ?\([^)]*\)| ?[-,:]? ?(street|city)\b[^?]*)?\s*\??$/i,
    answer: addressAnswer,
  },
  {
    key: 'state',
    test: /^(current |home )?state( ?\/ ?(province|region))?( of residence)?$|^(in )?(what|which) (u\.?s\.? )?state (do|are) you (currently |presently )?(reside|live|located|based|residing|living)( in)?(?: ?\((?:if living|if you live)[^)]*\)|\W{0,3}usa?\)?)?\s*\??$|^please select your (?:current |home )?state(?: ?\/ ?province)?(?: of residence)?\W*$|^what (?:(?:u\.?s\.? )?state is your (?:permanent |primary |current )?residence in|is your (?:current )?(?:legal )?state of residen(?:ce|cy))\s*\??$|^(?:what|which) (?:u\.?s\.? )?state do you permanently (?:reside|live)(?: in)?\s*\??$/i,
    answer: (f, c) => stateAnswer(f, c.config),
  },
  {
    key: 'plan_remote',
    test: /(do|would) you (plan|intend|prefer|want) to work remote(ly)?|plan to work from a remote location/i,
    answer: (f, c) => {
      const preferred = answersOf(c.config).work_arrangement?.preferred;
      return yesNo(f, preferred ? preferred === 'remote' : undefined, 'plan_remote');
    },
  },
  {
    key: 'location',
    test: /^(current )?location( \(city(, state)?\))?$|^(what is |please (list|enter|provide) )?your current (location|city( and state|, state)?)\s*\??$|^where do you (currently )?(live|reside)\s*\??$|^(current )?city$|^city(,| and| &|,? \/)? state$|(what|which) city (are|do) you|where are you (currently )?(located|based)|(what|which) city( and state)? (do )?you (currently )?(reside|live)|city and state (do )?you (currently )?(reside|live)/i,
    // A plain "City" box usually has "State" beside it. A type-to-search one needs the state to tell cities apart.
    answer: (f, c) => {
      const { city, state } = c.config.profile.current_location;
      if (f.options?.length && !f.options.some((o) => o.toLowerCase().includes(city.toLowerCase()))) {
        const wider = widerPlace(f, c.config);
        if (wider) return wider;
      }
      return text(/^(current )?city$/i.test(f.label.replace(/[\s*]+$/, '')) && !f.combobox ? city : `${city}, ${state}`, 'location', f);
    },
  },
  {
    key: 'current_company',
    test: /^(?!.*\bwhy\b)(.*((current|present|most recent)( \(?or (most recent|previous|last|former)\)?)? (company|employer)|present employer))/i,
    answer: (f, c) => {
      const role = latestRole(c, f.label);
      return text(role && /\btitle\b/i.test(f.label) ? `${role.company}, ${role.title}` : role?.company, 'current_company', f);
    },
  },
  {
    key: 'current_title',
    test: /^(?!.*\b(why|notice)\b)(.*((current|most recent)( \(?or (most recent|previous|last|former)\)?)? (job )?title|current (role|position)))/i,
    answer: (f, c) => text(latestRole(c, f.label)?.title, 'current_title', f),
  },
  // screening: sponsorship before authorization ("authorized ... without sponsorship")
  {
    // Asked the other way round: "able to work ... WITHOUT sponsorship?" is Yes for someone who needs none.
    key: 'work_without_sponsorship',
    // Only when the question itself asks it; "require sponsorship? (select No if you can work without it)" is the usual question.
    test: /^(?!.*\b(do|will|would|are|does|did|may|might) (you|your)\b[^?.]{0,60}(?<!\bwithout (the |any )?)\b(require|requiring|need|needing)s?\b[^?.]{0,80}sponsor).*\b(able|authori[sz]\w*|eligible|permitted|entitled|allowed|can you|could you|right to)\b.{0,160}\bwithout\b(i\.e\.|e\.g\.|[^?.]){0,80}\bsponsor/i,
    answer: (f, c) => {
      const needs = answersOf(c.config).work_authorization.requires_sponsorship_now_or_future;
      return yesNo(f, typeof needs === 'boolean' ? !needs : undefined, 'work_without_sponsorship');
    },
  },
  {
    key: 'sponsorship',
    test: /(require|need|will you).{0,60}sponsor|sponsorship (is |will be )?required|visa sponsorship|\b(require|need)\b.{0,40}\b(visa|immigration) (support|assistance)\b|\b(?:will|do|would) you\b.{0,40}\b(?:require|need)\b.{0,60}\b(?:petition|application|participate in|support|file)\b.{0,60}\bvisa\b/i,
    answer: (f, c) => {
      const needs = answersOf(c.config).work_authorization.requires_sponsorship_now_or_future;
      const unaided = mayWorkUnaided(f, c);
      if (unaided) return unaided;
      if (!NEED_DENIED.test(asking(f.label))) return yesNo(f, needs, 'sponsorship');
      // "Please confirm that you do not need sponsorship": Yes says none is needed.
      if (ASKS_TO_CONFIRM.test(asking(f.label))) return yesNo(f, typeof needs === 'boolean' ? !needs : undefined, 'sponsorship');
      return { kind: 'unknown', reason: 'worded so that a Yes could mean either', key: 'sponsorship' };
    },
  },
  {
    // "Are you over 18 and legally authorized to work?": Yes needs both.
    key: 'over_18_and_authorized',
    test: /\b18\b.{0,40}\band\b.{0,30}\b(authori[sz]ed|eligible)\b.{0,20}\bwork\b/i,
    answer: (f, c) => {
      const a = answersOf(c.config);
      return yesNo(f, a.legal?.over_18 === undefined ? undefined : a.legal.over_18 && a.work_authorization.authorized_to_work_in_us, 'over_18_and_authorized');
    },
  },
  {
    key: 'work_authorization',
    test: /^(?!.*\b18\b).*((?:furnish|provide|show|submit|present) (?:proof|evidence|documentation) (?:of|that) (?:your |you (?:are |can )?)?(?:legal(?:ly)? )?(?:eligib\w+|right|work) (?:to work )?in the (?:us|u\.s\.?|united states)\s*\??$|authori[sz]ed to (lawfully |legally )?(work|be employed|accept employment)|authori[sz]ed (for employment|under .{0,30}immigration laws? to work)|work authori[sz]ation|(legal )?authori[sz]ation to work|eligible to (lawfully |legally )?work|legally eligible for (employment|work)|eligible for (employment|work) in the (us|u\.s|united states)\b|(legally|lawfully) (able|permitted|allowed|entitled|authori[sz]ed) to (lawfully |legally )?(work|be employed)|rights? to (live and )?work)/i,
    answer: (f, c) => {
      const w = answersOf(c.config).work_authorization;
      // Someone on a visa may work, but not for anyone or for good.
      if (w.requires_sponsorship_now_or_future && /\bunrestricted\b|\bwithout\b.{0,30}\brestriction|\bindefinite|\bpermanent(ly)?\b|\b(any|all) (u\.?s\.? )?employers?\b|\b(remain|stay|be|still) valid\b/i.test(f.label)) return { kind: 'unknown', reason: 'asks about working without limits, and you need sponsorship', key: 'work_authorization' };
      // Greenhouse's own list: "I am authorized to work in this country for any employer" / "for my present employer only" / …
      if (w.authorized_to_work_in_us && !w.requires_sponsorship_now_or_future && pickable(f) && !f.options?.some((o) => YES.test(o))) {
        const any = f.options?.filter((o) => /^(?:I am|Candidate is|Applicant is) (legally )?authori[sz]ed to work\b.*\bany employer/i.test(o)) ?? [];
        if (any.length === 1) return { kind: 'option', value: any[0]!, key: 'work_authorization' };
      }
      // "Yes", "Yes, with sponsorship", "No": the one that asks for nothing.
      const free = (f.options ?? []).filter((o) => YES.test(o) && !/sponsor/i.test(o));
      if (w.authorized_to_work_in_us && !w.requires_sponsorship_now_or_future && pickable(f) && free.length === 1 && f.options!.filter((o) => YES.test(o)).length > 1) return { kind: 'option', value: free[0]!, key: 'work_authorization' };
      // "Yes, and I will not require sponsorship" beside "Yes, but I will": both of their answers name the first.
      const without = (f.options ?? []).filter((o) => YES.test(o) && /\b(?:not|never|without)\b.{0,25}\bsponsor/i.test(o));
      if (w.authorized_to_work_in_us && w.requires_sponsorship_now_or_future === false && pickable(f) && free.length === 0 && without.length === 1) return { kind: 'option', value: without[0]!, key: 'work_authorization' };
      return yesNo(f, w.authorized_to_work_in_us, 'work_authorization');
    },
  },
  {
    key: 'relocate',
    test: /\brelocat/i,
    answer: (f, c) => {
      const willing = answersOf(c.config).relocation?.willing_to_relocate;
      // "Do you live in Denver, or would you relocate?": No is wrong for someone who already lives there.
      if (willing === false && /\b(live|living|reside|located|based|local|commut\w*|able to work|on-?site)\b/i.test(f.label)) return { kind: 'unknown', reason: 'asks where they live as well as relocating', key: 'relocate' };
      return yesNo(f, willing, 'relocate');
    },
  },
  {
    key: 'onsite',
    test: /(work|commute|report).{0,40}(on-?site|\bin (the |our )?office|hybrid)|\b(able|willing|comfortable|can|could|will)\b.{0,30}\b(commute|report) to (our|the) ([\w.,' ]{0,40} )?office\b|(on-?site|hybrid).{0,30}(work|schedule|days)/i,
    answer: (f, c) => {
      const accepts = answersOf(c.config).work_arrangement?.accepts;
      // Accepting hybrid is not accepting every day on site.
      if (accepts && !accepts.includes('onsite') && accepts.includes('hybrid') && /\b(5|five) days|every ?day|(fully|100%|full[- ]time) (on-?site|in[- ]office|in[- ]person)/i.test(f.label)) return { kind: 'unknown', reason: 'asks for full-time on site; they accept hybrid', key: 'onsite' };
      return yesNo(f, accepts ? accepts.includes('onsite') || accepts.includes('hybrid') : undefined, 'onsite');
    },
  },
  {
    key: 'over_18',
    test: /18 years|^are you 18\W*$|\b18 (or|and) (older|over|above)\b|age of 18|at least 18|over 18|are you (under|younger than) 18|\bage eighteen\b/i,
    answer: (f, c) => {
      const over = answersOf(c.config).legal?.over_18;
      // "Are you under 18?" asks the opposite, unless the label also asks the usual way (help text about minors).
      const inverted = /\bare you (under|younger than|less than) (the age of )?18\b/i.test(f.label) && !/at least 18|over 18|18 (years )?(of age )?or older|age of 18 or/i.test(f.label);
      return yesNo(f, over === undefined ? undefined : inverted ? !over : over, 'over_18');
    },
  },
  { key: 'background_check', test: /background (check|screen)/i, answer: (f, c) => yesNo(f, answersOf(c.config).legal?.background_check_ok, 'background_check') },
  { key: 'drug_screen', test: /drug (test|screen)/i, answer: (f, c) => yesNo(f, answersOf(c.config).legal?.drug_screen_ok, 'drug_screen') },
  {
    key: 'non_compete',
    test: /non-?compete|non-?solicit|restrictive covenant/i,
    answer: (f, c) => yesNo(f, answersOf(c.config).legal?.bound_by_non_compete_or_non_solicit, 'non_compete'),
  },
  {
    key: 'transportation',
    test: /\b(reliable|dependable)\b.{0,30}\btransportation\b/i,
    answer: (f, c) => {
      const own = answersOf(c.config).standing?.reliable_transportation;
      if (!/licen[cs]e/i.test(f.label)) return yesNo(f, own, 'transportation');
      // "A valid driver's license and reliable transportation": Yes needs both.
      const licence = answersOf(c.config).legal?.drivers_license;
      return yesNo(f, own === undefined || licence === undefined ? undefined : own && licence, 'transportation');
    },
  },
  { key: 'drivers_license', test: /\bdriver'?s'?\s+licen[cs]e\b/i, answer: (f, c) => yesNo(f, answersOf(c.config).legal?.drivers_license, 'drivers_license') },
  {
    key: 'security_clearance',
    // "Do you hold an active clearance?" only. "Able to obtain / eligible for one?" is a different question: left for the person.
    test: /^(?!.*\b(obtain|eligib\w*|able to (get|acquire)|willing to (get|undergo|apply))\b).*\b(have|hold|possess|active|current)\b.{0,50}\bclearance\b/i,
    answer: (f, c) => yesNo(f, answersOf(c.config).legal?.active_security_clearance, 'security_clearance'),
  },
  {
    key: 'travel',
    test: /\b(willing|able|open|comfortable|available)\b.{0,30}\btravel\b/i,
    answer: (f, c) => yesNo(f, answersOf(c.config).travel?.willing, 'travel'),
  },
  {
    key: 'essential_duties',
    test: /\b(able|capable|can you|could you)\b.{0,40}\b(perform\w*|fulfill?|carry out|do|meet)\b.{0,60}\b(essential|job|primary|basic)( job| physical)? (functions?|dut(y|ies)|responsibilit(y|ies)|requirements?)\b/i,
    answer: (f, c) => yesNo(f, answersOf(c.config).standing?.essential_duties_ok, 'essential_duties'),
  },
  {
    key: 'previously_employed',
    test: new RegExp(WORKED_HERE.map((r) => r.source).join('|'), 'i'),
    answer: workedHere,
  },
  {
    // Only someone who worked there can have taken one.
    key: 'separation_package',
    test: /^(?:did|have) you (?:ever |previously )?(?:participated?|accept(?:ed)?|take|taken|receive[d]?|elect(?:ed)?)\b.{0,80}\b(?:voluntary|separation|severance|buy-?out|early retirement)\b.{0,40}\b(?:package|program|plan|offer|buy-?out|vsp)\b/i,
    answer: (f, c) => {
      const worked = workedHere(f, c);
      return 'value' in worked && NO.test(String(worked.value)) ? { ...worked, key: 'separation_package' } : { kind: f.required ? 'unknown' : 'skip', reason: 'about a package from an earlier employer', key: 'separation_package' };
    },
  },
  {
    key: 'previously_applied',
    test: /(previously|ever) applied|\bhave you applied (?:here|(?:for a (?:job|position|role) )?(to|at|with) .{1,40}) (before|previously|in the past)\s*\??$/i,
    answer: (f, c) => yesNo(f, answersOf(c.config).legal?.previously_applied_to_company, 'previously_applied'),
  },
  {
    // "Yearly" or "Hourly" beside the pay they gave.
    key: 'salary_period',
    test: /^(desired |expected )?(salary|compensation|pay) ?(type|period|frequency|unit)$|^$/i,
    answer: (f, c) => {
      const comp = answersOf(c.config).compensation;
      const other = { kind: f.required ? 'unknown' : 'skip', reason: 'how the pay is counted', key: 'salary_period' } as const;
      const periods = (f.options ?? []).filter((o) => /^\W*(hourly|daily|weekly|bi-?weekly|monthly|yearly|annual(ly)?|salary|per (hour|year))\W*$/i.test(o));
      if (periods.length < 2 || (f.label === '' && periods.length !== f.options!.length)) return other;
      const wanted = comp?.expected_annual_salary_usd ? /^\W*(yearly|annual(ly)?|per year|salary)\W*$/i : comp?.expected_hourly_usd ? /^\W*(hourly|per hour)\W*$/i : null;
      const option = wanted && periods.find((o) => wanted.test(o));
      return option ? { kind: 'option', value: option, key: 'salary_period' } : other;
    },
  },
  {
    key: 'salary',
    test: /salary|compensation|pay (expectation|range|requirement)|desired( annual| hourly)? (pay|wage|rate)|expected (hourly )?(pay|wage)|desired hourly|^hourly rate$|^(?:(?:pay|wages?|hourly (?:rate|pay|wage)|rate of pay)(?: rate)? (?:desired|expected|requested|wanted)|what is your target (?:hourly rate|pay)|(?:what (?:is the )?)?(?:hourly )?(?:rate|pay|wage)s? (?:are you|you are) (?:looking for|seeking|expecting))\s*\??$/i,
    answer: (f, c) => {
      const comp = answersOf(c.config).compensation;
      const value = comp?.expected_annual_salary_usd;
      if (!f.required && comp?.answer_only_if_required !== false) return { kind: 'skip', reason: 'optional salary left blank', key: 'salary' };
      const hourly = comp?.expected_hourly_usd;
      const yearly = /\b(annual(ly)?|yearly|per year|a year|salary range)\b/i.test(f.label);
      const byHour = /\bhour(ly)?\b/i.test(f.label);
      if (hourly !== undefined && !yearly && (byHour ? !/\bsalary\b/i.test(f.label) : value === undefined) && !PAST_PAY.test(f.label) && !SALARY_RANGE_TO_ENTER.test(f.label)) {
        if (f.type === 'text' || f.type === 'textarea') return { kind: 'text', value: `$${hourly} per hour`, key: 'salary' };
        if (f.type === 'number' && byHour) return { kind: 'text', value: String(hourly), key: 'salary' };
        return { kind: 'unknown', reason: 'does not say whether it asks per hour', key: 'salary' };
      }
      if (value === undefined) return { kind: 'unknown', reason: 'no salary in answers.yaml', key: 'salary' };
      // Only their yearly expected salary answers this. Another pay period, a range to fill in, or a past salary is theirs to say.
      if (SALARY_OTHER_PERIOD_OR_PAST.test(f.label)) return { kind: 'unknown', reason: 'salary question is not for a yearly expected salary', key: 'salary' };
      if (f.type === 'select' || f.type === 'radio') return pickRange(f, value, 'salary');
      if (SALARY_RANGE_TO_ENTER.test(f.label)) return { kind: 'unknown', reason: 'asks for a salary range, not one number', key: 'salary' };
      return { kind: 'text', value: String(value), key: 'salary' };
    },
  },
  {
    key: 'start_date',
    test: /^(?!.*\b(month|year)\b)(date available( to (start|work)| for (work|employment))?\W*$|.*(start date|when can you start|available to start|availability|notice period|how (much|many weeks'?)( of)? notice|when (is the earliest (date )?(that )?you|(would|could|will|can|are) you)( \w+){0,4} start( work(ing)?)?( (with us|this (role|job|position)|a new (role|job|position)))?\s*\??$|(soonest|earliest) (joining |possible )?date|date you (can|could|are (available|able) to) start|how soon .{0,30}\b(start|begin|join)\b|(?:on )?(?:what|which) (?:date|day) (?:can|could|will|would) you (?:be (?:able|available) to )?(?:start|begin)(?: work(?:ing)?)?\s*\??$|(?:what date|when) are you available to (?:begin|start) (?:work(?:ing)?|employment)(?: with [\w&.'’ -]{1,30})?\s*\??$|when (?:can|could|will|would) you (?:be (?:able|available) to )?begin(?: work(?:ing)?)?\s*\??$|(?:what is |what's )?the (?:earliest|soonest) (?:that )?you (?:can|could) (?:start|begin)(?: work(?:ing)?)?\s*\??$|time ?frame to start|earliest joining))/i,
    answer: (f, c) => {
      const a = answersOf(c.config).availability;
      const weeks = a?.notice_period_weeks;
      if (weeks === undefined && !a?.start_date_answer) return { kind: 'unknown', reason: 'no "start_date" in answers.yaml', key: 'start_date' };
      const asDate = f.type === 'date' || /\bmm\s?\/\s?dd\b/i.test(f.label);
      if (asDate) {
        // "Start date" alone may be an old job's or a school's.
        if (weeks === undefined || !/avail|earliest|soonest|desired|preferred|able to|can (you|start)/i.test(f.label)) return { kind: 'unknown', reason: 'start date needs a calendar date', key: 'start_date' };
        const d = firstDay(weeks, c.now ?? new Date());
        const [y, m, day] = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0'));
        return { kind: 'text', value: f.type === 'date' ? `${y}-${m}-${day}` : `${m}/${day}/${/yyyy/i.test(f.label) ? y : y!.slice(2)}`, key: 'start_date' };
      }
      if (pickable(f)) {
        const fits = weeks === undefined ? [] : (f.options ?? []).filter((o) => ((r) => r && weeks >= r[0] && weeks <= r[1])(weeksOf(o)));
        return fits.length ? { kind: 'option', value: fits[0]!, key: 'start_date' } : { kind: 'unknown', reason: 'none of the options is their notice', key: 'start_date' };
      }
      if (f.type === 'number') return /weeks/i.test(f.label) && /notice/i.test(f.label) && a?.notice_period_weeks !== undefined ? { kind: 'text', value: String(a.notice_period_weeks), key: 'notice_period' } : { kind: 'unknown', reason: 'asks for a number', key: 'start_date' };
      if (/notice/i.test(f.label) && a?.notice_period_weeks !== undefined) return { kind: 'text', value: `${a.notice_period_weeks} weeks`, key: 'notice_period' };
      return text(a?.start_date_answer, 'start_date', f);
    },
  },
  {
    key: 'years_experience',
    test: /years of (relevant |professional |qa |testing |work )?experience|how many years/i,
    answer: (f, c) => {
      const e = answersOf(c.config).experience;
      // Their years answer only what it is: total experience (and QA experience, for a QA profile).
      // Years with a named skill, tool or other kind of work are a different number, and go to the person.
      const what = yearsTopic(f.label);
      const qa = c.config.targets.role_family === 'qa';
      if (what && !(qa && QA_TOPIC.test(what))) return { kind: 'unknown', reason: `asks years of ${what}, not total experience`, key: 'years_experience' };
      const years = e?.years_qa_for_ranges;
      if (f.type === 'number' || (!pickable(f) && /\b(number|numeric|digits?)\b.{0,12}\bonly\b|\bonly (a |the )?(number|digits)/i.test(f.label))) {
        return years === undefined ? { kind: 'unknown', reason: 'no years in answers.yaml', key: 'years_experience' } : { kind: 'text', value: String(Math.floor(years)), key: 'years_experience' };
      }
      if (pickable(f) && years !== undefined) return pickRange(f, years, 'years_experience');
      return text(e?.years_qa_text, 'years_experience', f);
    },
  },
  // education: only what answers.yaml says, which is copied from the resume
  { key: 'school', test: /^(school|university|college|school name|(college|school) ?\/ ?university|name of (school|university|college))$/i, answer: (f, c) => educationAnswer(f, answersOf(c.config).education?.school, 'school') },
  { key: 'degree', test: /^(degree|degree type|education level|level of education|(what is (your|the) )?highest (level of )?(completed )?(degree|education)( level)?( ((that )?you have |(that )?you['’]ve )?(earned|completed|obtained|achieved|attained))?|please (?:indicate|select|choose) your highest (?:completed )?(?:level of education|education level)(?: completed)?|please list your highest education level or degree obtained|what (?:college )?degree have you (?:earned|completed|obtained|received)|what is your most recently completed (?:form|level) of education)\s*[?.:]*$/i, answer: (f, c) => educationAnswer(f, answersOf(c.config).education?.degree, 'degree') },
  {
    // Only a Yes the resume shows; a No is theirs to say.
    key: 'has_degree',
    test: /^(?:do you (?:currently )?(?:have|hold|possess)|have you (?:earned|completed|obtained|received)) an? (?:(bachelor|master|associate)(['’s]*)( of (arts|science))?( degree)?|(?:4|four)[- ]year (?:college |university )?degree)( or (higher|equivalent|above|greater|more))?\s*\??$/i,
    answer: (f, c) => {
      const asked = /^\D*(?:4|four)[- ]year/i.test(f.label) ? LEVELS_UP.indexOf('bachelor') : LEVELS_UP.findIndex((level) => new RegExp(level, 'i').test(f.label));
      const has = levelHeld(c);
      return yesNo(f, has === asked || (/\bor (?:higher|above|greater|more)\b/i.test(f.label) && has > asked) || undefined, 'has_degree');
    },
  },
  {
    // "High school diploma or equivalent": a GED is one, and so is any degree after it. Without those words, only a diploma is.
    key: 'has_diploma',
    test: /^(?:(?:do you (?:currently )?(?:have|hold|possess)|have you (?:earned|completed|obtained|received)|did you (?:complete|receive|earn|obtain|finish)) (?:an? |your |at least an? )?(?:(?:high ?school|h\.?s\.?)(?: (?:diploma|degree|education))?|ged|g\.e\.d\.)|are you an? high ?school graduate|did you graduate (?:from )?high ?school)(?:[\s,\/(]*(?:or|and\/or|an?|its|the|e\.?g\.?,?|i\.?e\.?,?|ged|g\.e\.d\.|hiset|equivalen(?:t|cy)|international|certifi(?:cate|cation)|high ?school|diploma|degree|obtain(?:ed)?|earn(?:ed)?|higher|above|greater)\b[.)]*)*[\s)]*\??$/i,
    answer: (f, c) => {
      const has = levelHeld(c);
      const orLike = /\b(?:ged|hiset|equivalen(?:t|cy)|higher|above|greater)\b|g\.e\.d/i.test(f.label);
      const asksDiploma = /high ?school|\bh\.?s\b/i.test(f.label);
      return yesNo(f, (has === 1 && asksDiploma) || (has >= 0 && asksDiploma && orLike) || (has === 0 && !asksDiploma) || undefined, 'has_diploma');
    },
  },
  { key: 'discipline', test: /^(discipline|major|field of study|area of study)$/i, answer: (f, c) => educationAnswer(f, answersOf(c.config).education?.discipline, 'discipline') },
  // EEO: always decline (answers.yaml), never guessed
  { key: 'eeo_gender', test: /gender|sex\b/i, answer: (f) => decline(f, 'eeo_gender') },
  { key: 'eeo_hispanic', test: /hispanic|latino/i, answer: (f) => decline(f, 'eeo_hispanic') },
  { key: 'eeo_race', test: /race|ethnic/i, answer: (f) => decline(f, 'eeo_race') },
  { key: 'eeo_veteran', test: /veteran|military/i, answer: (f) => decline(f, 'eeo_veteran') },
  { key: 'eeo_disability', test: /disabilit/i, answer: (f) => decline(f, 'eeo_disability') },
  { key: 'eeo_orientation', test: /sexual orientation|lgbt/i, answer: (f) => decline(f, 'eeo_orientation') },
  { key: 'pronouns', test: /pronoun/i, answer: (f) => decline(f, 'pronouns') },
  // consent: only with an explicit opt-in in answers.yaml
  {
    key: 'consent',
    // Only about privacy, personal data or terms. "I understand this role is on-site 5 days" or "Do you acknowledge
    // the salary range?" are questions about the job, and go to the person.
    test: /^(?=.*\b(privacy|personal (data|information)|data protection|data processing|terms (and|&) conditions|terms of (service|use)|arbitration|gdpr|ccpa|candidate (privacy|data))\b).*\b(consent|agree|acknowledge|understand|accept|confirm|permission|read)/i,
    answer: (f, c) => {
      if (MORE_THAN_PRIVACY.test(f.label) && !/\bconfirm receipt\b/i.test(f.label)) {
        return f.required ? { kind: 'unknown', reason: 'agrees to more than a privacy policy: your choice', key: 'consent' } : { kind: 'skip', reason: 'optional consent left unticked', key: 'consent' };
      }
      // Their opt-in covers this application: not later jobs, a talent pool, or a release of information.
      if (/\b(future|other|upcoming) (\w+ )?(vacanc|opportunit|job|position|opening|role|recruitment)|talent (pool|community|network|bank)|\bauthori[sz]e\b.{0,60}\breleas|\brelease of\b/i.test(f.label)) {
        return f.required ? { kind: 'unknown', reason: 'agrees to more than this application: your choice', key: 'consent' } : { kind: 'skip', reason: 'optional consent left unticked', key: 'consent' };
      }
      if (answersOf(c.config).consent?.data_processing !== true) {
        return f.required
          ? { kind: 'unknown', reason: 'consent box: set consent.data_processing: true in answers.yaml to allow', key: 'consent' }
          : { kind: 'skip', reason: 'optional consent left unticked', key: 'consent' };
      }
      if (pickable(f)) {
        const option = f.options?.find((o) => /^(yes|i (confirm|acknowledge|agree|understand|accept)|confirm(ed)?|acknowledged?|agreed?|accept(ed)?)\b/i.test(o.trim()));
        return option ? { kind: 'option', value: option, key: 'consent' } : { kind: 'unknown', reason: 'no agreeing option', key: 'consent' };
      }
      return { kind: 'check', value: true, key: 'consent' };
    },
  },
];

/** Someone else's details, or a question about a skill that happens to use the word ("email marketing", "cell culture"). */
const NOT_THEIR_CONTACT =
  /\b(manager|supervisor|references?|referr\w*|referred|emergency|relatives?|family members?|spouse|parents?|guardian|maiden|former|previous|experience|campaigns?|marketing|describe|tell us|testing|culture|projects?)\b/i;
/** How a name is said, or the name of a company or school: not what they are called. */
const NOT_THEIR_NAME = new RegExp(`${NOT_THEIR_CONTACT.source}|\\b(pronounc\\w*|pronunciation|phonetic\\w*|company|employer|business|organi[sz]ation|school|university|college)\\b`, 'i');
/** About the phone, not its number. A number asked "with country code" is still the number. */
const NOT_THEIR_NUMBER = new RegExp(`${NOT_THEIR_CONTACT.source}|\\bcompany\\b|\\bext(ension)?\\b|\\bcarrier\\b|\\bprovider\\b|\\b(best|preferred) (time|day)|\\btime to (call|reach)|\\b(phone|mobile|cell) (country|area) code`, 'i');
const OTHER_COUNTRY =
  /\b(canada|canadian|united kingdom|u\.?k\.?|britain|england|scotland|ireland|e\.?u\.?|european?|europe|germany|france|spain|portugal|italy|netherlands|belgium|switzerland|austria|sweden|norway|denmark|finland|poland|romania|ukraine|israel|india|pakistan|philippines|singapore|japan|korea|china|hong kong|taiwan|vietnam|thailand|indonesia|malaysia|australia|new zealand|mexico|brazil|argentina|colombia|chile|costa rica|south africa|nigeria|kenya|egypt|turkey|uae|united arab emirates|saudi arabia|schengen)\b/i;

/**
 * Questions that use a rule's words but ask something its answer doesn't answer: "Have you ever failed a drug
 * test?" is not "Will you take a drug test?". A match can only leave the question for the person; it never changes
 * an answer to another one, so a pattern that is too wide costs a question, not a false statement.
 */
const ASKS_SOMETHING_ELSE: Record<string, RegExp> = {
  // Whether a phone gets texts, not whether they want them.
  marketing_opt_in: /\b(phone|device|number)\b.{0,20}\b(able|capable|can)\b.{0,10}\breceive/i,
  text_messages: /\b(experience|device|capable|able to receive|campaigns?)\b/i,
  first_name: new RegExp(`${NOT_THEIR_NAME.source}|\\b(alternat\\w*|other than|different)\\b`, 'i'),
  last_name: new RegExp(`${NOT_THEIR_NAME.source}|\\balternat\\w*|\\bother than\\b`, 'i'),
  full_name: new RegExp(`${NOT_THEIR_NAME.source}|\\bif\\b.*\\bdiffer(s|ent)?\\b|\\bdesignee\\b|^\\W*(please |can you |could you )*name (an?|one|two|three|four|five|\\d+|some|any|each|all|the|your (favou?rite|top|last|best|biggest))\\b|\\bname mean\\b`, 'i'),
  // "How did you find the cause of the bug?", "If Employee Referral was selected, type their name".
  how_did_you_hear: /\bfind (the|this|our) (?!(\w+ ){0,3}(jobs?|roles?|positions?|openings?|opportunit(y|ies)|postings?|listings?|vacanc(y|ies)|ads?|company|(web)?site|page)\b)|\breferring employee|\bname of the (employee|person)\b.*\brefer/i,
  location: /\blike (most|best)\b|\b(able|willing|open) to\b|\brelocat|\bcommut/i,
  email: new RegExp(`${NOT_THEIR_CONTACT.source}|\\bdesignee\\b|\\bwork e-?mail|\\bemployee(['’]?s)? e-?mail|\\bemail (client|program|app|provider)\\b|\\bcheck your e-?mail|\\b(their|his|her) e-?mail|\\bwhat was\\b`, 'i'),
  phone: new RegExp(`${NOT_THEIR_NUMBER.source}|\\bemployee(['’]?s)? (tele|cell |mobile )?phone|\\b(their|his|her) (tele|cell |mobile )?phone`, 'i'),
  phone_and_email: new RegExp(`${NOT_THEIR_CONTACT.source}|\\bdesignee\\b|\\bemployee(['’]?s)?\\b|\\b(their|his|her)\\b|\\bwork (e-?mail|phone)`, 'i'),
  linkedin: new RegExp(`${NOT_THEIR_CONTACT.source}|\\b(learning|recruiter|connections?)\\b|^how\\b`, 'i'),
  github: /\b(experience|describe|tell us|projects?|actions)\b/i,
  website: /\b(which|where|hear|see|saw|found|built|build|previous|employer|company|experience|describe|tell us)\b/i,
  // They were asked about their job, not for its name.
  current_company: /\b(non-?compete|non-?solicit\w*|agreements?|signed|dates?|end(ed|ing)?|second|third|fourth|fifth|2nd|3rd|[4-9]th|how long|address|phone|location|city|leav\w*|left|reason|like|say|contact(ing)?|describe|tell us|does|do you|are you|start\w*|salary|manager|supervisor|related)\b/i,
  current_title: /\b(non-?compete|non-?solicit\w*|agreements?|signed|dates?|end(ed|ing)?|second|third|fourth|fifth|2nd|3rd|[4-9]th|how (long|many|much)|years?|months?|since|leav\w*|left|reason|like|describe|tell us|does|do you|are you|start\w*|salary|responsibilit\w*|duties|related)\b/i,
  // answers.yaml covers the US only.
  // "Are you based in Atlanta and authorized to work there?" asks where they live as well.
  work_authorization: new RegExp(`${OTHER_COUNTRY.source}|\\b(are|do) you (currently |presently |now )?(physically )?(based|located|live|living|reside|residing) (in|near|within|around)\\b(?! (the )?(us|usa|u\\.s\\.?(a\\.?)?|united states)\\b)|\\b(not|un)[- ]?authori[sz]ed\\b|\\b(require|need) (a )?(work )?authori|\\b(do|will|would) you\\b.{0,40}\\b(require|need)\\b(?! to\\b)|^\\W*(in )?(which|what) (states?|countr(y|ies))\\b|\\b(f-?1|j-?1)\\b.{0,20}\\bstatus|\\btemporary (or|work)|\\bexpir\\w*|\\b(what|which) (type|kind)`, 'i'),
  work_without_sponsorship: OTHER_COUNTRY,
  // "Are you a U.S. person …? Candidates who require sponsorship are not eligible" asks the first, and the usual No would deny it.
  sponsorship: new RegExp(`${OTHER_COUNTRY.source}|^[^?]*\\bare you an? (u\\.?s\\.?|united states) (person|citizen|national)\\b|\\b(do|are) you (understand|acknowledge|aware|open|willing|comfortable)\\b|\\bever (required?|needed?|been)\\b|\\brelocat|\\b(authori[sz]ed|eligible)\\b.{0,80}(\\?|\\band\\b).{0,60}\\b(require|need)\\b`, 'i'),
  plan_remote: /\b(outside|abroad|overseas|international\w*|another (country|state))\b/i,
  relocate: /\b(require|need|want|expect|request|seeking)\b.{0,30}\brelocat|\bown (expense|cost)|\bhave you (ever |previously )*relocated|(^|, )where( specifically)?\b|\b(what|which) (location|cit(y|ies)|states?|places?|areas?)\b|\bpreferences\b|\btimeline\b/i,
  onsite: /\bexperience\b|^have you\b|\b(unable|not able|cannot|can['’]?t)\b|\b(require|need|prefer)\b.{0,30}\b(hybrid|remote|on-?site)/i,
  over_18: /\b18 (years|yrs)['’]? (of )?(\w+ )?experience|\b18 months|\b(19|21)\b/i,
  background_check: /\bconcerns?\b|\bobject(ion)?s?\b|convict|felon|misdemeanor|\bpl(ed|ead)\b|\bfail|\brefus|\b(come|show) up\b|\bappear\b|\breveal|\banything\b|\bhave you (ever )?(been|had)\b/i,
  drug_screen: /\bconcerns?\b|\bobject(ion)?s?\b|\bfail|\brefus|\bpositive\b|\bever\b/i,
  // Nearly everyone has signed a confidentiality agreement, so a No to "any" says too much, unless it asks about one that gets in the way.
  non_compete: /\b(have no|lack)\b|^(?!.*\b(prevent|restrict|limit|prohibit|interfere|conflict|affect|impact|preclude)).*(\bnon-?disclosure|\bnda\b|\bconfidentiality|\bany other\b.*\bagreement)|\b(willing|comfortable|agree to|sign|free (of|from)|not (bound|subject|under))\b/i,
  drivers_license: /\b(commercial|cdl|class [a-c]|suspend\w*|revok\w*|expired|ever|clean|good standing|record|insur\w*|transportation|vehicle|car|endorsements?)\b/i,
  security_clearance: /\b(inactive|expired|lapsed|require|ever|previous\w*|past)\b/i,
  travel: /\bhow (many|much|often)\b|^are there\b|^(what|which|how)\b|\b([5-9]\d|100) ?(%|percent)|\binternational|\boverseas|\babroad/i,
  // Setup asks about relatives at the company: not friends, people they know, or family in government.
  relative_at_company: /\bfriends?\b|\bacquaintances?\b|\bknow (of )?(any|some)(one|body)?\b|\bclose(st)? (personal |business )*relationships?\b|\bcompetitors?\b|\bgovernment (employee|official|agency)|^(are|have|were) you,? or\b|^have you or\b|\bwork(s|ing)? in (?!(our|this|the) )/i,
  essential_duties: /(?<!with (or|and) |with, or |with\/)\bwithout (any |a )?(reasonable )?accommodat|\b(lift|pounds|lbs|climb|describe|if not?)\b/i,
  preferred_name: /\b(maiden|alias(es)?|other names?)\b/i,
  address: /\((state|province|country|zip|postal)\b|\be-?mail\b/i,
  transportation: /\b(residency|air|vehicle|insur\w*|commut\w*|remote|comfortable)\b/i,
  // About this company, not an employer of some kind, and not about someone they know there.
  previously_employed: /^if\b.*\bwhich\b|\b(for|at|by|with) (a|an|another)\b|\brefer\w*|\brelat(ed to|ives?|ionship)\b|\b(family member|friends?|spouse|known?|applied|experience|fortune \d+|incumbent|agency|agencies)\b|\bbig (4|four)\b|\bmay we\b|\bcontact\b|\bdid you\b|\b(competitors?|government|federal|start-?up)\b/i,
  previously_applied: /\bapplied\b(?!\s*\??$)(?! (to|at|with|here|before|in the past|previously|(or|and) (interviewed|worked)|for (\w+ ){0,3}(jobs?|positions?|roles?|employment|openings?|opportunit\w*|internships?|work))\b)/i,
  salary: /\b(last year|lowest|refuse|did you (make|earn))\b|\bworkers'? comp|\b(comfortable|align|agree|acceptable)\b|\bexperience (with|in)\b|\btools?\b|\banalysis\b|\badministration\b|\b(gbp|eur|cad|aud|inr)\b|[£€₹]/i,
  start_date: /\blicens\w*|\b(18|eighteen)\b|\bend date\b|\b(start date|started)\b.{0,30}\b(current|previous|last|most recent)\b|\b(current|previous|last|most recent)\b.{0,30}\bstart date\b|\binterview|\b(shifts?|weekends?|evenings?|nights?|overtime|holidays?|hours|schedule|travel)\b|\bschool\b|\bdegree\b/i,
};

const ASKS_A_DETAIL = /\b(?:number|no\.|state(?! of\b)|state of issu\w*|dates?|expir\w*|type|level|class|names?|reason|department|location|which|days|percent\w*|list|describe|explain|relationship)(?!\w)|#/i;
/** Words a question answered with Yes or No opens with, here or after a comma ("If hired, will you…"). */
const YES_NO_OPENING = /(?:^|[,.;:!?]\s*)\W*(?:are|is|do|does|did|have|has|had|can|could|will|would|may|were|was|i|we)\b/i;

/** "I have never been employed by…", "I do not require…": the usual answer would say the opposite. Only about the person ("we do not sponsor" is fine). */
const NEGATED =
  /\bnever\b|\bi (am|do|have|will|would|can) ?not\b|\b(are|do|have|will|would|can) you not\b|\bi (don|won|can|haven|wouldn)['’]t\b|\b(aren|don|won|haven|can|couldn|wouldn)['’]t you\b/i;
/**
 * Words that turn a question around: "Are you ineligible to work…?", "Would you refuse to relocate?", "Is travel a problem?",
 * "opt out of texts". Read in the question alone, not in the employer's notes around it.
 */
const TURNED_AROUND =
  /\b(ineligible|unauthori[sz]ed|unwilling|unable|illegal(ly)?|oppos(e|ed|ing)|refus(e|es|ing|al)|declin(e|es|ing)|revok(e|es|ing)|withdraw(ing)?|lack(s|ing)?|den(y|ied)|barred|prohibited|no longer|lost|dismissed|opt(ing)?[- ]out|prefer not|not wish|not want|not active|have no)\b|\bobject to\b|\b(an?|any) (problem|issue|obstacle|barrier)s?\b|\bbe difficult\b|\bdifficulty\b|\bdeal-?breaker|\bare you without\b|\blimited( in any way)?\s*\?/i;
/**
 * A Yes that would mean trouble: "Is there anything preventing you from working on site?", "Any concerns about a background
 * check?", "Would you mind a hybrid schedule?", "Would you rather work remotely?". Not "authorized without any restrictions".
 */
const YES_IS_TROUBLE =
  /\b(any|anything|something|reasons?)\b[^?]{0,60}\b(prevent\w*|preclud\w*|keep(s|ing)? you|stop(s|ping)? you|hinder\w*|prohibit\w*|interfer\w*|(could|would|can|may|might|will) ?not|can't|couldn't|wouldn't)\b|(?<!\bwithout )\b(any|have|has|subject to)\b (?!no\b)(\w+ ){0,3}(concerns?|objections?|reservations?|hesitations?|restrictions?|limitations?|limits)\b|\b(do|would|will) you (\w+ )?(mind|avoid|dislike|reject|rather|leave if)\b|\b(hesitant|reluctant|uncomfortable|unavailable|withhold)\b|\bis it (false|untrue)\b/i;
/** The sentences that ask; the whole label when none ends in a question mark. */
const asking = (label: string): string => (label.replace(/\b(?:[a-z]\.){2,}/gi, (m) => m.replaceAll('.', '')).match(/[^.?!]*\?/g) ?? [label]).join(' ');
/** "Is your work authorization temporary / pending / tied to one employer?": not whether they may work. */
const AUTHORIZATION_LIMITED = /\b(temporary|pending|time[- ]limited|conditional (up)?on|tied to|end date|end on|still applying|waiting (on|for)|anyone|household)\b/i;
const MAY_WORK = /\b(authori[sz]ation|authori[sz]ed|(right|permission|permitted|eligible|eligibility) to work|work permit)\b/i;
const NONE_NEEDED = /\b(without|no|not|never|don['’]?t|won['’]?t)\b[^?]*\b(sponsor\w*|visas?)\b/i;
/**
 * "Do you have unrestricted authorization to work in the US? We do not provide visa sponsorship." The sponsorship is only the
 * employer's note: someone who needs none says Yes, and the No of "do you need sponsorship" would rule them out. Null for any other question.
 */
function mayWorkUnaided(f: FormField, c: AnswerContext): Answer | null {
  const asked = asking(f.label);
  if (!asked.includes('?') || !MAY_WORK.test(asked) || /\byou\b[^?]{0,60}\b(require|need)/i.test(asked)) return null;
  if (/\b(sponsor\w*|visas?)\b/i.test(asked) && !NONE_NEEDED.test(asked)) return null;
  const w = answersOf(c.config).work_authorization;
  const plain = !AUTHORIZATION_LIMITED.test(asked) && !/\b(expir\w*|restrictions?|restricted|limits?|limited|limitations?|conditions?|lost|denied)\b/i.test(asked);
  if (!plain || !w.authorized_to_work_in_us || w.requires_sponsorship_now_or_future !== false)
    return { kind: 'unknown', reason: 'asks whether you may work here, not whether you need sponsorship', key: 'work_authorization' };
  return yesNo(f, true, 'work_authorization');
}
/** "You do not need sponsorship": the need itself is denied. Not "you will not be considered if you need it", nor "if you don't need it, say No". */
const NEED_DENIED = /(?<!\bif )\byou (?:(?:will|do|would|are|now|currently) )*(?:not|never|won't|don't|wouldn't)\b(?:(?!\bif\b)[^.?!]){0,40}\b(?:require|requiring|need|needing)\b/i;
const ASKS_TO_CONFIRM = /\b(confirm|verify|certify|attest|affirm|acknowledge|agree)\b|\bis (this|that|it) (correct|true|accurate|right)\b/i;
/** "Would you accept the job without visa sponsorship?", "If we cannot sponsor a visa, would you still be interested?": a Yes means they need none. */
const FINE_WITHOUT_SPONSOR = /^(?=.*\bsponsor)(?=.*\b(accept|take|comfortable|okay|ok|interested|withdraw|keep|proceed|continue|consider)\b)(?=.*\b(without|no|not|cannot|can['’]t|lack)\b)(?!.*\b(require|need)\b)/i;
/** "Do you require us to sponsor a visa, or are you a US citizen?" can't be answered with one Yes. */
const TWO_AT_ONCE = /\bsponsor\w*\b[^?]*\bor (are|do|can|have) you\b[^?]{0,40}\b(citizen|green card|permanent resident|authori[sz]ed|eligible)/i;
/** "Do you have an email address?", "Can we text your phone?": a yes or no, not the address or the number itself. */
const ASKS_YES_OR_NO = /^\W*(is|are|was|were|do|does|did|has|have|can|could|may|will|would|should) (you|your|we|i|this|it|there)\b(?!.*\b(provide|share|list|enter|tell|give|state|specify|include|confirm|add|have your|what|which|if (so|yes))\b)/i;
const OWN_WORDS = new Set(['email', 'phone', 'phone_and_email', 'full_name', 'first_name', 'last_name', 'salary']);
const YES_NO_RULES = new Set([
  'plan_remote', 'work_without_sponsorship', 'sponsorship', 'work_authorization', 'relocate', 'onsite', 'over_18', 'background_check', 'drug_screen', 'non_compete',
  'drivers_license', 'security_clearance', 'travel', 'relative_at_company', 'previously_employed', 'previously_applied', 'over_18_and_authorized', 'referred', 'has_degree', 'has_diploma', 'essential_duties', 'transportation', 'separation_package',
]);
// "Are you prohibited from working here by an agreement?" is what the non-compete answer is about.
const TURNABLE = new Set([...[...YES_NO_RULES].filter((k) => k !== 'non_compete'), 'consent', 'text_messages', 'marketing_opt_in', 'start_date']);

/**
 * Setup asks these about the US ("authorized to work in the US", a salary in dollars). On a job in Toronto,
 * "Are you authorized to work in the country where this job is located?" is another question.
 */
const US_ONLY_RULES = new Set(['over_18_and_authorized', 'work_without_sponsorship', 'sponsorship', 'work_authorization', 'relocate', 'onsite', 'salary']);
function asksAboutAnotherCountry(key: string, label: string, places: string[] | undefined): boolean {
  if (!US_ONLY_RULES.has(key)) return false;
  if (countryOf([label]) === 'intl') return true;
  const job = countryOf((places ?? []).flatMap((p) => p.split(/[;|•\n]/)).filter((p) => p.trim()));
  return (job === 'intl' || job === 'mixed') && !namesUs(label);
}

/** "in our Austin office", "to Denver": a place named in a question. Days and the office itself aren't places. */
const NAMED_PLACE = /\b(?:in|at|to|from|near|our|the|of)\s+(?!(?:The|Our|Office|Headquarters|Person|Company|Mon|Tues?|Wed|Thu|Thurs?|Fri|(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)days?)\b)[A-Z][a-z]+|\b(?:NYC|SF|DC)\b/;
/** A posting's place that gives no city to travel to. */
const NO_CITY = /^\W*((fully |100% )?remote|hybrid|on-?site|in[- ]office|anywhere|nationwide|multiple locations|full[- ]time|united states( of america)?|usa?|u\.s\.(a\.)?|[-–—,()/\s])+\W*$/i;

/**
 * Setup's "accepts on-site or hybrid" is about work they can get to. Is this question about an office somewhere
 * else, going by the place it names, or else by where the posting says the job is?
 */
function awayFromHome(label: string, places: string[] | undefined, c: BotConfig): boolean {
  const { city, state } = c.profile.current_location;
  const plain = (x: string) => ` ${x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
  // A nearby city is in the home state unless it names its own: "Hoboken, NJ" for someone in New York.
  const cities = [city, ...c.targets.locations.metro.cities]
    .map((x) => /^(.*?)(?:,\s*([A-Za-z]{2}))?\s*$/.exec(x)!)
    .map(([, name, own]) => ({ name: plain(name!), state: (own ?? state).trim().toUpperCase() }))
    .filter((x) => x.name.trim());
  const near = (place: string) => {
    const states = statesIn(place);
    return cities.some((x) => (!states.length || states.includes(x.state)) && plain(place).includes(x.name));
  };
  if (near(label)) return false;
  if (statesIn(label).length || NAMED_PLACE.test(label)) return true;
  const offices = (places ?? []).flatMap((p) => p.split(/[;|•\n]| \/ | or /)).filter((p) => p.trim() && !NO_CITY.test(p));
  return offices.length > 0 && !offices.some(near);
}

/** Answers setup can hold, as a person would name them. */
const IN_SETUP: Record<string, string> = {
  address: 'your street address', zip: 'your ZIP code', salary: 'the pay you expect', how_did_you_hear: 'how you heard about the job',
  previously_employed: 'whether you worked for them before', essential_duties: 'whether you can do the essential duties', transportation: 'whether you have reliable transportation',
  drivers_license: "whether you have a driver's license", security_clearance: 'whether you hold a clearance', travel: 'whether you would travel',
  drug_screen: 'whether a drug screen is OK', non_compete: 'whether a non-compete binds you', relative_at_company: 'whether a relative works there', linkedin: 'your LinkedIn page',
  over_18: 'whether you are 18 or older', over_18_and_authorized: 'whether you are 18 or older', background_check: 'whether a background check is OK', relocate: 'whether you would relocate',
  onsite: 'whether you work on site', start_date: 'how much notice you give',
};
/** What to add in setup so this question is answered next time. Null when setup has nothing for it. */
export function addInSetup(answer: Answer): string | null {
  return answer.kind === 'unknown' && answer.key && /^no .+ (in answers\.yaml|on file)$/.test(answer.reason) ? (IN_SETUP[answer.key] ?? null) : null;
}

/** Every option is a plain Yes or No, so a name, a title or a number can't be the answer. */
const onlyYesNo = (f: FormField) => !!f.options?.length && f.options.every((o) => YES.test(o) || NO.test(o));

/** The question as it is matched: links, curly quotes, numbering and "(optional)" say nothing about what is asked. */
function plainLabel(label: string): string {
  return label
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[\u200b-\u200d\u2060\ufeff]/g, '')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .replace(/^(legal|home|current|mailing|permanent) address - (?=\S)/i, '')
    .replace(/^[\s*•]*(\d{1,2}[.)]\s+)?/, '')
    .replace(/[\s*:]*(\((optional|required)\))?[\s*:]*$/i, '')
    .trim();
}

const LIVES_THERE = /\b(?:are|do) you\b[^.?!]{0,30}\b(?:located (?:in|near|within|to)|based in|live (?:in|near|within)|local to|resid(?:e|ing) in|within (?:a )?(?:\w+ )?commut\w*)\b/i;
const OR_WOULD_MOVE = /\b(?:willing|open|able|like|consider\w*|would you|can you)\b[^.?!]{0,30}\breloc|\bor relocat|^if you\b/i;
const OPTION_LIVES_THERE = /\b(?:i (?:currently |already )?(?:live|reside)|i am (?:currently |already )?(?:located|based|local)|local to|currently (?:live|reside|located|based))\b/i;

/** The answer claims they live near an office that neither the question nor the posting places in their own area. */
function saysTheyLiveThere(label: string, answer: Answer, ctx: AnswerContext): boolean {
  if (!('value' in answer) || NO.test(String(answer.value)) || answer.value === false) return false;
  const claims = OPTION_LIVES_THERE.test(String(answer.value)) || (LIVES_THERE.test(label) && !OR_WOULD_MOVE.test(label));
  if (!claims) return false;
  if (awayFromHome(label, ctx.places, ctx.config)) return true;
  const said = [label, ...(ctx.places ?? [])].join(' ').toLowerCase();
  const { city } = ctx.config.profile.current_location;
  return ![city, ...ctx.config.targets.locations.metro.cities].some((c) => said.includes(c.replace(/,.*/, '').trim().toLowerCase()));
}

export function answerField(asked: FormField, ctx: AnswerContext): Answer {
  if (asked.splitPart) {
    const weeks = answersOf(ctx.config).availability?.notice_period_weeks;
    return partAnswer({ ...asked, splitPart: asked.splitPart }, ctx.config.profile.contact.phone, weeks === undefined ? null : firstDay(weeks, ctx.now ?? new Date()));
  }
  const label = plainLabel(asked.label);
  const field = { ...asked, label };
  if (TWO_AT_ONCE.test(label)) {
    const reason = 'asks two things at once';
    return field.required ? { kind: 'unknown', reason, key: 'sponsorship' } : { kind: 'skip', reason, key: 'sponsorship' };
  }
  const status = usStatusAnswer(field, answersOf(ctx.config).work_authorization?.us_status);
  if (status) return status;
  const clearance = noClearanceAnswer(field, answersOf(ctx.config).legal?.active_security_clearance);
  if (clearance) return clearance;
  const at = ctx.config.profile?.current_location;
  const parts = at ? namedParts(field, at) : null;
  if (parts) return parts;
  // Their own city, or one they said they could commute to: a fact setup holds.
  const nearby = ctx.config.targets?.locations?.metro?.cities ?? [];
  if (at && livesNear(label, { city: at.city, state: at.state, nearby }, ctx.places) === 'yes') {
    const accepts = answersOf(ctx.config).work_arrangement?.accepts ?? [];
    const daily = /\b(5|five) days|every ?day|(fully|100%|full[- ]time) (on-?site|in[- ]office|in[- ]person)/i.test(label);
    if (!COMES_IN.test(label) || accepts.includes('onsite') || (accepts.includes('hybrid') && !daily)) return yesNo(field, true, 'lives_near');
    return field.required ? { kind: 'unknown', reason: 'asks you to come in, and setup does not say you would', key: 'lives_near' } : { kind: 'skip', reason: 'asks you to come in', key: 'lives_near' };
  }
  const rule = RULES.find((r) => r.test.test(label));
  if (!rule) {
    const address = at ? addressInOtherWords(field, at) : null;
    // The street alone when the form has a box for the city.
    if (address?.key === 'full_address') return addressAnswer(field, ctx);
    if (address) return address;
    return field.required
      ? { kind: 'unknown', reason: 'question not covered by answers.yaml' }
      : { kind: 'skip', reason: 'optional, not covered by answers.yaml' };
  }
  const reversed = TURNABLE.has(rule.key) && (TURNED_AROUND.test(asking(label)) || YES_IS_TROUBLE.test(asking(label)) || (rule.key === 'work_authorization' && AUTHORIZATION_LIMITED.test(asking(label))) || (rule.key === 'sponsorship' && FINE_WITHOUT_SPONSOR.test(asking(label))));
  const yesOrNo = OWN_WORDS.has(rule.key) && ASKS_YES_OR_NO.test(label);
  // "Driver's license number", "Name of relative employed here": a box to write in, for more than a Yes.
  const detail = label.length <= 90 && YES_NO_RULES.has(rule.key) && !pickable(field) && field.type !== 'checkbox' && ASKS_A_DETAIL.test(label) && !YES_NO_OPENING.test(label);
  if (detail || ASKS_SOMETHING_ELSE[rule.key]?.test(label) || (YES_NO_RULES.has(rule.key) && NEGATED.test(label)) || reversed || yesOrNo) {
    const reason = 'uses familiar words but asks something else';
    return field.required ? { kind: 'unknown', reason, key: rule.key } : { kind: 'skip', reason, key: rule.key };
  }
  let answer = rule.answer(field, ctx);
  // Someone who won't relocate won't relocate abroad either, so that No stands.
  const staysNo = rule.key === 'relocate' && 'value' in answer && NO.test(String(answer.value));
  if ('value' in answer && !staysNo && asksAboutAnotherCountry(rule.key, label, ctx.places)) {
    const reason = 'about work outside the US, and your answers are for the US';
    return field.required ? { kind: 'unknown', reason, key: rule.key } : { kind: 'skip', reason, key: rule.key };
  }
  // Someone who would move can say Yes to an office anywhere; a No to on-site work is a No everywhere.
  if (rule.key === 'onsite' && 'value' in answer && !NO.test(String(answer.value)) && answer.value !== false && answersOf(ctx.config).relocation?.willing_to_relocate !== true && awayFromHome(label, ctx.places, ctx.config)) {
    const reason = 'about on-site work away from your area';
    return field.required ? { kind: 'unknown', reason, key: rule.key } : { kind: 'skip', reason, key: rule.key };
  }
  // Being willing to come, or to move, is not living there already.
  if ((rule.key === 'onsite' || rule.key === 'relocate') && 'value' in answer && saysTheyLiveThere(label, answer, ctx)) {
    const reason = 'would say you already live near that office';
    return field.required ? { kind: 'unknown', reason, key: rule.key } : { kind: 'skip', reason, key: rule.key };
  }
  if (answer.kind === 'text' && pickable(field) && onlyYesNo(field)) {
    const reason = 'a yes/no question, not a text question';
    answer = field.required ? { kind: 'unknown', reason, key: rule.key } : { kind: 'skip', reason, key: rule.key };
  }
  // Text in a drop-down or radio must be one of its options ("Phone type" is not the phone number).
  if (answer.kind === 'text' && pickable(field) && !field.combobox) {
    const wanted = answer.value.trim().toLowerCase();
    const option = field.options?.find((o) => o.trim().toLowerCase() === wanted);
    const reason = 'none of the options is their answer';
    answer = option ? { kind: 'option', value: option, key: answer.key } : field.required ? { kind: 'unknown', reason, key: rule.key } : { kind: 'skip', reason, key: rule.key };
  }
  // A rule that produced text can't tick a box ("Current role" checkbox next to a job-title field).
  if (answer.kind === 'text' && field.type === 'checkbox') {
    answer = field.required ? { kind: 'unknown', reason: 'checkbox, not a text question', key: rule.key } : { kind: 'skip', reason: 'checkbox, not a text question', key: rule.key };
  }
  // A box that must be ticked can't be "left unticked": whether to tick it is theirs to decide.
  if (answer.kind === 'check' && !answer.value && field.required) return { kind: 'unknown', reason: 'must be ticked, and their answer is no', key: rule.key };
  // A rule may produce an option for a select; make sure it exists verbatim.
  if (answer.kind === 'option' && !field.options?.includes(answer.value)) {
    return { kind: 'unknown', reason: `option "${answer.value}" not offered`, key: rule.key };
  }
  return answer;
}
