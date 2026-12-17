import type { BotConfig } from '@applypilot/core/config/types.ts';
import { parsePay, workplaceOf } from '@applypilot/core/discovery/pay.ts';
import type { NormalizedJob } from '@applypilot/core/discovery/types.ts';
import { candidateFromConfig, rankJob } from '@applypilot/core/ranking/score.ts';
import type { StoredJob } from './store.ts';

/** A job the person sends from the website to fill, stored and scored 0-100 against their resume with the core rules. */
export function scoredJob(job: NormalizedJob, id: string, key: string, at: string, config: BotConfig, candidate = candidateFromConfig(config)): Omit<StoredJob, 'status' | 'firstSeenAt'> {
  const ranking = rankJob(
    { title: job.title, company: job.company, descriptionText: job.descriptionText, locationFit: job.locationFit, locationRaw: job.locations.join('; '), yearsMin: job.yearsMin },
    candidate,
    config,
  );
  return { ...job, id, employerKey: key, lastSeenAt: at, ranking, pay: parsePay(job.descriptionText), workplace: workplaceOf(job.locations, job.descriptionText) };
}

export const employerKey = (e: { ats: string; board?: string | undefined; workday?: { host: string; site: string } | undefined }) =>
  e.ats === 'workday' && e.workday ? `workday:${e.workday.host}/${e.workday.site}` : `${e.ats}:${e.board ?? ''}`;

