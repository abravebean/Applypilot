import { countryOf } from '../config/places.ts';
import type { Answer, FormField } from './questions.ts';

/**
 * Answers the person gave to questions their setup doesn't cover, kept when they ask for it and used again only for
 * the same question, word for word. Nothing is inferred: another wording, or a list without that option, is a
 * question for the person again.
 */
export interface Remembered {
  /** The question as the form wrote it. */
  label: string;
  value: string;
  /** ISO date it was saved. */
  at: string;
}
/** By `questionKey`. */
export type RememberedAnswers = Record<string, Remembered>;

export const MAX_REMEMBERED = 300;
export const MAX_ANSWER = 200;
const MAX_QUESTION = 400;

/** The question without case, punctuation or a "required" star, so "Do you own a car? *" is "do you own a car". */
export const questionKey = (label: string) => label.toLowerCase().replace(/[^\p{L}\p{N}+#$%]+/gu, ' ').trim();

/** The answer depends on the company, the job or the day, so it would be wrong on the next form. */
const DEPENDS =
  /\b(here|this|these|our|ours|us|we|why|role|position|company|team|office|today|date|when|start|available|availability|salary|compensation|pay|rate|refer\w*|hear|interview\w*|applied|appl(y|ying))\b/i;
/** Private, or a promise to be made each time. */
const NEVER =
  /\b(gender|sex|sexual\w*|transgender|race|racial|ethnic\w*|hispanic|latin\w*|veteran|military|disab\w*|religio\w*|pronouns?|marital|pregnan\w*|age|birth\w*|dob|social security|ssn|passport|licen[cs]e number|bank|convict\w*|felon\w*|criminal|arrest\w*|health|medical|vaccin\w*|signature|sign|certify|attest|acknowledge|agree|consent|confirm|password|code)\b/i;

/** True for one country only, so it can be kept only when the question names the country. */
const BY_COUNTRY = /\b(sponsor\w*|visas?|work permit|authori[sz]\w*|eligib\w*|right to work|relocat\w*)\b/i;

export function canRemember(field: FormField): boolean {
  return (
    ['text', 'number', 'tel', 'url', 'select', 'radio'].includes(field.type) &&
    field.label.length <= MAX_QUESTION &&
    questionKey(field.label).split(' ').length >= 2 &&
    !DEPENDS.test(field.label) &&
    !NEVER.test(field.label) &&
    !(BY_COUNTRY.test(field.label) && countryOf([field.label]) === 'unknown')
  );
}

export function rememberedAnswer(field: FormField, saved: RememberedAnswers | undefined): Answer | null {
  const key = questionKey(field.label);
  const hit = saved && Object.hasOwn(saved, key) ? saved[key] : undefined;
  if (!hit || !canRemember(field)) return null;
  if (field.type === 'select' || field.type === 'radio') {
    const option = field.options?.find((o) => o.trim().toLowerCase() === hit.value.trim().toLowerCase());
    return option ? { kind: 'option', value: option, key: 'remembered' } : null;
  }
  if (field.type === 'number' && !/^-?\d+(\.\d+)?$/.test(hit.value)) return null;
  return { kind: 'text', value: hit.value, key: 'remembered' };
}

/** Adds what the person asked to keep. Anything that doesn't qualify is dropped; the oldest go when it is full. */
export function remember(saved: RememberedAnswers, answers: Array<{ label: string; value: string }>, now = new Date()): RememberedAnswers {
  const out: RememberedAnswers = { ...saved };
  for (const { label, value } of answers) {
    const v = value.trim();
    if (!v || v.length > MAX_ANSWER || !canRemember({ label, type: 'text', required: true })) continue;
    out[questionKey(label)] = { label: label.trim(), value: v, at: now.toISOString() };
  }
  const all = Object.entries(out).sort((a, b) => b[1].at.localeCompare(a[1].at));
  return Object.fromEntries(all.slice(0, MAX_REMEMBERED));
}
