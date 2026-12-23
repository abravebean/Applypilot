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
  /**
   * A cover letter built from the person's own tailored resume (tailoring/cover-letter.ts). Used only where a
   * form requires one: a cover-letter upload or box, or a required "why are you interested" question.
   */
  coverLetter?: { text: string; body: string; path: string | null };
}

// ---------------------------------------------------------------- answers.yaml access
interface AnswersShape {
  work_authorization: { authorized_to_work_in_us: boolean; requires_sponsorship_now_or_future: boolean };
  compensation?: { expected_annual_salary_usd?: number; answer_only_if_required?: boolean };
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
  consent?: { data_processing?: boolean };
  /** Exactly as the resume states it; unset means education questions go to the person. */
  education?: { school?: string; degree?: string; discipline?: string };
}
const answersOf = (c: BotConfig) => c.answers as unknown as AnswersShape;

// ---------------------------------------------------------------- option helpers
const YES = /^\s*yes\b/i;
const NO = /^\s*no\b(?! (answer|response|preference)\b)/i;
const DECLINE = /decline|prefer not|don['’]?t wish|(do not|don['’]?t) want to (answer|disclose|say|share|self)|do not wish|not wish to|not to (answer|disclose|self)|choose not|rather not/i;

function yesNo(field: FormField, yes: boolean | undefined, key: string): Answer {
  if (yes === undefined) return { kind: 'unknown', reason: `no "${key}" in answers.yaml`, key };
  if (field.type === 'checkbox' && !field.group) return { kind: 'check', value: yes, key };
  if (pickable(field)) {
    // "Yes, I'm a citizen" and "Yes, on a visa" are different answers: which one is the person's to say.
    const fits = (field.options ?? []).filter((o) => (yes ? YES : NO).test(o));
    if (fits.length > 1) return { kind: 'unknown', reason: `more than one ${yes ? 'Yes' : 'No'} option`, key };
    const option = fits[0];
    return option ? { kind: 'option', value: option, key } : { kind: 'unknown', reason: `no ${yes ? 'Yes' : 'No'} option`, key };
  }
  return { kind: 'text', value: yes ? 'Yes' : 'No', key };
}

/** "2-3", "2 - 3 years", "6+", "Less than 1", "1 to 3", "$80,000 - $100,000", "80k-100k" → [lo, hi]. */
export function parseRange(option: string): [number, number] | null {
  const nums = [...option.replace(/,/g, '').matchAll(/(\d+(?:\.\d+)?)\s*(k)?/gi)].map((m) => Number(m[1]) * (m[2] ? 1000 : 1));
  if (nums.length === 0) return null;
  if (/less than|under|<|fewer than/i.test(option)) return [0, nums[0]!];
  if (/\+|or more|and above|over|more than/i.test(option) && nums.length === 1) return [nums[0]!, Infinity];
  if (nums.length >= 2) return [nums[0]!, nums[1]!];
  return [nums[0]!, nums[0]!];
}

/** Hourly/monthly pay, or what they earn or earned: not their yearly expected salary. */
const SALARY_OTHER_PERIOD_OR_PAST = /hour|monthly|per month|weekly|daily|current|present|previous|last (salary|job|position)|\bprior\b/i;
/** A text box asking for a range or a minimum/maximum: one number would not answer it. */
const SALARY_RANGE_TO_ENTER = /\brange\b|minimum|maximum|\bmin\b|\bmax\b|\bfrom\b.*\bto\b/i;

