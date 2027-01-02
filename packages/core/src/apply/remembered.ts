import { countryOf } from '../config/places.ts';
import { isPast, isSchoolFact, pastDetail, pastLabel, stateAsCounty, type Past } from './past.ts';
import type { Answer, FormField } from './questions.ts';

/**
 * Answers the person gave to questions their setup doesn't cover, kept on their computer and used again only for
 * the same question, word for word. Nothing is inferred: another wording, or a list without that option, is a
 * question for the person again.
 */
export interface Remembered {
  /** The question as the form wrote it. */
  label: string;
  value: string;
  /** ISO date it was saved. */
  at: string;
  /** A correction: what setup answered when they changed it. Used while setup still says that. */
  instead?: string;
  /** About one past job or school only. */
  past?: Past;
}
/** By `questionKey`. */
export type RememberedAnswers = Record<string, Remembered>;

export const MAX_REMEMBERED = 300;
/** A long written answer still fits; anything longer is a letter, not an answer. */
export const MAX_ANSWER = 1500;
const MAX_QUESTION = 400;

/** The question without case, punctuation or a "required" star, so "Do you own a car? *" is "do you own a car". */
export const questionKey = (label: string) => label.toLowerCase().replace(/[^\p{L}\p{N}+#$%]+/gu, ' ').trim();

/** The answer depends on the company, the job or the day, so it would be wrong on the next form. */
const DEPENDS_WORDS =
  /\b(here|this|these|our|ours|us|we|why|role|position|company|team|office|today|date|when|start|available|availability|salary|compensation|pay|rate|wages?|earn\w*|income|hourly|bonus|commission|refer\w*|hear|interview\w*|applied|appl(y|ying)|title|employer|supervisor|leaving|cover letter|additional|anything else|comments?|message|notes?)\b/i;
/** "The US" is a country, not the people asking. */
const DEPENDS = { test: (label: string): boolean => DEPENDS_WORDS.test(label.replace(/\b(?:the|in|outside|within) US\b/g, 'the United States')) };
/** Means nothing without the question before it ("If yes, please explain"). */
const FOLLOW_UP = /^\s*(if|when)\b|\b(explain|specify|elaborate|details|above|previous question|selected)\b/i;
/** Private, or a promise to be made each time. */
const NEVER_WORDS =
  /\b(how old|born|(?<!react )native|social(?! (work\w*|media))|maiden|ein|tin|alien|uscis|ids?|dui|dwi|misdemeanou?rs?|guilty|no contest|probation|parole|incarcerat\w*|jail|prison|charged|offen[cs]es?|background check|bankrupt\w*|credit|debts?|garnish\w*|public assistance|unemployment|welfare|tobacco|nicotine|smok\w*|vap(e|ing)|alcohol|diagnos\w*|conditions?|limitations?|restrictions?|impairments?|rehab\w*|recovery|covid|allerg\w*|mental|workers['’]? comp\w*|height|weight|married|marriage|dependents?|kids?|parents?|church|faith|politic\w*|voter?|trib(e|al)|ancestry|armed forces|national guard|active duty|union|gender|sex|sexual\w*|transgender|race|racial|ethnic\w*|hispanic|latin\w*|veteran|military|disab\w*|religio\w*|pronouns?|marital|pregnan\w*|age|birth\w*|dob|social security|ssn|sin|itin|tax(payer)? id\w*|passport|national id|national insurance|personal identification|african american|pacific islander|american indian|alaska native|ni number|i 94|visa (number|no)|permit (number|no)|dl (number|no)|drivers? licen[cs]e (state|exp\w*)|aadhaar|curp|iban|security (question|answer)s?|blood type|hiv|deaf|blind|hearing|autis\w*|adhd|neurodiver\w*|therapy|gay|lesbian|bisexual|queer|two spirit|skin colou?r|creed|caste|protected vets?|homeless\w*|id number|identification number|licen[cs]e (number|no)|account number|routing|card number|bank|convict\w*|felon\w*|criminal|crimes?|arrest\w*|orientation|lgbt\w*|nationality|national origin|immigra\w*|accommodations?|adjustments?|emergency|spouse|(have|your) (any )?child(ren)?|references?|health|medical|vaccin\w*|medications?|illness|injur\w*|drugs?|signature|sign|certify|attest|acknowledg\w*|privacy|agree\w*|terms|consent|confirm|password|pin|code)\b/i;
/** "Driver's License #", "Account #": a sign, not a word, so it needs a rule of its own. */
const NUMBER_SIGN = /\b(licen[cs]e|lic\.?|account|acct|card|permit|visa|dl|passport|routing|member|policy|case)\s*#/i;
/** S.S.N. is SSN, A-Number and I-94 are immigration numbers. */
const asWords = (label: string) => label.replace(/\b([a-z])\.(?=[a-z]\b)/gi, '$1').replace(/[-_]/g, ' ');
/** "Do you have a record?" means a criminal one. */
const HAS_RECORD = /\b(?:have|has|had|got)\b.{0,20}\brecords?\W*$/i;
/** A ZIP code is no secret code. */
const ZIP = /\b(zip|postal)[ -]?codes?\b/gi;
const NEVER = { test: (said: string): boolean => never(said.replace(ZIP, 'zip')) };
const never = (label: string): boolean => HAS_RECORD.test(label) || NUMBER_SIGN.test(label) || /\bA[- ](Number|No\b|#)/.test(label) || NEVER_WORDS.test(label) || NEVER_WORDS.test(asWords(label));
/** What was typed gives it away: a Social Security or card number, or "I'd rather not say". */
const PRIVATE_VALUE = /\b\d{3}-\d{2}-\d{4}\b|(\d[ -]?){13,}|\b(prefer not|rather not|decline to|(do not|don['’]t) wish)\b/i;
/** Written for one employer, whatever the question was. */
const ONE_JOB = /\b(your (company|team|mission|organi[sz]ation|hospital|school|store|firm)|this (role|position|job|company|opportunity))\b/i;

/** True for one country only, so it can be kept only when the question names the country. */
const BY_COUNTRY = /\b(sponsor\w*|visas?|work permit|authori[sz]\w*|eligib\w*|citizen\w*|right to work|relocat\w*)\b/i;

/** Never written down anywhere, not even for the form it was typed on. */
export const tooPrivate = (label: string, value: string): boolean => NEVER.test(label) || PRIVATE_VALUE.test(value);

export function canRemember(field: FormField): boolean {
  return (
    !field.splitPart &&
    ['text', 'textarea', 'number', 'tel', 'url', 'select', 'radio'].includes(field.type) &&
    field.label.length <= MAX_QUESTION &&
    (questionKey(field.label).split(' ').length >= 2 || /^(county|zip)$/.test(questionKey(field.label))) &&
    !isSchoolFact(field.label) &&
    !DEPENDS.test(field.label) &&
    !NEVER.test(field.label) &&
    !FOLLOW_UP.test(field.label) &&
    !(BY_COUNTRY.test(field.label) && countryOf([field.label]) === 'unknown')
  );
}

/** Whether this answer to this question may be kept. `company` is the employer whose form it is, when known. */
export function keepable(label: string, value: string, company?: string): boolean {
  const v = value.trim();
  return (
    v !== '' &&
    v.length <= MAX_ANSWER &&
    !PRIVATE_VALUE.test(v) &&
    !stateAsCounty(label, v) &&
    !ONE_JOB.test(v) &&
    !(company && [label, v].some((s) => ` ${questionKey(s)} `.includes(` ${questionKey(company)} `))) &&
    canRemember({ label, type: 'text', required: true })
  );
}

/** Whether a detail of a past job or school may be kept with it. */
export const keepablePast = (past: Past, value: string): boolean => {
  const v = value.trim();
  return isPast(past) && v !== '' && v.length <= 300 && !PRIVATE_VALUE.test(v) && !stateAsCounty(past.detail, v);
};
/** What they said on earlier forms about one past job or school, by detail. */
export function pastAnswers(saved: RememberedAnswers | undefined, kind: Past['kind'], name: string): Map<string, string> {
  return new Map(Object.values(saved ?? {}).flatMap((r) => (r.past?.kind === kind && questionKey(r.past.name) === questionKey(name) ? [[r.past.detail, r.value] as const] : [])));
}
const HIGH_SCHOOL = /\S ?high ?school\b/i;
/** Their high school, kept as `details` by name. An empty one is left out. */
export const highSchoolAnswers = (name: string, details: Record<string, string>): Array<{ label: string; value: string; past: Past }> =>
  Object.entries({ school: name, kind: 'High School', ...details }).flatMap(([detail, value]) => (value.trim() ? [{ label: detail, value, past: { kind: 'school' as const, name: name.trim(), detail } }] : []));
/** Whether a high school is among the schools they added. */
export const knowsHighSchool = (saved: RememberedAnswers | undefined): boolean =>
  Object.values(saved ?? {}).some((r) => r.past?.kind === 'school' && ((r.past.detail === 'school' && HIGH_SCHOOL.test(r.value)) || (r.past.detail === 'kind' && /high school/i.test(r.value))));
/**
 * Before schools were kept each with its own details, a high school they typed was kept as a plain "School Name". Its name
 * says what it is, so it becomes a school of its own. Nothing else kept that way says whose it was.
 */
export function withPlainHighSchool(saved: RememberedAnswers): RememberedAnswers {
  const school = (label: string) => pastDetail('school', label.replace(/ [\w ]+ is required$/i, '')) === 'school';
  const plain = Object.entries(saved).filter(([, r]) => !r.past && school(r.label) && HIGH_SCHOOL.test(r.value));
  if (plain.length !== 1 || knowsHighSchool(saved)) return saved;
  const [key, { value, at }] = plain[0]!;
  // "Degree obtained" is asked only of someone who graduated.
  const degree = Object.values(saved).find((r) => !r.past && pastDetail('school', r.label) === 'degree' && /^high school/i.test(r.value));
  const { [key]: _, ...rest } = saved;
  return { ...rest, ...remember({}, highSchoolAnswers(value, degree ? { degree: degree.value, graduated: 'Yes' } : {}), new Date(at)) };
}
/** Schools they added to a form that their resume doesn't name, in the order they were added. */
export const pastSchools = (saved: RememberedAnswers | undefined): string[] => Object.values(saved ?? {}).filter((r) => r.past?.kind === 'school' && r.past.detail === 'school').sort((a, b) => a.at.localeCompare(b.at)).map((r) => r.value);

export function rememberedAnswer(field: FormField, saved: RememberedAnswers | undefined): Answer | null {
  const key = questionKey(field.label);
  const hit = saved && Object.hasOwn(saved, key) ? saved[key] : undefined;
  if (!hit || hit.past || !canRemember(field) || stateAsCounty(field.label, hit.value)) return null;
  if (field.type === 'select' || field.type === 'radio') {
    const option = field.options?.find((o) => o.trim().toLowerCase() === hit.value.trim().toLowerCase());
    return option ? { kind: 'option', value: option, key: 'remembered' } : null;
  }
  if (field.type === 'number' && !/^-?\d+(\.\d+)?$/.test(hit.value)) return null;
  return { kind: 'text', value: hit.value, key: 'remembered' };
}

/**
 * Answers whose change on one form isn't learned: who and where they are belongs in setup, and a nickname typed once
 * must not become their name everywhere. The rest is about one job.
 */
const NOT_LEARNED = /^(first_name|last_name|full_name|preferred_name|pronouns|email|phone|address|city_state_zip|zip|location|state|country|linkedin|github|website|salary\w*|start_date|notice_period|cover_letter|why_interested|how_did_you_hear|position_applied|referred|previously_\w+|relative_at_company|follow_up|sponsorship_type|separation_package|consent|marketing_opt_in|eeo_\w+)$/;
export const learnsCorrection = (key: string) => !NOT_LEARNED.test(key);

/** The person's correction of what setup would answer to this same question. A changed setup ends it. */
export function correctedAnswer(field: FormField, setupSays: string, saved: RememberedAnswers | undefined): Answer | null {
  const key = questionKey(field.label);
  return saved && Object.hasOwn(saved, key) && saved[key]!.instead === setupSays ? rememberedAnswer(field, saved) : null;
}

/** Adds new answers. Anything that doesn't qualify is dropped, one kept before a rule learned it is private too; the oldest go when it is full. */
export function remember(saved: RememberedAnswers, answers: Array<{ label: string; value: string; instead?: string; past?: Past }>, now = new Date()): RememberedAnswers {
  const out: RememberedAnswers = Object.fromEntries(Object.entries(saved).filter(([, r]) => (r.past ? keepablePast(r.past, r.value) : !tooPrivate(r.label, r.value) && !stateAsCounty(r.label, r.value))));
  for (const { label, value, instead, past } of answers) {
    if (past) {
      if (!keepablePast(past, value)) continue;
      const about: Past = { kind: past.kind, name: past.name.trim(), detail: past.detail };
      out[questionKey(pastLabel(about))] = { label: pastLabel(about), value: value.trim(), at: now.toISOString(), past: about };
      continue;
    }
    if (!keepable(label, value)) continue;
    out[questionKey(label)] = { label: label.trim(), value: value.trim(), at: now.toISOString(), ...(instead !== undefined ? { instead } : {}) };
  }
  const all = Object.entries(out).sort((a, b) => b[1].at.localeCompare(a[1].at));
  return Object.fromEntries(all.slice(0, MAX_REMEMBERED));
}

export function forget(saved: RememberedAnswers, label: string): RememberedAnswers {
  const { [questionKey(label)]: _, ...rest } = saved;
  return rest;
}
