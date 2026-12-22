import { STATE_NAMES } from '../config/states.ts';
import type { MasterResume } from '../config/schema.ts';
import { findSkills, SKILL_KIND } from '../ranking/skills.ts';
import { yearsOfExperience } from './years.ts';

export { yearsOfExperience };

/**
 * Turns a resume (PDF text with positions, or pasted plain text) into a DRAFT master resume.
 *
 * Rules, same as the rest of the bot: every line in the draft is copied from the resume word for word, and
 * nothing is inferred beyond structure (which line is a title, which is a bullet, which dates belong to a
 * role). Anything it can't find is left empty and listed in `warnings`, and a person reviews the draft before
 * it is used. This is heuristic by nature: resumes have no standard layout.
 */
export interface ResumeLine {
  text: string;
  /** Left edge in points (0 for pasted text). */
  x: number;
  /** Font size in points (0 when unknown). */
  size: number;
  /**
   * The line's columns, when wide gaps split it (a right-aligned city or date in a PDF, tabs or runs of
   * spaces in pasted text). Only header lines use them; `text` stays the line's words, joined by one space.
   */
  cells?: string[];
}

export interface ResumeDraft {
  name: string;
  email: string;
  phone: string;
  location: string;
  linkedin: string;
  github: string;
  master: MasterResume;
  /** Total years across roles (overlaps counted once), rounded to the half year. */
  experienceYears: number;
  warnings: string[];
}

// ------------------------------------------------------------------ text extraction

interface PdfItem {
  x: number;
  str: string;
  size: number;
  width: number;
}

/**
 * Groups a PDF's positioned text items into lines, top to bottom, page by page. On a two-column page (a sidebar
 * beside the main column) the left column is read before the right one, so a row never mixes the two.
 */
export async function pdfLines(pdf: Uint8Array): Promise<ResumeLine[]> {
  const { getDocumentProxy } = await import('unpdf');
  const doc = await getDocumentProxy(pdf);
  const lines: ResumeLine[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const byY = new Map<number, PdfItem[]>();
    for (const item of content.items as Array<{ str?: string; transform?: number[]; height?: number; width?: number }>) {
      if (!item.str?.trim() || !item.transform) continue;
      const y = Math.round(item.transform[5]! / 2) * 2; // items on one baseline differ by a fraction of a point
      const row = byY.get(y) ?? [];
      row.push({ x: item.transform[4]!, str: item.str, size: item.height ?? 0, width: item.width ?? 0 });
      byY.set(y, row);
    }
    const rows = [...byY.keys()].sort((a, b) => b - a).map((y) => byY.get(y)!.sort((a, b) => a.x - b.x));
    const g = gutter(rows);
    if (g === null) {
      lines.push(...rows.map(lineOf));
      continue;
    }
    // Rows that span the gutter (the name, a contact line) end a two-column stretch and are read in place.
    let left: ResumeLine[] = [];
    let right: ResumeLine[] = [];
    const flush = () => {
      lines.push(...left, ...right);
      left = [];
      right = [];
    };
    for (const row of rows) {
      if (row.some((r) => crosses(r, g))) {
        flush();
        lines.push(lineOf(row));
        continue;
      }
      const l = row.filter((r) => r.x < g);
      const r = row.filter((r) => r.x >= g);
      if (l.length) left.push(lineOf(l));
      if (r.length) right.push(lineOf(r));
    }
    flush();
  }
  return lines;
}

const crosses = (r: PdfItem, g: number) => r.x < g && r.x + r.width > g;
/** A gap wider than about two letters' width is a column break, never a space between words. */
const breaksAfter = (before: PdfItem, next: PdfItem) => before.width > 0 && next.x - (before.x + before.width) > 1.5 * Math.max(before.size, 6);

/**
 * Where a two-column page splits: the gap between columns that the fewest rows cross, with a section heading on
 * each side of it. A right-aligned date or city column has no headings, so a one-column page has no split.
 */
function gutter(rows: PdfItem[][]): number | null {
  const candidates = rows.flatMap((row) => row.slice(1).flatMap((r, i) => (breaksAfter(row[i]!, r) ? [(row[i]!.x + row[i]!.width + r.x) / 2] : [])));
  let best: { g: number; crossed: number } | null = null;
  for (const g of new Set(candidates)) {
    const split = rows.filter((row) => !row.some((r) => crosses(r, g)));
    const headed = (side: (r: PdfItem) => boolean) =>
      split.some((row) => {
        const part = row.filter(side);
        return part.length > 0 && headingOf(lineOf(part)) !== null;
      });
    const crossed = rows.length - split.length;
    if ((!best || crossed < best.crossed) && headed((r) => r.x < g) && headed((r) => r.x >= g)) best = { g, crossed };
  }
  return best?.g ?? null;
}

function lineOf(row: PdfItem[]): ResumeLine {
  const collapse = (s: string) => s.replace(/\s+/g, ' ').trim();
  const text = collapse(row.map((r) => r.str).join(' '));
  const cells: string[] = [];
  let cell = '';
  row.forEach((r, i) => {
    const before = row[i - 1];
    if (before && breaksAfter(before, r)) {
      cells.push(collapse(cell));
      cell = '';
    }
    cell += ` ${r.str}`;
  });
  cells.push(collapse(cell));
  const size = Math.round(Math.max(...row.map((r) => r.size)));
  return { text, x: Math.round(row[0]!.x), size, ...withCells(cells) };
}

