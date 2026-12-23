import { AtsSchema } from '@applypilot/core/config/schema.ts';
import type { RawJob, SourceName } from '@applypilot/core/discovery/types.ts';
import type { Job } from '@applypilot/web/src/shared.ts';

/** The website a job is sent from ("Fill with extension"), and how its job file becomes a job to fill. */
export const SITE = 'https://applypilot.kevinvtran.dev';
export const INDEX_KEY = 'index';
/** Locations to judge a job's area by: the first as written, plus the other cities it names, plus remote. */
function locationsOf(j: Job): string[] {
  const out = [j.location, ...j.otherPlaces].filter(Boolean);
  if (j.workplace === 'remote') out.push(j.country === 'us' || j.states.length ? 'Remote - US' : 'Remote');
  return out.length ? out : ['Unknown'];
}

const SOURCES: readonly string[] = ['greenhouse', 'lever', 'ashby'];

/** A job's full text as the site keeps it (see `packOf`): its index fields plus these. */
export interface Detail {
  description: string;
  url: string;
  ats: string;
  locations: string[];
}

/** The index's view of a job, before its full text is known. */
export function indexRaw(j: Job): RawJob {
  return {
    source: 'manual' as SourceName,
    sourceJobId: j.id,
    company: j.company,
    title: j.title,
    locations: locationsOf(j),
    descriptionText: '',
    listingUrl: `${SITE}/job/?id=${encodeURIComponent(j.id)}`,
    applyUrl: null,
    ats: 'unknown',
    postedAt: j.posted || null,
  };
}

/** The job once its full-text file is read: the board it came from, its places, text and form link. */
export function rawFromDetail(job: Job, d: Detail): RawJob {
  const raw = indexRaw(job);
  return {
    ...raw,
    source: (SOURCES.includes(d.ats) ? d.ats : 'manual') as SourceName,
    ats: AtsSchema.safeParse(d.ats).data ?? 'unknown',
    locations: Array.isArray(d.locations) && d.locations.length ? d.locations : raw.locations,
    descriptionText: d.description,
    applyUrl: d.url,
  };
}

