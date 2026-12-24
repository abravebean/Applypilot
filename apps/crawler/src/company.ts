import { nameFromSlug } from './classify.ts';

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
const HEAD = /^(?:welcome to (?:the )?(?=.*\b(?:careers?|jobs?)\b)|(?:careers?|jobs|hiring|(?:employment|career|job) opportunities) (?:at|with) |external only \| |@ )/i;
/** Words a board adds with no mark before them. Written this way only, so "Unite Us" and "Corporate Travel" stay whole. */
const PLAIN_TAIL = / (?:NEW|Default|Corporate|Internal Career Center!?)$/;
/** An invitation, or the number a job system added: "Costa Farms - Come Grow With Us!", "Biotage 1708019070". */
const NOISE = /\s+[-–|]\s+(?:come|join|grow|work)\b[^-–|]*!$|\s\d{9,}$/i;
/** Nothing but the board's own words: no employer is named. */
const ONLY_BOARD = new RegExp(String.raw`^(?:${AFTER_MARK}|careers?|site|internship opportunities|referral board|(?:site|career page)?\s*-?\s*(?:new applicants|all jobs))$`, 'i');
/** An employer the rules can't name from what is left of its board's name. */
const FULL_NAME: Record<string, string> = { Mayo: 'Mayo Clinic' };

const ENTITY: Record<string, string> = { amp: '&', quot: '"', apos: "'", '#39': "'", reg: '', trade: '', nbsp: ' ' };

/** The employer in a board's address ("cloudbedsthirdpartyboard", "internaljobsatlush"), or '' when it is only an id. */
function nameFromAddress(slug: string): string {
  if (/[0-9a-f]{8}-[0-9a-f]{4}-|\./i.test(slug)) return '';
  const bare = slug.replace(/^(?:internal|external)?(?:careers|jobs)-?at-?/i, '').replace(/(.{3})-?(?:third-?party|internal|external|referrals?|private)?-?(?:job)?-?(?:board|jobs|careers|internships)$/i, '$1');
  return nameFromSlug(bare);
}

/** `slug` is the board's address, used when the name says nothing about the employer. */
export function tidyCompany(raw: string, slug = ''): string {
  let name = raw
    .replace(/\\u([0-9a-f]{4})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&(amp|quot|apos|#39|reg|trade|nbsp);/g, (_, e: string) => ENTITY[e]!)
    .replace(/[™®]/g, '')
    .replace(/([a-z])(?:CareerSite|CareerPage|JobBoard)$/, '$1')
    .replace(/\.(?:Com|Org|Net|Io|Ai|Co)\b(?:\.[A-Z][a-z]\b)?/g, (dot) => dot.toLowerCase())
    .replace(/\s+/g, ' ')
    .trim();
  for (let i = 0; i < 4 && !ONLY_BOARD.test(name); i++) {
    const less = name.replace(HEAD, '').replace(NOISE, '').replace(TAIL, '').replace(PLAIN_TAIL, '').trim();
    // "Center for Employment Opportunities" is the whole name.
    if (less === name || !/[a-z0-9]{2}/i.test(less) || /(?:\b(?:and|of|for|the|in|by|at|to)|&)$/i.test(less)) break;
    name = less;
  }
  if (ONLY_BOARD.test(name)) name = nameFromAddress(slug) || raw.trim();
  return FULL_NAME[name] ?? name;
}

/** One word with no capital inside, as an address gives it: "Mainspringenergy", "zerohash". */
const GLUED = /^[A-Za-z][a-z0-9]{5,}$/;
/** Enough postings to see how an employer writes its own name. */
const POSTINGS_READ = 30;
const SMALL_WORD = /^(?:and|of|for|the|in|by|at|to|on)$/;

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

/** The same postings, each under its employer's own name. */
export function nameCompanies<T extends { company: string; board: string; description: string }>(jobs: readonly T[]): T[] {
  const texts = new Map<string, string[]>();
  const tidied = jobs.map((j) => {
    const company = tidyCompany(j.company, j.board.split(':').at(-1)!.split('/')[0]!);
    if (GLUED.test(company)) texts.set(company, [...(texts.get(company) ?? []), ...(j.description ? [j.description] : [])].slice(0, POSTINGS_READ));
    return company;
  });
  const own = new Map([...texts].map(([company, t]) => [company, nameInText(company, t) ?? company]));
  return jobs.map((j, i) => {
    const company = own.get(tidied[i]!) ?? tidied[i]!;
    return company === j.company ? j : { ...j, company };
  });
}
