import { STATE_NAMES } from '../config/states.ts';
import { EVERYDAY, FEW_KEYWORDS } from './everyday-words.ts';
import { sameThing } from './same-thing.ts';
import { askLines, type LineContext } from './sections.ts';
import { findSkills, skillMentions, type SkillDef } from './skills.ts';

/**
 * The recruiter keyword scan: what a recruiter's search box or a browser extension (Jobalytics, Jobscan) does.
 * It reads the posting's own words, then checks whether those exact words (or the same words with a plural "s")
 * are on the resume. Two names of one thing match ("SOPs" and "standard operating procedures", same-thing.ts), and
 * nothing looser: "UI automation scripts" does not match "test automation", and "QA Analyst" does not match "QA
 * Engineer", because a keyword search wouldn't match them either.
 *
 * Be honest about what this is: Greenhouse, Lever and Workday mostly let recruiters search and filter on keywords;
 * they do not publish a match score. This is an approximation of that search, kept apart from the bot's fit score
 * (which credits related skills) on purpose. It never changes what is sent.
 *
 * It only reports. A missing phrase is never added to a resume: the resume holds the person's own lines.
 */
export type TermKind = 'title' | 'hard' | 'soft';

export interface LiteralTerm {
  /** Lower-case phrase as the posting words it. */
  term: string;
  kind: TermKind;
  /** Strongest section it appears in (1 required, 0.75 responsibilities, 0.4 nice-to-have), times kind weight. */
  weight: number;
  /** How many posting lines mention it. */
  count: number;
  /** Other spellings the posting uses for the same keyword ("nodejs" for "node.js"); any one on the resume matches. */
  variants?: string[];
}

export interface MissingTerm {
  term: string;
  kind: TermKind;
  /** The same words are on the master resume: a different pick of lines would bring them back. */
  onMaster: boolean;
  /** A line of this resume that shares a word with the phrase but not the phrase, when there is one. */
  nearLine: string | null;
}

export interface RecruiterScan {
  /** Weighted share of the posting's phrases found word for word, 0-100. */
  score: number;
  hardScore: number | null;
  softScore: number | null;
  title: { posting: string; found: boolean };
  matched: string[];
  missing: MissingTerm[];
}

/** Soft skills recruiters search for. Matched as written in the posting. */
const SOFT: RegExp[] = [
  /\bcommunication( skills)?\b/i,
  /\b(written|verbal|oral) communication\b/i,
  /\bdecision[- ]making\b/i,
  /\bproblem[- ]solving\b/i,
  /\bcritical thinking\b/i,
  /\bcollaborat(ion|ive|e)\b/i,
  /\bteamwork\b/i,
  /\bleadership\b/i,
  /\btime management\b/i,
  /\battention to detail\b/i,
  /\badaptab(le|ility)\b/i,
  /\bcreativ(e|ity)\b/i,
  /\bself[- ]motivated\b/i,
  /\bwork independently\b/i,
  /\bstakeholders?\b/i,
  /\bcross[- ]functional\b/i,
  /\banalytical (skills|thinking|mindset)\b/i,
  /\binterpersonal skills\b/i,
  /\borganizational skills\b/i,
  /\bmentor(ing|ship)?\b/i,
];

/** Hard-skill vocabulary beyond the dictionary: phrases a posting writes that recruiters search verbatim. */
const HARD_EXTRA: RegExp[] = [
  /\bartificial intelligence\b/i,
  /\bmachine learning\b/i,
  /\bgenerative ai\b/i,
  /\bcontinuous (integration|delivery|deployment)\b/i,
  /\bscrum\b/i,
  /\bsoftware development life ?cycle\b/i,
  /\bdata analysis\b/i,
  /\bapi testing\b/i,
  /\bperformance testing\b/i,
  /\bsecurity testing\b/i,
  /\bbug tracking\b/i,
  /\bdefect (tracking|management)\b/i,
];

/**
 * Broader single- and multi-word vocabulary that Jobalytics-style scanners flag: domains, methods, cloud/tools,
 * quality words. Matched as the posting wrote them; each is only reported, never added to a resume.
 */
