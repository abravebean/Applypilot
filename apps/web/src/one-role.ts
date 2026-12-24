/**
 * Some employers post one job hundreds of times, each under a new ad: "Help Local Kids Shine in Brooklyn, NY: Behavior
 * Technician", "First Day Lunch Is on Us: Part Time Behavior Technician in Queens, NY". Read as written they fill page
 * after page. An employer with this many titles for one role gets the role's plain name, in the town the title gives, and
 * the copies then count as the one job they are.
 */
import type { IndexedJob } from '@applypilot/crawler/src/types.ts';
import { statesIn } from '@applypilot/crawler/src/classify.ts';
import { STATE_NAMES } from '@applypilot/core/config/states.ts';
import { stateNamed, townIn } from './place.ts';

/** More titles than any clinic needs for its technicians. */
export const AD_TITLES = 100;

const ROLES: Array<{ title: string; is: RegExp; not: RegExp }> = [
  {
    title: 'Behavior Technician (ABA)',
    is: /\b(?:behaviou?r(?:al)? (?:health )?technicians?|ABA (?:\w+ )?(?:technicians?|therapists?|para\w*|aides?)|RBTs?|direct care)\b/i,
    not: /\b(?:BCBAs?|BCaBA|analysts?|supervisor|lead|manager|coordinator|director|recruiter|trainer|scheduler|office)\b/i,
  },
  {
    title: 'Board Certified Behavior Analyst (BCBA)',
    is: /\bBCBAs?\b/,
    not: /\b(?:clinical lead|supervisor|director|manager|recruiter|student|trainee|fellow\w*|coordinator|technicians?|office)\b/i,
  },
];

/**
 * Employers that post one job in each town under the name of every specialty that may take it: "Plastic Surgeon",
 * "Bariatric Surgeon" and eight more, all of them the wound care physician. The title is the job's, as the employer writes it.
 */
const ONE_JOB = new Map<string, { title: string; is: RegExp }>([['Skilled Wound Care', { title: 'Wound Care Physician', is: /\b(?:physician|surgeon)\b/i }]]);

/** One posting a town for those, under the job's own name: the posting that has it already, else the first one. */
function oneJob(jobs: IndexedJob[]): IndexedJob[] {
  const stay = new Map<string, IndexedJob>();
  const keyOf = (j: IndexedJob) => (ONE_JOB.get(j.company)?.is.test(j.title) ? `${j.company}|${j.locations.join(';')}` : '');
  for (const j of jobs) {
    const key = keyOf(j);
    const first = key && stay.get(key);
    const own = (x: IndexedJob) => Number(x.title.startsWith(ONE_JOB.get(x.company)!.title));
    if (key && (!first || own(j) > own(first) || (own(j) === own(first) && j.id < first.id))) stay.set(key, j);
  }
  if (!stay.size) return jobs;
  return jobs.filter((j) => stay.get(keyOf(j)) === j || !keyOf(j)).map((j) => (keyOf(j) ? { ...j, title: ONE_JOB.get(j.company)!.title } : j));
}

/** Jobs with every ad title of such an employer replaced; the very same list when there is none. */
export function oneRole(all: IndexedJob[]): IndexedJob[] {
  const jobs = oneJob(all);
  const plain = new Map<IndexedJob, string>();
  const titles = new Map<string, Set<string>>();
  for (const j of jobs) {
    const role = ROLES.find((r) => r.is.test(j.title) && !r.not.test(j.title));
    if (!role) continue;
    plain.set(j, role.title);
    const seen = titles.get(j.company);
    if (seen) seen.add(j.title);
    else titles.set(j.company, new Set([j.title]));
  }
  if (![...titles.values()].some((t) => t.size >= AD_TITLES)) return jobs;
  return jobs.map((j) => {
    const title = plain.get(j);
    if (!title || titles.get(j.company)!.size < AD_TITLES) return j;
    const town = townIn(j.title);
    // "BCBA Across New York" listed under a town in Texas: the state it names is the one it is in.
    const state = town ? '' : stateNamed(j.title);
    const places = town ? [town] : state && !j.locations.some((l) => statesIn(l).includes(state)) ? [`${STATE_NAMES[state]}, United States`] : j.locations;
    return { ...j, title, locations: places };
  });
}
