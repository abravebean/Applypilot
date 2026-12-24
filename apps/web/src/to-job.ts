/**
 * A crawled posting → the job the site shows. Reading a posting (its skills, flags and level) takes about 2 ms, and
 * there are 260,000 of them, so the build reads each one once and shares the work between the machine's processors.
 */
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { countryOf, fieldOf, levelFor, levelOf, settleWorkplace, statesIn } from '@applypilot/crawler/src/classify.ts';
import { cleanLocation } from '@applypilot/crawler/src/crawl.ts';
import { postedDay } from '@applypilot/crawler/src/store.ts';
import { tidyTitle } from '@applypilot/crawler/src/title.ts';
import type { IndexedJob } from '@applypilot/crawler/src/types.ts';
import { parsePay } from '@applypilot/core/discovery/pay.ts';
import { needsNoExperience } from '@applypilot/core/discovery/normalize.ts';
import { typeFromField, typeFromText } from '@applypilot/core/discovery/job-type.ts';
import { askedSkills, postingSkills } from '@applypilot/core/ranking/score.ts';
import { SKILL_KIND } from '@applypilot/core/ranking/skills.ts';
import { abroadByText, settleAbroad } from './abroad.ts';
import { citiesIn, cityInTitle, withoutPlace, withState } from './place.ts';
import { FLAG, postingFlags, type Job } from './shared.ts';

function skillsOf(raw: IndexedJob): string[] {
  // Strongest first: tools and licenses, then kinds of work in the order the posting stresses them.
  // The index keeps only the first few kinds of work (encodeIndex); the job's own file keeps all.
  const weight = askedSkills(raw.title, raw.description, [], raw.company);
  const rank = (s: string) => (SKILL_KIND.get(s) === 'practice' ? 0 : 2) + (weight.get(s) ?? 0);
  return postingSkills(raw.title, raw.description, raw.company).sort((a, b) => rank(b) - rank(a) || (a < b ? -1 : 1));
}

/** Systems that give pay as its own field, which wins over the text: what was saved from them stands. */
const OWN_PAY = new Set<IndexedJob['ats']>(['ashby', 'hireology', 'isolved', 'lever']);
/** The pay the rules read today. The crawler read the whole posting, so pay it found past the saved part of the text stands. */
export function payOf(raw: Pick<IndexedJob, 'ats' | 'title' | 'description' | 'pay'>): IndexedJob['pay'] {
  if (OWN_PAY.has(raw.ats) || !raw.description) return raw.pay;
  const text = `${raw.title}\n${raw.description}`;
  const now = parsePay(text);
  if (now) return { min: now.min, max: now.max, period: now.period };
  if (!raw.pay) return null;
  const { min } = raw.pay;
  const written = [min.toLocaleString('en-US'), min.toFixed(2), String(min), ...(min % 1000 === 0 ? [`${min / 1000}k`] : [])];
  // The amount is in the text read here, and is no longer taken for pay.
  return written.some((w) => text.toLowerCase().includes(`$${w}`)) ? null : raw.pay;
}

