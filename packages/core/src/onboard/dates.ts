/**
 * Dates as resumes write them: "Jun 2021 – Present", "06/2019 to 08/2021", "2018-05 – 2019-06", "05/14/2020 - 02/20/2021",
 * "15 March 2019 – Till date", "Mar-2019", "Jan-19 – Mar-21", "Summer 2022", "Since 2019", or one date alone. Nothing is made up: a year with no month stays a year, and a date the
 * months can't hold (a season, one date for a whole job) keeps the resume's own words in `words`.
 */
const MONTHS: Record<string, string> = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
  // Spanish, where it differs.
  ene: '01', abr: '04', ago: '08', set: '09', dic: '12',
};
const MONTH_WORD = '(?:january|february|march|april|may|june|july|august|september|october|november|december|enero|febrero|marzo|abril|mayo|junio|julio|agosto|sep?tiembre|setiembre|octubre|noviembre|diciembre|(?:ene|abr|ago|dic|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)(?![a-z])\\.?)';
const SEASON = '(?:spring|summer|fall|autumn|winter)';
const YEAR = '(?:19|20)\\d{2}';
const DATE_CORE =
  `${SEASON}\\s+${YEAR}|(?:\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?)?${MONTH_WORD}(?:\\s+\\d{1,2}(?:st|nd|rd|th)?,?(?=\\s)|\\s+del?)?(?:[\\s,]*|\\s?[-/]\\s?)${YEAR}|\\d{1,2}/\\d{1,2}/${YEAR}|${YEAR}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])(?!\\d)|${YEAR}[-./](?:0[1-9]|1[0-2])(?![\\d/])|(?:0?[1-9]|1[0-2])[/.]${YEAR}|(?<!\\d-)(?:0?[1-9]|1[0-2])-${YEAR}|${YEAR}`;
/** One date, as a piece of a larger pattern. */
export const DATE = `(?<![\\d/.\\w-])(?:${DATE_CORE})(?!\\d)`;
// Short years ("06/19 - 08/21", "May '19") count only as part of a range, where they can't be a day of the month or a version.
const SHORT_DATE = `(?:${MONTH_WORD}(?:\\s*['’]|-)\\d{2}(?!\\d)|(?:0?[1-9]|1[0-2])/\\d{2}(?!\\d))`;
const NOW = '(?:to date|date|present day|present time|present|pres(?!\\w)\\.?|currently|current|now|today|ongoing|presente|actualidad|la actualidad|la fecha|actualmente|actual|hoy)';
// "2018-05-2019" never happens; "2018-2019" does, so the second date of a range may follow a dash directly.
const RANGE = new RegExp(`(?<![\\d/])(${DATE_CORE}|${SHORT_DATE})\\s*(?:–|—|-|‐|−|to|until|through|thru|till|hasta|al?(?= ))\\s*(?:until |till |hasta )?((?:${DATE_CORE}|${SHORT_DATE})(?!\\d)|${NOW}(?!\\w))`, 'i');
// "Jan. - May 2020": both months are in the one year given.
const ONE_YEAR = new RegExp(`(?<![\\w/])(${MONTH_WORD})\\s*(?:–|—|-|to|through)\\s*(${MONTH_WORD})[\\s,]+(${YEAR})\\b`, 'i');
// "Summers 2017-2019": that season, each year.
const SEASON_YEARS = new RegExp(`\\b${SEASON}s\\s+(${YEAR})\\s*(?:–|—|-|to|through)\\s*(${YEAR})\\b`, 'i');
const SHORT_END = new RegExp(`(?<![\\d/])(${YEAR})\\s?[–—-]\\s?(\\d{2})(?![\\d/.-])`);
const SINCE = new RegExp(`\\bsince\\s+(${DATE_CORE})(?!\\d)`, 'i');
// One date counts as a job's date only when it stands apart: at the start of the line, or after a separator, and up to one.
const ALONE = new RegExp(`(?:^|[|,(•·–—]\\s*|\\s-\\s*)(${DATE_CORE})\\)?\\s*(?=$|[|)•·,–—])`, 'i');
// "Jan 2019 - Present · 4 yrs 2 mos", "(3 years)": how long, worked out from the dates, as LinkedIn prints it.
const LENGTH = /\s*[·•(|,]?\s*\b\d+\s*(?:years?|yrs?|months?|mos?)\b\.?(?:\s*(?:,|and)?\s*\d+\s*(?:months?|mos?)\b\.?)?\s*\)?/i;

export interface FoundDates {
  /** "2021-06", "2021", or "present" for an end. */
  start: string;
  end: string;
  /** The resume's own wording, when months and years alone would lose some of it. */
  words?: string;
  /** The header text with the dates (and brackets left empty by them) taken out. */
  rest: string;
}

/**
 * "Jun 2024" → "2024-06"; "03/2021" → "2021-03"; "Present" → "present". A year with no month stays a year
 * ("2023" → "2023"): a month the resume doesn't give is never made up, because it would print on a resume.
 */