export function textLines(text: string): ResumeLine[] {
  return text
    .split(/\r?\n/)
    .map((l) => ({ raw: l, text: l.replace(/\s+/g, ' ').trim() }))
    .filter((l) => l.text)
    .map((l) => ({ text: l.text, x: l.raw.search(/\S/) * 4, size: 0, ...withCells(l.raw.trim().split(/\t+\s*|\s{2,}/)) }));
}

function withCells(cells: string[]): { cells?: string[] } {
  const kept = cells.map((c) => c.replace(/\s+/g, ' ').trim()).filter(Boolean);
  return kept.length > 1 ? { cells: kept } : {};
}

// ------------------------------------------------------------------ patterns

const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/;
const PHONE = /(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/;
const LINKEDIN = /(https?:\/\/)?(www\.)?linkedin\.com\/in\/[\w-]+\/?/i;
const GITHUB = /(https?:\/\/)?(www\.)?github\.com\/[\w-]+\/?/i;
// "rileyquinn.dev", "https://www.sam-park.com/work": a web address, never part of an email ("@" before it).
const WEBSITE = /(?<![@\w.-])(?:https?:\/\/)?(?:www\.)?[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:com|dev|io|me|net|org|app|site|page|co|xyz|tech|ai|info|design|portfolio|us)(?:\/[\w./%-]*)?(?![\w@])/gi;
// "Dallas, TX", "Toronto, ON", "Vancouver, British Columbia", "Toronto, Ontario, Canada". The region is kept as
// the resume gives it: a Canadian province is never turned into a US state.
const REGION_NAMES =
  'Alberta|British Columbia|Manitoba|New Brunswick|Newfoundland and Labrador|Nova Scotia|Ontario|Prince Edward Island|Qu[eé]bec|Saskatchewan|Yukon|Northwest Territories|Nunavut|' +
  'Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|District of Columbia|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming';
const CITY_NAME = "[A-Z\\u00C0-\\u00DE][\\w\\u00C0-\\u024F.'’-]*(?: (?:[A-Z\\u00C0-\\u00DE][\\w\\u00C0-\\u024F.'’-]*|de|du|la|st\\.?))*";
const CITY_REGION = new RegExp(
  `(?<![\\w\\u00C0-\\u024F])(${CITY_NAME}),\\s*([A-Z]{2}|${REGION_NAMES})(?:,\\s*(Canada|USA|U\\.S\\.A?\\.?|United States(?: of America)?))?(?![\\w\\u00C0-\\u024F])`,
  'g',
);
const CITY_CODE_ONLY = new RegExp(`^(${CITY_NAME}) ([A-Z]{2})(?: \\d{5}(?:-\\d{4})?)?$`);
const REGION_CODES = new Set([...Object.keys(STATE_NAMES), 'AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT']);
// Word's "o" and numbered points ("1.", "2)") are bullets too; "o" only before a space, a number only before a word.
const BULLET = /^(?:[•●▪◦‣∙·*\-–—■□◆◇❖➢➤►▸▹→⁃✓✔★]|o(?= )|\d{1,2}[.)](?= +[A-Za-z]))\s*/;

const MONTHS: Record<string, string> = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', sept: '09', oct: '10', nov: '11', dec: '12',
};
const MONTH_WORD = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
const DATE = `(?:${MONTH_WORD}\\s+\\d{4}|\\d{1,2}/\\d{4}|\\d{4})`;
// Short years ("06/19 - 08/21", "May '19") count only as part of a range, where they can't be a day of the month or a version.
const SHORT_DATE = `(?:${MONTH_WORD}\\s*['’]\\d{2}|(?:0?[1-9]|1[0-2])/\\d{2}(?!\\d))`;
const RANGE = new RegExp(`(${DATE}|${SHORT_DATE})\\s*(?:–|—|-|to|until)\\s*(?:until )?(${DATE}|${SHORT_DATE}|present|current|now|today)`, 'i');

