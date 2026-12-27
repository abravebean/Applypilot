import { inState } from '../config/states.ts';
import { classifyLines } from '../ranking/sections.ts';
import { says } from './quick.ts';
import type { LocationFit } from './types.ts';

// ------------------------------------------------------------------ HTML → text

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  bull: '•',
  hellip: '…',
  middot: '·',
  reg: '®',
  trade: '™',
  copy: '©',
  deg: '°',
  sect: '§',
  euro: '€',
  pound: '£',
  cent: '¢',
  laquo: '«',
  raquo: '»',
  sbquo: '‚',
  bdquo: '„',
  iexcl: '¡',
  iquest: '¿',
  rarr: '→',
  larr: '←',
  ge: '≥',
  le: '≤',
  plusmn: '±',
  times: '×',
  frac12: '½',
  frac14: '¼',
  frac34: '¾',
  ordm: 'º',
  ordf: 'ª',
  check: '✓',
  ensp: ' ',
  emsp: ' ',
  thinsp: ' ',
  shy: '',
  zwj: '',
  zwnj: '',
  colon: ':',
  semi: ';',
  comma: ',',
  period: '.',
  excl: '!',
  quest: '?',
  num: '#',
  dollar: '$',
  percnt: '%',
  ast: '*',
  lpar: '(',
  rpar: ')',
  sol: '/',
  plus: '+',
  equals: '=',
  commat: '@',
  lowbar: '_',
  hyphen: '-',
  szlig: 'ß',
  oslash: 'ø',
  aelig: 'æ',
  uml: '¨',
  radic: '√',
  sup2: '²',
  sup3: '³',
  asymp: '≈',
  harr: '↔',
  dagger: '†',
  prime: '′',
  loz: '◊',
};
/** "&eacute;", "&Ntilde;": a letter and its accent, put together as one character. */
const ACCENTS: Record<string, string> = { acute: '\u0301', grave: '\u0300', circ: '\u0302', tilde: '\u0303', uml: '\u0308', ring: '\u030a', cedil: '\u0327', caron: '\u030c' };
const ACCENTED = /^([a-z])(acute|grave|circ|tilde|uml|ring|cedil|caron)$/i;

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d{0,2});/gi, (match, code: string) => {
    if (code[0] === '#') {
      const n = code[1]?.toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return n <= 0x10ffff ? String.fromCodePoint(n) : match;
    }
    const accented = ACCENTED.exec(code);
    if (accented) return (accented[1]! + ACCENTS[accented[2]!.toLowerCase()]!).normalize('NFC');
    const name = code.toLowerCase();
    return Object.hasOwn(NAMED_ENTITIES, name) ? NAMED_ENTITIES[name]! : match;
  });
}

/** Where a browser starts a new line though the text before it was never closed: "County</strong><p>Pay rate", "stairs<h4>Benefits". Paylocity has lines of its own making, <align-left>. */
const BLOCK_EDGE = /<(?:(?:p|div|h[1-6]|ul|ol|dl|dt|dd|table|tr|pre|blockquote|section|article|header|footer|hr)\b[^>]*|\/(?:li|dt|dd|table|pre|blockquote|article|header|footer)|\/?align-\w+)>/gi;
const EDGE = '\u0001';
/** Between two cells of a table: a space, or a new line before a cell that starts with a label ("FLSA Status:"). */
const CELL = '\u0002';
const LABELED_CELL = /\u0002(?=[ \t\u00a0]*[A-Z][\w /&'-]{1,30}:(?!\d))/g;
/** One line of text, broken at the edges that have text on both sides; a bullet stays with its words. */
function atEdges(line: string): string[] {
  const tidy = (part: string) => part.replace(/[ \t\u00a0]+/g, ' ').trim();
  line = line.replace(LABELED_CELL, EDGE).replaceAll(CELL, ' ');
  if (!line.includes(EDGE)) return [tidy(line)];
  const parts = line.split(EDGE).map(tidy).filter(Boolean);
  if (parts[0] === '-' && parts.length > 1) parts.splice(0, 2, `- ${parts[1]}`);
  return parts.length ? parts : [''];
}

/**
 * Converts posting HTML to readable plain text. Handles HTML that was itself
 * entity-escaped (Greenhouse returns `&lt;p&gt;` in `content`).
 */
export function htmlToText(html: string): string {
  let s = html;
  if (/&lt;[a-z/]/i.test(s)) s = decodeEntities(s);
  s = s
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\b[^>]*>/gi, '\n') // text pasted from a chat has <br data-start="219">
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<\/(p|div|ul|ol|h[1-6]|tr|section)>/gi, '\n')
    .replace(BLOCK_EDGE, EDGE)
    .replace(/<\/t[dh]>/gi, CELL)
    .replace(/<[^>]+>/g, '');
  s = decodeEntities(s);
  return s
    .split('\n')
    .flatMap(atEdges)
    .filter((line, i, arr) => line !== '' || (i > 0 && arr[i - 1] !== ''))
    .join('\n')
    .trim();
}

// ------------------------------------------------------------------ titles

export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/\b(r|req|jr)[-_ ]?\d{4,}\b/g, ' ') // requisition ids
    .replace(/\bsr\.?(?=\s|$)/g, 'senior')
    .replace(/\bjr\.?(?=\s|$)/g, 'junior')
    .replace(/\beng\.?(?=\s|$)/g, 'engineer')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9+#]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Titles that are always software-QA roles. */
const QA_TITLE_PATTERNS: RegExp[] = [
  /\bqa\b/,
  /\bquality assurance\b/,
  /\bsdet\b/,
  /\bsoftware (development )?engineer in test\b/,
  /\btest automation\b/,
  /\bautomation (test|qa|quality)\b/,
  /\bsoftware test(ing|er)?\b/,
  /\btest engineer\b/,
  /\bquality engineer(ing)?\b.*\b(software|automation|test|digital|platform)\b/,
  /\b(software|automation|digital|platform) quality engineer(ing)?\b/,
];

/** "Quality Engineer" alone is ambiguous (manufacturing vs software). */
const AMBIGUOUS_QUALITY_TITLE = /\bquality engineer(ing)?\b/;
const SOFTWARE_SIGNALS =
  /\b(software|selenium|playwright|cypress|api testing|test automation|automated tests?|ci\/cd|regression)\b/i;

/** Roles that mention QA words but are not software QA. */
const NON_SOFTWARE_TITLE = /\b(kyc|aml|call center|clinical|manufacturing|supplier|food|medical device|loan quality|mortgage quality)\b/;

/**
 * Cheap title-only screen used before fetching a job's full description.
 * Errs toward inclusion: the ambiguous "Quality Engineer" passes here.
 */
export function titleLooksRelevant(title: string): boolean {
  const t = normalizeTitle(title);
  if (NON_SOFTWARE_TITLE.test(t)) return false;
  return QA_TITLE_PATTERNS.some((p) => p.test(t)) || AMBIGUOUS_QUALITY_TITLE.test(t);
}

