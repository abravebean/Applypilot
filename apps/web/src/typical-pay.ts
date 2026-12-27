/**
 * "Similar jobs pay $38 - $52/hr": what companies hiring for the same title and level state, worked out at build time
 * from the listed postings. Only stated pay counts, each company counts once however many jobs it posts, and with too
 * few companies nothing is shown. It is about other postings, never a guess of this job's own pay.
 */
import { STATE_NAMES } from '@applypilot/core/config/states.ts';
import { FLAG, isRankOnly, jobType, roleOf, type Job } from './shared.ts';

export interface TypicalPay {
  /** The middle half of the companies' pay. */
  min: number;
  max: number;
  period: 'year' | 'hour';
  /** How many companies it is from. */
  companies: number;
  /** "Texas", or "the US". */
  where: string;
}

const HOURS = 2080;
/** Fewer companies than this say more about those companies than about the job. */
export const MIN_COMPANIES = 5;
/** A title whose pay spreads wider than this covers different jobs ("Associate", "Consultant"). */
const MAX_SPREAD = 2.5;

const at = (sorted: number[], q: number) => {
  const i = (sorted.length - 1) * q;
  const lo = sorted[Math.floor(i)]!;
  return lo + (sorted[Math.ceil(i)]! - lo) * (i % 1);
};
const add = <K, V>(m: Map<K, V[]>, k: K, v: V) => void (m.get(k)?.push(v) ?? m.set(k, [v]));

/** "Case Manager, RN" and "Program Coordinator (RN)" are nurses' jobs, and paid as such. */
const NURSE = /\b(?:RN|LPN|LVN|[Rr]egistered [Nn]urse)\b/;
/** "Sales, Channel Partners" and "Sales - Part Time" share a department, not a job. */
const DEPARTMENT = /^(?:sales|operations|marketing|engineering|finance|product|design|legal)$/i;
/** A parts store's "Commercial Driver" takes a car to its business customers: beside truck drivers' pay it looks underpaid. */
const TRUCK_LICENSE = /\b(?:CDL|class [ab])\b/i;
/** The same title in another kind of work is another job: a clinic's practice manager and a software firm's. */
const keyOf = (j: Job, state: string) => {
  const role = roleOf(j.title);
  if (!role || isRankOnly(role) || DEPARTMENT.test(role) || (/^commercial driver\b/i.test(role) && !TRUCK_LICENSE.test(j.title))) return '';
  return `${role.toLowerCase()}${NURSE.test(j.title) && !/nurse/i.test(role) ? ' rn' : ''}|${j.level}|${j.field}|${state}`;
};

/** A year's pay for part-time work says nothing about the rate, and a contractor's rate has taxes and benefits still to come out of it. */
const notComparable = (j: Job): boolean => (j.pay?.period === 'year' && jobType(j).startsWith('Part-time')) || /\b1099\b/.test(j.title);
/** Paid twice as much, or half: most likely another job with the same title, so nothing is said beside it. */
const FAR = 2;

/** Reads every posting once; the function it returns gives a job's figure, or null. */
export function typicalPay(jobs: readonly Job[]): (j: Job) => TypicalPay | null {
  const byKey = new Map<string, Job[]>();
  for (const j of jobs) {
    // "Up to $100 an hour" and "$150,000 with commission" are what someone might earn, not what the job pays.
    if (!j.pay || (j.pay.period !== 'hour' && j.pay.period !== 'year') || (j.flags ?? 0) & (FLAG.payMost | FLAG.notAllBase) || j.country === 'intl' || notComparable(j)) continue;
    for (const state of ['', ...j.states]) {
      const key = keyOf(j, state);
      if (key) add(byKey, key, j);
    }
  }
  /** By the year, not rounded yet. */
  const figures = new Map<string, Omit<TypicalPay, 'where'>>();
  for (const [key, list] of byKey) {
    const byCompany = new Map<string, Job[]>();
    for (const j of list) add(byCompany, j.company, j);
    if (byCompany.size < MIN_COMPANIES) continue;
    // One figure a company, by the year: the middle of its postings' ranges.
    const yearly = [...byCompany.values()].map((js) => at(js.map(({ pay }) => ((pay!.min + pay!.max) / 2) * (pay!.period === 'hour' ? HOURS : 1)).sort((a, b) => a - b), 0.5)).sort((a, b) => a - b);
    const [lo, hi] = [at(yearly, 0.25), at(yearly, 0.75)];
    if (hi > lo * MAX_SPREAD) continue;
    // Shown the way most of these companies write it.
    const hourly = [...byCompany.values()].filter((js) => js[0]!.pay!.period === 'hour').length * 2 > byCompany.size;
    figures.set(key, { min: lo, max: hi, period: hourly ? 'hour' : 'year', companies: byCompany.size });
  }
  return (j) => {
    if (j.country === 'intl' || notComparable(j)) return null;
    // The job's own state when it has one and enough companies there say; remote jobs and the rest, the whole country.
    const state = j.workplace !== 'remote' && j.states.length === 1 ? j.states[0]! : '';
    const here = state ? figures.get(keyOf(j, state)) : undefined;
    const found = here ?? figures.get(keyOf(j, ''));
    if (!found) return null;
    // In this job's own unit when it states pay: "$26/hr" beside "$75k - $130k" leaves the comparing to the reader.
    const period = j.pay?.period === 'hour' || j.pay?.period === 'year' ? j.pay.period : found.period;
    if (j.pay?.period === period) {
      const mine = ((j.pay.min + j.pay.max) / 2) * (period === 'hour' ? HOURS : 1);
      if (mine * FAR < found.min || mine > found.max * FAR) return null;
    }
    const round = (n: number) => (period === 'hour' ? Math.round(n / HOURS) : Math.round(n / 1000) * 1000);
    return { min: round(found.min), max: round(found.max), period, companies: found.companies, where: here ? (STATE_NAMES[state] ?? state) : 'the US' };
  };
}
