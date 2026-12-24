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

/** Jobs with every ad title of such an employer replaced; the very same list when there is none. */
export function oneRole(jobs: IndexedJob[]): IndexedJob[] {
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
