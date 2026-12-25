/**
 * Lists for people starting out or starting over: new graduates, teens, and people leaving one kind of work for
 * another. A job is on a list only when its own posting says so (core `discovery/starters.ts`), and its row quotes the
 * words. Shared by the build and the pages' script (client/starters.ts).
 */
import { countsPast, PASTS, wantsChangers, wantsGraduates, youngestAge, type Past } from '@applypilot/core/discovery/starters.ts';
import { rowHtml } from './render.ts';
import { DEFAULT_FILTERS, foldRepeats, sortJobs, type Job, type PackedIndex } from './shared.ts';

export const PAST_NAMES: Record<Past, string> = {
  retail: 'Retail', food: 'Restaurant or hotel', service: 'Customer service', office: 'Office', teaching: 'Teaching or child care',
  care: 'Caregiving', warehouse: 'Warehouse or factory', sales: 'Sales', construction: 'Construction', military: 'Military',
};
export type StarterKey = 'new-grads' | 'teens' | 'career-change' | `career-change/${Past}`;
/** One job on a list: the posting's words that put it there ('' when its title says it), and for teens the youngest age. */
export interface Entry { job: Job; said: string; age?: number }
/** A list's data file, asked for only once someone filters it or wants more rows. */
export interface StarterFile { list: PackedIndex; said: string[]; ages?: number[] }

export const starterFile = (key: StarterKey): string => `data/start-${key.replace('/', '-')}.js`;
export const starterKeys: StarterKey[] = ['new-grads', 'teens', 'career-change', ...PASTS.map((p) => `career-change/${p}` as const)];

export function starterLists(jobs: readonly Job[], textOf: (id: string) => string): Map<StarterKey, Entry[]> {
  const lists = new Map<StarterKey, Entry[]>(starterKeys.map((k) => [k, []]));
  for (const job of jobs) {
    // Nobody starts out in a senior job, or in one that asks for years they don't have.
    if (job.country === 'intl' || job.level === 'senior' || job.level === 'lead' || (job.yearsMin ?? 0) > 2) continue;
    const text = textOf(job.id);
    if (!text) continue;
    const add = (key: StarterKey, e: Omit<Entry, 'job'>) => lists.get(key)!.push({ job, ...e });
    if ((job.yearsMin ?? 0) <= 1) {
      const young = youngestAge(text);
      if (young) add('teens', young);
      const grad = job.level === 'intern' ? null : wantsGraduates(job.title, text);
      if (grad) add('new-grads', grad);
    }
    if (job.level === 'intern') continue;
    const change = wantsChangers(text);
    if (change) add('career-change', change);
    for (const [past, said] of countsPast(job, text)) add(`career-change/${past}`, { said });
  }
  return lists;
}

export interface Picked { state: string; field: string; age: number }
export const pickedFrom = (query: string): Picked => {
  const p = new URLSearchParams(query);
  return { state: p.get('state') ?? '', field: p.get('field') ?? '', age: Number(p.get('age')) || 0 };
};
export const picks = (all: readonly Entry[], p: Picked): Entry[] =>
  all.filter((e) => (!p.state || (p.state === 'remote' ? e.job.workplace === 'remote' : e.job.states.includes(p.state))) && (!p.field || e.job.field === p.field) && (!p.age || (e.age ?? 99) <= p.age));

export const ROWS = 50;
/** The first `most` rows, a job posted in many places on one, and how many rows there are in all. */
export function starterRows(entries: readonly Entry[], most: number, today: string, base: string): { html: string; rows: number } {
  const of = new Map(entries.map((e) => [e.job.id, e]));
  const { rows, more } = foldRepeats(sortJobs(entries.map((e) => e.job), DEFAULT_FILTERS, today));
  const html = rows.slice(0, most).map((j) => {
    const { said, age } = of.get(j.id)!;
    const n = more.get(j.id)?.length ?? 0;
    return rowHtml(j, today, base, undefined, undefined, [], undefined, undefined, { said, age, more: n });
  });
  return { html: html.join(''), rows: rows.length };
}
