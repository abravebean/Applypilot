/** "My 5 best jobs today": which five, and keeping them the same all day. Pure; the browser keeps what `FiveKept` holds. */
import { sellsInsurance } from './insurance-sales.ts';
import { FLAG, type Job } from './shared.ts';

export const FIVE = 5;
/** With a resume, a match under this is not called one of the best: fewer than five are shown instead. */
export const GOOD_MATCH = 50;
/** The five come from the top of the list: a fresher job or another company never brings up one from far down. */
const TOP = 60;
const RECENT_DAYS = 30;
const DAY = 86_400_000;
/** Jobs shown on earlier days that are remembered, and searches in one day. */
const REMEMBER = 300;
const LISTS_A_DAY = 10;

/** `lists`: today's five for each search they were asked for. `shown`: the ones from earlier days, so today's are others. */
export interface FiveKept { day: string; lists: Array<{ key: string; ids: string[] }>; shown: string[] }

const strings = (x: unknown): string[] => (Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string') : []);
/** What was kept, moved on to `today`: yesterday's five become ones already shown. */
export function fiveOn(raw: unknown, today: string): FiveKept {
  const k = (raw && typeof raw === 'object' ? raw : {}) as Partial<FiveKept>;
  const lists = (Array.isArray(k.lists) ? k.lists : []).filter((l) => l && typeof l.key === 'string').map((l) => ({ key: l.key, ids: strings(l.ids) }));
  const shown = strings(k.shown);
  if (k.day === today) return { day: today, lists, shown };
  return { day: today, lists: [], shown: [...new Set([...shown, ...lists.flatMap((l) => l.ids)])].slice(-REMEMBER) };
}
export const withFive = (k: FiveKept, key: string, ids: string[]): FiveKept => ({ ...k, lists: [...k.lists.filter((l) => l.key !== key), { key, ids }].slice(-LISTS_A_DAY) });

/**
 * Up to `n` of `rows` (best first, one row per job). Not one to check before applying, nor one that waits on a contract.
 * Recent ones from different companies come first, then whatever is next; ones shown on an earlier day only fill what is left.
 */
export function pickFive(rows: readonly Job[], opts: { today: string; shown: readonly string[]; score?: (j: Job) => number | undefined; n?: number; not?: readonly Job[] }): Job[] {
  const { today, score, n = FIVE, not = [] } = opts;
  const shown = new Set(opts.shown);
  const had = new Set(not.map((j) => j.id));
  const good = rows.filter((j) => !had.has(j.id) && !sellsInsurance(j) && !((j.flags ?? 0) & (FLAG.checkFirst | FLAG.ifWon)) && (!score || (score(j) ?? 0) >= GOOD_MATCH));
  const recent = (j: Job) => Boolean(j.posted) && Date.parse(today) - Date.parse(j.posted) <= RECENT_DAYS * DAY;
  const fresh = good.filter((j) => !shown.has(j.id)).slice(0, TOP);
  const again = good.filter((j) => shown.has(j.id));
  const taken = new Set<Job>();
  const companies = new Set(not.map((j) => j.company));
  const take = (from: readonly Job[], ok: (j: Job) => boolean) => {
    for (const j of from) {
      if (taken.size >= n) return;
      if (taken.has(j) || !ok(j)) continue;
      taken.add(j);
      companies.add(j.company);
    }
  };
  const another = (j: Job) => !companies.has(j.company);
  take(fresh, (j) => recent(j) && another(j));
  take(fresh, another);
  take(fresh, () => true);
  take(again, () => true);
  return good.filter((j) => taken.has(j));
}