export function toYearMonth(s: string): string {
  // "05/19", "May '19": this century, unless that is more than a few years off (an internship can start next summer).
  const t = s
    .trim()
    .toLowerCase()
    .replace(/^([a-z]+\.?\s*|\d{1,2}\/)['’-]?(\d{2})$/, (_, month: string, yy: string) => `${month.trim().replace(/([a-z.])$/, '$1 ')}${2000 + Number(yy) > new Date().getFullYear() + 5 ? 19 : 20}${yy}`);
  if (/^(present(?: day| time)?|pres\.?|current|currently|now|today|ongoing|date|to date|presente|(?:la )?actualidad|la fecha|actualmente|actual|hoy)$/.test(t)) return 'present';
  const month = (n: string, year: string) => (Number(n) >= 1 && Number(n) <= 12 ? `${year}-${n.padStart(2, '0')}` : null);
  let m = t.match(/^(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?)?([a-z]+)\.?(?:\s+\d{1,2}(?:st|nd|rd|th)?,?(?=\s)|\s+del?)?[\s,/-]*(\d{4})$/);
  if (m) {
    const word = MONTHS[m[1]!.slice(0, 3)];
    return word ? `${m[2]}-${word}` : m[2]!;
  }
  m = t.match(/^(\d{1,2})[/.-](\d{4})$/);
  if (m) return month(m[1]!, m[2]!) ?? t;
  m = t.match(/^(\d{1,2})\/\d{1,2}\/(\d{4})$/);
  if (m) return month(m[1]!, m[2]!) ?? m[2]!;
  m = t.match(/^(\d{4})[-./](\d{1,2})(?:-\d{2})?$/);
  if (m) return month(m[2]!, m[1]!) ?? t;
  return t;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2021-06" → "Jun 2021"; a year stays a year. */
export function formatMonth(ym: string): string {
  if (ym === 'present') return 'Present';
  const [y, m] = ym.split('-');
  return m ? `${MONTH_NAMES[Number(m) - 1] ?? ''} ${y}`.trim() : ym;
}

const clean = (s: string) =>
  s
    .replace(LENGTH, ' ')
    .replace(/\s*[([][\s|,]*[)\]]/g, ' ')
    .replace(/\s+;/g, ';')
    .replace(/(?:\s*[|,•·–—-]\s*)+$/, '')
    .replace(/^(?:\s*[|,•·–—-]\s*)+/, '')
    .trim();

/** The dates in a job's or project's header text; null when it gives none. The last range wins (an employer's own span comes first). */
const SEASONS = new RegExp(`\\b${SEASON}s?\\s+(${YEAR})(?:\\s*(?:,|&|and|/)\\s*(?:${SEASON}s?\\s+)?${YEAR})*\\s*(?:,|&|and|/)+\\s*(?:${SEASON}s?\\s+)?(${YEAR})\\b`, 'i');
export function findDates(text: string): FoundDates | null {
  const without = (m: RegExpMatchArray) => clean(`${text.slice(0, m.index)} | ${text.slice(m.index! + m[0].length)}`.replace(/\s*\|\s*(?:\|\s*)+/g, ' | '));
  const each = text.match(SEASON_YEARS);
  if (each) return { start: each[1]!, end: each[2]!, words: each[0], rest: without(each) };
  const range = text.match(RANGE);
  if (range) {
    const seasonal = new RegExp(SEASON, 'i').test(range[0]);
    return { start: toYearMonth(range[1]!), end: toYearMonth(range[2]!), ...(seasonal ? { words: range[0].trim() } : {}), rest: without(range) };
  }
  const months = text.match(ONE_YEAR);
  if (months) return { start: toYearMonth(`${months[1]} ${months[3]}`), end: toYearMonth(`${months[2]} ${months[3]}`), rest: without(months) };
  // "Summers 2022, 2023": the same season in several years.
  const seasons = text.match(SEASONS);
  if (seasons) return { start: seasons[1]!, end: seasons[2]!, words: seasons[0], rest: without(seasons) };
  const short = text.match(SHORT_END);
  // "2018–19" is two years; "2018-05" is a month.
  if (short && Number(short[2]) > 12 && Number(short[2]) > Number(short[1]!.slice(2))) {
    return { start: short[1]!, end: `${short[1]!.slice(0, 2)}${short[2]}`, rest: without(short) };
  }
  const since = text.match(SINCE);
  if (since) return { start: toYearMonth(since[1]!), end: 'present', words: since[0], rest: without(since) };
  const alone = text.match(ALONE);
  if (alone) return { start: toYearMonth(alone[1]!), end: toYearMonth(alone[1]!), words: alone[1]!, rest: without(alone) };
  return null;
}

export const hasRange = (text: string) => RANGE.test(text) || ONE_YEAR.test(text) || SINCE.test(text);

/** A job with the dates a person typed. The resume's own words for them ("Summer 2022") go once the dates change. */
export function redated<T extends { start: string; end: string; dates?: string | undefined }>(job: T, start: string, end: string): T {
  if (job.start === start && job.end === end) return job;
  const { dates: _, ...rest } = job;
  return { ...(rest as T), start, end };
}
