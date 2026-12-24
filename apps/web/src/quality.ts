/**
 * "Quality" is two lines of work that share every word: testing software, and checking food, parts, labs, claims or calls.
 * A software tester's matches led with "QA/Expeditor" at a restaurant (Dec 24 2026).
 */
import type { MatchProfile } from './match.ts';
import type { Job } from './shared.ts';

export type QualityWork = 'software' | 'other' | 'unknown';

const QUALITY = /\b(quality|qa|qc|sqa|sdet|test(er|ing)?|uat)\b/i;
const SOFTWARE = /\b(software|sdet|sqa|uat|user acceptance|qa (automation|engineer|developer|tester)|(manual|web|mobile|app|application|applications|api|game|automation|automated) (qa|quality|test(er|ing)?)|test automation|playtest(er)?)\b/i;
const OTHER = new RegExp(
  String.raw`\b(expedit\w*|expo|food|kitchen|restaurant|cook|clinical|nurs\w+|health ?care|hospital|patients?|inpatient|outpatient|g[mxlc]p|pharma\w*|lab|laborator\w+|micro(biolog\w+)?|batch|manufactur\w+|production|plant|suppliers?|weld\w*|inspect\w+|construction|roofing|homes?|jewelry|packag\w+|aviation|aerospace|aircraft|warehouse|call center|contact center|coding|drg|nuclear|claims|financial crimes?|insurance|audit\w*|environmental|sanitation|emissions?|chemi\w+|mechanical|electrical|power|rf|calibration|materials?|asphalt|concrete|soils?|water|editorial|psycholog\w+|proctor\w*|donor|plasma|sterile)\b`,
  'i',
);
/** Skills only software testing asks for. */
const TESTS_SOFTWARE = new Set(['selenium', 'cypress', 'playwright', 'appium', 'postman', 'jmeter', 'gatling', 'testrail', 'cucumber', 'api testing', 'regression testing', 'test automation', 'manual testing', 'jira']);
const asksForSoftware = (skills: readonly string[], atLeast: number) => skills.filter((s) => TESTS_SOFTWARE.has(s)).length >= atLeast;

export function qualityWork(job: Pick<Job, 'title' | 'skills'>): QualityWork {
  if (SOFTWARE.test(job.title) || asksForSoftware(job.skills, 1)) return 'software';
  return OTHER.test(job.title) ? 'other' : 'unknown';
}

const RESTAURANT = /\b(expedit[eo]rs?|expo)\b/i;
/** Quality jobs a search doesn't mean: "software quality" leaves out nuclear and bank quality, "qa" a restaurant's plate checker. */
export function otherQuality(q: string): ((job: Pick<Job, 'title' | 'skills'>) => boolean) | null {
  if (/\b(software|sqa|sdet)\b/i.test(q) && QUALITY.test(q)) return (j) => QUALITY.test(j.title) && qualityWork(j) === 'other';
  if (/\b(qa|quality)\b/i.test(q) && !/\b(expo|expe\w*|chili'?s|restaurants?|kitchen|food|rsc)\b/i.test(q)) return (j) => QUALITY.test(j.title) && RESTAURANT.test(j.title);
  return null;
}

/** Which of the two a person does; 'unknown' when their resume doesn't say, or they do no quality work. Once per profile. */
const DOES = new WeakMap<MatchProfile, { titles: readonly string[]; work: QualityWork }>();
function personsWork(p: MatchProfile, titles: readonly string[]): QualityWork {
  let known = DOES.get(p);
  if (known?.titles !== titles) {
    const mine = titles.filter((t) => QUALITY.test(t));
    const work = !mine.length ? 'unknown' : mine.some((t) => SOFTWARE.test(t)) || asksForSoftware(p.skills, 2) ? 'software' : mine.some((t) => OTHER.test(t)) ? 'other' : 'unknown';
    DOES.set(p, (known = { titles, work }));
  }
  return known.work;
}

/** How far a quality job is from the person's own kind: 'other' is the other line of work, 'unsaid' may be either. */
export function qualityGap(job: Pick<Job, 'title' | 'skills'>, p: MatchProfile, titles: readonly string[]): 'other' | 'unsaid' | null {
  if (!QUALITY.test(job.title)) return null;
  const mine = personsWork(p, titles);
  if (mine === 'unknown') return null;
  const work = qualityWork(job);
  return work === 'unknown' ? 'unsaid' : work === mine ? null : 'other';
}
