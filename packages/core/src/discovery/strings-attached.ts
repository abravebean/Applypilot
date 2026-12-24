/**
 * What a posting says in one line of its text, and a visitor should know before spending an hour on it: the job starts
 * only if the company wins a contract, or the person is no employee but a contractor of their own.
 */

const linesOf = (text: string) => text.split(/(?<=[.!?])\s+|\n+/);

const AWARD = String.raw`(?:(?:both|receipt of|receiving|signed|the|an?|our|successful|final|future|formal|official|government|federal|prime|task|order|customer|client|new) )*(?:contract(?:ual)? |project |task[- ]order |program |proposal )?(?:award|win)\b`;
const IF_WON = new RegExp(
  [
    String.raw`\b(?:contingent|conditional|dependent|contingency) (?:up)?on (?:[A-Z][\w.&-]*(?: [\w.&-]+){0,2} (?:receiving|winning) (?:the |this )?(?:contract|award)|(?:the )?(?:award|winning|receipt|successful (?:award|win)) of (?:(?:the|a|an|this|our|new|government|federal) )*(?:contract|task order|program|project)|${AWARD})`,
    String.raw`\bpending (?:the )?(?:contract|task order|program|project) award\b|\bpending award of (?:the |a |this )?(?:contract|task order)\b`,
    String.raw`^\W*contingent (?:up)?on award\b`,
  ].join('|'),
  'i',
);
/** "Position Contingent Upon Contract Award: No", "This position is not contingent on award". */
const NOT_IF_WON = /\baward\b\W{0,3}(?:no|n\/a|false)\b|\b(?:not|no longer|isn['’]t|never) contingent\b|\b(?:bonus|scholarship|tuition|grant|degree)\b/i;

/** The job starts only if the company wins a contract it is still bidding for. */
export const startsIfWon = (title: string, text: string): boolean =>
  /\baward\b|\bwin(?:ning)?\b/i.test(`${title}\n${text}`) && [title, ...linesOf(text)].some((l) => IF_WON.test(l) && !NOT_IF_WON.test(l));

const OWN_BOSS =
  /\b1099\b[^.\n]{0,25}\b(?:positions?|roles?|contract(?:or)?s?|basis|engagement|assignment|opportunity|status|independent)\b|\bindependent[- ]contractor (?:position|role|opportunity|basis|status|assignment|engagement|arrangement)\b|\bthis is an? (?:[\w-]+ ){0,3}independent[- ]contractor\b|\b(?:type|status|classification|employment|engagement)\s*:\s*(?:1099|independent contractor)\b|^\W*independent[- ]contractor\b\W*(?:1099\W*)?(?:$|[,(|])/i;
/** Both ways are open, another job is meant, or the opposite is said. */
const NOT_OWN_BOSS = /\b(?:not?|n['’]t|never|without|or|either|if|may|whether|agenc\w+|third|corp|c2c|manag\w+|recruit\w*|experience|onboard\w*|pay(?:ing|roll|ments?)|tax(?:es)?|forms?|previous|former|other|convert\w*)\b|\bW-?2\b/i;

/** "This is a 1099 independent contractor role": no employee, so no benefits and no taxes taken out. */
export const isOwnContractor = (title: string, text: string): boolean =>
  /\b(?:1099|independent[- ]contractor)\b/i.test(`${title}\n${text}`) && [title, ...linesOf(text)].some((l) => (OWN_BOSS.test(l) || /\(?\b1099\b\)?\s*$/.test(l) && l === title) && !NOT_OWN_BOSS.test(l));

const FOR_ANOTHER = [
  // "This position is listed on behalf of a partner company, who manages all applications"
  /\b(?:position|role|job|opportunity|posting)\b[^.\n]{0,40}\bon behalf of (?:an?|one of our|our) (?:[\w-]+ ){0,3}(?:partner|client|company|employer|organi[sz]ation)s?\b/i,
  /\b(?:hiring|recruiting|searching|sourcing|looking|seeking)\b[^.\n]{0,60}\bon behalf of (?:an?|one of our|our) (?:[\w-]+ ){0,3}(?:partner|client|company|employer|organi[sz]ation)s?\b/i,
  /\b(?:the )?(?:carrier|employer|company|client)(?:['’]s name)? is (?:named|shared|disclosed|revealed) (?:only )?(?:to|with) (?:qualified|selected|shortlisted) (?:applicants|candidates)\b/i,
  // "Our client is an international online gaming company", "for a confidential public-sector client"
  /\bour client is an? [^.\n]{3,90}\b(?:company|firm|manufacturer|provider|organi[sz]ation|start-?up|business|brand|agency)\b|\bfor an? confidential (?:[\w-]+ ){0,2}client\b/i,
  // "Our client, a leading manufacturer, is seeking"
  /\bour client,? (?:is (?:an? [^.\n]{0,80})?|(?:an?|the|one of) [^.\n]{3,120},? is )(?:currently |actively |now )*(?:seeking|looking for|looking to hire|hiring|searching for|recruiting)\b/i,
];
/** Home care speaks of the person cared for: "our client is looking for a caregiver in Easton". */
const CARE = /\b(?:caregiver|care ?giver|aide|hha|cna|pca|companion|home ?care|nurse|rn|lpn|therapist|nanny|sitter|attorney|paralegal)\b/i;

/** Posted by a recruiter or a job site for an employer it doesn't name. Read from the opening, where such a posting says so. */
export const employerUnnamed = (title: string, text: string): boolean => {
  const opening = text.slice(0, 1500);
  return /\b(?:on behalf of|client|is (?:named|shared|disclosed|revealed))\b/i.test(opening) && !CARE.test(title) && FOR_ANOTHER.some((re) => re.test(opening));
};
