/**
 * What a posting says it offers: health insurance, a retirement plan, and that it considers people with a record.
 * Only what it says of the job itself. A box shows only postings that say so, so anything unclear counts as not said.
 */
const HEALTH = new RegExp(
  [
    String.raw`\b(?:health|medical|healthcare|health[- ]care)(?: ?(?:,|/|&|\band\b|\+|\|)? ?(?:dental|vision|rx|prescription|life|disability|dependent|std|ltd|hospital|group))*[\s,/&+|-]*(?:and |& )?(?:insurance|coverage|benefits?|plans?)\b`,
    String.raw`\b(?:health|medical|healthcare|health care)\s*(?:\([^)\n]{1,30}\)\s*)?(?:,|/|&|\band\b|\+|\||[-–—•·*])\s*(?:rx|prescription|dental|vision)\b`,
    String.raw`\b(?:dental|vision)\s*(?:,|/|&|\band\b|\+|\|)\s*(?:(?:dental|vision|and|&)[\s,/]*)*(?:health|medical)\b`,
    String.raw`\b(?:paid|sponsored|premium|comprehensive|full) (?:employee )?(?:healthcare|health care)\b`,
    String.raw`\b(?:full|comprehensive|great|excellent|competitive|group|paid|company[- ]paid) (?:health|medical)(?:care)? (?:insurance|benefits|coverage|plan)`,
  ].join('|'),
  'gi',
);
const RETIREMENT = /\b40[13]\s?-?\s?\(?[kb]\)?(?!\w)|\b(?:retirement|pension) (?:savings )?(?:plans?|benefits?|program|savings|match\w*|contributions?)\b|\bpension\b/gi;
/** The people are considered, not their history: "criminal history will be considered" is a warning. */
const PEOPLE = String.raw`(?:applicants?|candidates?|individuals?|people|persons?|those|anyone|everyone|job ?seekers?)`;
const HISTORY = String.raw`(?:arrests?|convictions?|convicted|criminal|felon(?:y|ies)|felons?)`;
const RECORD = new RegExp(
  [
    String.raw`\b${PEOPLE}\b[^.;\n]{0,40}\b${HISTORY}\b[^.;\n]{0,80}\b(?:will|shall|are|is) (?:also )?(?:be )?(?:given )?(?:consider|encouraged|welcome)`,
    String.raw`\b(?:consider|considers|considering|welcome|welcomes|encourage|encourages|hire|hires)\b[^.;\n]{0,60}\b${PEOPLE}\b[^.;\n]{0,60}\b${HISTORY}\b`,
    String.raw`\b(?:fair|second)[- ]chance (?:employers?|employment|hiring|hirer|jobs?|workplace|company|act|ordinance|initiative|opportunit)`,
    String.raw`\b(?:felon|background)[- ]friendly\b|\bjustice[- ]involved ${PEOPLE}[^.;\n]{0,40}\b(?:encouraged|welcome|considered)`,
  ].join('|'),
  'gi',
);

/** Not offered, or offered to somebody else: "no health insurance", "this role is not eligible for benefits". */
const DENIED = /\b(?:no|not(?! (?:be )?limited)|without|isn['’]t|aren['’]t|don['’]t|doesn['’]t|cannot|can['’]t|excluding|except|in lieu of|instead of|ineligible|waive\w*|unable)\b[^.!?;•\n]{0,60}$/i;
/** The words are the work, not the offer: a biller of medical insurance, a sales agent for health plans, an employer's customers. */
const IS_THE_WORK =
  /\b(?:experience|knowledge|understanding|familiar\w*|sell\w*|sales|verif\w+|bill\w*|process\w*|claims?|customers?|clients?|patients?|members?['’]?|residents?|submit\w*|administ\w*|manag\w*|explain\w*|assist\w*|coordinat\w*|provider of|leader in|products?|test\w*|develop\w*|design\w*|audit\w*|review\w*|obtain\w*|collect\w*|maintain\w*|payroll|reconcil\w*|report\w*|for (?:a|our|the) (?:\w+ )?(?:health|medical)\w*)\b[^.!?;:•\n]{0,35}$/i;
const NOT_AFTER = /^[^.!?;•\n]{0,30}\b(?:claims?|billing|verification|industr\w*|companies|carriers?|providers?|clients?|customers?|sales|agents?|administrat\w*|experience|accounts?|products?|not (?:provided|offered|included|available))\b/i;
/** A record that keeps the person out: "a criminal record may disqualify", "must have no convictions". */
const KEEPS_OUT = /\b(?:must (?:not )?|no |clean|free of|free from|without|disqualif\w*|unable to|cannot|won['’]t|(?:do|does|will|may|can|are|is) not|never|bar(?:s|red)?|prohibit\w*|ineligible|unless|except)\b[^.;\n]{0,80}$/i;

const beforeOf = (text: string, at: number): string => /[^.!?;•\n]*$/.exec(text.slice(Math.max(0, at - 90), at))![0];
const offers = (text: string, re: RegExp): boolean =>
  [...text.matchAll(re)].some((m) => {
    const before = beforeOf(text, m.index);
    return !DENIED.test(before) && !IS_THE_WORK.test(before) && !NOT_AFTER.test(text.slice(m.index + m[0].length, m.index + m[0].length + 45));
  });

export const offersHealth = (text: string): boolean => offers(text, HEALTH);
export const offersRetirement = (text: string): boolean => offers(text, RETIREMENT);
export const considersRecord = (text: string): boolean =>
  [...text.matchAll(RECORD)].some((m) => !KEEPS_OUT.test(beforeOf(text, m.index)) && !/\b(?:not|never|disqualif\w*)\b/i.test(m[0].replace(/\bnot (?:automatically|necessarily) (?:disqualif\w*|bar)\b/gi, '')));
