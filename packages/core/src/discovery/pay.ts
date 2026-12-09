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
  const n = Number(m[1]!.replace(/,/g, ''));
  return Number.isFinite(n) ? (m[2] ? n * 1000 : n) : null;
}

const MONEY = String.raw`\$\s?[\d,]+(?:\.\d+)?\s?[kK]?`;
const RANGE = new RegExp(String.raw`(${MONEY})\s*(?:-|–|—|to)\s*(${MONEY.replace('\\$', '\\$?')})`, 'g');
const SINGLE = new RegExp(String.raw`(${MONEY})`, 'g');
const HOURLY_WORDS = /^\s*(?:USD\s*)?(?:\/\s?(?:hr|hour)|per\s+hour|an\s+hour|hourly|\/h\b)/i;
const YEARLY_WORDS = /^\s*(?:USD\s*)?(?:\/\s?(?:yr|year)|per\s+(?:year|annum)|annually|a\s+year)/i;
/** Words right before an amount that say it isn't pay. */
const NOT_PAY = /(raised|funding|series\s+[a-z]|revenue|valuation|bonus|budget|stipend|reimburse|relocation|401\s?\(?k|equity|grant|invest)[^.$]{0,40}$/i;
/** Words near an amount that say it is pay. */
const PAY_WORDS = /(salary|pay|compensation|wage|base|rate|range|ote|earn)[^.$]{0,40}$/i;

function period(after: string, values: number[]): 'year' | 'hour' | null {
  if (HOURLY_WORDS.test(after)) return values.every((v) => v >= HOURLY.lo && v <= HOURLY.hi) ? 'hour' : null;
  if (YEARLY_WORDS.test(after) || values.every((v) => v >= ANNUAL.lo && v <= ANNUAL.hi)) {
    return values.every((v) => v >= ANNUAL.lo && v <= ANNUAL.hi) ? 'year' : null;
  }
  return null;
}

export function parsePay(text: string): Pay | null {
  const t = text.replace(/\s+/g, ' ');
  const pick = (re: RegExp, single: boolean): Pay | null => {
    re.lastIndex = 0;
    for (let m = re.exec(t); m; m = re.exec(t)) {
      const before = t.slice(Math.max(0, m.index - 60), m.index);
      const after = t.slice(m.index + m[0].length, m.index + m[0].length + 20);
      if (NOT_PAY.test(before)) continue;
      const a = amount(m[1]!);
      let b = single ? a : amount(m[2]!);
      if (a === null || b === null) continue;
      // "$120k-150" style: the second number shares the first's k.
      if (!single && /[kK]/.test(m[1]!) && !/[kK]/.test(m[2]!) && b < 1000) b *= 1000;
      const p = period(after, [a, b]);
      if (!p || b < a) continue;
      // A lone amount must be labelled as pay, or say it's hourly, to count.
      if (single && p === 'year' && !PAY_WORDS.test(before) && !YEARLY_WORDS.test(after)) continue;
      return { min: a, max: b, period: p, currency: 'USD' };
    }
    return null;
  };
  return pick(RANGE, false) ?? pick(SINGLE, true);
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
