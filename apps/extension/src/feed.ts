import type { BotConfig } from '@applypilot/core/config/types.ts';
import { HttpError, type PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { titleMatcher } from '@applypilot/core/discovery/normalize.ts';
import { normalizeJob } from '@applypilot/core/discovery/normalize-job.ts';
import { annualPay, parsePay, workplaceOf } from '@applypilot/core/discovery/pay.ts';
import { fetchAshby } from '@applypilot/core/discovery/sources/ashby.ts';
import { fetchGreenhouse } from '@applypilot/core/discovery/sources/greenhouse.ts';
import { fetchLever } from '@applypilot/core/discovery/sources/lever.ts';
import { readWorkday } from '@applypilot/core/discovery/sources/workday.ts';
import type { NormalizedJob, RawJob, SourceContext } from '@applypilot/core/discovery/types.ts';
import { candidateFromConfig, rankJob } from '@applypilot/core/ranking/score.ts';
import { getApplications, getJobs, KEYS, type KV, type StoredJob } from './store.ts';
import { INDEX_KEY, readIndex } from './index-feed.ts';

/**
 * The job feed: the shared job index the website is built from (index-feed.ts), plus any companies the person
 * named, read from their public Greenhouse, Lever or Ashby board or their Workday career site. It
 * keeps jobs whose title matches their target titles and whose location fits (their area, or US remote if
 * they want it), and scores each 0-100 against their resume with the core rules. Jobs that disappear from a
 * board are marked closed; jobs the person dismissed or applied to keep that status.
 */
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

/** A job as stored, scored 0-100 against the person's resume with the core rules (status and first-seen date aside). */
export function scoredJob(job: NormalizedJob, id: string, key: string, at: string, config: BotConfig, candidate = candidateFromConfig(config)): Omit<StoredJob, 'status' | 'firstSeenAt'> {
  const ranking = rankJob(
    { title: job.title, company: job.company, descriptionText: job.descriptionText, locationFit: job.locationFit, locationRaw: job.locations.join('; '), yearsMin: job.yearsMin },
    candidate,
    config,
  );
  return { ...job, id, employerKey: key, lastSeenAt: at, ranking, pay: parsePay(job.descriptionText), workplace: workplaceOf(job.locations, job.descriptionText) };
}

const FETCH = { greenhouse: fetchGreenhouse, lever: fetchLever, ashby: fetchAshby } as const;

export const employerKey = (e: { ats: string; board?: string | undefined; workday?: { host: string; site: string } | undefined }) =>
  e.ats === 'workday' && e.workday ? `workday:${e.workday.host}/${e.workday.site}` : `${e.ats}:${e.board ?? ''}`;

/** Reads one named company. `complete` is false when the read stopped at a limit, so unseen jobs aren't closed. */
async function readEmployer(employer: BotConfig['targets']['employers'][number], ctx: SourceContext, before: Record<string, StoredJob>, now: Date): Promise<{ raws: RawJob[]; complete: boolean }> {
  if (employer.ats === 'workday') {
    const r = await readWorkday(employer, ctx, {
      now,
      // A job read before isn't opened again: its stored text, places and date are reused.
      known: (sourceJobId) => {
        const j = before[`workday:${sourceJobId}`];
        return j && j.descriptionText ? { descriptionText: j.descriptionText, locations: j.locations, postedAt: j.postedAt } : undefined;
      },
    });
    return { raws: r.jobs, complete: r.complete };
  }
  return { raws: await FETCH[employer.ats as keyof typeof FETCH](employer, ctx), complete: true };
}
const READABLE = new Set([...Object.keys(FETCH), 'workday']);

/** Called before each company is read, for a progress line ("Reading Stripe, 3 of 8"). */
export type FeedProgress = (company: string, index: number, total: number) => void;

export async function refreshFeed(kv: KV, config: BotConfig, http: PoliteHttp, now = new Date(), onProgress?: FeedProgress): Promise<FeedResult> {
  const at = now.toISOString();
  const before = await getJobs(kv);
  const titles = titleMatcher(config.targets);
  const candidate = candidateFromConfig(config);
  const ctx: SourceContext = { http, searchTerms: config.targets.search_terms, titleLooksRelevant: titles.looksRelevant };
  const result: FeedResult = { newJobs: 0, kept: 0, closed: 0, newStrong: [], errors: [], at, stats: { companies: 0, postings: 0, otherTitles: 0, otherPlaces: 0 } };

  // Work out what changed without touching storage: a refresh takes a while, and the person may dismiss a job,
  // record an application or delete everything meanwhile. Their changes win (merged below).
  const found = new Map<string, Omit<StoredJob, 'status' | 'firstSeenAt'>>();
  const close = new Set<string>(); // gone from its company's board
  const drop = new Set<string>(); // no longer one of theirs: company removed, or title/area no longer matches
  const configured = new Set([...config.targets.employers.map(employerKey), INDEX_KEY]);
  for (const j of Object.values(before)) if (!configured.has(j.employerKey)) drop.add(j.id);
  const seenKeys = new Map<string, string>();

  const readable = config.targets.employers.filter((e) => READABLE.has(e.ats));
  for (const [i, employer] of readable.entries()) {
    onProgress?.(employer.name, i + 1, readable.length + 1);
    const key = employerKey(employer);
    let raws: RawJob[];
    let complete: boolean;
    try {
      ({ raws, complete } = await readEmployer(employer, ctx, before, now));
    } catch (err) {
      result.errors.push({ company: employer.name, error: (err as Error).message.slice(0, 160) });
      // A board that no longer exists closes its jobs; any other error leaves them as they were.
      if (err instanceof HttpError && err.status === 404) for (const j of Object.values(before)) if (j.employerKey === key) close.add(j.id);
      continue;
    }
    result.stats.companies++;
    result.stats.postings += raws.length;
    const onBoard = new Set<string>();
    for (const raw of raws) {
      const id = `${raw.source}:${raw.sourceJobId}`;
      onBoard.add(id);
      // One malformed posting (no title, no text) must not break the feed for every company.
      if (typeof raw.title !== 'string' || !raw.title.trim() || !Array.isArray(raw.locations)) continue;
      raw.descriptionText = typeof raw.descriptionText === 'string' ? raw.descriptionText : '';
      const job = normalizeJob(raw, config);
      if (!titles.matches(raw.title, raw.descriptionText) || job.locationFit === 'other') {
        if (!titles.matches(raw.title, raw.descriptionText)) result.stats.otherTitles++;
        else result.stats.otherPlaces++;
        drop.add(id);
        continue;
      }
      const dup = seenKeys.get(job.dedupeKey);
      if (dup && dup !== id) continue; // the same role posted twice
      seenKeys.set(job.dedupeKey, id);
      found.set(id, scoredJob(job, id, key, at, config, candidate));
    }
    if (complete) for (const j of Object.values(before)) if (j.employerKey === key && !onBoard.has(j.id)) close.add(j.id);
  }

  // The shared index last, so a job also read from its company's own board keeps that record.
  onProgress?.('the shared job list', readable.length + 1, readable.length + 1);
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

/** Jobs to show, best first: open ones before dismissed, closed last. */
export function sortedJobs(jobs: Record<string, StoredJob>): StoredJob[] {
  const order = { new: 0, applied: 1, dismissed: 2, closed: 3 } as const;
  return Object.values(jobs).sort((a, b) => order[a.status] - order[b.status] || b.ranking.score - a.ranking.score || b.firstSeenAt.localeCompare(a.firstSeenAt));
}

export async function setJobStatus(kv: KV, id: string, status: 'new' | 'dismissed'): Promise<void> {
  const jobs = await getJobs(kv);
  const job = jobs[id];
  if (!job) throw new Error('That job is no longer in your list');
  if (job.status === 'applied') throw new Error('You already applied to this job');
  job.status = status;
  await kv.set(KEYS.jobs, jobs);
}

// ---------------------------------------------------------------- browsing: filters and sorting
export interface JobFilters {
  /** Only jobs posted within this many days (0 = any time). */
  postedWithinDays: 0 | 1 | 7 | 30;
  workplace: 'any' | 'remote' | 'hybrid' | 'onsite';
  minScore: 0 | 60 | 80;
  sort: 'match' | 'newest' | 'pay';
  /** Hide jobs she dismissed or that closed. */
  openOnly: boolean;
}
export const DEFAULT_FILTERS: JobFilters = { postedWithinDays: 0, workplace: 'any', minScore: 0, sort: 'match', openOnly: true };

const DAY = 86_400_000;
export const isFresh = (j: StoredJob, now = Date.now()) => now - Date.parse(j.postedAt ?? j.firstSeenAt) <= DAY;

export function browseJobs(jobs: Record<string, StoredJob>, f: JobFilters, now = Date.now()): StoredJob[] {
  const posted = (j: StoredJob) => Date.parse(j.postedAt ?? j.firstSeenAt);
  const list = sortedJobs(jobs).filter(
    (j) =>
      (!f.openOnly || j.status === 'new' || j.status === 'applied') &&
      (f.postedWithinDays === 0 || now - posted(j) <= f.postedWithinDays * DAY) &&
      (f.workplace === 'any' || j.workplace === f.workplace) &&
      j.ranking.score >= f.minScore,
  );
  if (f.sort === 'newest') list.sort((a, b) => posted(b) - posted(a));
  if (f.sort === 'pay') list.sort((a, b) => annualPay(b.pay) - annualPay(a.pay) || b.ranking.score - a.ranking.score);
  return list;
}