/** Final title screen, with the description available to settle ambiguous titles. */
export function matchesTargetTitle(title: string, description: string): boolean {
  const t = normalizeTitle(title);
  if (NON_SOFTWARE_TITLE.test(t)) return false;
  if (QA_TITLE_PATTERNS.some((p) => p.test(t))) return true;
  return AMBIGUOUS_QUALITY_TITLE.test(t) && SOFTWARE_SIGNALS.test(description);
}

/**
 * Title screening for one person. `qa` (the default, and what the original QA-only rules did) keeps the
 * hand-tuned QA patterns above. `custom` is for everyone else: a title matches when it contains every word
 * of one of the person's target titles ("Data Analyst" matches "Senior Data Analyst II"), so the role family
 * comes from the person's own targets, not from this file.
 */
export interface TitleMatcher {
  /** Cheap check before fetching a job's description. */
  looksRelevant: (title: string) => boolean;
  /** Final check, with the description. */
  matches: (title: string, description: string) => boolean;
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function titleMatcher(targets: { role_family?: 'qa' | 'custom'; search_terms: string[] }): TitleMatcher {
  const termWords = targets.search_terms.map((t) => normalizeTitle(t).split(' ').filter(Boolean)).filter((w) => w.length > 0);
  const hasTerm = (title: string) => {
    const words = new Set(normalizeTitle(title).split(' '));
    return termWords.some((ws) => ws.every((w) => words.has(w)));
  };
  if ((targets.role_family ?? 'qa') === 'qa') {
    return { looksRelevant: titleLooksRelevant, matches: matchesTargetTitle };
  }
  return { looksRelevant: hasTerm, matches: (title) => hasTerm(title) };
}

// ------------------------------------------------------------------ locations

const NON_US_COUNTRIES =
  /\b(canada|mexico|brazil|argentina|colombia|uk|united kingdom|england|ireland|germany|france|spain|portugal|netherlands|poland|romania|india|philippines|singapore|japan|australia|israel|costa rica|emea|apac|latam|europe)\b/i;
const US_MARKERS = /\b(us|u\.s\.|usa|united states( of america)?|americas?|nationwide)\b/i;
const REMOTE_MARKERS = /\b(remote|work from home|wfh|anywhere)\b/i;

export interface MetroConfig {
  cities: string[];
  state: string;
}

/** In the person's metro area: one of its cities, in its state ("Arlington, VA" is not DFW's Arlington). */
function inMetro(loc: string, metro: MetroConfig): boolean {
  if (metro.state.toUpperCase() === 'TX' && /\b(dfw|dallas[- ]fort worth|dallas\/fort worth)\b/i.test(loc)) return true;
  if (!inState(metro.state, loc)) return false;
  return metro.cities.some((c) => new RegExp(`\\b${escapeRegex(c)}\\b`, 'i').test(loc));
}

function isRemoteUs(loc: string): boolean {
  if (!REMOTE_MARKERS.test(loc)) return false;
  if (NON_US_COUNTRIES.test(loc)) return US_MARKERS.test(loc) && !/\bonly\b/i.test(loc) ? true : false;
  return true; // "Remote" with no country, or "Remote - US"
}

/**
 * Classifies a job's location against the targets: DFW metro, US remote, or neither.
 * A job with several locations qualifies if any one of them does.
 */
export function classifyLocation(locations: string[], metro: MetroConfig, remoteUsAllowed = true): LocationFit {
  // 'dfw' is the stored name for "in the person's metro area" (it predates other metros).
  if (locations.some((l) => inMetro(l, metro))) return 'dfw';
  if (remoteUsAllowed && locations.some((l) => isRemoteUs(l))) return 'remote_us';
  return 'other';
}

/** For dedupe: the specific DFW city, "remote", or the first location, normalized. */
export function locationKey(locations: string[], fit: LocationFit, metro: MetroConfig): string {
  if (fit === 'remote_us') return 'remote';
  if (fit === 'dfw') {
    for (const loc of locations) {
      const city = metro.cities.find((c) => new RegExp(`\\b${escapeRegex(c)}\\b`, 'i').test(loc) && inState(metro.state, loc));
      if (city) return city.toLowerCase();
    }
    return 'dfw';
  }
  return normalizeTitle(locations[0] ?? 'unknown');
}

// ------------------------------------------------------------------ experience

const NUMBER_WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};

const YEARS_NUMBER = String.raw`(?<!\d\.)\d{1,2}(?:\.\d)?|zero|one|two|three|four|five|six|seven|eight|nine|ten`;
/** "24 months of experience", "two (2) full years", "3+ YOE", "5 yrs exp": said the one way the patterns below read. Under a year stays months. */
const MONTHS_ASKED = /(?<!(?:[-–]|\bto|\bor)\s?)\b(\d{2})\)?\s*(\+?)\s*(?:-|–|to)?\s*(?:\d{2}\+?\s*)?months?['’]?(?=\s+(?:of\s+)?(?:[\w/&-]+\s+){0,5}experience\b)/gi;
/** "A minimum of three-year food serving experience". Not "a 4-year degree or equivalent experience", nor "our 3-year plan". */
const YEAR_HYPHEN =
  /\b(?<!\bengaging )(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)[- ]year (?=(?:(?!(?:and|or|a|an|the|with|to|contract|college|degree|school|university|undergraduate|graduate|training|program\w*|internship|residency|fellowship|rotation\w*|apprentice\w*|plan|growth|academic|learning|journey|student|employee|customer|guest)\b)[\w/&-]+ ){0,4}experience\b)/gi;
/** The full stop before a word that says whether the line is asked or only wished for. */
const TAGGED = /(?<=\b(?:experience|years?|yrs?))\.(?= (?:required|preferred)(?: or| and|[.;,])?[ \t]*$)/gim;
/** One posting for several levels, each on its own line: "Junior Level - 2+ years", "QA Inspector Level II ($36.50): 5-10 years", "Senior Director: 15+ years". */
const LEVEL_LINE =
  /^(?![^\n]*\bwithin (?:\d|one\b))[^\p{L}\p{N}\n]*(?:(?:entry|junior|jr|associate|mid|intermediate|senior|sr|staff|lead|principal)\b\.?(?:[- ]?(?:staff|level|tier))?|(?:[\w/&-]+,? ){0,4}(?:level|tier|grade) ?(?:[1-6]|I{1,3}V?|IV|VI?)|(?:[\w/&-]+,? ){0,4}(?:inspector|representative|therapist|estimator|mechanic|attorney|nurse) (?:[1-6]|I{1,3}V?|IV|VI?)|(?:for )?(?:[\w/&-]+,? ){0,5}(?:directors?|managers?|controllers?|supervisors?|engineers?|scientists?|analysts?|specialists?|chemists?|technicians?|operators?|machinists?|coordinators?|consultants?|architects?|designers?|developers?|associates?|msl)(?: (?:level|[1-6]|I{1,3}V?|IV|VI?))?)\s*(?:\([^)\n]{1,40}\))?\s*(?::|-|–|—|\()[^\n]*?(\d{1,2})\)?\s*(?:\+|(?:-|–|to)\s*\d{1,2}\+?)?\s*(?:or more )?years?\b[^\n]*$/gimu;