const HARD_BROAD: RegExp[] = [
  /\buser acceptance testing\b/i,
  /\buat\b/i,
  /\busability( testing)?\b/i,
  /\buser experience\b/i,
  /\bvalidation\b/i,
  /\bsix sigma\b/i,
  /\blean (manufacturing|six sigma|management|principles|methodolog(y|ies))\b/i,
  /\broot cause( analysis)?\b/i,
  /\breliability\b/i,
  /\brelational databases?\b/i,
  /\bprocess improvement\b/i,
  /\bcontinuous improvement\b/i,
  /\bmetrics\b/i,
  /\bkpis?\b/i,
  /\bllms?\b/i,
  /\bdocumentation\b/i,
  /\bdesign\b/i,
  /\bcomputer science\b/i,
  /\bcloud\b/i,
  /\bbusiness (processes|models|requirements|rules|analysis)\b/i,
  /\bazure\b/i,
  /\baws\b/i,
  /\bgcp\b/i,
  /\bautomation tools\b/i,
  /\bautomation\b/i,
  /\barchitecture\b/i,
  /\banalytics\b/i,
  /\baml\b/i,
  /\bkyc\b/i,
  /\bfraud( detection| prevention)?\b/i,
  /\bpayments?\b/i,
  /\brisk( management| assessment)?\b/i,
  /\bcompliance\b/i,
  /\bregulatory\b/i,
  /\bdata (quality|integrity|analytics|governance|modeling|migration|warehouse)\b/i,
  /\breporting\b/i,
  /\bdashboards?\b/i,
  /\bworkflows?\b/i,
  /\bscalab(le|ility)\b/i,
  /\bmicroservices\b/i,
  /\bregression\b/i,
  /\btest (planning|plans?)\b/i,
  /\btest strategy\b/i,
  /\btest (cases?|scripts?|data|management|coverage)\b/i,
  /\bstrategy\b/i,
  /\bmobile(?=,? (and|&|or) web\b| (apps?|applications?|development|testing|games?|devices?)\b)/i,
  /\bwaterfall\b/i,
  /\bkanban\b/i,
  /\bdevops\b/i,
  /\bmonitoring\b/i,
  /\btroubleshooting\b/i,
  /\bdebugging\b/i,
  /\bincident (management|response)\b/i,
  /\bcustomer (service|support|experience)\b/i,
];
/** Quality/attitude words recruiters search for; weighted as soft skills. */
const SOFT_BROAD: RegExp[] = [
  /\bfast[- ]paced\b/i,
  /\banalytical\b/i,
  /\bcollaborate\b/i,
  /\bproactive\b/i,
  /\bdetail[- ]oriented\b/i,
  /\bresourceful\b/i,
  /\bprioritiz(e|ation)\b/i,
  /\bmulti[- ]?task(ing)?\b/i,
];

const CONTEXT_WEIGHT: Record<Exclude<LineContext, 'ignore'>, number> = { required: 1, other: 0.75, preferred: 0.4 };
const KIND_WEIGHT: Record<TermKind, number> = { title: 2, hard: 1, soft: 0.5 };
const MAX_TERMS = 70;

/**
 * Words most postings hold somewhere, whatever the job ("work with marketing and finance", "manage risk"). One is a
 * keyword only where the posting makes it the job: in the title, or on three lines or more.
 */
const GENERIC = new Set(
  `operations engineering design analysis research infrastructure architecture optimization security risk risks reliability workflow
  workflows metrics strategy validation finance marketing legal sales programming audit audits scalable scalability
  regulatory monitoring payment payments logistics uptime cloud analytics reporting documentation presentation presentations
  communications mentoring drawing scripting consulting prototype prototypes transactions billing teaching`
    .split(/\s+/)
    .filter(Boolean),
);
/** Plain words that say little beside a longer keyword that holds them. */
const PLAIN = new Set([...GENERIC, 'compliance', 'automation', 'accounting', 'microsoft', 'leadership', 'inventory', 'procurement']);
const GENERIC_LINES = 3;
/** A posting of a few lines has no room to repeat itself: there one mention is enough. */
const SHORT_POSTING = 8;
/** Words of a job title, never a skill by themselves: the title is a keyword of its own. */
const TITLE_WORD = new Set(['manager', 'director', 'product', 'sales associate', 'supervisor', 'supervisory']);

/** One soft skill in its several wordings: a posting that says "collaborate" and "collaborative" asks for one thing. */
const SOFT_FAMILY: Array<[string, RegExp]> = [
  ['communication', /^((written|verbal|oral) )?communication( skills)?$/],
  ['collaboration', /^(collaborat\w+|teamwork)$/],
  ['mentoring', /^mentor/],
  ['prioritization', /^prioriti/],
  ['multitasking', /^multi ?task/],
  ['attention to detail', /^(attention to detail|detail oriented)$/],
  ['analytical', /^(analytical( \w+)?|critical thinking)$/],
  ['creativity', /^creativ/],
  ['adaptability', /^adaptab/],
  ['stakeholders', /^stakeholders?$/],
  ['root cause', /^root causes?( analysis)?$/],
];

/** Work-authorization, pay and posting boilerplate: never a skill, never something to add to a resume. */
const BOILERPLATE =
  /\b(citizen|citizenship|green card|opt|ead|cpt|h-?1b|visa|sponsor\w*|w-?2|c2c|corp to corp|authorized|authorization|clearance|equal opportunity|eeo|salary|compensation|discussed|later|apply|resume|email|phone|contact)\b/;
