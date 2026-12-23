/**
 * "Similar jobs pay $38 - $52/hr": what companies hiring for the same title and level state, worked out at build time
 * from the listed postings. Only stated pay counts, each company counts once however many jobs it posts, and with too
 * few companies nothing is shown. It is about other postings, never a guess of this job's own pay.
 */
import { STATE_NAMES } from '@applypilot/core/config/states.ts';
import { roleOf, type Job } from './shared.ts';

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

/**
 * A rank without the work: "Director, Cyber Defense" and "Director, Events" are both the role "Director", and have
 * nothing else in common.
 */
const RANK_ONLY = /^(?:(?:senior|sr\.?|junior|associate|assistant|executive|managing|regional|area|general|deputy|group|global|district|branch|division|department|shift|team|store|staff|principal|lead|vice|field|technical|corporate)\s+)*(?:director|manager|president|vp|svp|evp|avp|head|chief|associate|assistant|analyst|specialist|coordinator|consultant|advisor|administrator|supervisor|lead(?:er)?|partner|intern(?:ship)?|trainee|engineer|technician|representative|officer|scientist|fellow|staff|member|professional|expert)$/i;

const at = (sorted: number[], q: number) => {
  const i = (sorted.length - 1) * q;
  const lo = sorted[Math.floor(i)]!;
  return lo + (sorted[Math.ceil(i)]! - lo) * (i % 1);
};
const add = <K, V>(m: Map<K, V[]>, k: K, v: V) => void (m.get(k)?.push(v) ?? m.set(k, [v]));

const keyOf = (j: Job, state: string) => {
  const role = roleOf(j.title);
  return role && !RANK_ONLY.test(role) ? `${role.toLowerCase()}|${j.level}|${state}` : '';
};

/** Reads every posting once; the function it returns gives a job's figure, or null. */
export function typicalPay(jobs: readonly Job[]): (j: Job) => TypicalPay | null {
  const byKey = new Map<string, Job[]>();
  for (const j of jobs) {
    if (!j.pay || j.country === 'intl') continue;
    for (const state of ['', ...j.states]) {
      const key = keyOf(j, state);
      if (key) add(byKey, key, j);
    }
  }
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
    const round = (n: number) => (hourly ? Math.round(n / HOURS) : Math.round(n / 1000) * 1000);
    figures.set(key, { min: round(lo), max: round(hi), period: hourly ? 'hour' : 'year', companies: byCompany.size });
  }
  return (j) => {
    if (j.country === 'intl') return null;
    // The job's own state when it has one and enough companies there say; remote jobs and the rest, the whole country.
    const state = j.workplace !== 'remote' && j.states.length === 1 ? j.states[0]! : '';
    const here = state ? figures.get(keyOf(j, state)) : undefined;
    const found = here ?? figures.get(keyOf(j, ''));
    return found ? { ...found, where: here ? (STATE_NAMES[state] ?? state) : 'the US' } : null;
  };
}
