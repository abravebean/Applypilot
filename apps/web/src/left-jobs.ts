/**
 * What is still said about a job that left the list. Links to jobs live longer than the jobs: in a search engine, in a
 * message to a friend, among saved jobs. For a while after a job closed (or passed the age this site lists) its page says
 * which job it was, what happened to it, and which open ones are like it.
 */
import { statesIn } from '@applypilot/core/config/places.ts';
import type { GoneJob, OldJob } from '@applypilot/crawler/src/store.ts';
import { MAX_AGE_DAYS } from '@applypilot/crawler/src/store.ts';
import type { Asked } from './more-like.ts';
import { citiesIn } from './place.ts';
import { leftPackOf } from './packs.ts';
import type { More } from './shared.ts';

export interface LeftJob extends Asked {
  /** The last day it was seen on its company's board; for one that is only old, the day it was posted. */
  day: string;
  /** Still on the company's board, but posted longer ago than this site lists: the posting itself. */
  old?: string;
  /** Its company has open jobs here. */
  hiring?: true;
  more?: More[];
}

/** Links fade: after this many days a job is not kept any more. */
export const LEFT_DAYS = 14;

const daysAgo = (day: string, today: string): number => (Date.parse(today) - Date.parse(day)) / 86_400_000;

interface Site {
  today: string;
  /** Jobs on the site now. A posting that came back, or that another copy stands for, is not one that left. */
  listed: (id: string) => boolean;
  /** The company's name as this site writes it, or null for a job or company it leaves out. */
  nameOf: (j: { id: string; board: string; company: string }) => string | null;
  hiring: (company: string) => boolean;
  moreOf: (j: Asked) => More[] | undefined;
}

/** The files of jobs that left, by name: `{ "<id>": job }` for every id that ends in the same two characters. */
export function leftPacks(gone: readonly GoneJob[], old: readonly OldJob[], site: Site): Map<string, Record<string, LeftJob>> {
  const packs = new Map<string, Record<string, LeftJob>>();
  const add = (j: GoneJob | OldJob) => {
    const company = site.nameOf(j);
    if (j.country === 'intl' || company === null || site.listed(j.id)) return;
    const job: LeftJob = { title: j.title, company, place: j.locations.flatMap((l) => citiesIn(l))[0] ?? '', states: [...new Set(j.locations.flatMap((l) => statesIn(l)))], workplace: j.workplace, field: j.field, country: j.country, day: j.day, ...('url' in j ? { old: j.url } : {}), ...(site.hiring(company) ? { hiring: true } : {}) };
    const more = site.moreOf(job);
    const file = leftPackOf(j.id);
    const pack = packs.get(file) ?? packs.set(file, Object.create(null) as Record<string, LeftJob>).get(file)!;
    pack[j.id] = more ? { ...job, more } : job;
  };
  for (const j of old) if (daysAgo(j.day, site.today) <= MAX_AGE_DAYS + LEFT_DAYS) add(j);
  for (const j of gone) if (daysAgo(j.day, site.today) <= LEFT_DAYS) add(j);
  return packs;
}
