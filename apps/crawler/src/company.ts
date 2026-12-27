import { nameFromSlug } from './classify.ts';
import { NAMED_BY_TEXT } from './employer-names.ts';
import { rightLetters } from './readable.ts';

/**
 * The employer's name as a person would write it. Job boards are often named for the board, not the employer ("Mayo Career
 * Site US", "Rubrik Job Board", "Careers at KKR", "Horace Mann - Agent Opportunities"), and a board that gives no name is
 * called by its address ("Mainspringenergy"). The name is what a visitor sees, searches for, and signs a letter to.
 */

/** What a board is for, in front of the word for the board: "US Jobs", "Provider Careers", "Extra Job Board". */
const QUALIFIER = String.raw`(?:(?:all|extra|current|hot|new|open|external|internal|public|private|global|international|us|usa|corporate|operations|physician|provider|and|&|campus|agent|field|experienced|contract|early|default|referral|third-party|exempt|hourly|retail|student|online)\s+)*`;
const BOARD = String.raw`(?:job\s*(?:board|openings?|posts?|postings?|advertisements|opportunities|site|page|portal|list(?:ings?)?)s?|careers?\s*(?:site|page|portal|opportunities|website|board)|careers?|jobs(?:\s+(?:page|site|for\s+veterans))?|external\s+(?:website|feed\s+for\s+linkedin)|linkedin\s+board|campus\s+recruiting|employment\s+opportunities|talent\s+acquisition(?:\s+team)?)`;
/** After a dash, a bar, a comma or a bracket, shorter words are the board's too: "First Onsite - US", "UMT - Internal". */
const AFTER_MARK = String.raw`(?:${QUALIFIER}(?:${BOARD}|openings?|opportunities|roles|recruiting|external|internal|corporate|new|active|us|usa|united\s+states|emea|linkedin|default)(?:\s+only)?)`;
const TAIL = new RegExp(String.raw`(?:(?:\s*[-–—|]\s*|\s*[:/,]\s+)${AFTER_MARK}|\s*\(\s*${AFTER_MARK}\s*\)|\s+${QUALIFIER}${BOARD})(?:\s*-?\s*(?:US|NEW|New))?\s*!?$`, 'i');
const HEAD = /^(?:working at (?=[A-Z])|welcome to (?:the )?(?=.*\b(?:careers?|jobs?)\b)|(?:careers?|jobs|hiring|(?:employment|career|job) opportunities|(?:open|available) positions|(?:current|job) openings|explore opportunities) (?:at|with) |external only \| |@ )/i;
/** Words a board adds with no mark before them. Written this way only, so "Unite Us" and "Corporate Travel" stay whole. */
const PLAIN_TAIL = / (?:NEW|Default|Corporate|Internal Career Center!?)$/;
/** An invitation, or the number a job system added: "Costa Farms - Come Grow With Us!", "Biotage 1708019070". */
const NOISE = /\s+[-–|]\s+(?:come|join|grow|work)\b[^-–|]*!$|\s\d{9,}$|(?:\s*[-–|]\s*|\s+)(?:(?:current|open|staff|management|job|available) (?:openings|positions)|employment portal)$|\s*\((?:all(?: (?:postings|locations))?|temps?|secondary|salary|salaried|hourly|parent|select|amer|sales(?: support)?|[\w ]*\broles|\W*[A-Z]{2})\)$|\s*\[\d{4,}\]$|\s+minimal template$|\s+join us!?$|\s+professional opportunities$|\s+[-–|]\s+(?:[\w.'’&]+ ){1,3}website$|(?: (?:company|external|internal|corporate))?\s\(?website\)?$|\s+[-–]\s+(?:open application|attorneys|caregivers?|providers|all available roles|company set|(?:[\w-]+ )?parent(?: account)?)$|\s+atty$|-\s+main \w*page$|(?<=\w\.?)\s*[-;,]$/i;
/** Which of a chain's stores: "The UPS Store #3814", "IHOP 3024 Bryan", "Precision Tune Auto Care - 2430 Tune Inc", "Cactus Jack's Auto - 2440 W Camelback RD". */
const STORE_NUMBER = /\s+#\d{2,5}(?:, ?#\d{2,5})*$|(?<=^(?:IHOP|Dairy Queen))\s\d{3,5}\b|(?<=^(?:Precision Tune Auto Care|Aqua Tots Swim School)) - .*$|\s+-\s+\d{2,5} (?:[NSEW]\.? )?[\w. ]+ (?:rd|st|ave|blvd|fwy|hwy|dr|ln|pkwy|road|street|avenue)\.?$/i;
/** "Big Horn Tire Inc - All Locations", "Opal Corporate Office", "The CJ Group (Formerly Cornwell Jackson)". */
const WHOLE_CHAIN = /(?:\s*[-–|(]\s*|\s+)all locations\)?$|(?<!\bstreet)\s+corporate offices?$|(?:\s+[-–]\s+|(?<=^the .*) )home office$|(?<=\w{3}.*) headquarters$|\s*\(formerly [^()]+\)$/i;
/** "Bronco Lube LLC dba jiffy lube southeast": the name on the door, which is the one people know. */
const ON_THE_DOOR = /^.{2,}?,?\s+\(?(?:dba|d\/b\/a)\s+([^()]{3,})\)?$/i;
/** Nothing but the board's own words: no employer is named. */
const ONLY_BOARD = new RegExp(String.raw`^(?:${AFTER_MARK}|careers?|site|home page|(?:default )?career page(?: - all jobs)?|career opportunities|internship opportunities|(?:(?:our|all|current|open|available|seasonal|job)\s+)+(?:positions?|openings?|postings|opportunities)|actively hiring|all company|(?:company set )?all postings(?: - .*)?|all locations|(?:full|part)-time (?:[\w-]+ )?positions|check out our .*openings|corporate office|our open opportunities \w+|personal care aide job openings \(nys\)|\d{3,5} [a-z ]+ (?:boulevard|avenue|parkway|street|road)|join (?:our team|us)|referral board|(?:site|career page)?\s*-?\s*(?:new applicants|all jobs))\s*!*$`, 'i');
/** What a visitor reads when neither the board, its address nor (in `employer-names.ts`) its postings say who is hiring. */
export const NO_NAME = 'Employer not named';
/** An employer the rules can't name from what is left of its board's name. */
const FULL_NAME: Record<string, string> = { Mayo: 'Mayo Clinic', Nevada: 'Venture Forthe', Colorado: 'Venture Forthe', '-ASG': 'ASG', 'Palm Springs Surf Club Hiring': 'Palm Springs Surf Club', 'The Talent Project Com': 'The Talent Project', 'Hear.com US': 'hear.com', 'S&L Corporate Office': 'S&L', 'KAEKO offers much more than just a ‘job’. We offer': 'KAEKO' };

const ENTITY: Record<string, string> = { amp: '&', quot: '"', apos: "'", '#39': "'", reg: '', trade: '', nbsp: ' ' };

/**
 * A board that is not for the public: jobs only for a company's own staff ("Home Chef (Internal Employees)", "MDB General
 * Referrals"), a page someone was meant to be sent to ("GiveDirectly [Private]"), or a system being tried out ("Jealsa
 * Demo"). What a stranger can apply to there is on the company's public board too.
 */
const NOT_PUBLIC = new RegExp(
  [
    String.raw`^internal\s*(?:$|only|boards?|jobs?|careers?|postings?|openings?|opportunities|employees?|[-–—|:])`,
    String.raw`[-–—|:(\[]\s*internal\b(?! (?:medicine|audit|revenue|affairs))`,
    String.raw`\binternal\s+(?:only|job\s*boards?|jobs?|boards?|careers?|career center|vacanc(?:y|ies)|openings?|postings?|opportunities|applications?|applicants|candidates|mobility|employees?|transfers?|totebag)\b|\w internal$`,
    String.raw`\b(?:employees?|staff|crew(?: members)?|associates) only\b|\bcurrent (?:employees?|crew|staff|associates|team members)\b`,
    String.raw`\breferrals?(?:\s+(?:only|board|application|job board))?\W*$`,
    String.raw`[-–—|(\[]\s*private\s*[)\]]?$|\bprivate (?:job )?board$`,
    String.raw`\b(?:do not use|api test)\b|\bx*dnux*\b|\bdemo$|^demo ?corp$`,
  ].join('|'),
  'i',
);
/** Some boards say it only in their address: "acme-demo", "coupanginternal". */
const NOT_PUBLIC_SLUG = /-(?:demo|test)(?:-|$)|^blanksite$|^privatejobs$|referrals?(?:use)?only$|(?:^|[a-z-])internal(?:jobs?|careers?|openings?|board|mobility|postings?|employees)?$/i;
export const notPublic = (company: string, slug = ''): boolean => NOT_PUBLIC.test(company) || NOT_PUBLIC_SLUG.test(slug);

/** The employer in a board's address ("cloudbedsthirdpartyboard", "internaljobsatlush"), or '' when it is only an id. */
function nameFromAddress(slug: string): string {
  if (/[0-9a-f]{8}-[0-9a-f]{4}-|\./i.test(slug)) return '';
  const bare = slug.replace(/^(?:internal|external)?(?:careers|jobs)-?at-?/i, '').replace(/(.{3})-?(?:third-?party|internal|external|referrals?|private)?-?(?:job)?-?(?:board|jobs|careers|internships)$/i, '$1');
  return nameFromSlug(bare);
}

/** `slug` is the board's address, used when the name says nothing about the employer; `board` has its system in front ("lever:acme"). */
export function tidyCompany(raw: string, slug = '', board = ''): string {
  for (const address of [board, slug]) if (Object.hasOwn(NAMED_BY_TEXT, address)) return NAMED_BY_TEXT[address]!;
  let name = rightLetters(raw)
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, '') // marks nobody sees, which made "ConnectWise" two employers
    .replace(/\\u([0-9a-f]{4})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&(amp|quot|apos|#39|reg|trade|nbsp);/g, (_, e: string) => ENTITY[e]!)
    .replace(/[™®]/g, '')
    .replace(/[\ufb00-\ufb06]/g, (joined) => joined.normalize('NFKC')) // "Play\ufb02y": two letters printed as one, which no search finds
    .replace(/\s*\\+\/\s*/g, ' / ') // "VersiTech \/ Tonic": the slash as computer code writes it
    .replace(/^\d{5,6}(?:\s*-)?\s+(?=[A-Z])/, '') // Paylocity's own number: "149824 Golden Pond", "168636 - Stone Environmental"
    .replace(/^[A-Z]\d{4} - (?=[A-Z])/, '') // "N9149 - The Maryland School for the Blind"
    .replace(/\b(Rent - a - Car|Harley - Davidson|Winston - Salem|Mercedes - Benz)\b/g, (n) => n.replace(/ - /g, '-'))
    .replace(STORE_NUMBER, '')
    .replace(/^join (?:the )?(?!the team|our team)(\S.*?) team!?$/i, '$1') // "Join the AVANT Team"
    .replace(/([a-z])(?:CareerSite|CareerPage|JobBoard)$/, '$1')
    .replace(/\.(?:Com|Org|Net|Io|Ai|Co)\b(?:\.[A-Z][a-z]\b)?/g, (dot) => dot.toLowerCase())
    .replace(/\s+/g, ' ')
    .replace(/^(\S+) (?:Com|Io)$/, '$1') // "Skillbench Com" from the address skillbench-com
    .replace(/(\w \w+)\.com$/i, '$1') // "Neurons Lab.com": a name in two words is no address
    .replace(/ Ai$/, ' AI')
    .replace(ON_THE_DOOR, (_, door: string) => (/[A-Z]/.test(door) ? door : door.replace(/(?<=^|\s)[a-z]/g, (c) => c.toUpperCase())))
    .replace(/\s+[-–|,]\s*$/, '') // "Always Best Care Senior Services -"
    .trim();
  // "Asapp 2" from the address asapp-2: the job system numbered a second board.
  if (/^[a-z]+-[2-9]$/i.test(slug) && name.toLowerCase().replace(' ', '-') === slug.toLowerCase()) name = name.slice(0, -2);
  for (let i = 0; i < 4 && !ONLY_BOARD.test(name); i++) {
    const less = name.replace(HEAD, '').replace(NOISE, '').replace(WHOLE_CHAIN, '').replace(TAIL, '').replace(PLAIN_TAIL, '').trim();
    // "Center for Employment Opportunities" is the whole name.
    if (less === name || !/[a-z0-9]{2}/i.test(less) || /(?:\b(?:and|of|for|the|in|by|at|to)|&)$/i.test(less)) break;
    name = less;
  }
  if (ONLY_BOARD.test(name)) name = nameFromAddress(slug) || NO_NAME;
  return FULL_NAME[name] ?? name;
}

/** One word with no capital inside, as an address gives it: "Mainspringenergy", "zerohash". */
const GLUED = /^[A-Za-z][a-z0-9]{5,}$/;
/** "OPTCONNECT MANAGEMENT, LLC": two words or more and no small letter. One word may be how the brand is written. */
const SHOUTED = /^(?=.*[A-Z]{4})[^a-z]*[A-Z][ ,&/-]+[^a-z]*[A-Z][^a-z]*$/;
const SHORT_WORD: Record<string, string> = Object.fromEntries('Inc Co Ltd The New One Big Sun Bay Red Old Sky Top All Air Car Fun Art Sea Spa Pet Oak Ice Fox Tax Law Eye Ear Bar Inn Gas Oil Key Up Ace Dev'.split(' ').map((w) => [w.toUpperCase(), w]));
const JOINING = /^(?:AND|OF|FOR|THE|IN|BY|AT|TO|ON|DE|DU|LA|LE)$/;

/** A shouted name in normal case: each word as the postings write it ("OptConnect", "UCLA"), or with one capital. */
export function calmName(name: string, texts: readonly string[]): string {
  const all = texts.join('\n');
  return name.replace(/[A-Z]+(?:['’][A-Z]+)*/g, (w, at: number) => {
    if (at > 0 && JOINING.test(w) && !/[A-Z]\.$/.test(name.slice(0, at))) return w.toLowerCase();
    if (w.length < 4) return SHORT_WORD[w] ?? w;
    const forms = new Map<string, number>();
    for (const [form] of all.matchAll(new RegExp(String.raw`(?<![\w@./-])${w}(?![\w@-]|\.[a-z])`, 'gi'))) forms.set(form, (forms.get(form) ?? 0) + 1);
    const best = [...forms].filter(([f]) => /^[A-Z]/.test(f) && f !== w).sort((a, b) => b[1] - a[1])[0]?.[0];
    if (best) return best;
    if (!/[AEIOUY]/.test(w) || (w.length < 6 && forms.has(w))) return w;
    return w.toLowerCase().replace(/^[a-z]|(?<=^[a-z]['’])[a-z]/g, (c) => c.toUpperCase());
  });
}

/** Enough postings to see how an employer writes its own name. */
const POSTINGS_READ = 30;
const SMALL_WORD = /^(?:and|of|for|the|in|by|at|to|on|a)$/;

/** How the postings themselves write a name that came as one word ("Mainspring Energy"), or null when they don't. */
export function nameInText(glued: string, texts: readonly string[]): string | null {
  if (!GLUED.test(glued)) return null;
  const written = new RegExp(String.raw`(?<![\w@./-])${[...glued].join('[ -]?')}(?![\w@-]|\.[a-z])`, 'gi');
  const seen = new Map<string, number>();
  for (const text of texts.slice(0, POSTINGS_READ)) for (const [form] of text.matchAll(written)) seen.set(form, (seen.get(form) ?? 0) + 1);
  // Capitals only ("MAINSPRING ENERGY") is a heading's style, not the name's.
  const forms = [...seen].filter(([form]) => form !== form.toUpperCase()).sort((a, b) => b[1] - a[1]);
  const [best, times] = forms[0] ?? ['', 0];
  const ownWords = best.split(/[ -]/).every((w, i) => /^[A-Z0-9]/.test(w) || (i > 0 && SMALL_WORD.test(w)));
  return best && ownWords && times >= Math.min(2, texts.length) ? best : null;
}

/** What an address adds to a name: "scribdinc", "ironcladhq", "nabihealth". */
const ADDED = /^(?:hq|inc|corp|co|llc|ai|io|app|tech|labs?|health|healthcare|bio|usa|us)$/;

/** The shorter name the postings go by ("About Scribd", "At Ironclad, we") when the address only adds to it, or null. */
export function nameByStart(glued: string, texts: readonly string[]): string | null {
  if (!GLUED.test(glued)) return null;
  const seen = new Map<string, number>();
  for (const text of texts.slice(0, POSTINGS_READ)) {
    const here = new Set<string>();
    for (const [, name] of text.matchAll(/\b(?:About|At|Join|ABOUT|AT|JOIN)\s+(\p{Lu}[\p{L}\d]{2,})(?![\w'’-])/gu)) if (glued.toLowerCase().startsWith(name!.toLowerCase()) && ADDED.test(glued.toLowerCase().slice(name!.length))) here.add(name!);
    for (const name of here) seen.set(name, (seen.get(name) ?? 0) + 1);
  }
  const forms = [...seen].sort((a, b) => b[1] - a[1]);
  const own = forms.find(([name]) => name !== name.toUpperCase());
  const times = forms.reduce((n, [, t]) => n + t, 0);
  if (!forms.length || times < Math.max(1, texts.length / 2)) return null;
  // "ABOUT TAMARIND" only is a heading's style, not the name's.
  return own ? own[0] : `${glued[0]!.toUpperCase()}${glued.slice(1, forms[0]![0].length)}`;
}

/**
 * One spelling for an employer whose boards differ only in capitals or punctuation: "Jars Cannabis" and "JARS Cannabis",
 * "Care Advantage Inc." and "Care Advantage Inc". The most used one wins. One word is too little to go by: VIA is not Via.
 */
function oneSpelling(names: readonly string[]): Map<string, string> {
  const uses = new Map<string, number>();
  for (const n of names) uses.set(n, (uses.get(n) ?? 0) + 1);
  const best = new Map<string, string>();
  const keyOf = (n: string) => n.toLowerCase().replace(/[’'.,]/g, '').replace(/\s+/g, ' ').trim();
  for (const n of uses.keys()) {
    const k = keyOf(n);
    const b = best.get(k);
    if (k.includes(' ') && (b === undefined || uses.get(n)! > uses.get(b)! || (uses.get(n) === uses.get(b) && n < b))) best.set(k, n);
  }
  return new Map([...uses.keys()].map((n) => [n, best.get(keyOf(n)) ?? n]));
}

/**
 * "Willowhealth.com" is a web address: its postings say "Willow Health". "Monday.com" is what its postings call it, so it
 * stays. null when the name is no address or the postings don't settle it.
 */
export function nameOfAddress(name: string, texts: readonly string[]): string | null {
  const [, stem, end] = /^([\p{L}\d]{6,})\.(com|co|io|ai|tech|org|net|health)$/iu.exec(name) ?? [];
  if (!stem || !end) return null;
  const glued = stem.toLowerCase();
  const plain = nameInText(glued, texts) ?? nameByStart(glued, texts);
  if (!plain) return null;
  const count = (words: string, flags: string) => texts.slice(0, POSTINGS_READ).reduce((n, t) => n + [...t.matchAll(new RegExp(String.raw`(?<![\w@./-])${words}(?!\.?[\w@/])`, flags))].length, 0);
  // Written with its capital: "Blockchain.com" works on a blockchain.
  return count(plain, 'g') > 2 * count(`${stem}\\.${end}`, 'gi') ? plain : null;
}

/** How many times postings must write it one way before a name is written that way too. */
const OFTEN = 3;
/**
 * A name in the capitals its employer uses: "MAPEI" for "Mapei", "Shaner" for "SHANER", "City of Atlanta" for "City Of
 * Atlanta". Only when the postings never write it as it came and nearly always write it one other way. Small letters
 * alone ("sonarsource") are its web address, and capitals alone count inside a sentence, where they are no heading.
 */
export function asWritten(name: string, texts: readonly string[]): string {
  const read = texts.slice(0, POSTINGS_READ);
  if (name.length < 3 || !/\p{L}{2}/u.test(name) || read.length === 0 || read.some((t) => t.includes(name))) return name;
  const written = new RegExp(String.raw`(?<![\w@./-])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\w@-]|\.[a-z])(?=( \p{Ll})?)`, 'giu');
  const seen = new Map<string, number>();
  let all = 0;
  for (const text of read)
    for (const [form, inSentence] of text.matchAll(written)) {
      if (form === form.toUpperCase() && inSentence === undefined) continue;
      seen.set(form, (seen.get(form) ?? 0) + 1);
      all++;
    }
  const [form, times] = [...seen].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
  if (times < OFTEN || times < all * 0.8 || form === form.toLowerCase() || (/\s/.test(form) && (form === form.toUpperCase() || /^\p{Ll}+\s/u.test(form)))) return name;
  // "Best In Boating" for "Best in Boating" is a matter of taste: the plainer way stays. So does "Inc" for "INC", and the
  // capital of "Credit Union" when the postings speak of the credit union.
  const own = name.split(' ');
  const keep = (w: string, was: string, last: boolean) =>
    (!last && SMALL_WORD.test(was)) || /^(?:INC|LTD|CORP|CO)\b/.test(w) || (own.length > 1 && /^\p{Lu}/u.test(was) && /^\p{Ll}/u.test(w) && !SMALL_WORD.test(w));
  return form.split(' ').map((w, i, l) => (keep(w, own[i]!, i === l.length - 1) ? own[i]! : w)).join(' ');
}

/** The same postings, each under its employer's own name. */
/** "About Us: At Harbor Computer Solutions (HCS), our mission is": the posting names the employer its board doesn't. */
export const nameInAbout = (text: string): string | null =>
  /\bAbout (?:Us|the Company|Our Company)\b\W{0,6}(?:<[^>]+>\s*)*(?:At|Who (?:we are|is)\W+At) ((?:The )?[A-Z][\w&'’.-]*(?: (?:(?:of|and|the|&) )?[A-Z0-9][\w&'’-]*){1,5})(?: \([A-Z][\w&]*\))?, (?:our|we)\b/.exec(text)?.[1] ?? null;

export function nameCompanies<T extends { company: string; board: string; description: string }>(jobs: readonly T[]): T[] {
  const texts = new Map<string, string[]>();
  const tidied = jobs.map((j) => {
    const company = tidyCompany(j.company, j.board.split(':').at(-1)!.split('/')[0]!, j.board);
    const own = texts.get(company);
    if (!own) texts.set(company, j.description ? [j.description] : []);
    else if (j.description && own.length < POSTINGS_READ) own.push(j.description);
    return company;
  });
  const own = new Map([...texts].map(([company, t]) => [company, SHOUTED.test(company) ? calmName(company, t) : (nameInText(company, t) ?? nameByStart(company, t) ?? nameOfAddress(company, t) ?? asWritten(company, t))]));
  const named = tidied.map((c, i) => (c === NO_NAME ? (nameInAbout(jobs[i]!.description) ?? c) : (own.get(c) ?? c)));
  const spelled = oneSpelling(named);
  return jobs.map((j, i) => {
    const company = spelled.get(named[i]!)!;
    return company === j.company ? j : { ...j, company };
  });
}
