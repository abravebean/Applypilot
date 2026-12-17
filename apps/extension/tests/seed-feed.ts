import type { BotConfig } from '@applypilot/core/config/types.ts';
import type { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { titleMatcher, type TitleMatcher } from '@applypilot/core/discovery/normalize.ts';
import { normalizeJob } from '@applypilot/core/discovery/normalize-job.ts';
import type { NormalizedJob } from '@applypilot/core/discovery/types.ts';
import { candidateFromConfig } from '@applypilot/core/ranking/score.ts';
import { decodeIndex, type IndexFile, type Job } from '@applypilot/web/src/shared.ts';
import { scoredJob } from '../src/feed.ts';
import { indexRaw, INDEX_KEY, rawFromDetail, SITE, type Detail } from '../src/index-feed.ts';
import { getApplications, getJobs, KEYS, type KV, type StoredJob } from '../src/store.ts';

/**
 * Test-only: puts jobs from a (mock) site index into storage the way the extension's old job feed did, so the
 * fill tests start from stored, scored jobs. The extension itself no longer finds jobs; the website does.
 */
/** New jobs whose full text is fetched per refresh, newest first; the rest wait for the next refresh. */
export const MAX_NEW_PER_REFRESH = 40;

export interface FeedResult {
  newJobs: number;
  kept: number;
  closed: number;
  /** What the search looked at, so an empty result can say why. */
  stats: { companies: number; postings: number; otherTitles: number; otherPlaces: number };
  /** New jobs scored as strong matches (80+), for the daily alert. */
  newStrong: Array<{ id: string; title: string; company: string }>;
  errors: Array<{ company: string; error: string }>;
  at: string;
  /** Index jobs fetched once and set aside (not hers after all, or the same as a board job): not fetched again. */
  indexSkipped?: string[];
}

/** Called before each company is read, for a progress line ("Reading Stripe, 3 of 8"). */
export type FeedProgress = (company: string, index: number, total: number) => void;

export async function refreshFeed(kv: KV, config: BotConfig, http: PoliteHttp, now = new Date(), onProgress?: FeedProgress): Promise<FeedResult> {
  const at = now.toISOString();
  const before = await getJobs(kv);
  const titles = titleMatcher(config.targets);
  const candidate = candidateFromConfig(config);
  const result: FeedResult = { newJobs: 0, kept: 0, closed: 0, newStrong: [], errors: [], at, stats: { companies: 0, postings: 0, otherTitles: 0, otherPlaces: 0 } };

  // Work out what changed without touching storage: a refresh takes a while, and the person may dismiss a job,
  // record an application or delete everything meanwhile. Their changes win (merged below).
  const found = new Map<string, Omit<StoredJob, 'status' | 'firstSeenAt'>>();
  const close = new Set<string>(); // gone from its company's board
  const drop = new Set<string>(); // no longer one of theirs: company removed, or title/area no longer matches
  // Only the shared list: jobs from companies named in an older version are dropped.
  const configured = new Set([INDEX_KEY]);
  for (const j of Object.values(before)) if (!configured.has(j.employerKey)) drop.add(j.id);
  const seenKeys = new Map<string, string>();

  // The shared index last, so a job also read from its company's own board keeps that record.
  onProgress?.('the shared job list', 1, 1);
  const skipped = (await kv.get<FeedResult>(KEYS.feed))?.indexSkipped ?? [];
  result.indexSkipped = skipped;
  try {
    const known = new Set([...Object.values(before).filter((j) => j.employerKey === INDEX_KEY).map((j) => j.id), ...skipped]);
    const idx = await readIndex(http, config, titles, known);
    const setAside = [...skipped, ...idx.rejected];
    result.stats.postings += idx.postings;
    result.stats.otherTitles += idx.otherTitles;
    result.stats.otherPlaces += idx.otherPlaces;
    for (const job of idx.fetched) {
      const id = `${INDEX_KEY}:${job.sourceJobId}`;
      if (seenKeys.has(job.dedupeKey)) {
        setAside.push(id);
        continue;
      }
      seenKeys.set(job.dedupeKey, id);
      found.set(id, scoredJob(job, id, INDEX_KEY, at, config, candidate));
    }
    for (const j of Object.values(before)) {
      if (j.employerKey !== INDEX_KEY || idx.matching.has(j.id)) continue;
      if (idx.all.has(j.id)) {
        // Still listed, no longer matches their titles or area. A job they picked on the website stays.
        if (!j.fromSite) drop.add(j.id);
      }
      else close.add(j.id); // gone from the list
    }
    result.indexSkipped = [...new Set(setAside)].filter((id) => idx.all.has(id));
  } catch (err) {
    // The list couldn't be read: index jobs stay as they were.
    result.errors.push({ company: 'the shared job list', error: (err as Error).message.slice(0, 160) });
  }

  // Merge into what is stored now, not what was stored when the refresh began.
  if (!(await kv.get(KEYS.setup))) return result; // everything was deleted meanwhile: write nothing back
  const jobs = await getJobs(kv);
  const applied = await getApplications(kv);
  for (const [id, f] of found) {
    const prev = jobs[id];
    const status = applied[id] ? 'applied' : prev && prev.status !== 'closed' ? prev.status : 'new';
    jobs[id] = { ...f, firstSeenAt: prev?.firstSeenAt ?? at, status };
    if (prev) result.kept++;
    else {
      result.newJobs++;
      if (f.ranking.decision === 'auto' && status === 'new') result.newStrong.push({ id, title: f.title, company: f.company });
    }
  }
  for (const id of close) {
    if (jobs[id]?.status === 'new' && !found.has(id)) {
      jobs[id]!.status = 'closed';
      result.closed++;
    }
  }
  // Jobs that aren't theirs any more go, unless the person acted on them (dismissed or applied).
  for (const id of drop) if (jobs[id]?.status === 'new' || jobs[id]?.status === 'closed') delete jobs[id];
  await kv.set(KEYS.jobs, jobs);
  await kv.set(KEYS.feed, result);
  return result;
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
