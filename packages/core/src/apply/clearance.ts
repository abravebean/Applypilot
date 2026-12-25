import type { Answer, FormField } from './questions.ts';

const NONE =
  /^\s*(?:none|no|n\/?a|not applicable|no (?:active |current |security |government )*clearances?|none of the above|i (?:do not|don['’]t) (?:currently )?(?:have|hold|possess)\b.{0,60}\bclearance)\s*\.?\s*$/i;
const LEVEL = /\b(?:secret|public trust|TS ?\/ ?SCI|confidential)\b/i;
/** Offered beside "none", only the person knows which of the two it is. */
const LAPSED = /\b(?:expired|inactive|lapsed|never|former\w*|previous\w*)\b/i;
/** The past, being able to get one, or a second question in the same breath: only the person can say. */
const MORE =
  /\b(?:ever|previous(?:ly)?|formerly|past|last|within|held|granted|obtain\w*|eligib\w*|able|willing|investigation|if so|required?|requires|confirm|aware)\b/i;

/**
 * "What level of security clearance do you currently hold?" with a list of levels: the choice that says none, for
 * someone who told us they hold no active clearance. Anyone who holds one picks the level themselves.
 */
export function noClearanceAnswer(f: FormField, active: boolean | undefined): Answer | null {
  if (active !== false || !/\bclearances?\b/i.test(f.label) || MORE.test(f.label)) return null;
  if (f.type !== 'select' && f.type !== 'radio' && !(f.type === 'checkbox' && f.group === true)) return null;
  const options = f.options ?? [];
  if (options.some((o) => LAPSED.test(o))) return null;
  const none = options.filter((o) => NONE.test(o));
  if (none.length !== 1 || options.filter((o) => LEVEL.test(o)).length < 2) return null;
  return { kind: 'option', value: none[0]!, key: 'security_clearance' };
}
