/**
 * Ads inside a job title: "CDL-A Driver - $10K Sign-On Bonus - Hiring Immediately!" is a CDL-A Driver. Only a piece
 * that is nothing but an ad goes; a word that says what the job is ("Hiring Manager", "Benefits Specialist") never does.
 */
const MONEY = String.raw`\$*\s?\d[\d,]*(?: 000\b)?(?:\.\d+)?\s?k?\+?\$*`;
const BONUS =
  String.raw`(?:(?:up to|plus|with|w\/|earn|an?|new|huge|big|large|possible|potential|offering|avail(?:able)?|now|ask about(?: our)?)\s+)*(?:${MONEY}(?:\s*(?:-|–|to|or)\s*${MONEY})?\s+(?:in\s+)?)?` +
  String.raw`(?:(?:sign(?:ing)?[\s-]*on|sign(?:ing)?|retention|welcom(?:e|ing)|(?:new[\s-])?hir(?:e|ing)|start(?:ing|-up)?|relocation|referral|holiday|sign[\s-]*up)(?:\s*(?:\/|&|and)\s*)?\s*)+(?:bonus(?:es)?|incentives?)` +
  String.raw`(?:\s+(?:is |are )?(?:available|offered|eligible|included|potential|possible|opportunity|opportunities))*(?:\s*(?:of|up to|:|-|–)?\s*(?:up to\s*)?${MONEY})?(?:\s+after \d+ days)?`;
