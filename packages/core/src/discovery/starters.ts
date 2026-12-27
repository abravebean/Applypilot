/**
 * What a posting says to people starting out or starting over: the youngest age it hires, that new graduates are
 * wanted, that career changers are, and which other kinds of work it counts as experience. Each answer comes with the
 * posting's own sentence, so a list can show why a job is on it. Unclear wording says nothing.
 */

export interface Said {
  /** The sentence it was read from, short enough for a row. */
  said: string;
}

const MOST = 170;
/** A line or sentence without its bullet, cut at a word. */
function quote(s: string): string {
  const t = s.replace(/^(?:&middot;|[\s\-–—•*·▪●◦○✓✔➢>])+/u, '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
  return t.length <= MOST ? t : `${t.slice(0, MOST).replace(/[\s,;:]+\S*$/, '')}…`;
}
/** Lines, and the sentences of long ones. */
const sentences = (text: string): string[] => text.split('\n').flatMap((l) => (l.length > 160 ? l.split(/(?<=[.!?]) (?=[\p{Lu}\d])/u) : [l])).filter((s) => s.trim());

// ------------------------------------------------------------------ age

const WORDS: Record<string, number> = { fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, 'twenty-one': 21 };
const N = String.raw`(?:(fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty-one)(?: ?\(\d\d\))?|(1[4-9]|2[0-5]))`;
const AGES = [
  // "Must be at least 16 years of age", "minimum of 16 years old"
  new RegExp(String.raw`\b(?:at least|minimum(?: age)?(?: of| is|:)?|must be|be|currently|age of|are|is) (?:the age of |age )?${N}\+?[- ]?(?:years?|yrs?\.?)(?:[- ]of[- ]age|[- ]old)`, 'gi'),
  // "16 years of age or older", "16+ years old", "age 17 with work permit"
  new RegExp(String.raw`(?<![-–$])\b${N}(?:\+ (?:years?|yrs?)(?: of age| old)|(?:(?: (?:years?|yrs?)(?: of age| old)?)? (?:or|and|&) (?:older|over)))`, 'gi'),
  new RegExp(String.raw`\bminimum (?:hiring |working )?age(?: requirements?)?(?: is|:| of| -)? ?\(?(?:at least )?${N}\b(?! ?(?:%|hours|\$))`, 'gi'),
  new RegExp(String.raw`\bmust be (?:at least )?(?:age )?${N}\+?(?=\s*(?:[.,;()\n]|$|to (?:apply|work|be)|with\b))`, 'gi'),
  new RegExp(String.raw`\bage ${N} with (?:a )?(?:valid )?work permit`, 'gi'),
];
/** The age is of someone looked after, taught, insured or sold to, or on a vaccine record ("issued at the age of 16 or older"). */
const NOT_STAFF = /\b(?:child(?:ren)?|kids|patients?|clients?|residents|participants?|campers|dependents?|youth,|students? \(?(?:aged?|ages|between)|victims?|older youth|foster care|individuals served|customers?|guests|benefits?|401|insurance|eligib\w+ (?:for|to participate)|pets|household|issued|immuni[sz]\w*|vaccin\w*|tuberculosis|TB)\b/i;
/** An older age asked for one duty: "18 to drive", "21 for any position that serves alcohol". */
const ONE_DUTY = /\b(?:driv\w+|vehicles?|operat\w+|equipment|machin\w+|slicers?|alcohol\w*|deliver\w*|notary|kiddie|depending on)\b/i;

/**
 * The youngest age under 18 the posting says it hires, or null. A posting that also asks for 18 or more is left out,
 * unless that is for one duty or depends on the state.
 */
export function youngestAge(text: string): ({ age: number } & Said) | null {
  if (!/\b(?:1[4-7]|fourteen|fifteen|sixteen|seventeen)\b/i.test(text)) return null;
  let young: ({ age: number } & Said) | null = null;
  for (const s of sentences(text)) {
    if (!/\b(?:1[4-9]|2[0-5]|\w+teen|twenty-one)\b/i.test(s) || NOT_STAFF.test(s)) continue;
    const ages = AGES.flatMap((re) => [...s.matchAll(re)].map((m) => WORDS[(m[1] ?? '').toLowerCase()] ?? Number(m[2]))).filter(Boolean);
    if (!ages.length) continue;
    if (ages.some((a) => a >= 18) && !ONE_DUTY.test(s)) return null;
    const age = Math.min(...ages);
    if (age < 18 && (!young || age < young.age)) young = { age, said: quote(s) };
  }
  return young;
}

// ------------------------------------------------------------------ new graduates

const GRAD = /\b(?:(?:new|recent|university|upcoming|fresh)[- ](?:college |university |nurs\w+ |RN )?grad(?:uate)?s?|recent college grads?|college grad(?:uate)?s|early[- ]career)\b/i;
const GRAD_TITLE = /\b(?:(?:new|recent|university|college)[- ](?:college )?grad(?:uate)?s?|early[- ]career|early talent|graduate (?:program|trainee))\b|\bclass of 20\d\d\b/i;
const WANTED = /\b(?:welcom\w*|encourag\w*|ideal|perfect|great (?:for|fit|opportunity|role|position)|excellent (?:opportunity|fit)|good fit|strong fit|apply|open to|eligible|hiring|considered|looking (?:for|to)|seeking|whether you|are you|opportunity for|designed for|built for|this is an? early|training (?:&|and) mentorship)\b/i;
const NOT_WANTED = /\bno (?:new|recent) grad|\b(?:not|unable|cannot|can['’]t|won['’]t|unfortunately)\b[^.]{0,60}\bgrad|\bgrad\w*[^.]{0,40}\b(?:not (?:eligible|accepted|considered|be)|cannot)\b/i;
/** Work with new graduates, not work for them. */
const ABOUT_THEM = /\brecruit(?:er|ing|ment)s?\b|\bsourc(?:er|ing)\b|\btalent (?:acquisition|pools?|pipelines?)\b|\bpools?\b|\b(?:mentor|coach|train|supervis|support|guide|teach|onboard|precept)(?:s|ing|e)? (?:\w+ ){0,3}(?:new|recent|early)\b/i;

/** The sentence that says new graduates are wanted, or null. The title alone can say it. */
export function wantsGraduates(title: string, text: string): Said | null {
  if (ABOUT_THEM.test(title)) return null;
  if (GRAD_TITLE.test(title)) return { said: '' };
  if (!GRAD.test(text)) return null;
  for (const s of sentences(text)) if (GRAD.test(s) && WANTED.test(s) && !NOT_WANTED.test(s) && !ABOUT_THEM.test(s) && !/\?:|\bN\/A\b/.test(s)) return { said: quote(s) };
  return null;
}

/** Doctors, dentists and vets: their first job comes after years of training, and nobody looks for it under entry level. */
const DOCTOR = /\b(?:physicians?(?! (?:assistants?|associates?|liaison|relations|recruit\w*|coordinator|office|practice))|surgeons?|dentists?|\w*dontists?|veterinarians?|dvm|optometrists?|podiatrists?|psychiatrists?|radiologists?|cardiologists?|\w*(?:neur|dermat|ophthalm|ur|gastroenter|endocrin|on?c|gynec|nephr|pulmon|rheumat|hemat|anesthesi)ologists?|an(?:a)?esthetists?|crna|hospitalists?|chiropractors?|fellowship)\b/i;
/** An employer's own words on every job it has: "an undergraduate student exploring possibilities, or a recent graduate". */
const FOR_ANYBODY = /\bexploring possibilities\b/i;
/** New graduates themselves, not everyone "early in their career": that can mean five years. */
const NEW_GRAD = /\b(?:new|recent|upcoming|fresh)[- ](?:college |university |nurs\w+ |RN )?grad(?:uate)?s?\b/i;
/** True when the posting's text says someone just out of school may apply: "New grads and experienced DVMs are both welcome". */
export function takesNewGraduates(title: string, text: string): boolean {
  const grad = NEW_GRAD.test(text) && (!DOCTOR.test(title) || /\bnurse practitioner|\b(?:np|pa|app)\b/i.test(title)) ? wantsGraduates(title, text) : null;
  return Boolean(grad && NEW_GRAD.test(grad.said) && !FOR_ANYBODY.test(grad.said));
}

// ------------------------------------------------------------------ career changers

const CHANGERS = /\bcareer[- ]chang(?:ers?|es?)\b|\bchang(?:e|ing) careers\b/i;
const CHANGERS_WANTED = /\b(?:welcom\w*|encourag\w*|ideal|perfect|great|apply|open to|looking (?:for|to)|considering|ready for|whether you|are you|making a|thinking (?:about|of))\b/i;

/** The sentence that welcomes people changing careers, or null. */
export function wantsChangers(text: string): Said | null {
  if (!CHANGERS.test(text)) return null;
  const s = sentences(text).find((x) => CHANGERS.test(x) && CHANGERS_WANTED.test(x) && !/\b(?:help(?:s|ing)?|clients?|learners|job seekers|students) \b|\bnot\b/i.test(x));
  return s ? { said: quote(s) } : null;
}

export type Past = 'retail' | 'food' | 'service' | 'office' | 'teaching' | 'care' | 'warehouse' | 'sales' | 'construction' | 'military';
/** Each kind of past work, as postings name it. */
const PAST: Record<Past, RegExp> = {
  retail: /\bretail\b(?! (?:construction|fit|space|automotive|lending|build))/gi,
  food: /\b(?:restaurants?(?! construction)|food[- ]service|food (?:and|&) beverage|hospitality|hotels?|bartend\w*|barista|serving)\b/gi,
  service: /\b(?:customer[- ]service|customer support|call[- ]cent(?:er|re)s?|contact center)\b/gi,
  office: /\b(?:clerical|administrative|office administration|front desk|receptionist)\b/gi,
  teaching: /\b(?:teaching(?! (?:skills|of))|teachers?|child ?care|tutoring)\b|(?<=, )education(?=,)/gi,
  care: /\b(?:caregiving|caregivers?|home health|patient care|medical office)\b|(?<=, |\bor )health ?care(?=,|$|\.| is| or| a plus)/gi,
  warehouse: /\b(?:warehouse|warehousing|(?<!\b(?:show|event|travel|meeting) )logistics|manufacturing|assembly)\b/gi,
  sales: /\bsales\b/gi,
  construction: /\b(?:construction(?! (?:accounting|equipment|law|customers))|skilled trades?|landscaping|carpentry)\b/gi,
  military: /\b(?:military|veterans?(?![- ](?:management|leader\w*|team|owned|staff|coach\w*|instructor))|armed forces)\b/gi,
};
export const PASTS = Object.keys(PAST) as Past[];
/** The past work's own jobs: someone leaving a kitchen is not looking for "Line Cook". By the job's title and field. */
const OWN: Record<Past, { title: RegExp; fields: readonly string[] }> = {
  retail: { title: /\b(?:retail|stores?|cashiers?|merchandis\w*|key ?holders?|brand (?:rep\w*|ambassador|specialist)s?|shoppers?|clerks?|stylists?|t-mobile|sales associates?|eyewear|makeup|grocery|seasonal associate)\b/i, fields: [] },
  food: { title: /\b(?:cooks?|chef|servers?|food|deli|dining|dietary|nutrition|hotel|guest|kitchen|restaurant|culinary|bartender|barista|host(?:ess)?|banquet|catering|housekeep\w*)\b/i, fields: ['hospitality'] },
  service: { title: /\b(?:customer|client|member|guest) (?:service|support|care|experience)|\bcall center\b/i, fields: ['support'] },
  office: { title: /\b(?:receptionist|front (?:desk|office)|office|administrative|clerk|secretary|admin)\b/i, fields: ['admin'] },
  teaching: { title: /\b(?:teach\w*|instructor|tutor|school|faculty|classroom|child ?care|educator)\b/i, fields: ['education'] },
  care: { title: /\b(?:caregiver|nurs\w+|medical|patient|health|clinical|care|cna|hha)\b/i, fields: ['healthcare'] },
  warehouse: { title: /\b(?:warehouse|materials? handl\w*|forklift|shipping|receiving|production|assembl\w+|manufacturing|machin\w+|pick\w*|pack\w*|logistics)\b/i, fields: ['engineering'] },
  sales: { title: /\b(?:sales\w*|account (?:executive|manager)|business development|brand|store|retail)\b/i, fields: ['sales'] },
  construction: { title: /\b(?:construction|superintendent|estimator|laborer|carpent\w+)\b/i, fields: ['trades', 'engineering'] },
  military: { title: /\b(?:military|army|navy|skillbridge)\b/i, fields: [] },
};
/** Needs a license or a degree that past work in another field doesn't give. */
const LICENSED = /\b(?:nurses?|rn|lpn|lvn|therapists?|physicians?|pharmacists?|dentists?|hygienist|psychologist|attorney|counsel|bcba|paramedic|veterinarian|dietitian|audiologist|engineers?|project managers?|architects?|scientists?)\b/i;
/** Nobody starts over at the top. */
const AT_THE_TOP = /\b(?:director|vice president|vp|svp|chief|head of|c[efo]o)\b/i;
/** Other kinds of work a list like this names; one beside the person's own shows the line is a list of backgrounds. */
const OTHER_WORK = /\b(?:customer[- ]facing|client[- ]facing|public[- ]facing|events?|fitness|banking|insurance|marketing|recruit(?:ing|ment)|social (?:work|services)|counseling|athletics|sports|real estate|property management|leasing|transportation|automotive|agriculture|cleaning|housekeeping|collections|account management|customer success|non-?profits?|public service|law enforcement|security|accounting|other (?:field|industry|industries))\b/i;
const EXPERIENCE = /\b(?:experience|backgrounds?)\b/gi;
/** The kinds of work are who the company sells to, one trade's own demand, or not about the person at all. */
const NOT_A_PAST = /\b(?:fit-?outs?|tenant improvements|multi-?family|medical bills|sell(?:ing)? (?:to|into)|sold|vendors?|software|saas|b2b|data|tax|erp|construction projects?|multi-site|regulat\w+|certif\w+|licen[sc]\w+|bachelor|degree|design(?:ing)?|audit\w*|manag(?:ing|ement) (?:of|a|the)|supervis\w+|leadership|years? of (?:progressive|management)|background (?:checks?|screening)|benefits|discounts?|compensation|equivalent combination|not replace|enhance|shopping|shaping|whether they|provider of|factors|criteria|unforgettable|exceptional|delivering|seamless|our (?:\w+ )?(?:experience|customers|guests|patients|clients))\b/i;

/** How far a kind of work may stand from the word "experience" to be the experience meant. */
const near = (s: string, re: RegExp): boolean => {
  const at = [...s.matchAll(EXPERIENCE)].map((m) => [m.index, m.index + m[0].length] as const);
  return [...s.matchAll(re)].some((m) => at.some(([from, to]) => (m.index >= to ? m.index - to <= 100 : from - (m.index + m[0].length) <= 60)));
};

/**
 * Kinds of past work the posting counts as experience for a job of another kind, each with its sentence. Read only from
 * a line that names several ("experience in retail, hospitality or customer service"), so one trade's own requirement
 * is not taken for an invitation.
 */
export function countsPast(job: { title: string; field: string }, text: string): Map<Past, string> {
  const out = new Map<Past, string>();
  if (LICENSED.test(job.title) || AT_THE_TOP.test(job.title)) return out;
  for (const s of sentences(text)) {
    if (s.length > 320 || !/\b(?:experience|backgrounds?)\b/i.test(s) || !/,|\/|\bor\b/.test(s) || NOT_A_PAST.test(s)) continue;
    const named = PASTS.filter((p) => near(s, PAST[p]));
    if (!named.length || named.length + (OTHER_WORK.test(s) ? 1 : 0) < 2) continue;
    for (const p of named) if (!out.has(p) && !OWN[p].fields.includes(job.field) && !OWN[p].title.test(job.title)) out.set(p, quote(s));
  }
  return out;
}

/** The kind of past work a job title is ("Cashier" → retail), for a list picked from someone's own titles. */
export const pastOf = (title: string): Past | null => PASTS.find((p) => OWN[p].title.test(title)) ?? null;
