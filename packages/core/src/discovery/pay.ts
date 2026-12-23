/**
 * Pay and workplace, read from what a posting itself says. Nothing is estimated: a posting that states no
 * pay gets none. Pay is US dollars only; amounts outside believable salary or hourly bounds (funding rounds,
 * 401k, sign-on bonuses, budgets) are ignored.
 */
export interface Pay {
  min: number;
  max: number;
  period: 'year' | 'hour';
  currency: 'USD';
}

const ANNUAL = { lo: 20_000, hi: 1_000_000 };
const HOURLY = { lo: 10, hi: 500 };

/** "$120,000", "$120k", "$38.50" → number; null when not a dollar amount. */
function amount(raw: string): number | null {
  const m = /^\$?\s*([\d,]+(?:\.\d+)?)\s*([kK])?$/.exec(raw.trim());
  if (!m) return null;
  // "$80,0000" and "$170,00" are slips: which digit is wrong can't be known.
  if (m[1]!.includes(',') && !/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(m[1]!)) return null;
  const n = Number(m[1]!.replace(/,/g, ''));
  // "$115,000K" is a slip for $115,000.
  return Number.isFinite(n) ? (m[2] && n < 1000 ? n * 1000 : n) : null;
}

const MONEY = String.raw`\$\s?\d(?:[\d,]*\d)?(?:\.\d+)?\s?[kK]?`;
/** A unit between the two ends: "$25/hr - $30/hr", "$120,000 USD - $150,000 USD". */
const UNIT = String.raw`(\s*(?:USD|\/?\s?hr\b|\/\s?(?:hour|yr|year|h)\b|per\s+(?:hour|year|annum)|an\s+hour|a\s+year|hourly|annually)\s*)?`;
const RANGE = new RegExp(String.raw`(${MONEY})${UNIT}\s*(?:-|–|—|(?:up\s+)?to|and|&)\s*(${MONEY.replace('\\$', '\\$?')})(?!\d|\s?\([kb]\))`, 'gi');
const ONE_SIGN = /(?<![\d.,$€£]\s?)(?<!\b(?:CAD|AUD|NZD|EUR|GBP|CA|C|A)\s?)(\d{2,3},\d{3}|\d{2}\.\d{2})(\s*(?:-|–|—|to)\s*)\$\s?(\d[\d,]*(?:\.\d+)?)/g;
const SINGLE = new RegExp(String.raw`(${MONEY})`, 'g');
const HOURLY_WORDS = /^\s*\+?\s*(?:USD\s*)?[(–-]?\s*(?:\/\s?(?:per\s+)?(?:hr|hour)|hr\b|per\s+(?:hour|hr\b)|an\s+hour|hourly|\/h\b)/i;
const YEARLY_WORDS = /^\s*(?:USD\s*)?(?:\/\s?(?:yr|year)|per\s+(?:year|annum)|annually|a\s+year)/i;
/** "Hourly range: $30.00-$35.00": the unit comes first. */
const HOURLY_BEFORE = /\bhour(?:ly)?\b[^.$]{0,50}$/i;
/** Paid by another unit: "$300 - $400 per day", "$20K to $100K a month". */
const OTHER_UNIT = /^\s*\+?\s*(?:[A-Z]{3}\s*)?(?:(?:\/\s*|per\s+)(?!(?:per\s+)?(?:hour|hr|year|yr|annum|annual|h\b))[a-z]|(?:an?|each)\s+(?:month|week|day|shift|visit|session|class)\b)/i;
/** Words right before an amount that say it isn't pay. */
const NOT_PAY = /(raised|funding|series\s+[a-z]|revenue|valuation|bonus|budget|stipend|reimburse|relocation|401\s?\(?k|equity|grant|invest)[^.$]{0,40}$/i;
/** What the job handles or covers, not what it pays: "deals of $50,000-$200,000", "$100,000 - $500,000 contracts". */
const NOT_PAY_BEFORE = /\b(?:quota|(?:deals?|loans|contracts|projects|accounts|insurance|coverage)\s+(?:size[sd]?\s+)?(?:of|from|between|worth|valued(?:\s+at)?|ranging(?:\s+from)?|up\s+to))\s*$|\b(?:deals?|contract\s+(?:values?|renewals?)|book\s+of\s+business|sales\s+will\s+be|ACVs?|clients\s+commit|commitments\s+of|paying\s+out|earning\s+(?:under|less)|(?:estimated|total)\s+value|up\s+to\s+a\s+maximum)\b[^.$]{0,40}$|\bclos(?:ing|ed)\b[^.$:]{0,30}$/i;
const NOT_PAY_AFTER = /^(?:\+\s?|\s)opportunities\b(?!\s+(?:for|to)\b)|^\s*(?:equity\s+|USD\s+)?(?:grant|investment)\b|^\s*\+?\s*(?:ACV|ARR|TCV|FDV|GMV|in\s+annual\s+contract|(?:in|or\s+more\s+in)\s+(?:new\s+sales|incentives|commissions?)|(?:(?:net[- ]new|annual)\s+)?deals|contracts|deals|loans|projects|budgets?|portfolios?|accounts|in\s+(?:revenue|sales|funding|assets)|(?:life\s+)?insurance|sign[- ]on|signing)\b/i;
/** Dollars of another country, before ("CAD $", "C$") or after the amount. */
const FOREIGN = 'CAD|AUD|NZD|SGD|HKD|MXN|TWD|ISK|INR|PHP|COP|CLP|BRL|ZAR';
const FOREIGN_BEFORE = new RegExp(`\\b(?:(?:${FOREIGN})\\s*|CA?|AU?|NZ|SG?|HK|MX|NT)$`);
const FOREIGN_AFTER = new RegExp(`^\\s*(?:(?:/\\s?|per |a )(?:year|annum|hour|hr)|annually)?\\s*\\(?(?:in )?(?:${FOREIGN})\\b`);
/** "$130,500 AUD base with on-target earnings at $217,500", "Canada: $140,000": still the other country's dollars, unless USD follows. */
const FOREIGN_NEAR = new RegExp(`\\b(?:${FOREIGN})\\b[^.$:]{0,40}$|\\bCanad(?:a|ian)(?: (?:only|range|residents))?\\s*:\\s*$`);
const DOLLARS_AFTER = /^\s*\(?USD\b/;
/** A label that starts afresh: "relocation assistance Salary: $180,000" is a salary, not relocation money. */
const PAY_LABEL = /.*\b(?:salary(?: and bonus)?|compensation|pay range|base pay|hourly rate)\b/i;
/** Words near an amount that say it is pay. */
const PAY_WORDS = /(salary|pay|compensation|wage|base|rate|range|ote|earn)[^.$]{0,40}$/i;

/**
 * "Pay Range $20—$24 USD", "Pay: $27.70": pay with no unit, common for shift work. Nobody is paid $24 a year, so it is
 * by the hour. But "$55 - $65" may be thousands, so a whole-dollar amount must be small, or the posting must speak of
 * hourly pay somewhere, or it is Greenhouse's own pay field ("$47—$60 USD"), which holds full amounts. A unit it does name ("$40 per visit") is never read as an hour.
 */
const NO_UNIT = { lo: 10, whole: 45, exact: 150 };
const PAY_NAMED = String.raw`\b(?:pay|salary|compensation|wages?|(?:base|hourly|starting|pay)\s+(?:rate|range))\b`;
const RANGE_LABEL = new RegExp(String.raw`${PAY_NAMED}[^.$]{0,45}$`, 'i');
const SINGLE_LABEL = new RegExp(String.raw`${PAY_NAMED}(?:\s+(?:rate|range|scale|for this (?:role|position|job)))*\s*(?:is|of|at|starts at|starting at|[:–-])?\s*$`, 'i');
const SAYS_HOURLY = /\b(?:hourly|per hour|an hour|non-?exempt)\b/i;
const GREENHOUSE_FIELD = /^\$\d+(?:\.\d+)?—\$\d+(?:\.\d+)?$/;
const NOT_AN_HOUR = /^\s?\d{3}\b|^\s*\+?\s*(?:million|billion|trillion|[mbt]\b|[mb]m\b|%|[\/x×]|USD\/|one[- ]time|gift|card|out of pocket)|^[^.$\d]{0,25}(?:\b(?:per|each|every)\b|\ba\s+(?:visit|day|week|month|session|shift|class|unit|point))/i;
const NOT_WAGES = /\b(?:(?:patients?|members?|customers?|clients?|you(?:['’]ll)?) pay|per|run rate|lunch|meal|diem|mileage|differential|premium|co-?pay|fee|discount|tips?|additional|extra|save)\b[^.$]{0,45}$/i;

function hourlyWithoutUnit(before: string, said: string, after: string, a: number, b: number, single: boolean, text: string): boolean {
  if (a < NO_UNIT.lo || b < a || b > a * 3) return false;
  if (!(single ? SINGLE_LABEL : RANGE_LABEL).test(before) || NOT_WAGES.test(before) || NOT_AN_HOUR.test(after)) return false;
  const exact = !Number.isInteger(a) || !Number.isInteger(b) || (GREENHOUSE_FIELD.test(said.trim()) && /^\s?USD\b/.test(after));
  return b <= (exact || SAYS_HOURLY.test(text) ? NO_UNIT.exact : NO_UNIT.whole);
}

function period(before: string, after: string, values: number[]): 'year' | 'hour' | null {
  if (HOURLY_WORDS.test(after)) return values.every((v) => v >= HOURLY.lo && v <= HOURLY.hi) ? 'hour' : null;
  if (OTHER_UNIT.test(after)) return null;
  if (HOURLY_BEFORE.test(before) && values.every((v) => v >= HOURLY.lo && v <= HOURLY.hi)) return 'hour';
  if (YEARLY_WORDS.test(after) || values.every((v) => v >= ANNUAL.lo && v <= ANNUAL.hi)) {
    return values.every((v) => v >= ANNUAL.lo && v <= ANNUAL.hi) ? 'year' : null;
  }
  return null;
}

export function parsePay(text: string): Pay | null {
  // "US$120,000" and "USD 120,000" are plain dollars.
  const t = text.replace(/\s+/g, ' ').replace(/\b(?:USD?\s?\$|USD\s?(?=\d))/g, '$')
    // "86,400 - $108,000", "18.50-$19 hourly": the sign is on the second end only.
    .replace(ONE_SIGN, (all, first: string, dash: string, second: string) => {
      const [a, b] = [amount(first), amount(second)];
      return a !== null && b !== null && a <= b && b <= a * 3 ? `$${first}${dash}$${second}` : all;
    });
  const pick = (re: RegExp, single: boolean, noUnit = false): Pay | null => {
    re.lastIndex = 0;
    for (let m = re.exec(t); m; m = re.exec(t)) {
      const before = t.slice(Math.max(0, m.index - 60), m.index);
      const after = t.slice(m.index + m[0].length, m.index + m[0].length + 40);
      // "Pay & bonuses: $28 - $38/hour" is pay: nothing else is stated by the hour.
      if ((NOT_PAY.test(before.replace(PAY_LABEL, '')) && !HOURLY_WORDS.test(after)) || NOT_PAY_BEFORE.test(before.replace(PAY_LABEL, '')) || NOT_PAY_AFTER.test(after)) continue;
      if (FOREIGN_BEFORE.test(before) || FOREIGN_AFTER.test(after) || (FOREIGN_NEAR.test(before) && !DOLLARS_AFTER.test(after))) continue;
      // "$90,000 and $110,000" are two amounts unless "between" (or "ranges from") comes first.
      if (!single && /(?:\sand|&)\s*\$?\s?[\d,.]+\s?k?$/i.test(m[0]) && !/\b(?:between|ranges?\s+from)\s*$/i.test(before)) continue;
      let a = amount(m[1]!);
      let b = single ? a : amount(m[3]!);
      if (a === null || b === null) continue;
      // "$120k-150" style: the second number shares the first's k.
      if (!single && /[kK]/.test(m[1]!) && !/[kK]/.test(m[3]!) && b < 1000) b *= 1000;
      // "$170 - $190k": the first shares the second's.
      if (!single && /[kK]/.test(m[3]!) && !/[kK]/.test(m[1]!) && a < 1000 && a * 1000 <= b) a *= 1000;
      // One end of a range that could not be read is not the pay.
      if (single && (/^(?:\/\s?(?:hour|hr|year|yr)(?=\s*to\s*\$))?\s*(?:USD\s*)?(?:-|–|—|\.?to\b|(?:and|&)(?=\s*\$\s?[\d,.]+\s?k?\s*\(?(?:CAD|AUD)\b))\s*(?:C|CA|CAD)?\s*\$?\s?\d/i.test(after) || /\d\s*(?:-|–|—|to)\s*$/i.test(before))) continue;
      // The unit may follow the first end only: "$25/hr - $30".
      const unit = single ? '' : (m[2] ?? '').replace(/^\s*USD\s*$/, '');
      if (noUnit) {
        if (!unit && !/[kK]$/.test(m[0]) && hourlyWithoutUnit(before, m[0], after, a, b, single, t)) return { min: a, max: b, period: 'hour', currency: 'USD' };
        continue;
      }
      const p = period(before, unit || after, [a, b]);
      if (!p || b < a) continue;
      // A lone amount must be labelled as pay, or say it's hourly, to count.
      if (single && p === 'year' && !PAY_WORDS.test(before) && !YEARLY_WORDS.test(after)) continue;
      return { min: a, max: b, period: p, currency: 'USD' };
    }
    return null;
  };
  return pick(RANGE, false) ?? pick(SINGLE, true) ?? pick(RANGE, false, true) ?? pick(SINGLE, true, true);
}

/**
 * Pay a board gives as its own field beside the text (Lever's `salaryRange`, Ashby's salary component), under the
 * same rules as pay in the text: US dollars, by the year or the hour, believable amounts, both ends stated.
 * `interval` is the board's wording: "per-year-salary", "per-hour-wage", "1 YEAR", "1 HOUR".
 */
export function payFromField(f: { min?: unknown; max?: unknown; currency?: unknown; interval?: unknown }): Pay | null {
  const { min, max } = f;
  if (f.currency !== 'USD' || typeof min !== 'number' || typeof max !== 'number' || max < min) return null;
  const unit = /^(?:per-|1 )(year|hour)\b/i.exec(String(f.interval ?? ''))?.[1]?.toLowerCase() as 'year' | 'hour' | undefined;
  if (!unit) return null;
  const { lo, hi } = unit === 'year' ? ANNUAL : HOURLY;
  return min >= lo && max <= hi ? { min, max, period: unit, currency: 'USD' } : null;
}

/** Yearly value for sorting: hourly pay × 2080 hours. Uses the top of the range. */
export const annualPay = (p: Pay | null | undefined) => (p ? (p.period === 'hour' ? p.max * 2080 : p.max) : 0);

export function formatPay(p: Pay): string {
  const f = (n: number) => (p.period === 'year' ? `$${Math.round(n / 1000)}k` : `$${Number.isInteger(n) ? n : n.toFixed(2)}`);
  const range = p.min === p.max ? f(p.min) : `${f(p.min)}–${f(p.max)}`;
  return p.period === 'hour' ? `${range}/hr` : range;
}

export type Workplace = 'remote' | 'hybrid' | 'onsite';

/** Remote, hybrid or onsite, from the locations first and then clear statements in the text. */
export function workplaceOf(locations: string[], text: string): Workplace {
  const loc = locations.join(' | ');
  if (/\bhybrid\b/i.test(loc)) return 'hybrid';
  if (/\bremote\b/i.test(loc)) return 'remote';
  if (/\b(this is a|is a|role is|position is|in a)\s+hybrid\b|\bhybrid (role|position|schedule|work)\b|\b\d\s*days?\s*(a week\s*)?in[- ](the\s*)?office\b/i.test(text)) return 'hybrid';
  if (/\b(this is a|is a|role is|position is|fully|100%)\s+remote\b|\bremote (role|position|first|-first)\b|\bwork from (anywhere|home)\b/i.test(text)) return 'remote';
  return 'onsite';
}

const ALL_COMMISSION =
  /\b(?:100\s?%|100 percent|straight|purely|strictly|solely|entirely) commission(?:s|ed)?\b|\bcommission[- ]only\b|\b(?:full|fully) commission(?:ed)? (?:structure|only|pay|based|role|position)\b|\buncapped, full commission\b|\b1099\b[^.\n]{0,40}\bcommission[- ]based\b|\bcommission[- ]based\b[^.\n]{0,10}\b1099\b/i;
/** One way to be paid among others, or about something else than this job's pay. */
const NOT_ALL = /\b(?:options?|optional|or (?:salary|hourly|base)|base (?:salary )?(?:plus|\+|and|or)|experience|whichever|not (?:a )?(?:100|commission)|cycle|credit)\b/i;

/** The posting says all the pay is commission, so any figure it gives is what someone might earn, not a wage. */
export function paysOnlyCommission(title: string, description: string): boolean {
  return `${title}\n${description}`.split(/(?<=[.!?])\s+|\n+/).some((line) => ALL_COMMISSION.test(line) && !NOT_ALL.test(line));
}
