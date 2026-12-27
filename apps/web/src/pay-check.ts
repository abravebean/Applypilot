/**
 * "Is this pay fair?": this job's own stated pay beside what similar jobs state (`typical-pay.ts`). It speaks only when
 * both are known well enough to compare, and it compares postings: it never says what a person should earn.
 */
import { FLAG, formatPay, kindsOf, type Job } from './shared.ts';
import type { TypicalPay } from './typical-pay.ts';

export type PayCheck = 'less' | 'usual' | 'more';

const HOURS = 2080;
/** A range of five companies can be shown; calling one job's pay low takes more of them. */
export const CHECK_COMPANIES = 8;
/** This close to the edge of the usual range is still usual. */
const NEAR = 0.03;
/** "$40k - $120k" covers several levels: its middle says nothing. */
const MAX_WIDTH = 2;
/** A usual range this wide mixes different jobs ("Sales Associate" in a shop and in an office). */
const MAX_USUAL_WIDTH = 1.8;

export function payCheck(job: Pick<Job, 'pay' | 'flags' | 'workplace'>, typical: TypicalPay | undefined): PayCheck | null {
  const { pay } = job;
  if (!pay || !typical || typical.companies < CHECK_COMPANIES || (pay.period !== 'hour' && pay.period !== 'year')) return null;
  if ((job.flags ?? 0) & (FLAG.payMost | FLAG.payLeast | FLAG.notAllBase | FLAG.commission) || pay.max > pay.min * MAX_WIDTH) return null;
  // Pay in a small town beside the whole country's says more about the town: only its own state's will do, unless the job is remote.
  if ((typical.where === 'the US' && job.workplace !== 'remote') || typical.max > typical.min * MAX_USUAL_WIDTH) return null;
  const yearly = (n: number, period: string) => (period === 'hour' ? n * HOURS : n);
  const mine = yearly((pay.min + pay.max) / 2, pay.period);
  if (mine < yearly(typical.min, typical.period) * (1 - NEAR)) return 'less';
  return mine > yearly(typical.max, typical.period) * (1 + NEAR) ? 'more' : 'usual';
}

/** "Salary shown is for full-time positions and will be prorated for part-time hires", "$60,183 - $123,733 - pro-rated for part time position". */
const PAID_BY_SHARE =
  /\b(?:salar(?:y|ies)|pay|compensation|ranges?|per year|annually|years? of|\d{2},\d{3})\b[^\n]{0,200}?(?:\b(?:will|to|can|may|would) (?:then )?(?:be )?pro-?rated\b|\bpro-?rated (?:for (?:part|actual)|to part|based (?:up)?on|based off|off of|depending)\b|\b(?:receive|result in) an? pro-?rated (?:salary|offer|pay)\b)/i;
const NOT_THE_PAY = /\b(?:start date|days off|time off|pto|vacation|sick|holidays?|enrollment|tuition|bonus)\b/i;
/** Yearly pay on a part-time job that its posting says is what a full-time person earns. */
export const isFullTimePay = (job: Pick<Job, 'pay' | 'title' | 'level' | 'flags'>, text: string): boolean =>
  job.pay?.period === 'year' && kindsOf(job).join() === 'part' && /pro-?rated/i.test(text) && text.split('\n').some((line) => {
    const said = PAID_BY_SHARE.exec(line);
    if (!said) return false;
    const end = said.index + said[0].length;
    // "Prorated to part time (.5) $30,188" is the share itself.
    return !NOT_THE_PAY.test(line.slice(Math.max(0, said.index - 60), end)) && !/^[^\n]{0,40}\bstart date\b|^[^\n]{0,25}\$\d/i.test(line.slice(end));
  });

/**
 * "What pay do you want?": a sentence to start from, built on what this posting says or, without that, on what similar
 * jobs say. Never a figure for the person: they copy it, change it or leave it. Null when neither is known well.
 */
export function payAnswer(job: Pick<Job, 'pay' | 'flags'>, typical: TypicalPay | undefined): string | null {
  const flags = job.flags ?? 0;
  if (job.pay && !(flags & (FLAG.payMost | FLAG.payLeast | FLAG.notAllBase | FLAG.commission))) {
    const one = job.pay.min === job.pay.max;
    return `The ${one ? 'pay' : 'range'} in your posting, ${formatPay(job.pay)}, works for me.`;
  }
  if (job.pay || flags & FLAG.commission || !typical || typical.companies < CHECK_COMPANIES) return null;
  return `Similar jobs list ${formatPay(typical)}, so I am looking for pay in that range, depending on the whole offer.`;
}

/** Beside the pay at the top of a job page. */
export const PAY_CHECK_LABELS: Record<PayCheck, string> = { less: 'Lower than similar jobs', usual: 'Usual pay', more: 'Higher than similar jobs' };

/** Under "Similar jobs pay": where the figure is from (the middle half of what they list). */
export const payNote = (typical: TypicalPay): string => `From ${typical.companies} companies in ${typical.where}`;
