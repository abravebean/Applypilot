import type { BotConfig } from '@applypilot/core/config/types.ts';
import type { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import type { TitleMatcher } from '@applypilot/core/discovery/normalize.ts';
import { normalizeJob } from '@applypilot/core/discovery/normalize-job.ts';
import { AtsSchema } from '@applypilot/core/config/schema.ts';
import type { NormalizedJob, RawJob, SourceName } from '@applypilot/core/discovery/types.ts';
import { decodeIndex, type IndexFile, type Job } from '@applypilot/web/src/shared.ts';

/**
 * The shared job index the website is built from (every company the nightly crawl reads), as a feed source.
 * The whole list is downloaded (the same file every visitor gets) and filtered here by the person's titles and
 * area. Only then is the full text fetched, for matching jobs new to this browser, a few per day: those requests
 * show the site's host which job files were fetched, never the resume or answers.
 */
export const SITE = 'https://applypilot.kevinvtran.dev';
export const INDEX_KEY = 'index';
/** New jobs whose full text is fetched per refresh, newest first; the rest wait for the next refresh. */
export const MAX_NEW_PER_REFRESH = 40;

/** Locations to judge a job's area by: the first as written, plus the other cities it names, plus remote. */
function locationsOf(j: Job): string[] {
  const out = [j.location, ...j.otherPlaces].filter(Boolean);
  if (j.workplace === 'remote') out.push(j.country === 'us' || j.states.length ? 'Remote - US' : 'Remote');
  return out.length ? out : ['Unknown'];
}

const SOURCES: readonly string[] = ['greenhouse', 'lever', 'ashby'];

/** A job's full-text file on the site (`d/<id>.json`): its index fields plus these. */
export interface Detail {
  description: string;
  url: string;
  ats: string;
  locations: string[];
}

/** The index's view of a job, before its full text is known. */
function indexRaw(j: Job): RawJob {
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

export interface IndexRead {
  /** Ids (as stored: "index:<site id>") of every index job that matches, fetched now or earlier. */
  matching: Set<string>;
  /** Ids of every job in the index, matching or not, to tell "gone" from "not yours". */
  all: Set<string>;
  /** Matching by title and area, but fetched and found not to fit (or unreadable): not fetched again. */
  rejected: string[];
  /** Jobs whose full text was fetched in this refresh. */
  fetched: NormalizedJob[];
  postings: number;
  otherTitles: number;
  otherPlaces: number;
}

export async function readIndex(http: PoliteHttp, config: BotConfig, titles: TitleMatcher, known: Set<string>): Promise<IndexRead> {
  const file = (await (await http.request(`${SITE}/data/index.json`)).json()) as IndexFile;
  if (file?.v !== 1 || !Array.isArray(file.jobs)) throw new Error('the shared job list has an unknown format');
  const out: IndexRead = { matching: new Set(), all: new Set(), rejected: [], fetched: [], postings: file.jobs.length, otherTitles: 0, otherPlaces: 0 };
  const fresh: Job[] = [];
  for (const j of decodeIndex(file)) {
    out.all.add(`${INDEX_KEY}:${j.id}`);
    if (j.country === 'intl') continue;
    // The lenient check first (no full text yet); the full one runs once the text is fetched.
    if (!titles.looksRelevant(j.title)) {
      out.otherTitles++;
      continue;
    }
    if (normalizeJob(indexRaw(j), config).locationFit === 'other') {
      out.otherPlaces++;
      continue;
    }
    const id = `${INDEX_KEY}:${j.id}`;
    out.matching.add(id);
    if (!known.has(id)) fresh.push(j);
  }
  fresh.sort((a, b) => b.posted.localeCompare(a.posted));
  for (const job of fresh.slice(0, MAX_NEW_PER_REFRESH)) {
    let d: Detail;
    try {
      d = (await (await http.request(`${SITE}/d/${encodeURIComponent(job.id)}.json`)).json()) as Detail;
    } catch {
      out.matching.delete(`${INDEX_KEY}:${job.id}`); // try again next refresh
      continue;
    }
    // An unreadable file, or a title the full text rules out (QA titles): set aside, not fetched again.
    if (typeof d?.description !== 'string' || typeof d.url !== 'string' || !titles.matches(job.title, d.description)) {
      out.matching.delete(`${INDEX_KEY}:${job.id}`);
      out.rejected.push(`${INDEX_KEY}:${job.id}`);
      continue;
    }
    out.fetched.push(normalizeJob(rawFromDetail(job, d), config));
  }
  return out;
}
