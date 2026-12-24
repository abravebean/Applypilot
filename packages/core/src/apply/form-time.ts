/**
 * How long an application form takes, from the questions it requires. Only the size of the form is kept, never its
 * wording. The seconds are an estimate for someone with a resume ready, so the site says "about" and rounds up.
 */

/** How many required questions of each sort a form has. The resume isn't counted: every form takes one. */
export interface FormSize {
  /** Name, email, phone, address: browsers fill these in. */
  contact: number;
  /** Picked from a list, or ticked. */
  choice: number;
  /** A short answer to type. */
  typed: number;
  /** An answer of some sentences. */
  written: number;
  /** A file besides the resume. */
  files: number;
}

export type QuestionKind = 'choice' | 'typed' | 'written' | 'file';

/** Opening the form, attaching the resume and a last look. */
const BASE_SECONDS = 45;
const SECONDS: Record<keyof FormSize, number> = { contact: 6, choice: 10, typed: 20, written: 120, files: 30 };
/** The longest time told apart; the site keeps minutes in five bits. */
export const MAX_MINUTES = 31;

const CONTACT = /\b(?:(?:first|last|middle|legal|preferred|full|given|family) name|surname|e-?mail|phone|mobile number|linkedin|street|address(?: line \d)?|city|state|province|zip|zip code|postal(?: code)?|country)\b/i;
/** A one-line box that asks for more than a line. */
const ASKS_FOR_SENTENCES = /^(?:why|how have you|how would you|what (?:motivates|interests|excites|makes you))\b|\b(?:describe|tell us (?:about|why)|explain (?:how|why))\b/i;

export function formSize(required: ReadonlyArray<{ label: string; kind: QuestionKind }>): FormSize {
  const size: FormSize = { contact: 0, choice: 0, typed: 0, written: 0, files: 0 };
  for (const { label, kind } of required) {
    if (kind !== 'file' && kind !== 'written' && label.length <= 40 && CONTACT.test(label)) size.contact++;
    else if (kind === 'file') size.files++;
    else if (kind === 'typed' && ASKS_FOR_SENTENCES.test(label)) size.written++;
    else size[kind]++;
  }
  return size;
}

/** Whole minutes, rounded up so a form is never said to be shorter than it is. */
export function applyMinutes(size: FormSize): number {
  const seconds = (Object.keys(SECONDS) as Array<keyof FormSize>).reduce((sum, k) => sum + size[k] * SECONDS[k], BASE_SECONDS);
  return Math.min(MAX_MINUTES, Math.ceil(seconds / 60));
}

/** "About 2 min"; the longest forms are "30+ min", and those past ten minutes go by fives. */
export const minutesLabel = (minutes: number): string => (minutes >= 30 ? '30+ min' : `About ${minutes > 10 ? Math.ceil(minutes / 5) * 5 : minutes} min`);