export function toJob(raw: IndexedJob, day: string): Job {
  // Classification and skills are re-read at build time, so rule fixes and new skills reach every job tonight,
  // not when its board is next read.
  const listed = [...new Set(raw.locations.map((l) => withState(cleanLocation(l), raw.description)).filter(Boolean))];
  const title = tidyTitle(raw.title);
  // "United States" or "Texas" on a job titled "Field Rep - Tulsa, OK" (not a remote one: there the title names a territory).
  const inTitle = listed.length < 2 && raw.workplace !== 'remote' && countryOf(listed) !== 'intl' && !listed.some((l) => citiesIn(l).length) ? cityInTitle(title) : '';
  const locations = inTitle && !statesIn(listed.join('; ')).some((s) => !inTitle.endsWith(s)) ? [inTitle] : listed;
  const named = countryOf(locations);
  const country = named === 'unknown' && abroadByText(locations, raw.description) ? 'intl' : named;
  // Pay is parsed as US dollars only, so a "$" amount on a job abroad is likely pesos or rupees: show none.
  const states = [...new Set(locations.flatMap(statesIn))].sort();
  const j = { ...raw, locations, states, country, pay: country === 'intl' ? null : payOf(raw), field: fieldOf(raw.title), level: levelOf(raw.title) };
  // A job in the US and abroad leads with its US location, since the site lists US + remote by default.
  const location = (j.country === 'mixed' ? (j.locations.find((l) => statesIn(l).length > 0) ?? j.locations.find((l) => countryOf([l]) === 'us')) : undefined) ?? j.locations[0] ?? '';
  const place = citiesIn(location)[0] ?? '';
  const otherPlaces = [...new Set(j.locations.flatMap(citiesIn).filter((x) => x !== place))];
  // A senior title that waives one kind of experience ("no crypto experience required") still wants plenty of another.
  const noExperience = j.level !== 'senior' && j.level !== 'lead' && needsNoExperience(j.description, j.yearsMin);
  // No description (BambooHR, Breezy HR, Workday): say so, so the site never pretends it read the posting.
  const flags = postingFlags(j.description) | (j.description.trim() ? 0 : FLAG.noText) | (noExperience ? FLAG.noExperience : 0) | (NO_ACCOUNT.has(j.ats) ? FLAG.quickApply : 0);
  // The board's own field wins; else the posting's words. Neither: the site says the type isn't stated.
  const type = typeFromField(raw.workType) ?? typeFromText(j.description);
  const typeFlags = type ? (type.part ? FLAG.partTime : 0) | (type.full ? FLAG.fullTime : 0) | (type.contract ? FLAG.contract : 0) : 0;
  return {
    id: j.id,
    title: withoutPlace(title, otherPlaces.length ? '' : place),
    company: j.company,
    location,
    moreLocations: Math.max(0, j.locations.length - 1),
    states: j.states,
    country: j.country,
    workplace: settleWorkplace(raw.title, j.description, j.workplace),
    field: j.field,
    level: levelFor(raw.title, j.yearsMin, noExperience, j.pay ? (j.pay.period === 'hour' ? j.pay.min * 2080 : j.pay.min) : 0),
    pay: j.pay,
    posted: postedDay(j, day) ?? '',
    skills: skillsOf(raw),
    yearsMin: j.yearsMin,
    place,
    otherPlaces,
    firstSeen: j.firstSeen,
    ...(flags | typeFlags ? { flags: flags | typeFlags } : {}),
  };
}

/**
 * Job systems whose application form opens from the posting, with no account to create first. Left out: Workday and
 * iSolved (an account), Oracle (an emailed code), and Hireology, Paylocity and SmartRecruiters (long or varying).
 */
const NO_ACCOUNT = new Set<IndexedJob['ats']>(['greenhouse', 'lever', 'ashby', 'workable', 'recruitee', 'bamboohr', 'breezy', 'personio', 'gem', 'teamtailor', 'jazzhr']);

/** Jobs handed to a worker at a time: few enough that only a small part of the postings is copied at once. */
const BATCH = 1_000;

/** Some places are only settled once the employer's other jobs are read. */
const settled = (jobs: Job[], raws: IndexedJob[]): Job[] => {
  settleAbroad(jobs, raws);
  return jobs;
};

/** `toJob` for every posting, in the same order. Short lists are read here: starting workers takes longer than that. */
export async function toJobs(raws: IndexedJob[], day: string, workers = raws.length < 5 * BATCH ? 0 : availableParallelism()): Promise<Job[]> {
  if (workers < 2) return settled(raws.map((r) => toJob(r, day)), raws);
  const batches: Job[][] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(workers, Math.ceil(raws.length / BATCH)) }, async () => {
      const worker = new Worker(new URL('./to-job.worker.ts', import.meta.url));
      try {
        while (next * BATCH < raws.length) {
          const n = next++;
          batches[n] = await new Promise<Job[]>((done, failed) => {
            worker.once('message', done).once('error', failed);
            worker.postMessage({ raws: raws.slice(n * BATCH, (n + 1) * BATCH), day });
          });
          worker.removeAllListeners('error');
        }
      } finally {
        await worker.terminate();
      }
    }),
  );
  return settled(batches.flat(), raws);
}
