/**
 * Pay stated by the week, month, day, visit, session or class: "$1,400 - $1,800 per week", "$900 per day", "$80 per
 * visit". It is shown the way the posting says it and never turned into an hourly wage: the hours aren't known.
 */

export type OtherPeriod = 'week' | 'month' | 'day' | 'visit' | 'session' | 'class';
export interface OtherPay {
  min: number;
  max: number;
  period: OtherPeriod;
}

/** What is believable for a US job; "$30.00 per week" and "$120,000 per week" are slips. */
const BOUNDS: Record<OtherPeriod, readonly [lo: number, hi: number]> = {
  week: [200, 9_000],
  month: [800, 30_000],
  day: [70, 4_000],
  visit: [15, 1_500],
  session: [15, 1_500],
  class: [15, 500],
};

const AMOUNT = String.raw`\$\s?(\d[\d,]*(?:\.\d\d?)?)`;
const UNIT = String.raw`(?:\s*(?:USD|gross|net|DOE))?\s*(?:(?:\/\s?|per\s+|an?\s+|each\s+)(week|wk|month|mo|day|diem|visit|session|class)\b|(weekly|monthly|daily)\b)`;
const SAID = new RegExp(String.raw`${AMOUNT}(?:\s*(?:\/\s?|per\s+)?(?:week|wk|day|month)?\s*(?:-|–|—|to)\s*\$?\s?(\d[\d,]*(?:\.\d\d?)?))?\+?${UNIT}`, 'gi');
const PERIODS: Record<string, OtherPeriod> = { week: 'week', wk: 'week', weekly: 'week', month: 'month', mo: 'month', monthly: 'month', day: 'day', diem: 'day', daily: 'day', visit: 'visit', session: 'session', class: 'class' };

/** The words right before the amount say it is what the job pays. */
const PAY_BEFORE =
  /\b(?:compensation|pay|pays|paid|salary|wages?|rate|earn(?:s|ing|ings)?|make|living allowance|visit rate|day rate|position is)\b[^.$|]{0,45}$/i;
/** Money for something else, before or after the amount. */
const NOT_PAY =
  /\b(?:stipend|allowance|reimburs\w*|hsa|fsa|401|insurance|medical|dental|vision|disability|premium|bonus|budget|credit|contribut\w*|match|lunch|meals?|housing|internet|phone|parking|commut\w*|transit|wellness|gym|childcare|per diem of|travel|donat\w*|rent|fee|deductible|differential|plus|referral|tuition|on-?call|spend|revenue|sales of)\b/i;
const LIVING = /\bliving allowance\b/i;
const NOT_AFTER = /^\W{0,3}(?:\w+\s+){0,2}(?:stipend|allowance|reimburs\w*|bonus|budget|credit|contribution|toward|towards|for (?:meals?|housing|travel|lunch|parking|gas)|insurance|hsa|benefit|differential|max)\b/i;

const num = (s: string) => Number(s.replaceAll(',', ''));

/** The first pay a posting states by the week, month, day, visit, session or class; the title counts as a pay line. */
export function otherPay(title: string, text: string): OtherPay | null {
  const read = (line: string, isTitle: boolean): OtherPay | null => {
    for (const m of line.matchAll(SAID)) {
      const before = line.slice(Math.max(0, m.index - 60), m.index);
      const after = line.slice(m.index + m[0].length, m.index + m[0].length + 40);
      // A line of its own that opens with the amount ("$1920-$2300 Weekly."), or words for pay before it.
      const starts = /^[\s\-•*·–|]*$/.test(line.slice(0, m.index));
      if (!isTitle && !starts && !PAY_BEFORE.test(before)) continue;
      if ((NOT_PAY.test(before.split(/[,;|(]/).at(-1)!) && !LIVING.test(before)) || NOT_AFTER.test(after)) continue;
      const period = PERIODS[(m[3] ?? m[4])!.toLowerCase()]!;
      const [min, max] = [num(m[1]!), num(m[2] ?? m[1]!)];
      const [lo, hi] = BOUNDS[period];
      if (min >= lo && max <= hi && max >= min && max <= min * 4) return { min, max, period };
    }
    return null;
  };
  if (!`${title}\n${text}`.includes('$')) return null;
  const fromTitle = read(title, true);
  if (fromTitle) return fromTitle;
  for (const line of text.split('\n')) {
    const pay = line.includes('$') ? read(line, false) : null;
    if (pay) return pay;
  }
  return null;
}