type Section = 'summary' | 'skills' | 'experience' | 'projects' | 'education' | 'certifications' | 'other';
const HEADINGS: Array<[RegExp, Section]> = [
  [/^(professional |career |executive |personal |profile )?(summary|profile|objective|statement)( of qualifications| statement)?$|^(about( me)?|career objective|summary of qualifications|qualifications summary|research interests?)$/, 'summary'],
  [/^(technical |core |key |relevant |professional |additional |computer )?(skills?|competenc(y|ies)|technologies|tools|proficiencies|expertise)( summary)?( (and|&) (tools|technologies|expertise|abilities|certifications|languages|interests))?$|^(areas of expertise|skills (and|&) (tools|technologies|expertise|abilities)|technical (skills|proficiency|expertise)|tools (and|&) technologies)$/, 'skills'],
  [/^(work |professional |relevant |related |clinical |industry |research |teaching |employment |career |internship )?experience( (and|&) (projects|training))?$|^(employment( history)?|work history|career history|professional background|work experience (and|&) projects|professional experience (and|&) projects|internships?|military experience)$/, 'experience'],
  [/^(personal |selected |academic |key |relevant |technical |side |research |notable |course |capstone )?projects?( (and|&) (publications|research|portfolio|experience))?$|^(portfolio|open[- ]source( contributions| projects)?|project experience)$/, 'projects'],
  [/^((licenses?|certificates?|certifications?)( (and|&|,) (licenses?|certificates?|certifications?|training|awards))?|professional (certifications?|development|licenses?)|licen[cs]es? (and|&) certifications?|certifications? (and|&) education|training (and|&) certifications?)$/, 'certifications'],
  [/^((formal |higher |academic |educational )?education(al background)?|academic (background|qualifications|history|credentials)|education(al)? (and|&) (training|academic background|qualifications|credentials|honors|awards|coursework)|(training|studies) (and|&) education|education (and|&) (certifications?|licenses?))$/, 'education'],
  [/^(publications?|presentations?|patents?|awards?( (and|&) (honou?rs|achievements|recognition))?|honou?rs( (and|&) awards)?|achievements|languages?|references?|interests|hobbies( (and|&) interests)?|volunteer(ing)?( (experience|work))?|community( involvement| service)?|activities|leadership( (and|&) activities)?|extracurricular activities|affiliations|memberships?|professional (affiliations|memberships)|grants|fellowships?|conferences|teaching|additional (information|details)|other|highlights( of qualifications)?|(core |key )?qualifications|key achievements|training)$/, 'other'],
  // Clubs, activities and the like: each is a section of its own, never part of the one above it.
  [/^((student |campus |professional )?(clubs?|organizations?|involvement)( (and|&) (organizations|activities|clubs|leadership|involvement|societies))?|extra[- ]?curriculars?( activities)?|(relevant )?coursework|leadership( experience| roles)?( (and|&) (activities|involvement|service|volunteering))?|activities( (and|&) (honou?rs|interests|leadership|clubs|organizations|involvement|awards))?|honou?rs( (and|&) (activities|achievements))?|awards( (and|&) (activities|achievements))?|volunteer (experience (and|&) )?(leadership|activities|service)|community (engagement|outreach)|sports|athletics|interests( (and|&) activities)?)$/, 'other'],
];

