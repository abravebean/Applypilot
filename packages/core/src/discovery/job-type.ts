/**
 * Full-time, part-time, or contract / temporary: only as the company says it, in its job board's own field or in the
 * posting's words. A posting that says nothing gives nothing.
 */
export interface WorkType {
  full: boolean;
  part: boolean;
  contract: boolean;
}

const FULL = /\bfull[-_ ]?time|\bfull-or-part/i;
const PART = /\bpart[-_ ]?time|\bfull-or-part|\bper[-_ ]?diem\b|\bprn\b|\bminijob\b/i;
const CONTRACT = /\b(contract(or|ed)?|temporary|temp|freelancer?|1099|seasonal)\b|\bfixed[-_ ]?term/i;

const wordsIn = (value: string): WorkType | null => {
  const t = { full: FULL.test(value), part: PART.test(value), contract: CONTRACT.test(value.replace(/_/g, ' ')) };
  return t.full || t.part || t.contract ? t : null;
};

/** What a job board's own "employment type" field says: "PartTime", "fulltime_fixed_term", "Regular Full-Time". */
export const typeFromField = (value: string | null | undefined): WorkType | null => (value ? wordsIn(value) : null);

/** "Job Type: Part-time", "Employment Status - PRN": a line that names the type. */
const TYPE_LINE = /^[^\p{L}\n]{0,6}(?:job|employment|position|work|role|engagement|FLSA)[ /]*(?:types?|status|classification|category)\s*(?::|-|–|\n)\s*([^\n]{2,70})/gimu;
/** "Schedule: Part-time (weekends)": hours, so only full and part are read from it ("Schedule: contract hours vary"). */
const HOURS_LINE = /^[^\p{L}\n]{0,6}(?:work )?(?:schedule|hours|shift|status|type)(?:\/shift)?\s*(?::|-|–)\s*([^\n]{2,70})/gimu;
/** "This is a flexible, part-time position", "This role is part time". */
const SAYS = /(?<!\bif )\bthis(?: position| role| job| opportunity)? is (?:an? |for an? )?(?!not\b)((?:(?!not\b)[\w-]+,? ){0,4}?(?:full|part)[- ]time\b(?:(?: or |\/|, )(?:full|part)[- ]time\b)?)/i;
/** "seeking a Part-Time Dental Assistant": read only when the posting never says full-time. */
const HIRING_PART = /\b(?:hiring|seeking|looking for|searching for|join us as|to fill|filling)(?: (?:an?|our|this|multiple|several))?(?: [\w-]+,?){0,2} part[- ]time\b/i;

/** The work type a posting's own words give, or null when it doesn't say. */
export function typeFromText(text: string): WorkType | null {
  for (const m of text.matchAll(TYPE_LINE)) {
    const t = wordsIn(m[1]!);
    if (t) return t;
  }
  for (const m of text.matchAll(HOURS_LINE)) {
    const t = wordsIn(m[1]!);
    if (t?.full || t?.part) return { ...t, contract: false };
  }
  const said = SAYS.exec(text);
  if (said) return { ...wordsIn(said[1]!)!, contract: false };
  if (HIRING_PART.test(text) && !FULL.test(text)) return { full: false, part: true, contract: false };
  return null;
}
