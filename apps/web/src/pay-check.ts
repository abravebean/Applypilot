/**
 * "Is this pay fair?": this job's own stated pay beside what similar jobs state (`typical-pay.ts`). It speaks only when
 * both are known well enough to compare, and it compares postings: it never says what a person should earn.
 */
import { FLAG, type Job } from './shared.ts';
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

/** Beside the pay at the top of a job page. */
export const PAY_CHECK_LABELS: Record<PayCheck, string> = { less: 'Pays less than most similar jobs', usual: 'Usual pay for similar jobs', more: 'Pays more than most similar jobs' };

/** Under "Similar jobs pay": where the figure is from, and how this job's pay compares. */
export function payNote(typical: TypicalPay, check: PayCheck | null): string {
  const from = `The middle half of the pay ${typical.companies} companies in ${typical.where} list for this title and level.`;
  if (!check) return `${from} This job may pay more or less.`;
  return `${from} ${{ less: 'This job pays less than most of them.', usual: 'This job is in that range.', more: 'This job pays more than most of them.' }[check]}`;
}