function pickRange(field: FormField, value: number, key: string): Answer {
  const ranges = (field.options ?? []).map((o) => [o, parseRange(o)] as const);
  // A range that holds the value, else one whose whole-number top covers it ("1-3" for 3.5 when the next is "4-6").
  const option =
    ranges.find(([, r]) => r !== null && value >= r[0] && value <= r[1])?.[0] ??
    ranges.find(([, r]) => r !== null && r[1] !== r[0] && value >= r[0] && value < r[1] + 1)?.[0];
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
    (kind ? options.find((o) => hearKind(o) === kind) : undefined)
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

const isUs = (country: string) => /^(us|usa|u\.s\.a?\.?|united states( of america)?)$/i.test(country.trim());

/** Their home state: the option naming it ("Texas", "TX", "TX - Texas"), or its full name typed. US only. */
function stateAnswer(field: FormField, c: BotConfig): Answer {
  const { state, country } = c.profile.current_location;
  const code = state.trim().toUpperCase();
  const name = STATE_NAMES[code];
  if (!name || !isUs(country)) return { kind: 'unknown', reason: 'no US state on file', key: 'state' };
  const same = (o: string) => {
    const t = o.toLowerCase().replace(/[^a-z]+/g, ' ').trim();
    const [n, k] = [name.toLowerCase(), code.toLowerCase()];
    return t === n || t === k || t === `${k} ${n}` || t === `${n} ${k}`;
  };
  const option = field.options?.find(same);
  if (option) return { kind: 'option', value: option, key: 'state' };
  if (pickable(field) && !field.combobox) return { kind: 'unknown', reason: `no option for ${name}`, key: 'state' };
  return { kind: 'text', value: name, key: 'state' };
}

/** An education answer: the option that names it (e.g. "Bachelor's Degree" for "Bachelor's"), or the text. */
function educationAnswer(field: FormField, value: string | undefined, key: string): Answer {
  if (!value) return field.required ? { kind: 'unknown', reason: `no education.${key} in answers.yaml`, key } : { kind: 'skip', reason: `no education.${key}`, key };
  if (field.combobox) {
    // Type-to-search: the list shown may be only the first page, so a value not in it is searched for.
    const v = value.toLowerCase();
    const option = field.options?.find((o) => o.toLowerCase() === v);
    return option ? { kind: 'option', value: option, key } : { kind: 'text', value, key };
  }
  if (pickable(field)) {
    const v = value.toLowerCase();
    const starts = (field.options ?? []).filter((o) => o.toLowerCase().startsWith(v));
    const option = field.options?.find((o) => o.toLowerCase() === v) ?? (starts.length === 1 ? starts[0] : undefined);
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
  const after = l.match(/experience (?:do you have )?(?:with|in|using|doing|working with|as an?) (.+)$/)?.[1] ?? '';
  const before = l.match(/years of (.+?) experience/)?.[1] ?? '';
  const words = `${before} ${after}`.split(' ').filter((w) => w && !GENERIC_YEARS.has(w));
  return words.join(' ');
}

// ---------------------------------------------------------------- rules (order matters)
type Rule = { key: string; test: RegExp; answer: (f: FormField, ctx: AnswerContext) => Answer };

const RULES: Rule[] = [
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
    // "Why are you interested in working at X?": answered with the cover letter's body (resume facts only),
    // and only when required. Not "why are you leaving", gaps, or anything else that asks for new facts.
    key: 'why_interested',
    test: /^(?!.*\b(leav|left|gap|terminat|fired)).*(why (are you|do you want|would you like|did you apply|do you wish)\b.{0,60}\b(interest|work|join|apply|role|position|company|team|us\b)|what (interests|excites|attracts|draws|motivates) you|why .{0,40}\b(this (role|position|job|opportunity)|our (company|team|firm)))/i,
    answer: (f, ctx) => {
      if (!f.required) return { kind: 'skip', reason: 'optional motivation question', key: 'why_interested' };
      if ((f.type === 'textarea' || f.type === 'text') && ctx.coverLetter) return { kind: 'text', value: ctx.coverLetter.body, key: 'why_interested' };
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
  // contact
  {
    key: 'how_did_you_hear',
    // Before the contact rules: "How did you hear about us? (LinkedIn, our website, a friend…)" is not asking for their LinkedIn.
    test: /how did you (first )?(hear|find out|find (us|this|the|our)|learn (about|of))|where did you (first )?(hear|find|learn) |referral source|^source$/i,
    answer: (f, c) => {
      const h = answersOf(c.config).how_did_you_hear;
      const bucket = c.source === 'google_jobs' ? 'google_jobs' : c.source === 'gmail_alert' ? 'linkedin_alert' : c.source === 'manual' ? 'default' : 'ats_board';
      const wanted = h?.by_source?.[bucket] ?? h?.default;
      if (!wanted) return { kind: 'unknown', reason: 'no how_did_you_hear in answers.yaml', key: 'how_did_you_hear' };
      if (f.type !== 'select' && f.type !== 'radio') return { kind: 'text', value: wanted, key: 'how_did_you_hear' };
      const match = hearOption(wanted, f.options ?? []);
      return match ? { kind: 'option', value: match, key: 'how_did_you_hear' } : { kind: 'unknown', reason: `no option like "${wanted}"`, key: 'how_did_you_hear' };
    },
  },
  {
    // "First and last name" in one box, before the rules for either name alone.
    key: 'full_name',
    test: /\bfirst (name )?(and|&|\+|\/) (legal )?last\b/i,
    answer: (f, c) => text(`${c.config.profile.contact.legal_first_name} ${c.config.profile.contact.legal_last_name}`, 'full_name', f),
  },
  { key: 'first_name', test: /first name|given name|legal first/i, answer: (f, c) => text(c.config.profile.contact.legal_first_name, 'first_name', f) },
  { key: 'last_name', test: /last name|surname|family name|legal last/i, answer: (f, c) => text(c.config.profile.contact.legal_last_name, 'last_name', f) },
  { key: 'preferred_name', test: /preferred (first )?name|nickname/i, answer: (f, c) => text(c.config.profile.contact.preferred_name, 'preferred_name', f) },
  {
    key: 'full_name',
    test: /^\s*(full |legal )?name\b(?! of (?!(the )?(applicant|candidate)\b))|your name|full (legal )?name|legal name/i,
    answer: (f, c) => text(`${c.config.profile.contact.legal_first_name} ${c.config.profile.contact.legal_last_name}`, 'full_name', f),
  },
  { key: 'email', test: /e-?mail/i, answer: (f, c) => text(c.config.profile.contact.email, 'email', f) },
  { key: 'phone', test: /phone|mobile|cell/i, answer: (f, c) => text(c.config.profile.contact.phone, 'phone', f) },
  { key: 'linkedin', test: /linkedin/i, answer: (f, c) => text(c.config.profile.contact.linkedin_url, 'linkedin', f) },
  { key: 'github', test: /github/i, answer: (f, c) => text(c.config.profile.contact.github_url, 'github', f) },
  { key: 'website', test: /portfolio|personal (web)?site|website/i, answer: (f, c) => text(c.config.profile.contact.portfolio_url ?? c.config.profile.contact.github_url, 'website', f) },
  {
    key: 'position_applied',
    test: /(what|which) (full[- ]time )?(job|position|role)\(?s?\)? (are you|you are) applying|position applied for|job title applying/i,
    answer: (f, c) => text(c.jobTitle, 'position_applied', f),
  },
  {
    key: 'country',
    test: /^country$|^country of residence$|(which|what|select the) country (where |in which |do )?you (currently )?(reside|live)|country (where|in which) you (currently )?(reside|live)/i,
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
    key: 'state',
    test: /^(current |home )?state( ?\/ ?(province|region))?( of residence)?$|^(in )?(what|which) (u\.?s\.? )?state (do|are) you (currently |presently )?(reside|live|located|based|residing|living)( in)?\s*\??$/i,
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
    test: /^(current )?location( \(city(, state)?\))?$|^(what is |please (list|enter|provide) )?your current (location|city( and state|, state)?)\s*\??$|^where do you (currently )?(live|reside)\s*\??$|^(current )?city$|^city,? state$|where are you (currently )?(located|based)|(what|which) city( and state)? (do )?you (currently )?(reside|live)|city and state (do )?you (currently )?(reside|live)/i,
    // A plain "City" box usually has "State" beside it. A type-to-search one needs the state to tell cities apart.
    answer: (f, c) => {
      const { city, state } = c.config.profile.current_location;
      return text(/^(current )?city$/i.test(f.label.replace(/[\s*]+$/, '')) && !f.combobox ? city : `${city}, ${state}`, 'location', f);
    },
  },
  {
    key: 'current_company',
    test: /^(?!.*\bwhy\b)(.*((current|present|most recent)( or (most recent|previous|last|former))? (company|employer)|present employer))/i,
    answer: (f, c) => text(latestRole(c, f.label)?.company, 'current_company', f),
  },
  {
    key: 'current_title',
    test: /^(?!.*\bwhy\b)(.*((current|most recent)( or (most recent|previous|last|former))? (job )?title|current (role|position)))/i,
    answer: (f, c) => text(latestRole(c, f.label)?.title, 'current_title', f),
  },
  // screening: sponsorship before authorization ("authorized ... without sponsorship")
  {
    // Asked the other way round: "able to work ... WITHOUT sponsorship?" is Yes for someone who needs none.
    key: 'work_without_sponsorship',
    // Only when the question itself asks it; "require sponsorship? (select No if you can work without it)" is the usual question.
    test: /^(?!.*\b(require|need)s?\b.{0,60}sponsor).*\b(able|authori[sz]ed|eligible|permitted|can you|could you)\b.{0,80}without (any |the )?(need (for|of) |requiring |needing )?(visa |employer |employment )?sponsorship/i,
    answer: (f, c) => {
      const needs = answersOf(c.config).work_authorization.requires_sponsorship_now_or_future;
      return yesNo(f, typeof needs === 'boolean' ? !needs : undefined, 'work_without_sponsorship');
    },
  },
  {
    key: 'sponsorship',
    test: /(require|need|will you).{0,60}sponsor|sponsorship (is |will be )?required|visa sponsorship|\b(require|need)\b.{0,40}\b(visa|immigration) (support|assistance)\b/i,
    answer: (f, c) => yesNo(f, answersOf(c.config).work_authorization.requires_sponsorship_now_or_future, 'sponsorship'),
  },
  {
    key: 'work_authorization',
    test: /authori[sz]ed to work|work authori[sz]ation|eligible to work|legally eligible for (employment|work)|eligible for (employment|work) in the (us|u\.s|united states)\b|legally (able|permitted) to work|right to work/i,
    answer: (f, c) => yesNo(f, answersOf(c.config).work_authorization.authorized_to_work_in_us, 'work_authorization'),
  },
  {
    key: 'relocate',
    test: /relocat/i,
    answer: (f, c) => {
      const willing = answersOf(c.config).relocation?.willing_to_relocate;
      // "Do you live in Denver, or would you relocate?": No is wrong for someone who already lives there.
      if (willing === false && /\b(live|living|reside|located|based|local|commut\w*)\b/i.test(f.label)) return { kind: 'unknown', reason: 'asks where they live as well as relocating', key: 'relocate' };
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
    test: /18 years|\b18 (or|and) (older|over|above)\b|age of 18|at least 18|over 18|are you (under|younger than) 18/i,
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
    key: 'relative_at_company',
    // About a person ("a relative employed by", "related to anyone who works"), never "experience related to test work".
    test: /\b(relatives?|family members?)\b.{0,80}\b(employ|work)|\brelated to (anyone|someone|any(one)? (current )?employees?|an? (current )?employee)\b/i,
    answer: (f, c) => yesNo(f, answersOf(c.config).legal?.relative_employed_by_company, 'relative_at_company'),
  },
  {
    key: 'previously_employed',
    test: /(previously|ever|formerly) (been )?(employed|worked) (for|at|by)|former employee/i,
    answer: (f, c) => yesNo(f, answersOf(c.config).legal?.previously_employed_by_company, 'previously_employed'),
  },
  {
    key: 'previously_applied',
    test: /(previously|ever) applied|\bhave you applied (to|at|with) .{1,40} (before|previously|in the past)\s*\??$/i,
    answer: (f, c) => yesNo(f, answersOf(c.config).legal?.previously_applied_to_company, 'previously_applied'),
  },
  {
    key: 'salary',
    test: /salary|compensation|pay (expectation|range|requirement)|desired pay|expected (pay|wage)/i,
    answer: (f, c) => {
      const comp = answersOf(c.config).compensation;
      const value = comp?.expected_annual_salary_usd;
      if (!f.required && comp?.answer_only_if_required !== false) return { kind: 'skip', reason: 'optional salary left blank', key: 'salary' };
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
    test: /^(?!.*\b(month|year)\b)(date available( to (start|work)| for work)?\W*$|.*(start date|when can you start|available to start|availability|notice period|how (much|many weeks['’]?)( of)? notice|when (is the earliest (date )?(that )?you|(would|could|will|can) you)( \w+){0,4} start( work(ing)?)?( (with us|this (role|job|position)))?\s*\??$))/i,
    answer: (f, c) => {
      const a = answersOf(c.config).availability;
      if (f.type === 'date') return { kind: 'unknown', reason: 'start date needs a calendar date', key: 'start_date' };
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
      if (f.type === 'number') {
        return years === undefined ? { kind: 'unknown', reason: 'no years in answers.yaml', key: 'years_experience' } : { kind: 'text', value: String(Math.floor(years)), key: 'years_experience' };
      }
      if (pickable(f) && years !== undefined) return pickRange(f, years, 'years_experience');
      return text(e?.years_qa_text, 'years_experience', f);
    },
  },
  // education: only what answers.yaml says, which is copied from the resume
  { key: 'school', test: /^(school|university|college|school name|name of (school|university|college))$/i, answer: (f, c) => educationAnswer(f, answersOf(c.config).education?.school, 'school') },
  { key: 'degree', test: /^(degree|degree type|education level|level of education|(what is (your|the) )?highest (level of )?(degree|education)( level)?( (you have |you['’]ve )?(earned|completed|obtained|achieved|attained))?)\s*\??$/i, answer: (f, c) => educationAnswer(f, answersOf(c.config).education?.degree, 'degree') },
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
  /\b(manager|supervisor|references?|referr\w*|referred|emergency|spouse|parents?|guardian|maiden|former|previous|experience|campaigns?|marketing|describe|tell us|testing|culture|projects?)\b/i;
/** How a name is said, or the name of a company or school: not what they are called. */
const NOT_THEIR_NAME = new RegExp(`${NOT_THEIR_CONTACT.source}|\\b(pronounc\\w*|pronunciation|phonetic\\w*|company|employer|business|organi[sz]ation|school|university|college)\\b`, 'i');
/** About the phone, not its number. A number asked "with country code" is still the number. */
const NOT_THEIR_NUMBER = new RegExp(`${NOT_THEIR_CONTACT.source}|\\bext(ension)?\\b|\\bcarrier\\b|\\bprovider\\b|\\b(best|preferred) (time|day)|\\btime to (call|reach)|\\b(phone|mobile|cell) (country|area) code`, 'i');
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
  first_name: NOT_THEIR_NAME,
  last_name: NOT_THEIR_NAME,
  full_name: NOT_THEIR_NAME,
  email: NOT_THEIR_CONTACT,
  phone: NOT_THEIR_NUMBER,
  linkedin: new RegExp(`${NOT_THEIR_CONTACT.source}|\\b(learning|recruiter)\\b`, 'i'),
  github: /\b(experience|describe|tell us|projects?|actions)\b/i,
  website: /\b(which|where|hear|see|saw|found|built|build|previous|employer|company|experience|describe|tell us)\b/i,
  // They were asked about their job, not for its name.
  current_company: /\b(leav\w*|left|reason|like|say|contact|describe|tell us|does|do you|are you|start\w*|salary|manager|supervisor|related)\b/i,
  current_title: /\b(leav\w*|left|reason|like|describe|tell us|does|do you|are you|start\w*|salary|responsibilit\w*|duties|related)\b/i,
  // answers.yaml covers the US only.
  work_authorization: new RegExp(`${OTHER_COUNTRY.source}|\\b(not|un)[- ]?authori[sz]ed\\b`, 'i'),
  work_without_sponsorship: OTHER_COUNTRY,
  sponsorship: new RegExp(`${OTHER_COUNTRY.source}|\\b(do|are) you (understand|acknowledge|aware|open|willing|comfortable)\\b|\\bever (required?|needed?|been)\\b|\\brelocat|\\b(authori[sz]ed|eligible)\\b.{0,80}(\\?|\\band\\b).{0,60}\\b(require|need)\\b`, 'i'),
  plan_remote: /\b(outside|abroad|overseas|international\w*|another (country|state))\b/i,
  relocate: /\b(require|need|want|expect|request|seeking)\b.{0,30}\brelocat|\bown (expense|cost)|\bhave you (ever |previously )*relocated/i,
  onsite: /\b(unable|not able|cannot|can['’]?t)\b|\b(require|need|prefer)\b.{0,30}\b(hybrid|remote|on-?site)/i,
  over_18: /\b18 (years|yrs)['’]? (of )?(\w+ )?experience|\b18 months|\b(19|21)\b/i,
  background_check: /convict|felon|misdemeanor|\bpl(ed|ead)\b|\bfail|\brefus|\b(come|show) up\b|\bappear\b|\breveal|\banything\b|\bhave you (ever )?(been|had)\b/i,
  drug_screen: /\bfail|\brefus|\bpositive\b|\bever\b/i,
  non_compete: /\b(willing|comfortable|agree to|sign|free (of|from)|not (bound|subject|under))\b/i,
  drivers_license: /\b(commercial|cdl|class [a-c]|suspend\w*|revok\w*|expired|ever|clean|record|insur\w*|transportation|vehicle|car|endorsements?)\b/i,
  security_clearance: /\b(inactive|expired|lapsed|require|ever|previous\w*|past)\b/i,
  travel: /\b([5-9]\d|100) ?(%|percent)|\binternational|\boverseas|\babroad/i,
  relative_at_company: /\bwork(s|ing)? in (?!(our|this|the) )/i,
  // About this company, not an employer of some kind.
  previously_employed: /\b(for|at|by) (a|an|another)\b|\b(competitors?|government|federal|start-?up)\b/i,
  previously_applied: /\bapplied\b(?!\s*\??$)(?! (to|at|with|here|before|in the past|previously|(or|and) (interviewed|worked)|for (\w+ ){0,3}(jobs?|positions?|roles?|employment|openings?|opportunit\w*|internships?|work))\b)/i,
  salary: /\bexperience (with|in)\b|\btools?\b|\banalysis\b|\badministration\b|\b(gbp|eur|cad|aud|inr)\b|[£€₹]/i,
  start_date: /\b(start date|started)\b.{0,30}\b(current|previous|last|most recent)\b|\b(current|previous|last|most recent)\b.{0,30}\bstart date\b|\binterview|\b(shifts?|weekends?|evenings?|nights?|overtime|holidays?|hours|schedule|travel)\b|\bschool\b|\bdegree\b/i,
};

/** "I have never been employed by…", "I do not require…": the usual answer would say the opposite. Only about the person ("we do not sponsor" is fine). */
const NEGATED =
  /\bnever\b|\bi (am|do|have|will|would|can) ?not\b|\b(are|do|have|will|would|can) you not\b|\bi (don|won|can|haven|wouldn)['’]t\b|\b(aren|don|won|haven|can|couldn|wouldn)['’]t you\b/i;
const YES_NO_RULES = new Set([
  'plan_remote', 'work_without_sponsorship', 'sponsorship', 'work_authorization', 'relocate', 'onsite', 'over_18', 'background_check', 'drug_screen', 'non_compete',
  'drivers_license', 'security_clearance', 'travel', 'relative_at_company', 'previously_employed', 'previously_applied',
]);

/**
 * Setup asks these about the US ("authorized to work in the US", a salary in dollars). On a job in Toronto,
 * "Are you authorized to work in the country where this job is located?" is another question.
 */
const US_ONLY_RULES = new Set(['work_without_sponsorship', 'sponsorship', 'work_authorization', 'relocate', 'onsite', 'salary']);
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

/** Every option is a plain Yes or No, so a name, a title or a number can't be the answer. */
const onlyYesNo = (f: FormField) => !!f.options?.length && f.options.every((o) => YES.test(o) || NO.test(o));

export function answerField(field: FormField, ctx: AnswerContext): Answer {
  const label = field.label.replace(/\s*\*\s*$/, '').trim();
  const rule = RULES.find((r) => r.test.test(label));
  if (!rule) {
    return field.required
      ? { kind: 'unknown', reason: 'question not covered by answers.yaml' }
      : { kind: 'skip', reason: 'optional, not covered by answers.yaml' };
  }
  if (ASKS_SOMETHING_ELSE[rule.key]?.test(label) || (YES_NO_RULES.has(rule.key) && NEGATED.test(label))) {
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