/** Such a posting takes people from its lowest level up, so only that level's line is left to read. */
function lowestLevel(text: string): string {
  const levels = [...text.matchAll(LEVEL_LINE)];
  if (levels.length < 2) return text;
  const least = Math.min(...levels.map((m) => Number(m[1])));
  const kept = levels.find((m) => Number(m[1]) === least);
  return text.replace(LEVEL_LINE, (line, _n, at: number) => {
    if (at !== kept?.index) return '';
    // "Director: 10+ years in the industry" isn't worded as an ask, yet beside "Senior Director: 15+ years" it is one.
    return /\bprefer|\bdesired|\ba plus\b/i.test(line) || extractYearsRequired(line) === least ? line : `- ${least}+ years of experience`;
  });
}
export function inYears(text: string): string {
  return text
    .replace(/(?<![\d.,])(\d),(\d)(?=\s*\+?\s*(?:years?|yrs?)\b)/gi, '$1.$2') // "1,5+ years", as much of Europe writes it
    .replace(/\[(\d{1,2})\](?=\s*\+?\s*years?\b)/gi, '$1') // "At least [5] years"
    .replace(/\b(\d{1,2})-(?=years['’])/gi, '$1 ') // "8-years' experience"
    .replace(/(\d)\s?--\s?(?=\d{1,2}\+?\s*(?:years?|yrs?)\b)/gi, '$1-') // "1--5 years"
    .replace(/\b(degrees?,? (?:with|and|plus) (?:a minimum of |at least )?\d{1,2}\+? years)(?=[,;)])/gi, '$1 of experience') // "Bachelor's degree with 5 years, Master's degree with 3 years, or…"
    .replace(TAGGED, '') // "No experience. Required", "1 year of acute care experience. Preferred"
    .replace(YEAR_HYPHEN, '$1 years ') // "three-year food serving experience"
    .replace(MONTHS_ASKED, (all, n: string, plus: string) => (Number(n) >= 12 && Number(n) <= 60 ? `${Math.floor(Number(n) / 12)}${plus} years` : all))
    .replace(/(\d\)?\s*(?:\+|plus|or more)?\s*)(?:full|consecutive|continuous|calendar|total|solid) (?=years?\b)/gi, '$1')
    .replace(/(\d\s*\+?\s*)(?:Y\.?O\.?E\.?)(?![a-z])/gi, '$1years of experience')
    .replace(/(\d\s*\+?\s*(?:years?|yrs?)\.?['’]?\s+(?:of\s+)?(?:[\w/&-]+\s+){0,3})exp\b\.?/gi, '$1experience');
}
const YEARS = new RegExp(
  String.raw`\b(${YEARS_NUMBER})\)?\s*(?:\+ or more|\+|plus|or more)?\s*(?:(?:-|–|to|or)\s*(?:${YEARS_NUMBER})\s*)?\+?\s*(?:years?|yrs?\b\.?)(?![a-z])[^.\n]{0,60}?\bexperience`,
  'gi',
);
/**
 * Years asked for without the word "experience": "5+ years in healthcare operations", "3-5 years building products".
 * Only as an ask (`YEARS_ASKED`), since a posting also says "4 years in a row" and "after 5 years of service".
 */
const YEARS_OF_WORK = new RegExp(
  String.raw`\b(${YEARS_NUMBER})\)?\s*(?:\+|plus\b|or more\b)?\s*(?:(?:-|–|to|or)\s*(?:${YEARS_NUMBER})\s*)?\+?\s*(?:years?|yrs?\.?)['’]?(?:\s*\([^)\n]{1,30}\))?(?:\s+or\s+\d{1,2}\+?\s*years?\s*\([^)\n]{1,30}\))?(?:,(?=\s+(?:in|as)\s))?\s+(?!of (?:(?:clean|safe|continuous) (?:driv\w+|residen\w+)|driving|age|service|employment(?! working)|tenure|growth|operations?|history|success\b|innovation|excellence|college|school|education|study|(?:your |full-time )?(?:under)?graduate (?:stud\w+|school|course\w*|degree|education|program)|university (?:stud\w+|education|course\w*)|post-?secondary|high school|coursework|studies)\b|in (?:a row|business|operation|the (?:industry|making|past|future|us)\b|existence|length|duration|total|service(?! (?:department|writing|management|industry|center|role))|our|college|school)\b|with (?:us|the company|our)\b|(?:running|starting|ending|beginning|including|following|depending|pending)\b)(?:of|in|as|with|post[- ](?:under|college|bacc|bach|mba|licens|residen|qualif|certif|doc|grad)[a-z]*|[a-z]{3,}ing)\b`,
  'gi',
);
/** "Experience: 4+ years", "Years of Experience: 5+", "Experience Level - 3 to 5 years", Oracle's "Years: 6 to 10+ years". */
const YEARS_LABELLED = new RegExp(
  String.raw`^[^\p{L}\n]{0,6}(?:(?:[\w/&]+ ){0,4}experience(?: (?:required|needed|level)| \((?:total |in )?years\))?|years)[*_ ]*(?::|-|–)[*_ ]*\s*(?:at least |min(?:imum|\.)?(?: of)? )?(${YEARS_NUMBER})\)?\s*(?:\+|plus\b|or more\b)?\s*(?:(?:-|–|to|or)\s*(?:${YEARS_NUMBER})\s*)?\+?\s*(?:years?\b|yrs?\b|(?=[ \t]*(?:\n|$))|(?<=\+[ \t]*)(?=\p{Lu})(?!months?\b|weeks?\b|days?\b|hours?\b))[^\n]*`,
  'gimu',
);
/** "Home care experience of 1+ years", "sales experience for at least 3 years", "Proven experience (5 - 7 years)", "Caregiving: 1 year (Required)", "led teams, typically 10+ years". */
const YEARS_AFTER = new RegExp(
  String.raw`\bexperience\s*(?:(?:of|for)\s|\()\s*(?:at least |min(?:imum|\.)?(?: of)? |typically |approximately )?(${YEARS_NUMBER})\)?\s*(?:\+|plus\b|or more\b)?\s*(?:(?:-|–|to|or)\s*(?:${YEARS_NUMBER})\s*)?\+?\s*(?:years?|yrs?)\b|:\s*(${YEARS_NUMBER})\s*\+?\s*years?\s*\(required\)|\b(?:typically|usually|generally) (\d{1,2})\s*\+\s*years?(?=\s*(?:[).,;]|$))`,
  'gi',
);
/**
 * A line of the list of requirements that starts with the years, or gives them as a minimum: "3+ years directly
 * supervising teams", "Performance creative (minimum 2 years)", "PhD + 6 years". There the years need no word
 * "experience", unless they are years of school, of driving or of something in the past.
 */
const YEARS_LISTED = new RegExp(
  String.raw`(?:^[^\p{L}\p{N}\n]*(?:o\s+)?(?:experience\s+)?(?:(?:a )?min(?:imum|\.)?(?: of)?|at least|must have(?: (?:a )?(?:minimum(?: of)?|at least))?|typical(?:ly)?,?|roughly|about|around|approximately|no less than)?\s*[~(]?\s*|(?<=\b(?:Ph\.?D\.?|M\.?S\.?|B\.?[SA]\.?|master['’]?s|bachelor['’]?s)\s?\+\s?))(${YEARS_NUMBER})\)?\s*(?:\+|plus\b|or more\b)?\s*(?:(?:-|–|to|or)\s*(?:${YEARS_NUMBER})\s*)?\+?\s*(?:years?|yrs?\.?)(?![a-z])['’]?` +
    String.raw`|\(\s*(?:min(?:imum|\.)?(?: of)?|at least|no less than)\s*(${YEARS_NUMBER})\s*\+?\s*years?\s*\)|\b(${YEARS_NUMBER})\s*(?:(?:-|–|to)\s*(?:${YEARS_NUMBER})\s*)?\+?\s*years?,? (?:minimum|required)\b`,
  'giu',
);
const NOT_WORK_YEARS = /^[^.;\n]{0,40}\b(?:driv\w+|driver['’]?s|licen[sc]\w*|ages?|old|high school|college|university|school|education|degree|diploma|coursework|stud(?:y|ies)|violations?|accidents?|record|history|background|ago|in a row|running (?:as|in a row)|consecutive|removed|(?:of|military|with) service|vesting|contract|commitment|term|warranty|retention|resid\w+|citizen\w*|offline|freedom|sober\w*|sobriety|non-?compete|motor vehicle|mvr|references?|certificate|post-?secondary)\b/i;
/** What comes right before an ask: the start of a line or bracket, a label ("Experience:"), or "you have", "at least". */
const YEARS_ASKED = /(?:^|[\n(])[\s\-•*·▪●◦–—]*(?:[\w'’&/ -]{1,40}:\s*)?(?:about |approximately |typically |around )?$|\byou(?:['’]ve|r)?\b[^.\n]{0,50}[.!?] $|\b(?:degree|bachelor['’]?s|master['’]?s|B\.?[SA]\.?|M\.?S\.?)(?=[\s,(])[^.\n;]{0,80}\band $|\b(?:typically|usually|generally) $|\b(?:you|you['’]ve(?: spent)?|have|has|having|bring|minimum(?: of)?|min\.?|at least|with|requires?|required|must|tenure|proven|someone)\b[^.\n;]{0,25}$|\btrack record of (?:over |at least |more than )?$|\bexperience[.:]\s*$/i;
/** The employer's own years ("our team has 10 years of experience"), or children's ages. */
const NOT_THE_PERSON = /\b(?:obtain\w*|certif\w+|earn(?:ed)?|eligible)\b[^.\n;]{0,50}\bat\s*$|\bI (?:spent|have|had)\b|\bhas spent\b|\b(?:we|we['’]ve|our)\b(?!.*\b(?:look|search|seek|requir|need|want|ask|expect|hir|you\b|candidate|applicant|someone|join))|\b(?:ages?|aged|children|after|within|next|past|last|every|for (?:over|more than|nearly|almost))\b[^.\n;,]{0,20}$/i;
/** "Ben Smith brings more than ten years of agency experience": the owner, not the person hired. */
const OWNER_BRINGS = /\b(?!(?:Ideal|Right|Best|Successful|Strong) )\p{Lu}\p{Ll}+ (?!(?:Candidate|Applicant|Person|Hire)\b)\p{Lu}\p{Ll}+ brings\b[^.\n]*$/u;
/** "3 years plus a bachelor's, or 7 years in lieu of a degree": the longer amount is for people without the degree. */
const INSTEAD_OF_DEGREE = /^[^.;\n]{0,80}?\b(?:(?:in lieu|in place|instead) of|substitut\w+ for|(?:may|can|will) replace)\b[^.;\n]{0,40}\b(?:degree|education|bachelor|diploma|college)|^[^.;,\n]{0,30}\bin lieu\W*(?:$|\n)/i;
/** Where the words about another amount begin: "10 years of testing (or 18 years in place of a degree)" asks for 10. */
const NEXT_AMOUNT = /\d|\byears?\b|\bor in (?:lieu|place)\b/i;
const FOR_NO_DEGREE = /\b(?:in lieu|in place|instead) of (?:an? |the )?[^.;\n]{0,30}\b(?:degree|education|bachelor['’]?s|diploma)\b(?!\W+with\b)[^.;\n]{0,30}$|\bor,? in (?:lieu|place) of (?:an? |the )?degree,? with (?:a minimum of |at least )?$/i;
/** "Completed at least 2 years of relevant coursework", "two years of accredited college education": school, not work. */
const YEARS_OF_SCHOOL = /^[^.;\n]{0,20}?years?,? (?:of )?(?:(?!(?:experience|leadership|in|with)\b)[\w-]+ ){0,4}?(?:course ?work|classes|schooling|(?:college|university|higher|(?:under)?graduate|post-?secondary)(?:[- ]level)? (?:education|course ?work|stud(?:y|ies)|credits?))\b(?!(?: (?!(?:or|and)\b)[\w-]+){1,5} experience\b)/i;
/** "Valid driver's license with at least 5 years of driving experience": how long they have driven, unless driving trucks is the work. */
const LICENSE_HELD = /\blicen[sc]e\b(?:[^.;\n]{0,20}\b(?:with|and|for) |, (?:and )?)(?:at least |a minimum of |over )?$/i;
/** "3 years of licensed driving experience": an insurer's rule for anyone who drives a company car, and no ask where driving is the work. */
const LICENSED_DRIVING = /^\W*(?:\w+ )?\(?\w*\)?\s*\+?\s*(?:years?|yrs?\.?)['’]? (?:of )?(?:licensed |legal |clean |verifiable |personal )?driving (?:experience|history|record)\b/i;
/**
 * How long somebody has had a license, also where driving is the work: "3 years driving experience (personal or
 * work-related)", "2 consecutive years of licensed driving", "one (1) year with an active driver's license".
 */
const YEARS_LICENSED = /^\W*(?:\w+ )?\(?\w*\)?\s*\+?\s*(?:consecutive )?(?:years?|yrs?\.?)['’]? (?:(?:of )?(?:[\w-]+ )?driving (?:experience|history)\W{0,3}\((?:personal|private)\b|of (?:consecutive )?licensed driving\b(?! experience)|(?:with|of holding|holding|having) (?:an? )?(?:[\w-]+,? ){0,2}driver['’]?s?['’]? licen[sc]e\b)/i;
/** "Valid driver's license with 3 years of experience", "NYS driver's license for a minimum of 1 year": the same, with the license named first. */
const LICENSE_FIRST = /(?<!commercial )\bdriver['’]?s?['’]? licen[sc]e (with|for) (?:at least |a |an? minimum of |minimum of |over )?$/i;
const DRIVES_FOR_WORK = /\b(?:cdl|commercial driv\w+|trucks?|tractor|trailer|delivery|deliver|chauffeur|courier|bus|shuttle|forklift|route|haul\w*|tow|equipment operator)\b/i;
/** "4 Year BA/BS or prior sales experience": the length of a degree. */
const DEGREE_LENGTH = /^\W*(?:2|4|two|four)[- ]years? (?:BA|BS|B\.[AS]|(?:bachelor|associate)['’]?s?|college|university|undergraduate)\b(?!\W+(?:\w+ )?experience\b)/i;
/** A pension's "5 years vesting", and what a doctor trained abroad may show instead of a residency: "three years of verified independent practice". */
const NOT_AN_ASK = /^\W*\w+\W{0,3}(?:\d+\W{0,2})?years?\W{0,3}vest(?:ing|ed)\b|^\W*\w+\W{0,3}(?:\d+\W{0,2})?years? of (?:[\w-]+ )?(?:independent practice|practice in the United States)\b/i;
/** "15-18 years old", and "Employees who have completed seven years of continuous full-time service" earn a sabbatical. */
const AN_AGE = /^\w{1,8}(?:\W{1,3}\d{1,2})?\W{0,2}(?:years?|yrs?)\W{0,2}(?:old|of age)\b/i;
const LONG_SERVICE = /^[^.\n;,]{0,20}\b(?:continuous|consecutive|uninterrupted) (?:[\w-]+ )?(?:service|employment)\b/i;
/** "Dr. Funk, founder of Oath, who brings over 15 years of experience". */
const FOUNDER_BRINGS = /\b(?:owner|founder|co-founder|Dr\.?|CEO|president|led by)\b[^.\n]*\bwho (?:brings|has)\b[^.\n]{0,20}$/i;
/** "Higher starting pay available for candidates with 5+ years": more pay for it, not an ask. */
const PAID_MORE = /\bhigher (?:starting )?(?:pay|rates?|wages?|salary)\b/i;
/** A degree above a bachelor's. */
const HIGHER_DEGREE = /\b(?:master\S*|MS|M\.S\.|MA|MSc|MBA|JD|J\.D\.|ph\.?\s?d|doctora\w+|(?:advanced|post-?\s?graduate|graduate|higher) degree)(?![a-z])/i;
/** "3 years of retail experience or 5 years of any": either will do, so the least is asked. */
const OR_ELSE = /\bor(?: (?:at least|a|an|minimum|min\.?|of|equivalent)){0,4}\s*\(?$/i;
/** "Bachelor's degree, or 8+ years of field sales leadership": years for people without the degree. */
const OR_DEGREE = /\b(?:degree|bachelor['’]?s|diploma)\b[^.;\n\d]{0,70}\bor (?:(?:at least|an?|minimum|min\.?|of|equivalent|relevant) ){0,4}\(?$/i;
/** "15 years of accounting experience or a Bachelor's degree in finance": the same, said the other way around. */
const OR_THE_DEGREE = /^[^.;\n\d]{0,90}\bor (?:an? |the )?(?:completed |related |relevant |accredited |college |university |four[- ]year |4[- ]year )*(?:bachelor['’]?s?|associate['’]?s?|degree|BA|BS)\b(?! or (?:higher|equivalent) (?:and|with))/i;
/** "Six months to one year of related experience": less than a year will do. */
const MONTHS_TO = /\bmonths?\s*(?:to|-|–|or)\s*(?:an? )?$/i;
/** A most, not a least: "must have fewer than two years of full-time work". */
const AT_MOST = /(?<!\bno )(?<!\bnot )\b(?:fewer|less) than\s*(?:\w+ \()?$|\bup to\s*(?:\w+ \()?$|\bno more than\s*$|\bmaximum(?: of)?\s*$|\bnot (?:to )?exceed(?:ing)?\s*$/i;
/** An aside about something else that is nice to have: "2+ years with HVAC (commercial preferred)". Not "(preferred)" itself. */
const NICE_ASIDE = /\((?!\s*(?:strongly |highly |but )?(?:preferred|desired))[^()\n]{8,}?\b(?:a plus|preferred|desired)\b[^()\n]*\)/gi;
/** "With over 11 years of experience, Acme grows…": the company talking about itself. */
const COMPANY_AGE = /(?:^|[.!?\n]\s*)With (?:over |more than |nearly |almost |about )?$/;
/** Highest first: "Master's or PhD" beside one amount is about the lower of the two, read last. */
const DEGREES: ReadonlyArray<[name: string, re: RegExp]> = [
  ['phd', /\b(?:ph\.?\s?d|doctora(?:l|te))/i],
  ['master', /\bmaster|\b(?:post)?graduate degree|\badvanced degree|\bM\.?Sc?\.?(?=[\s,)/]|$)/i],
  ['bachelor', /\bbachelor|\bB\.?[SA]\.?(?=[\s,)/]|$)|\b(?:four|4)[- ]year degree/i],
  ['associate', /\bassociate(?:['’]?s)? degree|\bassociates\b/i],
  ['none', /\bhigh school|\bGED\b|\b(?:without a|no) degree|\bin lieu of/i],
];
const degreeIn = (text: string) => DEGREES.filter(([, re]) => re.test(text)).at(-1)?.[0];
/**
 * The wish comes further on: "One year of work in a human services or treatment-related setting (preferred)". Only when the
 * experience is the one thing the words speak of: "3 years of experience and a degree preferred" asks for the years.
 */
const WISHED_LATER =
  /^(?![^.\n;,]*\b(?:required|must|minimum|at least)\b)(?![^.\n;,]*\bexperience\b[^.\n;,]*\bexperience\b)(?![^.\n;,]*\b(?:and|or|with|plus) (?:an? |the )?(?:[\w'’-]+ ){0,3}(?:degree|bachelor\S*|master\S*|certifi\w+|licen[sc]e\w*|knowledge|bilingual|fluen\w+|MBA|CPA|diploma)\b)(?:[^.\n;,]*?\((?:strongly |highly )?(?:preferred|desired)\)|[^.\n;,(]*?\bexperience (?:is |are )?(?:strongly |highly |greatly )?(?:preferred|desired|desirable|a plus)\b|[^.\n;,(]*?\b(?:strongly |highly |greatly )?(?:preferred|desired|a plus)\s*\.?\s*(?:\n|$))/i;
/** "1-3 years' experience providing direct care to multiple patients/residents preferred": one wish, however long. "…of a large company and a CPA license preferred" isn't. */
const WISHED_FAR_ON = /^(?![^.\n;,]*\b(?:and|with|plus|required|must|including)\b)[^.\n;,(]{40,120}\b(?:preferred|desired)\b/i;
/** "At least 2 years of client service experience in an RIA or Broker/Dealer, strongly preferred", "1 year of experience in child care, daycare, or preschool settings is preferred", "One year of retail experience and six months supervisory experience preferred". */
const WISHED_AT_END = /^(?![^.\n;]*\b(?:required|must|including|additional|degree|bachelor\S*|master\S*|certifi\w+|licen[sc]e\w*|diploma|CPA|MBA|PMP|bilingual)\b)(?:[^.\n;]{0,180}, ?(?:is )?(?:strongly |highly |greatly )?(?:preferred|desired)\s*\.?\s*(?:\n|$)|(?:(?![^.\n;]*\bexperience\b[^.\n;]*\bexperience\b|[^.\n;]*, (?:prior|previous|some|strong|experience|background|familiar\w*|knowledge|expertise)\b)[^.\n;]{0,180}, (?:and\/or|or) [^,.;\n(]{2,60}?|[^,.;\n]{0,90} (?:and|or) (?:\w+|\d+) (?:months?|years?)['’]? [^,.;\n]{0,60}?\bexperience\b[^,.;\n]{0,30}?) (?:is |are )?(?:strongly |highly |greatly )?(?:preferred|desired)\s*(?:[.;(]|\n|$))/i;
/** "One year of experience in health care, spa or customer service is preferred": one wish, though it lists kinds of work. "…in sales, a degree is preferred" isn't. */
const LISTED_WISH =
  /^[^.\n;,]*?\bexperience (?:in|with|as|of|within)\b(?=[^.\n;]*,)(?=[^.\n;]*\b(?:or|and)\b[^.\n;,]* (?:is|are)\b)(?:(?!\b(?:an?|the|required|must|minimum|degree|bachelor\S*|master\S*|certifi\w+|licen[sc]e\w*|diploma|bilingual|knowledge|familiar\w*|experience|ability|is|are)\b)[^.\n;]){3,120}\b(?:is|are) (?:strongly |highly |greatly )?(?:preferred|desired|desirable|a plus)\b/i;
/**
 * "One year of customer service, sales and/or apartment leasing is preferred but not required", "1–2 years of experience in home care,
 * hospice, or healthcare (preferred)": the sentence closes with the wish, and names nothing else it could be about.
 */
const WISHED_IN_THE_END =
  /^(?![^.\n;]*\b(?:degree|bachelor\S*|master\S*|certifi\w+|licen[sc]e\w*|diploma|CPA|MBA|PMP|bilingual|additional|plus)\b)(?:(?!\b(?:required|must)\b|, (?!or )\w+ industry (?:exposure |experience )?preferred)[^.\n;(]){3,200}?(?:\bpreferred,? but (?:is )?not (?:required|necessary|mandatory)\b|\bor [^,.;\n(]{2,60}\((?:strongly |highly )?(?:preferred|desired)\)\s*\.?\s*(?:\n|$))/i;
const ONLY_PREFERRED = /\b(preferred|preferable|nice to have|a plus|desired|desirable|ideally|bonus)\b/i;

/** "1 year of customer service experience is considered an asset": the rules above know it as "is preferred". */
const AN_ASSET = /\b(is|are|would be) (?:considered )?(?:an? (?:strong |definite |added )?(?:asset|advantage)|beneficial|helpful|advantageous)\b/gi;

/** A line without its bullet, spaces and marks, to find it again. */
const lettersOf = (line: string): string => line.toLowerCase().replace(/[^a-z\d]+/g, '');

/**
 * Minimum years of experience the posting asks for. Takes the largest minimum
 * mentioned next to "experience" (a role asking "5+ years ... and 2+ years of
 * Python" is a 5-year role). A preferred amount isn't asked for, so it is left out.
 * "Bachelor's and 7 years, or high school and 13" is one ask by degree: the
 * bachelor's amount counts, or the smallest when none is given for a bachelor's.
 * Returns null when the posting states none.
 */
export function extractYearsRequired(text: string): number | null {
  text = lowestLevel(inYears(text)).replace(AN_ASSET, '$1 preferred');
  const plain: number[] = [];
  const noDegree: number[] = [];
  const byDegree: Array<{ n: number; degree: string }> = [];
  const drives = DRIVES_FOR_WORK.test(text);
  const read = (part: string, listed: boolean) => {
    if (!/y(?:ea)?r/i.test(part)) return; // most lines, and the three patterns below are slow
    part = part.replace(NICE_ASIDE, (aside) => (/\d|\b(?:years?|yrs?)\b/i.test(aside) ? aside : ' '));
    const found = new Map<number, { n: number; end: number }>();
    for (const re of listed ? [YEARS, YEARS_OF_WORK, YEARS_AFTER, YEARS_LISTED] : [YEARS, YEARS_OF_WORK, YEARS_AFTER]) {
      for (const m of part.matchAll(re)) {
        const raw = (m[1] ?? m[2] ?? m[3] ?? '').toLowerCase();
        const n = NUMBER_WORDS[raw] ?? parseInt(raw, 10);
        if (!Number.isFinite(n) || n > 15) continue;
        // The words of its own clause: "3+ years required, 5+ years preferred" asks for 3.
        const lead = part.slice(Math.max(0, m.index - 60), m.index);
        // "Degree highly preferred and a minimum of two years" prefers the degree.
        const before = /[^.\n;,]*$/.exec(lead)![0].replace(/(?<=\w\s?)\([^()]*\)/g, ' ').replace(/^.*\band (?=(?:an? |at )?(?:minimum|least)\b|$)/i, '');
        const rest = part.slice(m.index + m[0].length, m.index + m[0].length + 60);
        const after = /^[^.\n;,]*/.exec(rest)![0];
        // "1-3 years of professional experience -- ideally in sales" asks for the years; the wish is about the kind.
        if (ONLY_PREFERRED.test(before) || /\bprefers?\b/i.test(before) || ONLY_PREFERRED.test(after.replace(/\s(?:(?:--|[–—(])\s*)?ideally\s+\w.*$/i, '')) || NOT_THE_PERSON.test(before) || AT_MOST.test(before) || OWNER_BRINGS.test(before) || MONTHS_TO.test(before)) continue;
        if (WISHED_FAR_ON.test(part.slice(m.index + m[0].length, m.index + m[0].length + 130))) continue;
        if (WISHED_LATER.test(part.slice(m.index, m.index + 230)) || WISHED_AT_END.test(part.slice(m.index, m.index + 230)) || LISTED_WISH.test(part.slice(m.index, m.index + 230)) || WISHED_IN_THE_END.test(part.slice(m.index, m.index + 280))) continue;
        if (INSTEAD_OF_DEGREE.test(part.slice(m.index + m[0].length, m.index + m[0].length + 130).split(NEXT_AMOUNT)[0]!) || FOR_NO_DEGREE.test(lead) || YEARS_OF_SCHOOL.test(part.slice(m.index, m.index + 110))) continue;
        if (LICENSE_HELD.test(lead) && /\bdriving\b/i.test(m[0] + after) && !/\b(?:cdl|commercial|truck|tractor|trailer|class [abc])\b/i.test(lead + m[0])) continue;
        if (!drives && LICENSED_DRIVING.test(part.slice(m.index, m.index + 90))) continue;
        if (YEARS_LICENSED.test(part.slice(m.index, m.index + 110))) continue;
        const license = LICENSE_FIRST.exec(lead)?.[1];
        if (license && (license.toLowerCase() === 'for' || /^\W*[\w() +]{1,16}(?:years?|yrs?)['’]? (?:of )?experience\W*(?:$|not including\b)/i.test(m[0] + after))) continue;
        // "6 months minimum, 1 year preferred driving experience"
        if (/^(?:(?!years?|yrs?)[\w()+ ]){1,12}(?:years?|yrs?) (?:is )?(?:strongly |highly )?preferred\b/i.test(m[0])) continue;
        if (NOT_AN_ASK.test(part.slice(m.index, m.index + 80)) || DEGREE_LENGTH.test(part.slice(m.index, m.index + 40)) || AN_AGE.test(part.slice(m.index, m.index + 40)) || LONG_SERVICE.test(rest) || FOUNDER_BRINGS.test(lead) || PAID_MORE.test(before) || /^\W{0,4}higher (?:starting )?(?:pay|rate|wage)/i.test(rest)) continue;
        if (COMPANY_AGE.test(m.index <= 60 ? `\n${lead}` : lead) && /^[^.\n,]{0,58},(?! (?:you|the (?:ideal|right|successful|candidate))\b)/i.test(rest)) continue;
        // "many having 10+ years of experience with us": the people who work there.
        if (/^(?: experience)? (?:with|at) (?:us|our (?:company|team|dealership|organization))\b/i.test(rest)) continue;
        if (re === YEARS_LISTED && ([...found.values()].some((f) => f.end > m.index && f.n === n) || NOT_WORK_YEARS.test(part.slice(m.index + m[0].length)) || (!/^[^\p{L}]*$/u.test(lead) && NOT_WORK_YEARS.test(lead.slice(-40))))) continue;
        if (re === YEARS_OF_WORK && !YEARS_ASKED.test(m.index <= 60 ? `\n${lead}` : lead)) continue;
        found.set(m.index, { n, end: m.index + m[0].length });
      }
    }
    const asks = [...found].sort((x, y) => x[0] - y[0]);
    for (let i = asks.length - 1; i > 0; i--) {
      const [[, a], [at, b]] = [asks[i - 1]!, asks[i]!];
      if (!OR_ELSE.test(part.slice(a.end, at))) continue;
      // With a degree on both sides it is one ask by degree, settled below. So is less for a higher degree:
      // "12+ years, or 10+ years with an advanced degree" asks 12 of most people.
      const between = part.slice(a.end, at);
      if (degreeIn(between) && degreeIn(part.slice(0, asks[i - 1]![0]))) continue;
      if (b.n < a.n && HIGHER_DEGREE.test(`${/\bor\b.*$/is.exec(between)?.[0] ?? ''} ${/^[^.;\n]{0,60}/.exec(part.slice(at, asks[i + 1]?.[0]))![0]}`)) continue;
      if (b.n > a.n && HIGHER_DEGREE.test(between) && /^(?!.*\bwithout\b).*\bbachelor/i.test(part.slice(at, at + 90))) continue;
      asks.splice(b.n < a.n ? i - 1 : i, 1);
    }
    let from = 0; // where the words about the next amount start
    asks.forEach(([at, ask], i) => {
      // The degree named since the last amount ("Bachelor's and 7 years"), or else right after it ("7 years with a Bachelor's").
      const next = /^[^.;,\n]{0,50}/.exec(part.slice(ask.end, asks[i + 1]?.[0]))![0];
      const named = degreeIn(part.slice(from, at));
      const degree = named ?? degreeIn(next);
      from = ask.end + (named || !degree ? 0 : next.length);
      const orDegree = OR_DEGREE.test(part.slice(0, at)) || (!named && !degreeIn(part.slice(0, at)) && OR_THE_DEGREE.test(part.slice(ask.end)));
      if (orDegree && !asks.some(([, o]) => o !== ask)) noDegree.push(ask.n);
      else if (degree) byDegree.push({ n: ask.n, degree });
      else plain.push(ask.n);
    });
  };
  const wished = new Set<string>();
  // A line under "Preferred qualifications" isn't asked for either, even when it doesn't say so itself.
  for (const { text: line, context } of classifyLines(text)) {
    if (context === 'preferred') wished.add(lettersOf(line));
    if (context === 'preferred' && !ONLY_PREFERRED.test(line)) continue;
    // Under the benefits, years are a vesting plan's or the company's, unless the line speaks of experience.
    if (context === 'ignore' && !/\bexperience\b/i.test(line)) continue;
    read(line, context === 'required');
  }
  for (const m of text.matchAll(YEARS_LABELLED)) {
    const raw = m[1]!.toLowerCase();
    const n = NUMBER_WORDS[raw] ?? parseInt(raw, 10);
    if (n <= 15 && !ONLY_PREFERRED.test(m[0]) && (/\brequired\b/i.test(m[0]) || !wished.has(lettersOf(m[0].split('\n')[0]!)))) plain.push(n);
  }
  if (new Set(byDegree.map((d) => d.degree)).size > 1) {
    const bachelor = byDegree.filter((d) => d.degree === 'bachelor').map((d) => d.n);
    plain.push(bachelor.length ? Math.max(...bachelor) : Math.min(...byDegree.map((d) => d.n)));
  } else plain.push(...byDegree.map((d) => d.n));
  // The years in place of a degree count only where nothing is asked of everyone.
  if (!plain.length && noDegree.length) return Math.min(...noDegree);
  return plain.length ? Math.max(...plain) : null;
}

/** The kinds of experience a posting can waive for the whole job; "no Kubernetes experience required" waives one skill. */
const ANY_WORK = '(?:prior|previous|formal|professional|work|job|industry|field|sales|customer service|cleaning|security|warehouse|driving|teaching|restaurant|retail|kitchen|caregiving|past)';
/** "No prior experience required", "previous experience is not needed", "no experience? No problem". */
const NO_EXPERIENCE = new RegExp(
  String.raw`\bno (?:${ANY_WORK}[ ,/]+(?:or )?){0,3}experience(?:(?: (?:is|or [a-z ]{3,25}))? (?:required|necessary|needed|requirements?)\b|\s*[?,!.–—-]+\s*(?:no problem|we(?:['’]ll| will) train))` +
    String.raw`|(?:^|[\n.;:•*(-]\s*|\b(?:prior|previous) (?:${ANY_WORK} )?)experience (?:is )?not (?:required|necessary|needed)\b`,
  'gim',
);
/** The waiver is about one topic: "interest in chip design (no prior experience required)", "AI tools we use. No prior experience is needed". */
const ONE_TOPIC = /\b(?:interest(?:ed)? in|familiar(?:ity)? with|knowledge of|exposure to|understanding of|curious about|tools?|software)\b[^\n;•]*$/i;
/** Asked for elsewhere in the same posting, so the waiver can't be about the whole job. */
const ASKS_ELSEWHERE = /\b(?:proven|demonstrated|extensive|significant|substantial|deep) (?:[\w/-]+ ){0,3}experience\b/i;

/** Experience of some kind asked for outright: "Previous manufacturing experience required", "Must have experience with ASME B31". A heading ("Work Experience Required:") is not. */
const ASKS_OUTRIGHT = /(?:^|[\n.;:•*(]\s*|\s-\s)(?![^\n.;:•*(]{0,80}\b(?:no|not|without|zero|little|if|whether|or|education|minimum|any|0(?:\.\d)?\+?|n['’]t)\b)[^\n.;:•*(]{0,80}\b(?!(?:work|and|years?|of|job|level|the|some|this) experience)[\w/&-]{3,} experience (?:is |are )?(?:strictly |absolutely )?(?:required|mandatory|a must)\b(?! (?:for|to|in|level|at|by|depend\w*|var\w*)\b|\s*[:?])|\bmust have (?!(?:no|not|either|a|0|zero)\b)(?:[\w/&-]+ ){0,4}experience\b(?![^.\n;•]{0,40}\b(?:or|preferred|not)\b)/im;

/** The same at the start of a line, below "0-2 years": "- Proven experience in cold calling". What a student may bring (projects, internships) counts for none. */
const ASKS_FOR_PROOF = /(?:^|\n)\W*(?:proven|demonstrated|extensive|significant|substantial) (?!(?:[\w/-]+ ){0,3}or )(?:[\w/-]+ ){0,3}experience\b(?![^\n]{0,120}\b(?:internships?|projects?|course\w*|academic|or 0|may|preferred|plus)\b)/i;

/** "Previous housekeeping experience is a plus but not required": said of the job's own kind of work, no years are asked. */
const PLUS_ONLY = new RegExp(String.raw`(?:^|[\n.;•*-]\s*|: ?)(?:some |any )?(?:(?:prior|previous|past|relevant|related|similar|housekeeping|janitorial|care|caregiver|detailing|dishwashing|serving|assembly|production|line cook|cook|classroom|tutoring|${ANY_WORK})[ ,/]+(?:or )?){0,3}experience(?: (?:in|as|with|working)\b[^.\n;•]{0,70}?)?,? (?:is |are |would be )?(?:a (?:big |huge )?plus|preferred|helpful|beneficial|desired|an asset|nice|great|welcome)[ ,–—-]*(?:but |though |and )?(?:it is |is )?not (?:required|necessary|needed|mandatory)\b`, 'im');
/** The words `ASKS_OUTRIGHT` ends in: quick to look for, where the rule itself starts anew at every sentence. */
const OUTRIGHT = /\bexperience (?:is |are )?(?:strictly |absolutely )?(?:required|mandatory|a must)\b|\bmust have [^.\n;•]{0,120}\bexperience\b/i;
const asksOutright = (text: string): boolean => says(OUTRIGHT, text) && ASKS_OUTRIGHT.test(text);
export const experienceIsAPlus = (text: string): boolean => PLUS_ONLY.test(text) && !ASKS_ELSEWHERE.test(text) && !asksOutright(text);
/** "This entry-level position will…", "This is an entry level role": said of the job itself. */
const ENTRY = String.raw`entry[- ]level`;
const SAID_ENTRY = new RegExp(
  [
    String.raw`\b(?:this|our) (?:is (?:an?|our) )?(?:[\w-]+,? ){0,3}${ENTRY} (?:[\w-]+ ){0,3}(?:position|role|job|opportunity|opening)\b`,
    String.raw`(?:^|\n)\W*${ENTRY} (?:position|role|job|opportunity)\b`,
    // "The Universal Banker is an entry level position", "functions in an entry-level position"
    String.raw`\b(?:is|functions in) an? (?:[\w-]+,? ){0,3}${ENTRY}(?:[ ,/]+[\w-]+){0,3}? (?:position|role|job|opportunity|program)\b`,
    // "has an immediate opening for an entry-level, Branch Safety Inspector", "is seeking an entry-level Geologist"
    String.raw`\b(?:hiring|seeking|looking for|opening for|searching for)(?: (?:an?|motivated,?|multiple|passionate|full[- ]time))* ${ENTRY}\b(?! (?:and|or|to|through|employment|work|opportunity)\b)`,
    // "ideal for entry-level candidates", "Entry-level candidates are also encouraged to apply"
    String.raw`\bideal for ${ENTRY}\b|\b${ENTRY}(?: [\w'’-]+)? (?:(?:are|is) )?(?:also )?(?:welcomed?\b|encouraged to apply|friendly\b)`,
    // "Experience Level: Entry Level", "Employment Type: Full-Time, Entry-level", "Job Segmentation Entry Level"
    String.raw`(?:^|\n)\W*(?:(?:seniority|experience|career|job|position|professional) level|employment type|job segmentation|level|experience)\s*:?\s*(?:full[- ]time, )?${ENTRY}\b(?! (?:sales|experience))`,
  ].join('|'),
  'iu',
);
export const saysEntryLevel = (text: string): boolean => says(SAID_ENTRY, text) && !/\b(?:not|isn['’]t|beyond|than) (?:an? )?entry[- ]level\b/i.test(text);

/** "2+ years of experience (internships and thesis work acceptable)", "1+ years via work, research-based student experience or both". */
const STUDENT_YEARS =
  /\b(?:1|2|one|two)\)?\s?\+?(?:\s?(?:-|–|to)\s?\d)?\s?\+? years?['’]?(?:[^.;\n]{0,170}?(?:\(|\/|\b(?:or|and|including|through|via)\s|[,;]\s)[^.;\n()]{0,70}?| of )\b(?:internships?|co-?ops?|student (?:experience|projects?|project teams?)|(?<!non-)academic (?:projects?|research|lab\w*)|thesis|course ?work|school projects?)\b[^\n]{0,60}/i;
/** True when a job that asks for a year or two counts what someone did as a student. */
export const countsStudentYears = (text: string): boolean => {
  const said = says(STUDENT_YEARS, text) ? STUDENT_YEARS.exec(text)![0] : '';
  return Boolean(said) && !/\bnon-?internships?\b|n['’]t\b|\b(?:not|desired|excluding|exclud\w+|without|outside of)\b|\b(?:preferred|a plus|supervis\w+|mentor\w*|manag\w+)\b/i.test(said);
};

/** "You cannot do this job with no logistics knowledge at all", below "experience is not required to apply". */
const NOT_WITHOUT = /\b(?:cannot|can['’]t|can not|won['’]t be able to) do (?:this|the) (?:job|work|role) (?:without|with no|with zero)\b[^.\n]{0,40}\b(?:knowledge|experience|background)\b/i;

/**
 * True when the posting says in its own words that no experience is needed, or asks for "0-2 years". Text that also
 * asks for a year or more, or for proven experience, is not such a job.
 */
export function needsNoExperience(text: string, yearsMin: number | null): boolean {
  text = text.replace(TAGGED, '');
  if (says(NOT_WITHOUT, text)) return false;
  if (asksOutright(text)) return false;
  if (yearsMin !== null) return yearsMin === 0 && !ASKS_FOR_PROOF.test(text);
  const said = [...text.matchAll(NO_EXPERIENCE)].some((m) => !ONE_TOPIC.test(text.slice(Math.max(0, m.index - 100), m.index)));
  return said && !ASKS_ELSEWHERE.test(text);
}
