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
    // "seeking qualified candidates to include in our proposal for an upcoming government contract"
    String.raw`\b(?:candidates?|consultants?|professionals?|resumes?|personnel) (?:to|we can|who (?:can|will)|that (?:can|will)) (?:be )?(?:includ|submit|propos|bid)\w* (?:in|with|on|for|as part of) (?:our|an?|the|this) (?:[\w-]+ ){0,2}(?:proposal|bid)\b`,
  ].join('|'),
  'i',
);
/** "Position Contingent Upon Contract Award: No", "This position is not contingent on award". */
const NOT_IF_WON = /\baward\b\W{0,3}(?:no|n\/a|false)\b|\b(?:not|no longer|isn['’]t|never) contingent\b|\b(?:bonus|scholarship|tuition|grant|degree)\b/i;

/** The job starts only if the company wins a contract it is still bidding for. */
export const startsIfWon = (title: string, text: string): boolean =>
  /\baward\b|\bwin(?:ning)?\b|\bproposal\b|\bbid\b/i.test(`${title}\n${text}`) && [title, ...linesOf(text)].some((l) => IF_WON.test(l) && !NOT_IF_WON.test(l));

const OWN_BOSS =
  /\b1099\b[^.\n]{0,25}\b(?:positions?|roles?|contract(?:or)?s?|basis|engagement|assignment|opportunity|status|independent)\b|\bindependent[- ]contractor (?:position|role|opportunity|basis|status|assignment|engagement|arrangement)\b|\bthis is an? (?:[\w-]+ ){0,3}independent[- ]contractor\b|\b(?:type|status|classification|employment|engagement)\s*:\s*(?:1099|independent contractor)\b|^\W*independent[- ]contractor\b\W*(?:1099\W*)?(?:$|[,(|])/i;
/** Both ways are open, another job is meant, or the opposite is said. */
const NOT_OWN_BOSS = /\b(?:not?|n['’]t|never|without|or|either|if|may|whether|agenc\w+|third|corp|c2c|manag\w+|recruit\w*|experience|onboard\w*|pay(?:ing|roll|ments?)|tax(?:es)?|forms?|previous|former|other|convert\w*|ineligible|understanding|international|(?:working as|handle) 1099|for 1099 \w+ roles)\b|\bW-?2\b/i;

/** "We offer both W-2 employee and 1099 independent contractor opportunities": the person picks. */
const EITHER_WAY = /\bW-?2\b[^.\n]{0,40}\b(?:and|or)\b[^.\n]{0,25}\b1099\b|\b1099\b[^.\n]{0,40}\b(?:and|or)\b[^.\n]{0,25}\bW-?2\b|\bW-?2 ?\/ ?1099\b|\b1099 ?\/ ?W-?2\b|^\W*1099\b[^\n]*\n(?:[^\n]*\n){0,2}\W*W-?2 (?:employees?|roles?|positions?|staff)\b|^\W*W-?2\b[^\n]*\n(?:[^\n]*\n){0,2}\W*1099\b/im;
/** "This is a 1099 independent contractor role": no employee, so no benefits and no taxes taken out. */
export const isOwnContractor = (title: string, text: string): boolean =>
  /\b(?:1099|independent[- ]contractor)\b/i.test(`${title}\n${text}`) && !EITHER_WAY.test(`${title}\n${text}`) && [title, ...linesOf(text)].some((l) => (OWN_BOSS.test(l) || /\(?\b1099\b\)?\s*$/.test(l) && l === title) && !NOT_OWN_BOSS.test(l));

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

/** What an amount is said to be: earnings with commission, a bonus or tips in them. */
const COUNTS_MORE =
  /\bO\.?T\.?E\b|\bon[- ]target (?:earnings?|compensation|income|pay)\b|\btotal (?:target(?:ed)? |cash |annual |potential |yearly |first[- ]year |estimated )*(?:comp(?:ensation)?|earnings?|earning potential|income|cash|pay)\b(?! (?:package|philosophy|program))|\bearnings? (?:potential|range)\b|\btarget total\b|\baverage year [\d -]+earnings\b|\bpotential (?:earnings?|income)\b|\b(?:average|typical|realistic|expected|top|first[- ]year|annual) (?:\w+ )?earn(?:ers|ings?)\b|\binclu(?:des?|ding|sive of) (?:[\w-]+,? ){0,4}(?:commissions?|bonus(?:es)?|incentives?|tips|gratuit\w+|variable)\b|(?<!per )\bbase ?(?:\+|\/) ?(?:bonus|commissions?|variable)\b|\bbased on (?:average )?commissions?\b|\b(?:with|after|w\/) tips\b|\bcommission[- ]based\b(?! on\b)|\bsalary (?:\+|plus|and|&) (?:\w+ )?(?:commissions?|bonus(?:es)?)\b/i;
/** "Closers earn $150,000 a year". Not by the hour: "technicians earn $18 an hour" is a plain wage. */
const EARN = /\b(?:earn|earning|make|making) (?:(?:anywhere|up to|between|over|an average(?: of)?|from|upwards of) )*\$?$/i;
/** The amount is the base, and the rest comes on top. */
const IS_BASE = /\b(?:base|salary|hourly(?: rate| wage)?|starting (?:pay|rate|wage))(?: (?:salary|pay|rate|range|wage|compensation))*(?: (?:range|for this (?:role|position|job)))?(?: (?:is|of|from|between|starts? at|starting at))*\W{0,4}$/i;
const ON_TOP = /\b(?:not? includ\w+|not inclusive of|excluding|exclusive of|in addition to|on top of|before (?:commission|bonus|tips))\b/i;
/** The rest of a range and its unit: " - $600,000 USD per year". */
const REST_OF_RANGE = /^(?:[\d,.]*\d)?\s?[km]?\+?(?:\s*(?:-|\u2013|\u2014|\u2060|to|and)+\s*(?:US)?\$?[\d,.]*\d\s?[km]?\+?)?\s*(?:USD)?\s*(?:(?:\/|per |an? )\s?(?:year|yr|hour|hr|annum)|annually|yearly|hourly)?/i;
/** A job board's own unit, "per base + commission": the base when the two ends are close, everything together when they are far apart. */
const PER_BASE = /^\W*per base \+ (?:commission|bonus)/i;
const FAR_APART = 1.8;
/** "For sales roles, the range provided is the role's On Target Earnings", in every posting of the company. */
const FOR_SALES = /\bfor sales roles,? the range (?:provided|listed|shown) is [^.\n]{0,40}(?:on[- ]target|OTE)/i;
const SELLS = /\b(?:account (?:executive|manager|director)|sales|business development)\b/i;
/** The next sentence says it: "$18.00-$23.50 per hour. This includes incentive-based pay", "Pay earned is from Base Pay, Commissions". */
const NEXT_SAYS = /^[^.!?]{0,80}[.!?]\s+(?:this|it|pay earned|the range)\s(?:includes|is from|is inclusive of) (?:[\w-]+,? ){0,4}(?:incentive|commission|bonus|tips|variable)/i;
/** "$15.00 an hour + tips (averaging $18-21 an hour)": the amount that follows. */
const TIPS_MAKE = /\btips \(?averag(?:ing|e) \$?$/i;
/** One employer's note under every range it posts. */
const RANGES_ABOVE = /\bon[- ]target ranges above include base plus\b/i;
/** In brackets right after the amount, what it is made of: "($11 + profit share + tips)". Not "(plus commission)". */
const MADE_OF = /^[^.;($]{0,12}\((?!\s*(?:\+|plus|not|excl|does|before|with))[^)]*(?:\+|\band\b|\bplus\b|&|\/|incl)[^)]*\b(?:variable|commissions?|bonus(?:es)?|tips)\b/i;
/** "with an OTE of $140,000": earnings said of another amount. */
const OF_ANOTHER = /\b(?:OTE|earnings?|compensation|comp|potential|income)\b\)?(?: \(\w+\))?(?: (?:range|potential|of|is|between|up to|around|at))*:?\s*\$[\s\S]*$/i;

/** "$90,000", "$90000", "$90k", and in a range "$90 - 110k"; a salary may stand with no sign, an hourly rate may not. */
const asWritten = (n: number): string[] => [n.toLocaleString('en-US'), String(n), ...(n % 1000 === 0 ? [`${n / 1000}k`] : [])];
const oneOf = (words: string[]) => `(?:${[...new Set(words)].map((w) => w.replace('.', '\\.')).join('|')})(?!\\d|,\\d|\\.\\d*[1-9])`;
/** Where one of the amounts stands as a whole number, not inside "180" or "18,000". */
function amountAt(line: string, pay: { min: number; max: number }): number {
  const ends = [pay.min, pay.max];
  const signed = new RegExp(`(?<=\\$\\s?)${oneOf(ends.flatMap((n) => [...asWritten(n), ...(n % 1000 === 0 ? [String(n / 1000)] : [])]))}`, 'i').exec(line);
  return (signed ?? (pay.min >= 1000 ? new RegExp(`(?<![\\d,.])${oneOf(ends.flatMap(asWritten))}`, 'i').exec(line) : null))?.index ?? -1;
}

/**
 * "$150,000 - $600,000 total compensation ($24,000 base salary + commission)": the figure shown as pay is more than the
 * base, and the posting says so beside the amount itself. False when the amount is the base and the rest comes on top.
 */
export function countsCommission(text: string, pay: { min: number; max: number }, title = ''): boolean {
  if ((SELLS.test(title) && FOR_SALES.test(text)) || RANGES_ABOVE.test(text)) return true;
  let heading = '';
  for (const line of text.split(/\n+/)) {
    const at = /\d/.test(line) ? amountAt(line, pay) : -1;
    if (at < 0) {
      if (line.trim()) heading = line.trim();
      continue;
    }
    // An amount alone on its line is named by the line above: "Annual OTE Salary".
    const lead = /^\W*$/.test(line.slice(0, at)) && heading.length < 200 ? `${heading.slice(-90)} ` : line.slice(Math.max(0, at - 170), at);
    // Only the amount's own sentence, and not what an earlier amount in it was said to be.
    const before = lead.replace(/^.*[.!?]\s+(?=[A-Z$])/s, (cut) => (/\bsalary (?:\+|plus) commission[^.]*\.\s*$/i.test(cut) ? cut : '')).replace(/^.*\$\s?[\d,.]+k?(?:[^|;]*[|;])?/is, '');
    const after = line.slice(at, at + 170).replace(REST_OF_RANGE, '').replace(/^\W{0,2}[.!?]\s.*$/s, '').replace(/(?<=[a-z)][.!?])\s+[A-Z].*$/s, '');
    if (/\bbase(?: (?:salary|pay))?\W{0,4}$/i.test(before)) return false;
    if (MADE_OF.test(after) || NEXT_SAYS.test(line.slice(at, at + 300).replace(REST_OF_RANGE, ''))) return true;
    // "On-target earnings of $190,000 to $230,000 (base salary of $95,000)".
    if (COUNTS_MORE.test(before) && /^\s?\(base (?:salary|pay)(?: of| is|:)? \$/i.test(after)) return true;
    if (/^k?\W{0,3}(?:in )?(?:annual |yearly )?(?:base|salary)\b/i.test(after)) return false;
    if (PER_BASE.test(after)) return pay.min >= 1000 && pay.max >= pay.min * FAR_APART;
    if (/^\W*(?:in )?(?:OTE\b(?! is)|on[- ]target|total comp)/i.test(after)) return !OF_ANOTHER.test(after.slice(0, 45));
    if (IS_BASE.test(before.replace(/\$\s*$/, '')) && !/\b(?:OTE|total|earnings?)\b/i.test(before)) return false;
    if ((COUNTS_MORE.test(before) || TIPS_MAKE.test(before) || (pay.min >= 1000 && EARN.test(before))) && !ON_TOP.test(before)) return true;
    const rest = after.replace(OF_ANOTHER, '');
    if (COUNTS_MORE.test(rest) && !ON_TOP.test(`${before} ${rest}`)) return true;
  }
  return false;
}