/** Words that start a verb phrase ("validate data"), not a keyword. */
const VERB_START = new Set(
  `validate validates validating verify verifying review reviewing execute executing write writing analyze analyzing document documenting
  maintain maintaining manage managing lead leading drive driving own owning deliver delivering coordinate coordinating discuss discussed
  participate participating attend attending communicate communicating assist assisting conduct conducting perform performing
  identify identifying implement implementing develop developing support supporting ensure ensuring install installs installing
  demonstrate demonstrates demonstrating meet meets meeting give giving tackle led leads manages provides provide use uses using
  work works build builds create creates design designs run runs set sets setting assess assessing monitor monitors complete
  completes completing prepare prepares preparing process processes follow follows following operate operates operating
  oversee oversees plan plans promote promotes improve improves improving apply applies applying handle handles handling
  understand understanding define defines defining translate translates shape own owns optimize optimizing track tracks tracking
  configure configuring integrate integrating deploy deploying test tests testing monitor monitoring exceed exceeding obtain
  assigned related various multiple existing overall general applicable appropriate necessary other our their its these those
  internal external new different current ongoing successful effective complex critical high strong youll youre youve shall
  efficient reliable exceptional outstanding superior friendly prompt courteous`
    .split(/\s+/)
    .filter(Boolean),
);
/**
 * A phrase the posting merely repeats ("business value", "improve delivery outcomes", "onsite working model") is
 * kept only when it ends in a noun that names a skill, tool or practice. Named tools come from the dictionary.
 */
const HEAD = new Set(
  `testing test tests automation framework frameworks pipeline pipelines tool tools api apis service services lifecycle integration
  validation analysis architecture database databases platform platforms language languages methodology methodologies workflow
  workflows deployment monitoring security performance scripting scripts coverage engineering development design cloud domain
  standards compliance management benefits claims enrollment eligibility billing applications`
    .split(/\s+/)
    .filter(Boolean),
);
const GLUE = new Set(['and', 'or', 'but', 'as', 'the', 'a', 'an', 'to', 'of', 'in', 'for', 'with', 'on', 'at', 'by']);

const STOP = new Set(
  `a an and are as at be been being but by can could do does for from has have how if in into is it its may more most must
  not of on or our out over per should so such than that the their them then there these they this those through to under
  up upon us via was we were what when where which while who will with within would you your yours ability able across also
  any based both each etc every experience experienced including like new one other own plus preferred proven related relevant
  required requirements responsibilities role strong team teams well work working years year excellent good great highly
  knowledge understanding skills skill familiarity familiar demonstrated solid using use used help ensure make making build
  building support supporting provide providing key level high time day days company candidate candidates position job
  opportunity environment people ideal minimum least bachelor bachelors degree equivalent field nice bonus join looking
  seeking want need needs ensuring including develop developing create creating perform performing identify participate
  collaborate part full paid off`
    .split(/\s+/)
    .filter(Boolean),
);