/** Case, trailing colons, numbering ("1."), surrounding punctuation and "&" vs "and" never decide whether a line is a heading. */
function headingOf(line: ResumeLine): Section | null {
  const t = line.text
    .replace(/^[\s\d.)#*•\-–—_=]+(?=[A-Za-z])/, '')
    .replace(/[\s:.\-–—_=*]+$/, '')
    .replace(/\s+/g, ' ')
    // Letters spread out by spaces ("E X P E R I E N C E") are one word.
    .replace(/^(?:[A-Za-z] )+[A-Za-z]$/, (w) => w.replace(/ /g, ''))
    .toLowerCase();
  if (t.length > 48 || t.length < 4) return null;
  for (const [re, section] of HEADINGS) {
    // "Languages:" on its own line is usually a skills category, not a new section.
    if (re.test(t)) return section === 'other' && /:\s*$/.test(line.text) ? null : section;
  }
  return null;
}

/** A heading as the resume words it, without numbering or a trailing colon ("2. Work Experience:" → "Work Experience"). */
function headingText(text: string): string {
  return text
    .replace(/^[\s\d.)#*•\-–—_=]+(?=[A-Za-z])/, '')
    .replace(/[\s:.\-–—_=*]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const isCaps = (s: string) => /[A-Z]/.test(s) && s === s.toUpperCase();

/** How this resume writes its headings: all in capitals or not, and at what font size (0 when unknown or mixed). */
function headingStyle(lines: ResumeLine[]): { caps: boolean; size: number } {
  const known = lines.filter((l) => headingOf(l));
  const sizes = new Set(known.map((l) => l.size));
  return { caps: known.length >= 2 && known.every((l) => isCaps(headingText(l.text))), size: sizes.size === 1 ? [...sizes][0]! : 0 };
}

/**
 * A heading the list above doesn't know ("SCHOLARSHIPS", "MILITARY SERVICE"), so its lines aren't read as part of
 * the section before it. Only on a resume whose headings are all in capitals, for a short line in capitals at the
 * headings' size that names no job or employer. Never inside experience or projects, where an employer in capitals
 * ("NASA") would otherwise take its bullets away from the job.
 */
function looksLikeHeading(line: ResumeLine, style: { caps: boolean; size: number }): boolean {
  if (!style.caps || BULLET.test(line.text)) return false;
  const t = headingText(line.text);
  if (/:\s*$/.test(line.text)) return false; // "LANGUAGES:" over a list is a skills category
  if (!/^[A-Z][A-Z &/'-]{3,32}$/.test(t) || t.split(/\s+/).length > 4) return false;
  if (looksLikeTitle(t) || EMPLOYER_WORD.test(t)) return false;
  return !style.size || line.size === style.size;
}

// A document title at the top of a CV: never a person's name.
const DOC_TITLE = /^(curriculum vitae|curriculum vit[aä]e|c\.?v\.?|r[eé]sum[eé]|academic cv|professional (cv|r[eé]sum[eé]))(\s+(of|for)\s+(.+))?$/i;

/**
 * "Jun 2024" → "2024-06"; "03/2021" → "2021-03"; "Present" → "present". A year with no month stays a year
 * ("2023" → "2023"): a month the resume doesn't give is never made up, because it would print on a resume.
 */
export function toYearMonth(s: string): string {
  // "05/19", "May '19": this century, unless that is more than a few years off (an internship can start next summer).
  const t = s
    .trim()
    .toLowerCase()
    .replace(/^([a-z]+\.?\s*|\d{1,2}\/)['’]?(\d{2})$/, (_, month: string, yy: string) => `${month.trim().replace(/([a-z.])$/, '$1 ')}${2000 + Number(yy) > new Date().getFullYear() + 5 ? 19 : 20}${yy}`);
  if (/^(present|current|now|today)$/.test(t)) return 'present';
  let m = t.match(/^([a-z]+)\.?\s+(\d{4})$/);
  if (m) {
    const month = MONTHS[m[1]!.slice(0, 4) === 'sept' ? 'sept' : m[1]!.slice(0, 3)];
    return month ? `${m[2]}-${month}` : m[2]!;
  }
  m = t.match(/^(\d{1,2})\/(\d{4})$/);
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12) return `${m[2]}-${m[1]!.padStart(2, '0')}`;
  m = t.match(/^(\d{4})-(\d{1,2})$/);
  if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) return `${m[1]}-${m[2]!.padStart(2, '0')}`;
  return t;
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24) || 'item';

// ------------------------------------------------------------------ parsing

interface Block {
  header: string[];
  bullets: string[];
}

/**
 * Splits a section into entries: header lines (title, company, dates) followed by bullets. A line is a
 * bullet when it starts with a bullet glyph or sits further right than the section's left edge. A bullet
 * line that starts lowercase right after a full-width line is a wrapped continuation of that bullet.
 */
function blocks(lines: ResumeLine[]): Block[] {
  const left = Math.min(...lines.map((l) => l.x));
  // With bullet glyphs, an indented line without one is a wrapped bullet. Without glyphs (CSS-drawn
  // bullets), only a line that starts in lowercase can safely be called a continuation.
  const usesGlyphs = lines.some((l) => BULLET.test(l.text));
  const out: Block[] = [];
  let cur: Block | null = null;
  let prev: ResumeLine | null = null;
  for (const line of lines) {
    const glyph = BULLET.test(line.text);
    const indented = line.x > left + 6;
    const text = line.text.replace(BULLET, '').trim();
    // Header lines keep their columns apart ("Acme Corp | San Francisco, CA"); bullets keep their words.
    const headerText = line.cells && !glyph ? line.cells.join(' | ') : text;
    const continues =
      prev !== null && cur !== null && cur.bullets.length > 0 && !glyph && indented && (usesGlyphs || /^[a-z0-9(,&]/.test(text));
    if (continues) {
      cur!.bullets[cur!.bullets.length - 1] += ` ${text}`;
    } else if (glyph || (indented && cur && (cur.bullets.length > 0 || cur.header.length > 0))) {
      cur ??= { header: [], bullets: [] };
      cur.bullets.push(text);
    } else {
      if (!cur || cur.bullets.length > 0) {
        cur = { header: [], bullets: [] };
        out.push(cur);
      }
      cur.header.push(headerText);
    }
    prev = line;
  }
  return out.filter((b) => b.header.length || b.bullets.length);
}

/**
 * Jobs pasted with no bullet marks and no indent, where nothing says which lines are bullets. Each job's date line is
 * the anchor: the first job shows how many lines come before its dates (title, employer), and the others are read the
 * same way. Null when the lines don't fit that, so they are reported rather than guessed at.
 */
function unmarkedBlocks(lines: ResumeLine[]): Block[] | null {
  const left = Math.min(...lines.map((l) => l.x));
  if (lines.some((l) => BULLET.test(l.text) || l.x > left + 6)) return null;
  const dated = lines.flatMap((l, i) => (RANGE.test(l.text) && l.text.length <= 100 ? [i] : []));
  const before = dated[0];
  if (before === undefined || before > 2) return null;
  const out: Block[] = [];
  for (const [n, at] of dated.entries()) {
    const start = at - before;
    const end = (dated[n + 1] ?? lines.length + before) - before;
    // Dates first ("2019 - 2021", then the title and employer): those lines name the job too.
    let body = at + 1;
    while (before === 0 && body < end && body <= at + 2 && !looksLikeTitle(lines[at]!.text) && lines[body]!.text.length <= 60 && (looksLikeTitle(lines[body]!.text) || EMPLOYER_WORD.test(lines[body]!.text) || ENDS_WITH_CITY.test(lines[body]!.text))) body++;
    if (body >= end) return null;
    const bullets: string[] = [];
    for (const l of lines.slice(body, end)) {
      if (bullets.length && /^[a-z(,&]/.test(l.text)) bullets[bullets.length - 1] += ` ${l.text}`;
      else bullets.push(l.text);
    }
    out.push({ header: lines.slice(start, body).map((l) => l.cells?.join(' | ') ?? l.text), bullets });
  }
  return out;
}

/** Splits a list on commas, semicolons, bars and bullets that are outside brackets, so "Office (Word, Excel)" stays whole. */
export function splitOutsideParens(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
    if (depth === 0 && /[,;|•·]/.test(ch)) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out.map((x) => x.trim().replace(/\.$/, '')).filter(Boolean);
}

function splitParts(s: string): string[] {
  return s
    .split(/\s*[|•·]\s*|\s+[–—-]\s+|\s{2,}/)
    .map((p) => p.trim().replace(/[,;]$/, ''))
    .filter(Boolean);
}

// Words that name a job. Used only to tell which of two header parts is the title and which the employer.
const TITLE_WORD =
  /\b(engineer|developer|programmer|analyst|manager|director|lead|head|chief|officer|president|vp|nurse|rn|lpn|cna|physician|therapist|pharmacist|technician|technologist|tech|assistant|associate|aide|specialist|coordinator|consultant|administrator|architect|scientist|researcher|designer|writer|editor|teacher|tutor|instructor|professor|intern|apprentice|representative|rep|agent|advisor|counselor|supervisor|foreman|operator|driver|mechanic|electrician|plumber|carpenter|welder|cashier|clerk|barista|server|cook|chef|bartender|host|hostess|receptionist|accountant|bookkeeper|auditor|recruiter|planner|buyer|owner|founder|volunteer|tester|sdet|qa|attendant|caregiver|paralegal|attorney|lawyer|secretary|dispatcher|worker|laborer|teller|janitor|custodian|housekeeper|nanny|hygienist|phlebotomist|paramedic|emt|merchandiser|stylist|dishwasher|installer|machinist|roofer|courier|librarian|translator|interpreter|underwriter)s?\b/i;
const looksLikeTitle = (s: string) => TITLE_WORD.test(s);
/** "Assistant Store Manager", "Bank Manager, Retail": what the words before any comma end in is a job, whatever is named on the way. */
const ENDS_IN_TITLE = new RegExp(`${TITLE_WORD.source}\\W*$`, 'i');
const endsInTitle = (s: string) => ENDS_IN_TITLE.test(s.split(',')[0]!);

const REMOTE = /^(remote|hybrid)$/i;
const CITY_ST = '[A-Z][a-zA-Z.]+(?: [A-Z][a-zA-Z.]+)*,\\s*[A-Z]{2}';
const IS_CITY = new RegExp(`^${CITY_ST}$`);
const ENDS_WITH_CITY = new RegExp(`^(.+?),\\s*(${CITY_ST}|[Rr]emote|REMOTE|[Hh]ybrid|HYBRID)$`);
const ENDS_WITH_REMOTE = /^(.+?)\s*\((remote|hybrid)\)$/i;
const RUNS_INTO_CITY = new RegExp(`\\s(${CITY_ST})$`);
// Words that end employer names, never city names.
const EMPLOYER_WORD =
  /\b(inc|llc|llp|ltd|corp|corporation|company|co|group|hospital|clinic|health|healthcare|medical|center|bank|labs?|university|college|school|academy|store|stores|cafe|restaurant|bakery|pharmacy|systems|solutions|technologies|services|partners|agency|foundation|studios?)\b\.?/i;
// "Registered Nurse, ER" and "Acme Corp Austin, TX" have the shape of "San Francisco, CA" but are not cities.
const isCity = (s: string) => IS_CITY.test(s) && !looksLikeTitle(s) && !EMPLOYER_WORD.test(s.split(",")[0]!);

/**
 * Splits an experience header (dates already removed) into title, employer and location. Only separators
 * the resume itself uses count: "|", " – ", a wide gap, ", " before a city, "(Remote)", " at ", " @ ".
 * When an employer runs straight into a city ("Acme Corp Austin, TX") the split is unknowable, so the
 * employer is left empty and `runTogether` names the text for the person to fix.
 */
function roleHeader(header: string): { title: string; company: string; location: string | null; runTogether?: string } {
  const parts = splitParts(header).filter((p) => !/^(\d{4}|present)$/i.test(p));
  let location: string | null = null;
  let runTogether: string | undefined;
  // The location is usually the last thing named, so look from the end.
  for (let i = parts.length - 1; i >= 0 && location === null; i--) {
    const p = parts[i]!;
    if (REMOTE.test(p) || isCity(p)) {
      location = p;
      parts.splice(i, 1);
      continue;
    }
    const m = p.match(ENDS_WITH_REMOTE) ?? p.match(ENDS_WITH_CITY);
    if (m && (REMOTE.test(m[2]!) || isCity(m[2]!))) {
      location = m[2]!;
      parts[i] = m[1]!.trim();
    }
  }
  if (location === null) {
    const i = parts.findLastIndex((p) => RUNS_INTO_CITY.test(p) && !looksLikeTitle(p));
    if (i >= 0) {
      location = runTogether = parts[i]!;
      parts.splice(i, 1);
    }
  }
  if (parts.length === 1) {
    const m = parts[0]!.match(/^(.+?)\s+(?:@|at)\s+(.+)$/);
    // "Truck Driver, Example Freight LLC": a comma is enough only when what follows is plainly a company's legal name.
    const legal = parts[0]!.match(/^([^,]+),\s*(.+\b(?:inc|llc|llp|ltd|corp|corporation)\.?)$/i);
    if (m && looksLikeTitle(m[1]!)) parts.splice(0, 1, m[1]!, m[2]!);
    else if (legal && endsInTitle(legal[1]!)) parts.splice(0, 1, legal[1]!, legal[2]!);
  }
  // "Acme Corp" then "QA Analyst": the part that names a job is the title.
  const isTitle = (s: string) => looksLikeTitle(s) && (!EMPLOYER_WORD.test(s) || endsInTitle(s));
  if (parts.length >= 2 && !looksLikeTitle(parts[0]!) && isTitle(parts[1]!)) parts.splice(0, 2, parts[1]!, parts[0]!);
  const [title = '', company = ''] = parts;
  return { title, company, location, ...(runTogether ? { runTogether } : {}) };
}

/** The first "City, ST" / "City, Province[, Country]" in the header text that isn't a job title or employer. */
export function headerLocation(text: string): string {
  for (const m of text.matchAll(CITY_REGION)) {
    const city = m[1]!;
    if (looksLikeTitle(city) || EMPLOYER_WORD.test(city)) continue;
    // Two capitals that are no state or province are something else ("Sample, RN").
    if (/^[A-Z]{2}$/.test(m[2]!) && !REGION_CODES.has(m[2]!)) continue;
    // Keep the resume's own wording, minus a trailing country only when it is the United States.
    return m[0]!.replace(/,\s*(USA|U\.S\.A?\.?|United States(?: of America)?)$/, '');
  }
  // "Reno NV 89501" on its own, written without the comma.
  for (const part of text.split(/\s*[|•·]\s*/)) {
    const m = part.match(CITY_CODE_ONLY);
    if (m && REGION_CODES.has(m[2]!) && !looksLikeTitle(m[1]!) && !EMPLOYER_WORD.test(m[1]!)) return `${m[1]}, ${m[2]}`;
  }
  return '';
}

export function parseResume(lines: ResumeLine[]): ResumeDraft {
  const warnings: string[] = [];
  const all = lines.map((l) => l.text).join('\n');
  const email = all.match(EMAIL)?.[0] ?? '';
  const phone = all.match(PHONE)?.[0]?.trim() ?? '';
  const linkedin = all.match(LINKEDIN)?.[0]?.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') ?? '';
  const github = all.match(GITHUB)?.[0]?.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') ?? '';

  // Split into sections, each under its own heading and in the resume's order; everything before the first heading is
  // the header (name + contact). Two headings of one kind ("Work Experience", "Research Experience") stay two sections.
  const runs: Array<{ heading: string; kind: Section; lines: ResumeLine[] }> = [];
  const head: ResumeLine[] = [];
  const style = headingStyle(lines);
  for (const line of lines) {
    const current = runs.at(-1);
    const h = headingOf(line) ?? (current && current.kind !== 'experience' && current.kind !== 'projects' && looksLikeHeading(line, style) ? 'other' : null);
    if (h) {
      runs.push({ heading: headingText(line.text), kind: h, lines: [] });
      continue;
    }
    if (current) current.lines.push(line);
    else head.push(line);
  }
  const sections = new Map<Section, ResumeLine[]>();
  for (const run of runs) sections.set(run.kind, [...(sections.get(run.kind) ?? []), ...run.lines]);
  const layout: NonNullable<MasterResume['sections']> = [];

  // The name is the biggest line of the header that isn't a document title ("Curriculum Vitae"), contact line or link.
  const candidates = head.filter((l) => !DOC_TITLE.test(l.text.trim()) && !EMAIL.test(l.text) && !/^(https?:\/\/|www\.)/i.test(l.text));
  const biggest = candidates.length ? candidates.reduce((a, b) => (b.size > a.size ? b : a), candidates[0]!) : null;
  // Name and contact details all on one line ("Sam Lee | Dallas, TX | sam@example.com"): the name is its first part.
  const oneLine = head.find((l) => /[|•·]/.test(l.text) && /^\p{L}[\p{L}.'’-]*(?: [\p{L}.'’-]+){1,4}$/u.test(l.text.split(/\s*[|•·]/)[0]!));
  const nameLine = (biggest && biggest.size > 0 ? biggest : candidates[0]) ?? oneLine;
  const titled = head.map((l) => l.text.trim().match(DOC_TITLE)?.[4]?.trim()).find(Boolean);
  // "Sam Lee | Dallas, TX": the name is what comes before the first separator; the rest is read as contact details.
  const nameParts = (nameLine?.cells?.join(' | ') ?? nameLine?.text ?? '').split(/\s*[|•·]\s*/);
  const name = nameLine ? nameParts[0]! : (titled ?? '');
  if (!name) warnings.push('Could not find the name at the top of the resume.');
  // The location comes only from the header block at the very top (the name and contact lines), never from a job below.
  const headerLines = head.filter((l) => l !== nameLine).slice(0, 6);
  const headerText = [...nameParts.slice(1), ...headerLines.map((l) => (l.cells ? l.cells.join(' | ') : l.text))].join(' | ');
  const location = headerLocation(headerText) || (/\bremote\b/i.test(headerText) ? 'Remote' : '');
  // A personal site or portfolio: a web address in the header that isn't the email's, LinkedIn or GitHub.
  const website =
    [...headerText.matchAll(WEBSITE)]
      .map((m) => m[0].replace(/^https?:\/\/(www\.)?/i, '').replace(/[/.,;]+$/, ''))
      .find((u) => !/(^|\.)(linkedin|github)\.com/i.test(u) && !(email && email.toLowerCase().endsWith(`@${u.toLowerCase()}`)) && !email.includes(u)) ?? '';
  if (!email) warnings.push('No email address found.');
  if (!phone) warnings.push('No phone number found.');
  if (!location) warnings.push('No "City, State" or "City, Province" location found in the header.');

  // Summary: the section's text as one paragraph.
  const summaryText = (sections.get('summary') ?? []).map((l) => l.text).join(' ').trim();
  if (!summaryText) warnings.push('No summary section: add one before tailoring (it is used at the top of every resume).');

  // Skills: "Category: a, b, c" lines; a line without a category continues the previous one (it wrapped).
  // Items split on commas/semicolons outside parentheses, so "mobile testing (iOS, Android)" stays whole.
  const skills: MasterResume['skills'] = [];
  const skillCategories = (run: ResumeLine[]): string[] => {
    const rawSkills: Array<{ category: string; text: string }> = [];
    for (const line of run) {
      const text = line.text.replace(BULLET, '');
      const m = text.match(/^([^:,()]{2,40}):\s*(.+)$/);
      if (m) rawSkills.push({ category: m[1]!.trim(), text: m[2]! });
      else if (rawSkills.length && !BULLET.test(line.text)) rawSkills[rawSkills.length - 1]!.text += ` ${text}`;
      else rawSkills.push({ category: 'Skills', text });
    }
    const categories: string[] = [];
    for (const { category, text } of rawSkills) {
      const items = splitOutsideParens(text).filter((x) => x.length <= 100);
      if (!items.length) continue;
      const existing = skills.find((x) => x.category === category);
      if (existing) existing.items.push(...items);
      else skills.push({ category, items });
      if (!categories.includes(category)) categories.push(category);
    }
    return categories;
  };

  // Experience: header lines carry title / company / location / dates.
  const experience: MasterResume['experience'] = [];
  const usedIds = new Set<string>();
  const uniqueId = (base: string) => {
    let id = slug(base);
    for (let i = 2; usedIds.has(id); i++) id = `${slug(base)}-${i}`;
    usedIds.add(id);
    return id;
  };
  const roles = (run: ResumeLine[]): string[] => {
    const ids: string[] = [];
    // The employer written once on its own line ("Acme Corp | Austin, TX") over several of its roles, each a title and dates.
    let employer: { company: string; location: string | null } | null = null;
    const unmarked = run.length ? unmarkedBlocks(run) : null;
    if (unmarked) warnings.push('Your jobs have no bullet marks, so each line under a job was read as one point. Check that every line is under the right job.');
    for (const b of unmarked ?? blocks(run)) {
      const headerText = b.header.join(' | ');
      const range = headerText.match(RANGE);
      // Dates written in brackets ("(Jun 2017 - Aug 2017)") take their brackets with them.
      const parsed = roleHeader(headerText.replace(RANGE, ' ').replace(/\s*[([]\s*[)\]]/g, ' ').trim());
      const { title, runTogether } = parsed;
      let { company, location: loc } = parsed;
      const employerLine = b.header.length > 1 && !RANGE.test(b.header[0]!) && !looksLikeTitle(b.header[0]!);
      if (company && !runTogether) employer = employerLine ? { company, location: loc } : null;
      else if (!company && !runTogether && title && employer) {
        company = employer.company;
        loc ??= employer.location;
      }
      const label = `${title || '?'} at ${company || '?'}`;
      if (!range) warnings.push(`${label}: no date range found; enter its start and end below.`);
      if (runTogether) warnings.push(`${label}: "${runTogether}" runs the employer and city together; enter the company below.`);
      else if (!company) warnings.push(`${label}: could not tell the company apart from the title.`);
      if (!b.bullets.length) {
        warnings.push(`${label}: no bullet points found under this role; it was left out.`);
        continue;
      }
      const id = uniqueId(company || title);
      ids.push(id);
      experience.push({
        id,
        title,
        company,
        location: loc,
        // Left empty when the resume has no dates: the setup page asks for them instead of inventing any.
        start: range ? toYearMonth(range[1]!) : '',
        end: range ? toYearMonth(range[2]!) : '',
        bullets: b.bullets.map((text, i) => ({ id: `${id}-${i + 1}`, text })),
      });
    }
    return ids;
  };

  const projects: MasterResume['projects'] = [];
  const projectsOf = (run: ResumeLine[]): string[] => {
    const ids: string[] = [];
    for (const b of blocks(run)) {
      const nameText = splitParts(b.header.join(' | '))[0] ?? 'Project';
      const url = b.header.join(' ').match(/https?:\/\/\S+|(?:github\.com|gitlab\.com)\/\S+/)?.[0];
      if (!b.bullets.length) continue;
      const id = uniqueId(nameText);
      ids.push(id);
      projects.push({ id, name: nameText, ...(url ? { url } : {}), bullets: b.bullets.map((text, i) => ({ id: `${id}-${i + 1}`, text })) });
    }
    return ids;
  };

  // Education and certifications: one line each, kept verbatim.
  const DEGREE_WORDS = /\b(b\.?s\.?c?|b\.?a|m\.?s\.?c?|m\.?a|bsn|msn|associate'?s?|degree|major|minor|gpa|coursework)\b/i;
  const namesCredential = (text: string) => [...findSkills(text)].some((skill) => SKILL_KIND.get(skill) === 'credential');
  const certifications: string[] = [];
  const education: MasterResume['education'] = [];
  // A line that only carries dates, a GPA or an honor belongs to the school or degree line above it.
  const EDU_DETAIL = new RegExp(`^(?:\\(?(?:expected|anticipated|class of|graduat\\w*)?[:\\s]*(?:${DATE})(?:\\s*(?:–|—|-|to)\\s*(?:${DATE}|present|current))?\\)?|gpa[:\\s].*|(?:cum laude|magna cum laude|summa cum laude|dean.s list.*|honors.*))$`, 'i');
  const schooling = (section: 'education' | 'certifications', run: ResumeLine[]): string[] => {
    const items: string[] = [];
    // Dates or a GPA join the school line above them in this section, never one in another section.
    let last: MasterResume['education'][number] | null = null;
    for (const line of run) {
      // Columns ("State University | 2019") stay apart, as in the resume's own layout.
      const text = (line.cells && !BULLET.test(line.text) ? line.cells.join(' | ') : line.text.replace(BULLET, '')).trim();
      if (section === 'education' && last && EDU_DETAIL.test(text)) {
        last.detail = last.detail ? `${last.detail} | ${text}` : text;
        continue;
      }
      // A line naming a school is education even when it says "certificate" (a college certificate program).
      const isSchool = /\b(college|university|institute|academy|school|bootcamp|polytechnic|universit[eéy]|bachelor|master'?s|ph\.?d|doctorate|diploma|mba)\b/i.test(text);
      // Under a certifications heading every other line is one ("BLS", "CDL Class A"), with or without the word.
      // Under education, so is a line that names a known license or certification and no degree.
      const isCert =
        !isSchool &&
        (section === 'certifications' || /\b(certifi\w*|licen[sc]e\w*|ISTQB|PMP|CompTIA)/i.test(text) || (!DEGREE_WORDS.test(text) && namesCredential(text)));
      if (isCert) certifications.push(text);
      else education.push((last = { line: text }));
      items.push(text);
    }
    return items;
  };

  // Clubs, Volunteering, Activities and the like: their lines word for word, bullets marked, under their own heading.
  const ownLines = (run: ResumeLine[]): Array<{ text: string; bullet?: boolean }> =>
    blocks(run).flatMap((b) => [...b.header.map((text) => ({ text })), ...b.bullets.map((text) => ({ text, bullet: true }))]).filter((l) => l.text);

  for (const run of runs) {
    const { heading, kind } = run;
    if (kind === 'summary') {
      if (!layout.some((s) => s.kind === 'summary')) layout.push({ heading, kind });
    } else if (kind === 'skills') layout.push({ heading, kind, items: skillCategories(run.lines) });
    else if (kind === 'experience') layout.push({ heading, kind, items: roles(run.lines) });
    else if (kind === 'projects') layout.push({ heading, kind, items: projectsOf(run.lines) });
    else if (kind === 'education' || kind === 'certifications') layout.push({ heading, kind, items: schooling(kind, run.lines) });
    else {
      const own = run.lines.length ? ownLines(run.lines) : [];
      if (own.length) layout.push({ heading, kind, lines: own });
    }
  }
  if (!skills.length) warnings.push('No skills section found.');
  if (!experience.length) warnings.push('No work experience with bullet points found.');

  return {
    name,
    email,
    phone,
    location,
    linkedin,
    github,
    experienceYears: yearsOfExperience(experience),
    warnings,
    master: {
      contact: {
        name,
        location,
        phone,
        email,
        ...(linkedin ? { linkedin } : {}),
        ...(github ? { github } : {}),
        ...(website ? { website } : {}),
      },
      summaries: [{ id: 'sum-resume', approved: true, text: summaryText }],
      skills,
      experience,
      projects,
      certifications,
      education,
      sections: layout,
    },
  };
}

/**
 * A resume saved before it kept its own sections, given them back from the text it was read from. Only the headings
 * and their order come from the text; everything else stays as saved. Unchanged when it has them or there is no text.
 */
export function withOwnSections(m: MasterResume, text: string): MasterResume {
  if (m.sections || !text.trim()) return m;
  const { sections } = parseResume(textLines(text)).master;
  return sections?.length ? { ...m, sections } : m;
}
