/**
 * Two or more offers side by side, in money a year before taxes: the pay, less what the health plan and the trip to work
 * cost. Every number is one the person typed; an offer without its pay is not compared, and nothing says which to take.
 */
export interface OfferNumbers {
  pay?: number;
  per?: 'hour' | 'year';
  /** Hours a week, for pay by the hour. */
  hours?: number;
  /** What the person would pay: the health plan each month, getting to work each week. */
  health?: number;
  commute?: number;
}
export const OFFER_FIELDS = ['pay', 'hours', 'health', 'commute'] as const;
export type OfferField = (typeof OFFER_FIELDS)[number];

const WEEKS = 52;
/** Paid time off and holidays: most weeks, not all of them, are spent getting to work. */
const COMMUTE_WEEKS = 48;
const MOST: Record<OfferField, number> = { pay: 10_000_000, hours: 100, health: 10_000, commute: 5_000 };

/** What the browser had stored (or a backup file held) or the person typed, checked: anything odd is dropped. */
export function readOffer(raw: unknown): OfferNumbers {
  const x = (raw ?? {}) as Record<string, unknown>;
  const out: OfferNumbers = { per: x['per'] === 'year' ? 'year' : 'hour' };
  for (const k of OFFER_FIELDS) {
    const v = x[k];
    const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v.replace(/[$,\s]/g, '')) : Number.NaN;
    if (Number.isFinite(n) && n >= 0 && n <= MOST[k]) out[k] = n;
  }
  return out;
}

/** Dollars a year before taxes, after the health plan and the commute; null until the pay is known. */
export function yearOf(o: OfferNumbers): { pay: number; left: number } | null {
  if (!o.pay) return null;
  const pay = o.per === 'year' ? o.pay : o.pay * (o.hours ?? 40) * WEEKS;
  return { pay: Math.round(pay), left: Math.round(pay - (o.health ?? 0) * 12 - (o.commute ?? 0) * COMMUTE_WEEKS) };
}

const money = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(n).toLocaleString('en-US')}`;

/** Under one offer: "$41,600 a year, $38,240 after insurance and getting to work." */
export function offerSum(o: OfferNumbers): string {
  const y = yearOf(o);
  if (!y) return 'Add the pay to compare.';
  return y.pay === y.left ? `${money(y.pay)} a year.` : `${money(y.pay)} a year, ${money(y.left)} after insurance and getting to work.`;
}

/** Which leaves more, once two have their pay; '' before that. */
export function offersCompared(offers: ReadonlyArray<{ company: string; offer: OfferNumbers }>): string {
  const known = offers.flatMap((x) => {
    const y = yearOf(x.offer);
    return y ? [{ company: x.company, left: y.left }] : [];
  });
  if (known.length < 2) return '';
  const [first, second] = known.sort((a, b) => b.left - a.left) as [(typeof known)[0], (typeof known)[0]];
  const more = first.left - second.left;
  return more ? `${first.company} leaves ${money(more)} a year more than ${second.company}, before taxes.` : `${first.company} and ${second.company} leave the same, before taxes.`;
}
