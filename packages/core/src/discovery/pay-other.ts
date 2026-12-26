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
/** "$20.71/hour. A Class A license" is no pay by the class. */
const UNIT = String.raw`(?:\s*(?:USD|gross|net|DOE))?\s*(?:(?:\/\s?|per\s+|an?\s+|each\s+)(week|wk|month|mo|day|diem|visit|session|class(?! ?[ABC]\b))\b|\/?(weekly|monthly|daily)\b)`;
const SAID = new RegExp(String.raw`${AMOUNT}(?:\s*(?:\/\s?|per\s+)?(?:week|wk|day|month)?\s*(?:-|–|—|to)\s*\$?\s?(\d[\d,]*(?:\.\d\d?)?))?\+?${UNIT}`, 'gi');
/** The unit said first: "Hiring Range (Monthly Pay): $7,599 - $8,750", "Average weekly pay is $1,400". */
const UNIT_FIRST = new RegExp(String.raw`(?<!\b(?:bi|semi)[- ]?)\b(weekly|monthly)\s+(?:(?:base|gross|starting|hiring)\s+)?(?:pay|salary|wages?|compensation|rate|earnings)(?:\s+(?:range|rate|scale))?[\s):–-]{1,4}(?:(?:is|of|from|between)\s+)?${AMOUNT}(?:\s*(?:-|–|—|to|and)\s*\$?\s?(\d[\d,]*(?:\.\d\d?)?))?\+?(?!\s*(?:\/|per\b|an?\b|each\b|hour|annual|year|sign))`, 'gi');
const PERIODS: Record<string, OtherPeriod> = { week: 'week', wk: 'week', weekly: 'week', month: 'month', mo: 'month', monthly: 'month', day: 'day', diem: 'day', daily: 'day', visit: 'visit', session: 'session', class: 'class' };

/** The words right before the amount say it is what the job pays. */
const PAY_BEFORE =
  /\b(?:compensation|pay|pays|paid|salary|wages?|rate|earn(?:s|ing|ings)?|make|living allowance|visit rate|day rate|position is)\b[^.$|]{0,45}$/i;
/** Money for something else, before or after the amount. */
const NOT_PAY =
  /\b(?:stipend|allowance|reimburs\w*|hsa|fsa|401|insurance|medical|dental|vision|disability|premium|bonus|budget|credit|contribut\w*|match|lunch|meals?|housing|internet|phone|parking|commut\w*|transit|wellness|gym|childcare|per diem of|travel|donat\w*|rent|fee|deductible|differential|plus|referral|tuition|on-?call|spend|revenue|sales of|additional|extra|top (?:performers?|earners?|producers?)|incentives?|variable|determined|typically target)\b/i;
const LIVING = /\bliving allowance\b/i;
const NOT_AFTER = /^\W{0,3}(?:\w+\s+){0,2}(?:stipend|allowance|reimburs\w*|bonus|budget|credit|contribution|toward|towards|for (?:meals?|housing|travel|lunch|parking|gas)|insurance|hsa|benefit|differential|max|(?:in |of )?(?:incentives?|variable|commissions?)|through (?:performance )?(?:bonus\w*|commissions?)|in addition|on top of)\b/i;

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
      // "Travel - Registered Nurse - $3,226 /wk": the travel is another part of the title.
      if ((NOT_PAY.test(before.split(isTitle ? /[,;|(–—]|\s-\s/ : /[,;|(]/).at(-1)!) && !LIVING.test(before)) || NOT_AFTER.test(after)) continue;
      // "With earning potential of $9,000 per month": the most anyone made, not what the job pays.
      if (!m[2] && /\bpotential\b/i.test(before)) continue;
      const period = PERIODS[(m[3] ?? m[4])!.toLowerCase()]!;
      const [min, max] = [num(m[1]!), num(m[2] ?? m[1]!)];
      const [lo, hi] = BOUNDS[period];
      if (min >= lo && max <= hi && max >= min && max <= min * 4) return { min, max, period };
    }
    for (const m of line.matchAll(UNIT_FIRST)) {
      if (NOT_AFTER.test(line.slice(m.index + m[0].length, m.index + m[0].length + 40))) continue;
      const period = PERIODS[m[1]!.toLowerCase()]!;
      const [min, max] = [num(m[2]!), num(m[3] ?? m[2]!)];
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

const YEARLY_IN_TITLE = /\$ ?(\d{2,3})(?:(?:,000|k)\+?(?:\s*(?:-|–|to)\s*\$ ?(\d{2,3})(?:,000|k)\+?)?|\s*(?:-|–|to)\s*\$ ?(\d{2,3})k\+?) ?(?:avg\.?|average|annual(?:ly)?|base|salary|per year|a year)(?![a-z])(?! ?(?:earning )?(?:potential|target))/i;
/** "$260K Base + Bonus", "$97K Avg Pay", said in the title alone. The most anyone made ("up to") is not what the job pays. */
export function yearlyInTitle(title: string): { min: number; max: number; period: 'year' } | null {
  const said = YEARLY_IN_TITLE.exec(title);
  if (!said || /\b(?:up ?to|ear?n|target|potential)\W*$/i.test(title.slice(0, said.index))) return null;
  const [min, max] = [Number(said[1]) * 1000, Number(said[2] ?? said[3] ?? said[1]) * 1000];
  return min >= 20_000 && max >= min && max <= min * 3 ? { min, max, period: 'year' } : null;
}

const CENTS_IN_TITLE = /(?<![\d.,$]|\d\s?[-–]\s?)\$\s?(?=\d{1,3}(?:\.\d\d|\s*(?:-|–|—|to)\s*\$?\s?\d{1,3}\.\d\d))(\d{1,3}(?:\.\d\d)?)(?:\s*(?:-|–|—|to)\s*\$?\s?(\d{1,3}(?:\.\d\d)?))?(?![\d.,]|\s?[km%]\b|\s*(?:\/|per\b|an?\b|x\b))/i;
/**
 * "Local Driver - $27.16 - $34.65", "Dockworker - $22.00": dollars and cents of this size in a title are an hourly wage,
 * the only pay written that way. "Mileage Rate: $0.7071" and a bonus are not.
 */
export function hourlyInTitle(title: string): { min: number; max: number; period: 'hour' } | null {
  const said = CENTS_IN_TITLE.exec(title);
  if (!said || NOT_PAY.test(title.slice(0, said.index).split(/[,;|(–—]|\s-\s/).at(-1)!) || NOT_AFTER.test(title.slice(said.index + said[0].length)) || /\b(?:mile(?:age)?|cpm|differential|extra|copay)\b/i.test(title)) return null;
  const [min, max] = [num(said[1]!), num(said[2] ?? said[1]!)];
  return min >= 9 && max <= 150 && max >= min && max <= min * 2.5 ? { min, max, period: 'hour' } : null;
}