/** Lower-case words only: hyphens, slashes and punctuation become spaces, so "problem-solving" = "problem solving". */
export function normalizeText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}+/gu, '') // "Andén" is "anden", never "and n"
    .toLowerCase()
    .replace(/(?<=[a-z0-9])['’](?=[a-z])/g, '') // "driver's license" is "drivers license" to a keyword search
    .replace(/[‐-―]/g, '-')
    .replace(/(?<![a-z0-9])([a-z]{1,2}) ?& ?([a-z]{1,2})(?![a-z0-9])/g, '$1&$2') // "P&L", "FP & A": one name
    .replace(/(?<![a-z0-9][a-z]?)&|&(?![a-z]{1,2}(?![a-z0-9]))/g, ' ')
    .replace(/[^a-z0-9+#.& ]+/g, ' ')
    .replace(/\.(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The phrase as whole words, the last word allowed one plural "s"/"es"; a plural term ("SLAs", "payments")
 * also matches its singular. Nothing else is tolerated.
 */
export function literalRegex(term: string): RegExp {
  const words = normalizeText(term).split(' ');
  let last = words.pop()!;
  if (last.length >= 4 && /[^suw]s$/.test(last)) last = last.slice(0, -1);
  words.push(`${esc(last)}(?:e?s)?`);
  for (let i = 0; i < words.length - 1; i++) words[i] = esc(words[i]!);
  return new RegExp(`(?<![a-z0-9+#])${words.join(' ')}(?![a-z0-9+#])`);
}

export function hasLiteral(normalizedText: string, term: string): boolean {
  return literalRegex(term).test(normalizedText);
}

/** The employer's title with level, location and team noise removed: "QA Engineer II (Remote) - Payments" -> "qa engineer". */
export function coreTitle(title: string): string {
  // A browser tab's title on Greenhouse reads "Job Application for QA Analyst at Xebia": keep the role.
  const role = title.replace(/^\s*job application for\s+(.+?)\s+at\s+.+$/i, '$1');
  const bare = role
    .replace(/\([^)]*\)|\[[^\]]*\]|#\s?\d+|\$\s?\d.*$/g, ' ')
    .replace(/\b(?:entry|junior|jr\.?|mid|senior|sr\.?)(?:\s*(?:[-–/]|to)\s*(?:mid|senior|sr\.?))?[- ]level\b|\blevel (?:\d|i{1,3}|iv|v)\b/gi, ' ')
    .trim();
  // "Fraud, Waste, and Abuse Operations Associate": a list inside one title, not a title and its team.
  const list = /^([^,]+(?:,[^,]+)*),\s*(?:and|&|or)\s/i.exec(bare);
  const whole = list && !ROLE_WORD.test(withoutLevel(list[1]!, 'lead|principal')) ? bare.replaceAll(',', ' ') : bare;
  const parts = whole.split(/\s[-–—|/]\s|(?<=[a-z])[-–—]\s|,|\s@\s|:\s/).flatMap((p) => (ROLE_WORD.test(normalizeText(p.split('/')[0]!)) ? p.split('/') : [p])).map(bareRole);
  const first = parts.find(Boolean) ?? '';
  // "HOUSTON - Construction Manager", "MEP - Engineer": the part that names a role, when the first doesn't.
  return ROLE_WORD.test(first) ? first : (parts.find((p) => ROLE_WORD.test(p)) ?? first);
}

/** A word for who does the work: "engineer", "supervisor", "analyst", "assistant", "intern". */
const ROLE_WORD = /(?:er|or|ist|yst|ant|ent|ian|ive|ect|rep|eer|man)s?\b|\b(?:intern|internship|nurse|lpn|rn|cna|cook|chef|clerk|associate|aide|tech|lead|staff|counsel|paralegal|vp|svp|ceo|cto|cfo|head|chief|fellow|apprentice|coach|host|hostess|guard|pilot|guide|barista|resident|crew|member)\b/;
/** Terms of the job at either end of a title, not part of the role: "Remote QA Analyst", "FT", "2027 PhD Resident". */
const TERMS_OF_JOB = String.raw`(?:20\d\d|remote|hybrid|on ?site|full time|part time|ft|pt|prn|temp to hire|temp to perm|temporary|the(?= \w+ \w)|temp|seasonal|freelance|urgent|urgently|now|hiring|immediate|immediately|needed|new hire|traveling|(?:spring|summer|fall|autumn|winter)(?= (?:20\d\d|intern)))`;
function bareRole(part: string): string {
  const role = withoutLevel(part, 'lead|principal');
  // "Content Lead", "School Principal": the word is the role, not a level of one.
  return ROLE_WORD.test(role) || !/\S\s+(?:lead|principal)\b/i.test(part) ? role : withoutLevel(part, '');
}
function withoutLevel(part: string, more: string): string {
  return normalizeText(part)
    .replace(new RegExp(`(?<!technical )\\bstaff\\b|\\b(i{1,3}|iv|v|[1-5]|senior|sr|junior|jr|entry level|mid level${more && `|${more}`})\\b`, 'g'), ' ')
    .replace(/(?<=\w{3}) (?:in|at|near) (?!home\b|house\b|training\b|residence\b|person\b).*$/, '') // "nurse practitioner in exton"
    .replace(/ \d[\d ]*k?$/, '')
    .replace(/(^|\s)\+(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(new RegExp(`^(?:${TERMS_OF_JOB}\\s*)+(?:\\b|$)`), '')
    .replace(new RegExp(`(?:\\s+${TERMS_OF_JOB})+$`), '')
    .trim();
}

/** Half a title: "Senior Manager, Torch Relay" leaves "manager", which nobody searches for. */
const LONE_ROLE = /^(?:(?:manager|director|specialist|associate|assistant|coordinator|analyst|supervisor|consultant|officer|representative|technician|vice president|vp|svp|head|chief|member|team member|intern|fellow)s?)?$/;

interface Found {
  count: number;
  /** The lines that say it. */
  lines: Set<number>;
  context: Exclude<LineContext, 'ignore'>;
  kind: TermKind;
}

const STATE_CODES = Object.keys(STATE_NAMES).join('|');
/** "Austin, TX": a place, unless the first part is a skill ("Excel, AR, AP" is a list of three). */
const CITY_STATE = new RegExp(`\\b([A-Z][A-Za-z.'’-]+(?: [A-Z][A-Za-z.'’-]+){0,2}),\\s*(?:${STATE_CODES})\\b`, 'g');
const LOCATION_LINE = /^[\s•*-]*(locations?(\(s\))?|office locations?|work locations?|job locations?|based in|where you(’|')ll work|schedule|hours|shift|work hours|working hours)\s*[:–-]/i;
const ITEM_PLACE = /^(remote|hybrid|on-?site|in[- ]office|usa?|u\.s\.a?\.?|united states|canada|uk|united kingdom|emea|apac|latam|europe|north america|nationwide|worldwide|global|anywhere)$/i;
const ITEM_PAY = /[$€£%]|\b\d[\d,.]*\s?k\b|\b(per|an?) (hour|year|month|week|annum)\b|\b(hourly|annually|annual|salary|salaried|usd|doe)\b/i;
const ITEM_TIME =
  /\b\d{1,2}(:\d{2})?\s?(a\.?m\.?|p\.?m\.?)\b|\b(mon|tues?|wed(nes)?|thu(rs?)?|fri|sat(ur)?|sun)(day)?s?\b|\b(january|february|march|april|june|july|august|september|october|november|december)\b|\b(shifts?|weekends?|weekdays?|nights?|evenings?|overnights?|holidays?|full[- ]time|part[- ]time)\b/i;
/** The employer's own figures ("150+ countries", "10M+ users", "3,000 employees", "Fortune 500"), not names with a number ("3M", "5G", "10 Key"). */
const ITEM_COUNT = /^(?:(?:fortune|top)\s+\d+|\d[\d,.]*\s?(?:[km]|mm|bn?)?\+|\d[\d,.]*\s?(?:million|billion|thousand)\b|\d{1,3}(?:,\d{3})+(?:\s|$))/i;
const STATE_FULL = new Set(Object.values(STATE_NAMES).map((n) => n.toLowerCase()));

/**
 * The items of a short tool list on one line, as the posting wrote them. A list of places, hours or pay is not a
 * tool list: "Austin, TX / Denver, CO / Remote", "Monday - Friday, 8:00 AM - 5:00 PM, some weekends" and
 * "$65,000 - $80,000 per year" give nothing.
 */
function listItems(line: string): string[] {
  if (LOCATION_LINE.test(line)) return [];
  const text = line.replace(CITY_STATE, (pair: string, city: string) => (findSkills(city).size ? pair : ' '));
  // A comma inside a number ("65,000") is not a separator.
  const items = text.replace(/^[^,:]{0,40}?(:|\s[-–]\s)/, '').split(/\s*(?:,(?!\d{3}\b)|\/)\s*/);
  if (items.length < 3) return [];
  const out: string[] = [];
  let words1 = 0;
  for (const item of items) {
    const t = item.replace(/\(.*?\)|[.;]+$/g, '').trim();
    const words = t.split(/\s+/);
    if (!/^[A-Z0-9]/.test(t) || ITEM_COUNT.test(t) || t.length > 25 || words.length > 3 || words.some((w) => STOP.has(w.toLowerCase()) || /^(?:we|you|they|i|it)['’]/i.test(w)) || VERB_START.has(words[0]!.toLowerCase())) continue;
    if (!/[A-Za-z]{2}/.test(t) || ITEM_PLACE.test(t) || STATE_FULL.has(t.toLowerCase()) || ITEM_PAY.test(t) || ITEM_TIME.test(t)) continue;
    // One capitalised plain word ("Yes", "Providers") is a name only in a list of names.
    if (words.length === 1 && /^[A-Z][a-z]+$/.test(t) && !findSkills(t).size) words1++;
    out.push(t);
  }
  // Most of the items must be names for the plain words among them to be read as names too.
  const names = out.length - words1;
  return out.length >= 3 && names * 2 >= items.length ? out : out.filter((t) => findSkills(t).size > 0 || /[A-Z].*[A-Z]|\d|[+#.]/.test(t));
}

const COMPANY_SUFFIX = /[\s,]+(inc|llc|llp|ltd|corp|corporation|co|company|usa|plc|gmbh|holdings|group|limited)\.?$/i;
/** Words common to many employers' names ("Blue Harbor Financial"): only the whole name rules them out, never alone. */
const GENERIC_NAME_WORD = new Set(
  `the and of for financial finance health healthcare bank banking labs lab systems solutions technologies technology tech services
  partners global international american national united general digital data software energy capital insurance medical care home
  first new group industries consulting management marketing media network networks studio studios foundation cloud ai`
    .split(/\s+/)
    .filter(Boolean),
);

/**
 * The employer's name as a posting writes it, and the words of it that are its own ("Acme" of "Acme Corp"; "Blue"
 * and "Harbor" of "Blue Harbor Financial, Inc."). A keyword scan must never offer these: they are who is hiring, not
 * a skill, and a product named after the company ("Acme Cloud") is the company's too.
 */
export function employerNames(company: string): { name: string; words: string[] } {
  let name = company.trim();
  while (COMPANY_SUFFIX.test(name)) name = name.replace(COMPANY_SUFFIX, '').trim();
  const words = normalizeText(name)
    .split(' ')
    .filter((w) => w.length >= 3 && !GENERIC_NAME_WORD.has(w));
  return { name: normalizeText(name), words };
}

/**
 * The posting with the employer's name, and a product named after it (the name and up to two more capitalised
 * words: "Acme Cloud", "Harbor Pay"), cut out, so their words are never read as asks. A cut splits a phrase, like a
 * comma does.
 */
function withoutEmployer(text: string, company: string): string {
  const { name, words } = employerNames(company);
  const names = [...new Set([name, ...words])].filter((n) => n.length >= 3).sort((a, b) => b.length - a.length);
  if (!names.length) return text;
  const spelled = names.map((n) => n.split(' ').map(esc).join(String.raw`[\s-]+`)).join('|');
  const re = new RegExp(String.raw`(?<![\w])(?:${spelled})(?:['’]s)?(?:[ \t]+[A-Z][\w.+#&-]*){0,2}(?![\w])`, 'gi');
  return text.replace(re, (m) => {
    // The words after the name only go with it when capitalised ("Acme Cloud"), never "Acme products".
    const [lead] = m.match(new RegExp(String.raw`^(?:${spelled})(?:['’]s)?`, 'i'))!;
    const rest = m.slice(lead.length).match(/^(?:[ \t]+[A-Z][\w.+#&-]*)*/)?.[0] ?? '';
    return ` | ${m.slice(lead.length + rest.length)}`;
  });
}

const STATE_WORDS = Object.values(STATE_NAMES).map(esc).join('|');
/** "Mobile, AL", "Phoenix, Arizona": a city and its state. */
const CITY_AND_STATE = new RegExp(`\\b([A-Z][A-Za-z.'’-]+(?: [A-Z][A-Za-z.'’-]+){0,2}),\\s*(?:${STATE_CODES}|${STATE_WORDS})\\b`, 'g');

/**
 * The posting with the places it names cut out: each "City, ST" and, after it, the same city named alone ("our
 * Mobile office"), so a city whose name is also a word recruiters search ("Mobile") is never a keyword. A city that
 * is itself a known skill ("Excel, AR, AP" is a list of three) is left alone.
 */
function withoutPlaces(text: string): string {
  const cities = new Set<string>();
  for (const m of text.matchAll(CITY_AND_STATE)) if (!findSkills(m[1]!).size) cities.add(m[1]!);
  if (!cities.size) return text;
  const named = new RegExp(`(?<![\\w])(?:${[...cities].map(esc).join('|')})(?:,\\s*(?:${STATE_CODES}|${STATE_WORDS})\\b)?(?![\\w])`, 'g');
  return text.replace(named, ' | ');
}

/** One key for the wordings of a keyword: "node.js", "nodejs" and "node js" are one; so are "react.js" and "react". */
function spellingKey(term: string): string {
  const family = SOFT_FAMILY.find(([, re]) => re.test(term));
  if (family) return family[0];
  // "CAPAs" and "CAPA": the group may list only one of the two.
  for (const t of [term, term.replace(/s$/, ''), `${term}s`]) {
    const same = sameThing(t);
    if (same.length > 1) return `=${same[0]}`;
  }
  const k = term.replace(/[.\s-]+/g, '');
  if (k.length > 4 && k.endsWith('js')) return k.slice(0, -2);
  // "audit" and "audits", "policy" and "policies" are one keyword; "sales", "aws" and "analysis" are not plurals.
  if (k.length > 5 && k.endsWith('ies')) return `${k.slice(0, -3)}y`;
  return k.length >= 4 && /[^suiw]s$/.test(k) ? k.slice(0, -1) : k;
}

/** True for a term that names the employer or one of its own words. */
function namesEmployer(term: string, company: string): boolean {
  const { name, words } = employerNames(company);
  if (name && new RegExp(String.raw`(^| )${esc(name)}( |$)`).test(term)) return true;
  return term.split(' ').some((w) => words.includes(w) || words.includes(w.replace(/e?s$/, '')));
}

/**
 * Names in capitals or with a number that say who may apply or where, not what someone can do: visa types, a few
 * state codes no trade uses, and "since 2003". A term here is already in its compared form ("F-1 OPT" is "f 1 opt").
 */
const NEVER_A_KEYWORD = /^(?:etc|pc|st|llc|inc|ii|iii|ms|vp|po|ngo|minorities|(?:fe)?males?|bipoc|gender identity|cover letters?|notes?|(?:all|additional|other|quality|senior) (?:services?|management|security)|\d+ .*|[fj] ?1(?: .*)?|h ?1 ?b(?: .*)?|stem opt|opt|cpt visa|tn|hi|wi|ny|since \d{4}|u\.s.*|lgbtq.*|sexual orientation|posted \d+|san francisco|los angeles|new york( city)?|san diego|san jose|fort worth|south korea|hands on|non exempt|exempt|cd .*|.*\d{5,}.*)$/;

/** Colleagues, not skills: "work with product managers and data analysts". One role ("notary public") may be a credential. */
const COLLEAGUES = /\b(?:managers|engineers|designers|developers|architects|assistants|executives|directors|analysts|officers|attorneys|lawyers|accountants|administrators|coordinators|specialists|technicians|electricians|bartenders|tutors|teachers|nurses|physicians|leaders|scientists|actuaries|representatives|contractors|recruiters|consultants|cfos|ceos|ctos|cros|sres|fdes)$/;
/** "Data engineering experience" is data engineering; "customer experience" is a thing of its own. */
const EXPERIENCE_IN = /^(?:experience (?:in|with) )|(?<!^(?:user|customer|guest|patient|client|employee|developer|candidate|digital|member|resident|student|visitor|shopping|brand|buyer|player|product)) experience$/;

/** Web addresses and pictures pasted into the text as letters ("data:image/png;base64,iVBORw0..."): nothing anyone asks for. */
const NO_WORDS = /\bdata:[a-z]+\/[\w.+-]+;base64,[\w+/=]*|\bhttps?:\/\/[^\s)\]]+/gi;
/** "needed test data", "all banquet service", "best rehabilitation": the first word is no part of a name. */
const NOT_FIRST = /^(?:needed|all(?! source)|best(?! (?:practice|buy|in class)))\b/;

/** The phrases a keyword search would pull out of the posting, strongest first. `company` is never one of them. */
export function extractTerms(title: string, posting: string, extra: readonly SkillDef[] = [], company = ''): LiteralTerm[] {
  posting = posting.replace(NO_WORDS, ' ');
  const description = withoutPlaces(company.trim() ? withoutEmployer(posting, company) : posting);
  const found = new Map<string, Found>();
  let at = 0;
  const named = (raw: string) => normalizeText(raw).replace(EXPERIENCE_IN, '');
  const bump = (raw: string, kind: TermKind, context: Exclude<LineContext, 'ignore'>) => {
    const term = named(raw);
    if (!term) return;
    const f = found.get(term);
    if (!f) found.set(term, { count: 1, lines: new Set([at]), context, kind });
    else {
      f.count++;
      f.lines.add(at);
      if (CONTEXT_WEIGHT[context] > CONTEXT_WEIGHT[f.context]) f.context = context;
    }
  };

  // Only the job's summary, its duties and what it requires: never the company's story, benefits, notices or extras.
  const lines = askLines(description, '', { preferred: false });
  const whole = `${title}\n${description}`;
  // Items of a short tool list ("Java, SAP ABAP, Python, VB Script") count even when named once: a posting lists
  // tools exactly so a reader (or a keyword search) picks them up.
  const listed = new Set<string>();
  for (const [i, { text, context }] of lines.entries()) {
    at = i;
    for (const t of listItems(text)) {
      bump(t, 'hard', context);
      listed.add(named(t));
    }
  }
  // Vocabulary hits keep a single mention; the posting's own repeated phrases need two.
  const vocab = new Set<string>();
  const known = (raw: string, kind: TermKind, context: Exclude<LineContext, 'ignore'>) => {
    bump(raw, kind, context);
    vocab.add(named(raw));
  };
  for (const [i, { text, context }] of lines.entries()) {
    at = i;
    // Known vocabulary, taken as the posting wrote it (not the dictionary's canonical name).
    for (const m of skillMentions(text, extra, whole)) known(m.text, 'hard', context);
    for (const re of [...HARD_EXTRA, ...HARD_BROAD]) {
      const m = re.exec(text);
      if (m) known(m[0], 'hard', context);
    }
    for (const re of [...SOFT, ...SOFT_BROAD]) {
      const m = re.exec(text);
      if (m) known(m[0], 'soft', context);
    }
    // The posting's own two- and three-word phrases, when it repeats them.
    // A phrase never runs across a comma, bracket, colon or sentence end: "Functional, Integration, Regression" is
    // a list of three, not the phrases "functional integration" and "integration regression".
    for (const segment of text.split(/[,;:()[\]|•–—]|\.(?:\s|$)|\s-\s/)) {
      const words = normalizeText(segment).split(' ');
      for (const n of [3, 2]) {
        for (let i = 0; i + n <= words.length; i++) {
          const gram = words.slice(i, i + n);
          const first = gram[0]!;
          const last = gram.at(-1)!;
          if (gram.some((w) => w.length < 2 || /^\d/.test(w))) continue;
          if (STOP.has(first) || STOP.has(last) || VERB_START.has(first)) continue;
          if (gram.some((w) => STOP.has(w)) && n === 2) continue;
          if (gram.slice(1, -1).some((w) => GLUE.has(w) || VERB_START.has(w))) continue;
          if (NOT_FIRST.test(gram.join(' '))) continue;
          if (/ly$/.test(first)) continue; // "independently design"
          if (BOILERPLATE.test(gram.join(' ')) || !HEAD.has(last)) continue;
          bump(gram.join(' '), 'hard', context);
        }
      }
    }
  }
  const titleWords = new Set(normalizeText(title).split(' '));
  const sayings = new Set(lines.map((l) => l.text)).size;
  const kept: LiteralTerm[] = [];
  const isKeyword = (term: string, f: Found) => {
    if (NEVER_A_KEYWORD.test(term) || COLLEAGUES.test(term)) return false;
    if (!vocab.has(term) && !listed.has(term) && f.count < 2) return false;
    if (company.trim() && namesEmployer(term, company)) return false;
    if (TITLE_WORD.has(term)) return false;
    if (GENERIC.has(term) && sayings > SHORT_POSTING && f.lines.size < GENERIC_LINES && !titleWords.has(term) && !listed.has(term)) return false;
    return true;
  };
  if ([...found].filter(([term, f]) => f.kind !== 'soft' && isKeyword(term, f)).length < FEW_KEYWORDS) {
    for (const [i, { text, context }] of lines.entries()) {
      at = i;
      for (const re of EVERYDAY) {
        const m = re.exec(text);
        if (m) known(m[0], 'hard', context);
      }
    }
  }
  for (const [term, f] of found) {
    if (!isKeyword(term, f)) continue;
    const kind: TermKind = [...SOFT, ...SOFT_BROAD].some((re) => re.test(term)) ? 'soft' : 'hard';
    kept.push({ term, kind, weight: CONTEXT_WEIGHT[f.context] * KIND_WEIGHT[kind], count: f.count });
  }
  // One keyword spelled two ways ("NodeJS", "Node.js") is one keyword: the spelling used most stands for both.
  const byKey = new Map<string, LiteralTerm>();
  // "GPUs" beside "GPU": a plural only when the posting writes it as capitals and a small s ("AWS" is no plural).
  const singular = new Map(kept.map((t) => [t.term, t.term.slice(0, -1)] as const).filter(([t, one]) => /^[a-z]{2,5}s$/.test(t) && found.has(one) && new RegExp(`\\b${one.toUpperCase()}s\\b`).test(posting)));
  for (const t of [...kept].sort((a, b) => b.count - a.count || b.weight - a.weight)) {
    const key = spellingKey(singular.get(t.term) ?? t.term);
    const first = byKey.get(key);
    if (!first) byKey.set(key, t);
    else {
      first.variants = [...(first.variants ?? []), t.term];
      first.count += t.count;
      first.weight = Math.max(first.weight, t.weight);
      kept.splice(kept.indexOf(t), 1);
    }
  }
  for (const t of kept) {
    const others = sameThing(t.term).filter((s) => s !== t.term);
    if (others.length) t.variants = [...new Set([...(t.variants ?? []), ...others])];
  }
  // "compliance" said only inside "regulatory compliance" is that one keyword, not a second.
  const saidAlone = (a: LiteralTerm) => {
    const longer = kept.filter((b) => b !== a && b.term.length > a.term.length && new RegExp(`(^| )${esc(a.term)}( |$)`).test(b.term));
    return !longer.length || lines.some(({ text }) => {
      let rest = normalizeText(text);
      for (const b of longer) rest = rest.replaceAll(b.term, '|');
      return hasLiteral(rest, a.term);
    });
  };
  // A shorter phrase inside a longer kept one with the same count is the same finding ("test automation" in
  // "test automation frameworks"): keep the longer, unless the short one is vocabulary.
  const pruned = kept.filter(
    (a) =>
      (vocab.has(a.term) && (!PLAIN.has(a.term) || titleWords.has(a.term) || saidAlone(a))) ||
      !kept.some((b) => b !== a && b.term.length > a.term.length && b.count >= a.count && [b.term, ...(b.variants ?? [])].some((x) => new RegExp(`(^| )${esc(a.term)}( |$)`).test(x))),
  );
  pruned.sort((a, b) => b.weight * b.count - a.weight * a.count || a.term.localeCompare(b.term));
  const core = coreTitle(title);
  // The title says "Caregiver" and the text "caregivers": one keyword.
  const terms = pruned.filter((t) => t.term === core || !core || spellingKey(t.term) !== spellingKey(core)).slice(0, MAX_TERMS);
  if (LONE_ROLE.test(core)) return terms;
  if (core && !terms.some((t) => t.term === core)) terms.unshift({ term: core, kind: 'title', weight: KIND_WEIGHT.title, count: 1 });
  else if (core) {
    const t = terms.find((x) => x.term === core)!;
    t.kind = 'title';
    t.weight = KIND_WEIGHT.title;
  }
  return terms;
}

function nearLineFor(term: string, resumeLines: string[]): string | null {
  const words = normalizeText(term)
    .split(' ')
    .filter((w) => w.length >= 4 && !STOP.has(w));
  if (!words.length) return null;
  let best: { line: string; hits: number } | null = null;
  for (const line of resumeLines) {
    const norm = normalizeText(line);
    const hits = words.filter((w) => hasLiteral(norm, w)).length;
    if (hits && (!best || hits > best.hits)) best = { line, hits };
  }
  return best ? best.line.trim().slice(0, 140) : null;
}

/** Scans `resumeText` for the posting's phrases word for word. `masterText` only tells which misses are recoverable. */
export function recruiterScan(title: string, description: string, resumeText: string, masterText: string, extra: readonly SkillDef[] = [], company = ''): RecruiterScan {
  const terms = extractTerms(title, description, extra, company);
  const resumeNorm = normalizeText(resumeText);
  const masterNorm = normalizeText(masterText);
  const resumeLines = resumeText.split('\n');
  const matched: string[] = [];
  const missing: MissingTerm[] = [];
  const sums = { all: [0, 0], hard: [0, 0], soft: [0, 0] };
  for (const t of terms) {
    const weight = t.weight;
    const spellings = [t.term, ...(t.variants ?? [])];
    const ok = spellings.some((s) => hasLiteral(resumeNorm, s));
    const bucket = t.kind === 'soft' ? sums.soft : sums.hard;
    for (const b of [sums.all, bucket]) {
      b[1]! += weight;
      if (ok) b[0]! += weight;
    }
    if (ok) matched.push(t.term);
    else missing.push({ term: t.term, kind: t.kind, onMaster: spellings.some((s) => hasLiteral(masterNorm, s)), nearLine: nearLineFor(t.term, resumeLines) });
  }
  const pct = (b: number[]) => (b[1] ? Math.round((b[0]! / b[1]!) * 100) : null);
  const core = coreTitle(title);
  return {
    score: pct(sums.all) ?? 100,
    hardScore: pct(sums.hard),
    softScore: pct(sums.soft),
    title: { posting: core, found: core && !LONE_ROLE.test(core) ? hasLiteral(resumeNorm, core) : true },
    matched,
    missing,
  };
}
