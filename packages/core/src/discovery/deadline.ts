/** The last day to apply, as a posting states it. The crawl leaves out jobs past it; the job page shows it. */
const plainOf = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ');

export const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const DAY_NAME = String.raw`(?:(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?,? )?`;
const DATE = String.raw`${DAY_NAME}((?:jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)[a-z]*\.? \d{1,2}(?:st|nd|rd|th)?(?:,? |,)20\d\d|\d{1,2}/\d{1,2}/(?:20)?\d\d|20\d\d-\d\d-\d\d)\b`;
/** "Posting Expires: 12/22", "Application Deadline: December 10": the year is left out. */
const NO_YEAR = String.raw`${DAY_NAME}((?:jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)[a-z]*\.? \d{1,2}(?:st|nd|rd|th)?(?!\d|,? ?20\d\d)|\d{1,2}/\d{1,2}(?![\d/]))\b`;
/** "Application deadline: December 1, 2026", "applications will be accepted through 11/7/26", "Posting Close Date: 12/01/2026". */
const deadlines = (date: string) => [
  new RegExp(String.raw`\b(?:apply by|application window|(?:appli\w*tion|posting|job|position|submission|final|closing)s? (?:deadline|due date|clos(?:e|ing) date|end date|closes|closing|expires|ends)|closes(?= ?:)|deadline of|deadline (?:to apply|for (?:applications|this (?:job|position|role|posting)(?: posting)?|submission\w*|applying)|date)|clos(?:e|ing) (?:date|on)|^\W*deadline)(?: (?:is|will be|on|closes|until|for this (?:job|position|role|posting)|(?:has been )?extended (?:to|until|through)|at \d{1,2}(?::\d\d)? ?[ap]\.?m\.?))*\s*[-:–*]*\s*(?:\d{1,2}:\d\d ?[ap]\.?m\.?,? (?:on )?)?${date}`, 'im'),
  new RegExp(String.raw`\b(?:apply|applications?(?: for this \w+)?(?: \w+){0,3} (?:accepted|submitted|received|open|considered|due)|accept(?:ing)? applications(?: \w+){0,4}|submit (?:your|an?|the|all) (?:\w+ ){0,2}applications?(?: materials)?|receive your application|application window(?: \w+){0,2}) (?:by|before|until|through|no later than|on or before|closes?(?: on)?|on)(?: \d{1,2}(?::\d\d)? ?[ap]\.?m\.?(?: \w+)?(?: on)?)?(?: \w+){0,1}?,? ?${date}`, 'i'),
];
const DEADLINE = deadlines(DATE);
const DEADLINE_NO_YEAR = deadlines(NO_YEAR);
/** The date is a floor, a guess, or of something else than the last day to apply. */
const SOFT = /\b(?:at least|expected|anticipated|estimated|approximately|until filled|filled|priority|first|initial|early|preferred|consideration|review(?:ed)?|(?:may|might|can|could) be extended|rolling|ongoing|or later|encouraged|(?:who|that) apply|preferences?|bonus|20\d\d start(?! date)|round 1)\b/i;

export const dayOf = (said: string): string | null => {
  const iso = /^20\d\d-\d\d-\d\d$/.exec(said);
  const slash = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(said);
  const named = /^([a-z]{3})[a-z]*\.? (\d{1,2})(?:st|nd|rd|th)?,? ?(20\d\d)$/i.exec(said);
  const [y, m, d] = iso ? said.split('-').map(Number) : slash ? [Number(slash[3]!.slice(-2)) + 2000, Number(slash[1]), Number(slash[2])] : named ? [Number(named[3]), MONTHS.indexOf(named[1]!.toLowerCase()) + 1, Number(named[2])] : [0, 0, 0];
  return y && m && d && m <= 12 && d <= 31 ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null;
};
const DAY = 86_400_000;
/** How long ago an undated posting's deadline may be: January 5 of this year, said in December, is most likely a slip for next year. */
const LONG_AGO = 200;

/** A day with no year, in the year that puts it closest to `near`. */
export function closest(said: string, near: string): string | null {
  const year = Number(near.slice(0, 4));
  const days = [year - 1, year, year + 1].map((y) => dayOf(/^\d/.test(said) ? `${said}/${y}` : `${said}, ${y}`)).filter((d) => d !== null);
  const away = (d: string) => Math.abs(Date.parse(d) - Date.parse(near));
  return days.sort((a, b) => away(a) - away(b))[0] ?? null;
}

/** The last day to apply, when the posting gives one plainly. A day with no year counts when the day it was posted is known. */
export function deadlineOf(description: string, posted: string | null = null): string | null {
  if (!/\b(?:deadline|clos(?:e|es|ing)|appl(?:y|ications?)|end date|expires)\b/i.test(description)) return null;
  const text = plainOf(description);
  const plain = DEADLINE.some((re) => re.test(text));
  if (!plain && !(posted && DEADLINE_NO_YEAR.some((re) => re.test(text)))) return null;
  for (const line of text.split(/(?<=[.!?]) +(?=[A-Z])|\n+/)) {
    for (const re of plain ? DEADLINE : DEADLINE_NO_YEAR) {
      const said = re.exec(line);
      if (said && !SOFT.test(line)) return plain ? dayOf(said[1]!) : closest(said[1]!, posted!);
    }
  }
  return null;
}

/**
 * The posting's own last day to apply is over. A deadline before the day it was posted is a slip ("January 3, 2026" in
 * December) or left from an earlier round, so it says nothing.
 */
export function deadlinePassed(description: string, posted: string | null, today: string): boolean {
  const last = deadlineOf(description, posted?.slice(0, 10));
  if (!last || last >= today) return false;
  return posted ? last >= posted.slice(0, 10) : (Date.parse(today) - Date.parse(last)) / DAY <= LONG_AGO;
}
