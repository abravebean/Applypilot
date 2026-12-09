import type { BotConfig } from '../config/types.ts';
import { dedupeKey } from './dedupe.ts';
import { classifyLocation, extractYearsRequired, locationKey, normalizeTitle } from './normalize.ts';
import type { NormalizedJob, RawJob } from './types.ts';

/** A raw posting plus what discovery derives from it for this person: title key, location fit, years asked, dedupe key. */
export function normalizeJob(raw: RawJob, config: BotConfig): NormalizedJob {
  const metro = config.targets.locations.metro;
  const locationFit = classifyLocation(raw.locations, metro, config.targets.locations.remote_us);
  return {
    ...raw,
    titleNorm: normalizeTitle(raw.title),
    locationFit,
    yearsMin: extractYearsRequired(raw.descriptionText),
    dedupeKey: dedupeKey(raw.company, raw.title, locationKey(raw.locations, locationFit, metro)),
  };
}