const PHRASES = [
  BONUS,
  String.raw`(?:(?:up to|earn|plus|an?)\s+)*${MONEY}(?:\s*(?:-|–|to)\s*${MONEY})?\s+(?:bonus|incentives?|sign(?:ing)?[\s-]*on)`,
  String.raw`bonus(?:es)?:?\s+(?:up to\s+)?${MONEY}(?:\s*(?:-|–|to)\s*${MONEY})?`,
  String.raw`(?:${MONEY}\s+)?sign[\s-]*(?:on|up)(?:\s+bonus)?\s+(?:is\s+)?available|sign[\s-]*on\s+(?:up to\s+)?${MONEY}`,
  String.raw`(?:immediate|multiple|several|\d{1,2}|two|three|four)\s+(?:openings?|needs|vacanc(?:y|ies)|positions(?:\s+available)?)`,
  // "Willing to Train!", "Benefits day ONE!", "NEW Gym Opening!", "#1 Hospital in California!"
  String.raw`(?:(?:we\s+(?:are\s+)?|company\s+)?(?:willing\s+to|will)\s+train|(?:full\s+|free\s+)?(?:paid\s+)?training\s+(?:is\s+)?(?:provided|available|included|offered)|paid\s+training)`,
  String.raw`(?:(?:full\s+|great\s+)?benefits\s+(?:from\s+|on\s+|start(?:ing)?\s+)?day\s+(?:one|1)|day\s+(?:one|1)\s+benefits)`,
  String.raw`(?:brand\s+)?new\s+(?:gym|store|restaurant|location|clinic|office|salon|center|facility)\s+(?:now\s+)?open(?:ing)?(?:\s+soon)?`,
  String.raw`#1\s+[\p{L} ]{3,30}\s+in\s+(?:the\s+)?[\p{L} ]{3,20}`,
  String.raw`relocation\s+(?:assistance|package|support)(?:\s+(?:is\s+)?(?:available|offered|provided))?(?:\s+(?:up to\s+)?${MONEY})?`,
  String.raw`work\s+close\s+to\s+home`,
  String.raw`(?:we(?:['’]re| are)\s+)?(?:now|immediately|urgently|actively|currently)\s+hiring(?:\s+(?:now|immediately|asap|for all shifts))?`,
  String.raw`(?:we(?:['’]re| are)\s+)?hiring\s+(?:now|immediately|asap|urgently|today|fast|event)`,
  String.raw`(?:urgent(?:ly)?|immediate(?:ly)?)(?:\s+(?:need(?:ed)?|hir(?:e|ing)|openings?|start|positions?|requirement|vacanc(?:y|ies)|interviews?|availability|available))?`,
  String.raw`(?:needed|start|starts|hire)?\s*(?:asap|a\.s\.a\.p\.?)`,
  String.raw`(?:apply|start|interview)\s+(?:now|today|immediately)(?:\s+to\s+(?:avail|get|receive|earn|claim)(?=\s+\$?\d))?`,
  String.raw`(?:come\s+)?join\s+(?:our|the)\s+(?:\p{L}+\s+){0,3}team(?:\s+(?:today|now))?`,
  String.raw`(?:get\s+|be\s+)?paid\s+(?:daily|weekly|every day)|(?:daily|weekly|next[\s-]day|same[\s-]day|instant|bi-?weekly)\s+pay(?:outs?|checks?)?`,
  String.raw`(?:great|excellent|amazing|good|competitive|top|awesome|full|generous|fantastic)\s+(?:pay|benefits?|perks|wages?|salary|commissions?|compensation|opportunity|culture|hours)`,
  // "Get a FREE Master's Degree", "Free Employee Healthcare", "Recognized as Top Place to Work"
  String.raw`(?:(?:get|earn|with)\s+)?(?:an?\s+|your\s+)?free\s+(?:(?:employee|staff|on-?site|paid)\s+)?(?:health\s?care|health\s+insurance|housing|child\s?care|meals?|lunch(?:es)?|(?:cdl\s+)?training|tuition|(?:master|bachelor)['’]?s?\s+degree|college|gym(?:\s+membership)?|parking)`,
  String.raw`(?:(?:recognized|voted|named|certified|ranked|rated)\s+(?:as\s+)?)?(?:an?\s+)?(?:#?1\s+)?(?:best|top|great)\s+(?:place|workplace)s?\s+to\s+work`,
];
const AD = `(?:${PHRASES.join('|')})`;
const ONLY_ADS = new RegExp(String.raw`^[\s$!.*]*${AD}(?:\s*(?:[,&+/!.$]|and|with|plus)*\s*(?:${AD}|benefits))*[\s$!.*]*$`, 'iu');
/** "Technician 700 sign on bonus!", "Caregivers needed ASAP", "Repair (Night Shift) $4-6k Bonus!", "- Up to a $6,000 Bonus": an ad at the end with nothing between. */
const AT_END = new RegExp(String.raw`(?<=[\p{L}\p{N})\].])(?<!\ba(?=\s+plus\b))(?:\s+|\s*[-–/]\s*)(?:plus\s+|with\s+|w\/\s*|\+\s*|and\s+|needed\s+)?[$*]*(?:${BONUS}|(?:(?:up to|earn)\s+)*(?:an?\s+)?${MONEY}(?:\s*(?:-|–|to)\s*${MONEY})?\s+(?:bonus|sign[\s-]*on)|bonus(?:es)?:?\s+(?:up to\s+)?\$\s?\d[\d,]*\s?k?\+?(?:\s*(?:-|–|to)\s*${MONEY})?|sign[\s-]*on\s+(?:available|(?:up to\s+)?${MONEY})|immediate\s+(?:openings?|start)|(?<=ist\s)opening|urgently\s+needed|(?:needed\s+)?asap|(?:immediately|urgently|now)\s+hiring|hiring\s+(?:now|immediately|asap|urgently)|(?:weekly|daily)\s+pay)[\s$!.]*$`, 'iu');
/** "5K Sign On Bonus Driver Class A", "Sign-On Bonus Direct Support Professional". */
const BONUS_FIRST = new RegExp(String.raw`^\W*(?:${MONEY}\s*)?sign[\s-]*on\s+bonus\s+(?=\p{Lu}\p{L}{2})(?!Up|Avail|Of|Elig)`, 'iu');
/** "Now Hiring Line Cooks", "Hiring: Line Cook", "Join Our Team in Enfield, CT: Line Cook". */
const AT_START = /^(?:(?:we(?:['’]re| are)\s+)?(?:now|immediately|urgently|actively)\s+hiring|urgent(?:ly)?\s+hiring|join\s+(?:our|the)\s+team(?=\s+(?:in|as)\b)|(?:we(?:['’]re| are)\s+)?hiring(?=\s*[:!]))(?:\s+in\s+[^:]{2,40}:|\s+(?:for|as)\s+(?:an?\s+)?|\s+an?\s+(?=\p{Lu})|\s*[:!–—|-])?\s*(?=[\p{Lu}\d(])/iu;
/** Where a title is cut into pieces: a dash with a space, a bar, a comma, a colon, an exclamation mark. */
const CUT = /(\s*[-–—~]\s+|\s+[-–—~]\s*|\s*[|•!]+\s*|,\s+|:\s+|\s+\+\s+|\s*\/\/\s*|\s+(?=\())/;

/** A title in pieces without those `drop` says to; what stood between them goes along. */
function without(title: string, drop: (piece: string) => boolean): string {
  const open = title.replace(/\s*[([]+([^()[\]]*)[)\]]+/g, (all: string, inner: string) => (drop(inner) ? '' : all));
  const bits = open.split(CUT);
  let out = '';
  let before = '';
  for (let i = 0; i < bits.length; i += 2) {
    const piece = bits[i]!;
    // After a dropped piece, the mark that stood before it joins the rest: "Cook - Hiring Now! Nights" is "Cook - Nights".
    before ||= bits[i - 1] ?? '';
    if (piece.trim() && drop(piece)) continue;
    if (piece.trim() || i === 0 || bits[i - 1] === before) out += (out ? before : '') + piece;
    before = '';
  }
  return out;
}

const tidyEnd = (s: string) => s.replace(/\s+[-–—|,]\s+(?=\()/g, ' ').replace(/^[\s,|:–—+&-]+(?=\p{L}|\d)/u, '').replace(/[\s,|:–—+&-]+$/, '');
const namesJob = (s: string) => /\p{L}{2}/u.test(s) && !/^(?:jobs?|careers?|openings?|positions?|all shifts|full[\s-]time|part[\s-]time|remote)$/i.test(s.trim());

/** "Caregiver Needed", "Boat Technicians Wanted!": the job is a caregiver. "Experience Needed", "As Needed" and "Help Wanted" say something else. */
const NEEDED =
  /(?<=\p{L}|\))(?<!\b(?:experience|exp|as|if|when|where|flexibility|availability|licen[sc]es?|certifications?|certs?|degree|skills|help|vehicle|car|truck|transportation|travel|training|no|sponsorship|clearance|is|are|not|speakers?))\s+(?:urgently\s+|immediately\s+)?(?:needed|wanted)(?=\s*(?:[!|–—(,]|-|$)|\s+(?:for|in|at|near|to|PT|FT)\b)/giu;
/** "Hiring Caregivers", "RIGHT ACCORD is HIRING a Care Manager"; not a "Hiring Manager" or "Hiring Events Lead". */
const HIRING = /^(?:hiring\s+(?:for\s+)?(?:an?\s+|\d{1,3}\s+)?(?!manager|events?|coordinator|operations|success|partner|and\b|&)(?=(?:[\p{L}-]+\s+){0,3}(?:\p{L}|-)*(?:ers|ors|operator|ists|ians|ants|nurses|aides|cooks|drivers?|caregivers?|technicians?|cna|hha|rn|lpn)\b)|[^!:|–—]{2,40}?\s+is\s+(?:now\s+)?hiring\s+(?:for\s+)?(?:an?\s+)?(?=\p{L}{3}))/iu;

/** "SQL Developer (Remote Opportunity)", "Oral Surgeon Opening", "Medical Assistant Float (Seasonal Position)": the word adds nothing. */
const NOTHING_MORE = /(?<=\(\s*(?:fully )?(?:remote|seasonal|hybrid|temporary|part[- ]time|full[- ]time|casual|per diem|bilingual|after-school|on-?site)(?: (?:remote|seasonal|telehealth))?) (?:opportunity|position)(?=\s*\))|(?<=(?:\p{L}{2}(?:er|or|ist|ian|ant)|nurse|aide|surgeon|clerk|cook)s?) (?:job )?(?:positions?|openings?)\W*$/giu;

/** "Roofing Sales Consultant | Six-Figure Income (Hunters and Closers Wanted)", "Roofing Pro - We Train You - Six-Figure Income Potential". */
const SIX_FIGURES = /(?<=\p{L}{3})\s*[-–—|(]\s*(?:(?:we train you|no experience (?:needed|required))\s*[-–—|]\s*)?six[- ]figure\b.*$/iu;

export function withoutAds(title: string): string {
  const quiet = withoutNoise(title.replace(SIX_FIGURES, '')).replace(NOTHING_MORE, '');
  // "Dishwasher!", "Caregivers! East Pasco"; a brand keeps its own: "MONOPOLY GO!"
  if (/\b(?:go|yahoo|jeopardy)!/i.test(quiet)) return quiet;
  const calm = quiet.replace(/\s*!+(?=\s*(?:$|[-–—|(,&+)]))/g, '').replace(/(?<=\p{L})!+\s+(?=\p{Lu})/gu, ' - ');
  const t = calm === quiet ? quiet : tidyEnd(calm);
  return t !== title && namesJob(t) ? t : title;
}

function withoutNoise(title: string): string {
  if (!/needed|wanted|train|day (?:one|1)\b|opening|#1|relocation|close to home|sign[\s-]*on|bonus|hiring|urgent|immediate|asap|\bpay|\bpaid|apply|join|benefits|great|competitive|start|interview|incentive|\bfree\b|place to work/i.test(title)) return title;
  let t = without(title, (p) => ONLY_ADS.test(p));
  t = t.replace(AT_START, '').replace(BONUS_FIRST, '').replace(HIRING, '').replace(NEEDED, '').replace(AT_END, '');
  // The same words from a dash on: "RN - Nights $5,000 Sign On Bonus - Hiring Now" may leave another ad at the end.
  t = tidyEnd(t.replace(AT_END, ''));
  // "$59 per hour PLUS $500- $1,000 sign-on bonus!": the first half of the range stood on the other side of a dash.
  if (t !== title) t = tidyEnd(t.replace(/\s+(?:plus|and|&|\+|up to)\s+\$\s?\d[\d,]*\s?k?\s*$/i, ''));
  return t !== title && namesJob(t) ? t : title;
}

const RATE = String.raw`(?:(?:up to|from|start(?:s|ing)? (?:pay |rate |wage )?(?:at|of)|starting(?: pay| rate| wage)?|earn|pay(?:s|ing)?|make|avg\.?|average)\s*:?\s*)*\$\s?(\d[\d,]*(?:\.\d+)?)\s?(k)?\+?(?:\s*(?:-|–|—|to)\s*\$?\s?\d[\d,]*(?:\.\d+)?\s?k?\+?)?\s*(?:(?:\/|per|an?)?\s*(?:hr|hour|h|yr|year|week|wk|month|day|visit|session|class)\b\.?|hourly(?:\s+rate)?|annually|salary)?(?:\s*(?:doe|\+\s*tips|plus tips|base))?`;
const ONLY_RATE = new RegExp(String.raw`^[\s!*]*${RATE}[\s!*]*$`, 'i');
const RATE_AT_START = new RegExp(String.raw`^${RATE}\s+(?:[-–|]\s+)?(?=\p{L}{3})`, 'iu');
const RATE_AT_END = new RegExp(String.raw`(?<=[\p{L})])\s+${RATE}[\s!*]*$`, 'iu');

/** A title without the pay in it, when the same pay is shown beside it: "Eyewear Rep $23/hr" next to "$23 an hour". */
export function withoutRate(title: string, pay: { min: number; max: number } | null): string {
  if (!pay || !title.includes('$')) return title;
  const same = (m: RegExpExecArray | null) => {
    const said = m ? Number(m[1]!.replaceAll(',', '')) * (m[2] ? 1000 : 1) : NaN;
    return said === pay.min || said === pay.max;
  };
  let t = without(title, (p) => same(ONLY_RATE.exec(p)));
  if (same(RATE_AT_END.exec(t))) t = t.replace(RATE_AT_END, '');
  if (same(RATE_AT_START.exec(t))) t = t.replace(RATE_AT_START, '').replace(/^\p{Ll}/u, (c) => c.toUpperCase());
  t = tidyEnd(t);
  return t !== title && namesJob(t) ? t : title;
}
