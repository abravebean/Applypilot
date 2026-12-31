import { createHash } from 'node:crypto';
import { HttpError, networkErrorText, type PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { extractYearsRequired } from '@applypilot/core/discovery/normalize.ts';
import { parsePay } from '@applypilot/core/discovery/pay.ts';
import { postingSkills } from '@applypilot/core/ranking/score.ts';
import { STATE_NAMES } from '@applypilot/core/config/states.ts';
import { countryOf, fieldOf, jobId, levelOf, nameFromSlug, settleWorkplace, statesIn, taggedWorkplace, workplaceFrom } from './classify.ts';
import { sameJobKey } from './dedupe.ts';
import { employerSite } from './employer-sites.ts';
import { readable } from './readable.ts';
import type { Robots } from './robots.ts';
import { greenhouseForm, greenhouseJobId, type GreenhouseForm } from './sources/forms.ts';
import { appliTrackList } from './sources/applitrack.ts';
import { hostOf, oracleList, PAGES_A_VISIT, READERS } from './sources/index.ts';
import { MAX_AGE_DAYS } from './store.ts';
import type { UsajobsKey } from './sources/usajobs.ts';
import { trustedUrl, untrustedReason } from './trust.ts';
import { seedKey, type BoardRead, type BoardState, type ClosedJob, type Exclusions, type IndexedJob, type Seed, type WasJob } from './types.ts';

export const MAX_DESCRIPTION = 8000;
/** How much of a long posting's cut end is kept, for the lines that decide whether to apply. */
const MAX_KEPT_END = 1500;
/** Pay, visa, clearance and schooling lines. Employers often put these last, after the benefits. */
const DECIDES = /\$\s?\d|\bsponsor|\bvisas?\b|\bclearance\b|\bcitizen|\bU\.?S\.? persons?\b|\bdegree\b|\bdiploma\b|\bGED\b|\byears?(?: of)? (?:[a-z]+ )?experience\b/i;

/** A posting's text at the length the index stores: the start, then the deciding lines of what was cut, word for word. */
export function storedDescription(full: string): string {
  if (full.length <= MAX_DESCRIPTION) return full;
  // Cut between words, so a number or a word is never left half-written.
  const cut = full.lastIndexOf(' ', MAX_DESCRIPTION);
  const at = cut > MAX_DESCRIPTION - 200 ? cut : MAX_DESCRIPTION;
  const kept: string[] = [];
  let room = MAX_KEPT_END;
  for (const line of full.slice(at).split('\n').map((l) => l.trim())) {
    // A paragraph is kept by its sentences.
    const parts = line.length > 400 ? line.split(/(?<=[.!?])\s+(?=[A-Z])/) : [line];
    for (const part of parts) {
      if (part.length > 600 || part.length > room || !DECIDES.test(part)) continue;
      kept.push(part);
      room -= part.length;
    }
  }
  return [`${full.slice(0, at)}…`, ...kept].join('\n');
}

export interface StateStore {
  readBoard(key: string): Promise<BoardState | null>;
  writeBoard(state: BoardState): Promise<void>;
}

export interface CrawlOptions {
  seeds: Seed[];
  store: StateStore;
  http: PoliteHttp;
  robots: Robots;
  now: Date;
  /** Stop starting new boards after this many ms; boards not reached keep yesterday's jobs. */
  budgetMs: number;
  /** Parallel readers per host. */
  workersPerHost?: Partial<Record<string, number>>;
  log?: (line: string) => void;
  clock?: () => number;
  exclusions?: Exclusions;
  usajobsKey?: UsajobsKey;
}

export interface CrawlReport {
  day: string;
  boardsPlanned: number;
  boardsRead: number;
  boardsFailed: number;
  boardsGone: number;
  boardsBlockedByRobots: number;
  boardsBackedOff: number;
  /** Not read this run (time budget, rate limits, network or robots.txt trouble); their jobs are kept. */
  boardsNotReached: number;
  boardsTruncated: number;
  boardsExcluded: number;
  jobsSeen: number;
  /** Postings left out: off-board links, template postings, scam asks. */
  jobsFiltered: number;
  newJobs: number;
  requests: number;
  rateLimited: string[];
  elapsedMs: number;
  /** The same counts per job-board system (greenhouse, bamboohr, ...), so a night's log shows which systems were reached. */
  bySource: Record<string, SourceCounts>;
}

export interface SourceCounts {
  planned: number;
  read: number;
  notReached: number;
  gone: number;
  failed: number;
  blockedByRobots: number;
  /** On systems whose list has no text: job pages read tonight, and jobs on the boards read that still wait for theirs. */
  pagesRead?: number;
  pagesWaiting?: number;
  /** Greenhouse: forms whose questions were asked for tonight, and jobs still waiting for that. */
  formsRead?: number;
  formsWaiting?: number;
}

const DAY = 86_400_000;
export const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** Boards that keep failing are retried after 1, 2, 4 … up to 30 days instead of every run. */
export function backedOff(state: BoardState | null, today: string): boolean {
  const e = state?.lastError;
  if (!e) return false;
  const wait = Math.min(30, 2 ** Math.max(0, e.count - 1));
  return (Date.parse(today) - Date.parse(e.day)) / DAY < wait;
}

/**
 * Lists read a second time by the day's later crawl, so a job posted on a workday's morning shows that evening and not
 * the next day, and one closed by then is gone. Only systems that answer a whole board with one request, over an API
 * made for listing jobs.
 */
const TWICE_A_DAY: ReadonlySet<string> = new Set(['greenhouse', 'lever', 'ashby']);
const AGAIN_AFTER_HOURS = 8;
const worthAgain = (state: BoardState, now: Date): boolean =>
  TWICE_A_DAY.has(state.seed.ats) && state.readAt !== undefined && now.getTime() - Date.parse(state.readAt) >= AGAIN_AFTER_HOURS * 3_600_000;

/** Typed where a place was asked for, and naming none: "-", "BLANK", "Any, Any (hybrid)". */
const NOTHING = /^(?:[-–—._*]+|blank|n\/a|any|tbd|tba|none|null|undefined|unspecified|not specified)(?:\s*\((?:hybrid|remote|onsite)\))?$/i;

/** "San Carlos, California, California, United States" → "San Carlos, California, United States"; trims stray spaces. */
export function cleanLocation(raw: string): string {
  // Several places in one line are each cleaned: "Houston, TX, US; Dallas, TX, US" names Texas twice for a reason.
  if (raw.includes(';')) return [...new Set(raw.split(';').map(cleanLocation).filter(Boolean))].join('; ');
  // A TV station's name before its city: "WPMT-TV Harrisburg".
  raw = raw.replace(/^[KW][A-Z]{2,3}(?:[- ](?:TV|AM|FM))+ (?=\p{Lu})/u, '');
  // Some boards add the map point: "Nashville, TN 37201", then "36.164952659" and "-86.77738413".
  const parts = raw.replace(/(?<![\w.])-?\d{1,3}\.\d{4,}(?![\w.])/g, '').split(',').map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const out: string[] = [];
  for (const p of parts) {
    if (NOTHING.test(p) || (parts.length === 1 && /^(?:other|na)(?:\s*\(hybrid\))?$/i.test(p))) continue;
    const prev = out[out.length - 1];
    // The city and the state of New York share their name; dropping one would leave only the state.
    if (p === 'New York' && out.length === 1 && prev === 'New York') { out.push('NY'); continue; }
    // A part said again anywhere ("San Mateo, California, United States, California, United States").
    if (out.some((o) => o.toLowerCase() === p.toLowerCase())) continue;
    // "CA, California": a state code followed by its own name says it twice.
    if (prev && STATE_NAMES[prev.toUpperCase()]?.toLowerCase() === p.toLowerCase()) continue;
    out.push(p);
  }
  return out.join(', ');
}

/** The job's own page was read on some night (even one that turned out to hold no text). */
const hasDetail = (j: IndexedJob) => j.pageRead !== undefined;

/**
 * Job pages read before this day are read once more, when nothing else waits, for jobs still shown whose page says more than was
 * kept: BambooHR and JazzHR whether a job is entry level (when its title doesn't say), Paylocity where its lines end
 * ("Senior TechnicianLocation: Raleigh"). Can go when no job is older.
 */
const PAGES_BETTER_SINCE = '2026-12-27';
const GLUED = /[a-z]{3}(?:[!?:)][A-Z][a-z]|(?=(?:Work|Job|Pay|Location|Schedule|Hours|Shift|Salary|Benefits|Responsibilities|Requirements|Qualifications|Position|Summary|FLSA|Reports|Department|Compensation)(?: [A-Za-z]{1,12}){0,2}:))/;
const pageSaysMore = (j: IndexedJob, today: string): boolean =>
  today >= PAGES_BETTER_SINCE && (j.pageRead ?? today) < PAGES_BETTER_SINCE && (j.ats === 'paylocity' ? GLUED.test(j.description) : j.level === 'mid') && !((j.postedAt ?? today).slice(0, 10) < isoDay(new Date(Date.parse(today) - MAX_AGE_DAYS * DAY)));

/** Of the jobs on a board whose list has no text: pages read today, and jobs someone could see that still wait for theirs. */
function pagesOf(jobs: readonly IndexedJob[], today: string): { read: number; waiting: number } {
  const oldest = isoDay(new Date(Date.parse(today) - MAX_AGE_DAYS * DAY));
  const waits = (j: IndexedJob) => j.ats in PAGES_A_VISIT && !hasDetail(j) && !j.description && j.country !== 'intl' && !((j.postedAt ?? j.olderThan ?? today).slice(0, 10) < oldest);
  return { read: jobs.filter((j) => j.pageRead === today).length, waiting: jobs.filter(waits).length };
}

/** Forms asked for on one turn of a board, so a board is saved now and then. */
const FORMS_A_TURN = 50;

/** Greenhouse jobs the site shows whose form hasn't been asked for yet, newest first. Its job list leaves the questions out. */
function formsWaiting(jobs: readonly IndexedJob[], today: string): IndexedJob[] {
  const oldest = isoDay(new Date(Date.parse(today) - MAX_AGE_DAYS * DAY));
  return jobs
    .filter((j) => j.ats === 'greenhouse' && !j.formRead && j.country !== 'intl' && (j.postedAt ?? j.firstSeen).slice(0, 10) >= oldest && greenhouseJobId(j.url))
    .sort((a, b) => (b.postedAt ?? '').localeCompare(a.postedAt ?? ''));
}

/** The earlier of two posting days: an employer that puts a new date on a job still open doesn't make it a new job. */
const earlier = (day: string | null, before: string | null | undefined): string | null => (day && before ? (before < day ? before : day) : (day ?? before ?? null));

/** Days after a careers site's first read in which its "posted today" is not believed. */
const SITE_FILLS = 7;
/**
 * The posting day an employer's own site gives. Some put today's date on whatever changed that day: on Dec 25, 2026 a
 * third of Lowe's and Merck's jobs, and most of Honda's, were "posted" on Christmas Day. So a day never moves later, and
 * while many of its jobs are read for the first time, "today" and "yesterday" say nothing.
 */
function sitePostedAt(day: string | null, old: IndexedJob | undefined, since: string | null | undefined, today: string, filling: boolean): string | null {
  const recent = (from: string | null | undefined, days: number) => from !== undefined && from !== null && Date.parse(today) - Date.parse(from.slice(0, 10)) <= days * DAY;
  if (old) return old.postedAt && (!day || old.postedAt < day) ? old.postedAt : recent(day, 1) ? old.postedAt : day;
  return recent(day, 1) && (filling || !since || recent(since, SITE_FILLS)) ? null : day;
}

/** Turns one board's postings into index records, keeping first-seen dates from the last run. */
export function indexPostings(seed: Seed, read: BoardRead, prev: BoardState | null, today: string): { company: string; jobs: IndexedJob[]; newCount: number; filtered: number; closed: ClosedJob[] } {
  const key = seedKey(seed);
  const filling = read.filling === true;
  const company = (read.company || seed.name || prev?.company || nameFromSlug(seed.slug.split('/')[0]!)).trim();
  const before = new Map((prev?.jobs ?? []).map((j) => [j.id, j]));
  const seen = new Set<string>();
  const jobs: IndexedJob[] = [];
  const order = new Map<IndexedJob, number>();
  let newCount = 0;
  let filtered = 0;
  // A board that listed nothing last time (an outage, a short 404) and now lists many has come back: its jobs
  // are not all new today, so they get no date rather than a wrong one.
  const cameBack = Boolean(prev?.since) && prev!.jobs.length === 0 && read.postings.length >= 5;
  for (const p of read.postings) {
    const title = p.title?.trim();
    if (!title || !p.url) continue;
    const id = jobId(key, p.sourceJobId);
    if (seen.has(id)) continue;
    const old = before.get(id);
    // Off-board links, template postings and scam asks never reach the index. A board whose list has no text would
    // offer the same posting again tomorrow, looking clean: that one is kept, and hidden by what it says (isLive).
    const untrusted = untrustedReason(seed, p);
    if (untrusted && !(p.listOnly === false && (untrusted === 'scam' || untrusted === 'survey' || untrusted === 'unpaid'))) {
      filtered++;
      continue;
    }
    seen.add(id);
    // A job is really new only if the board had been read before and didn't list it then.
    // An employer's own site is read over several days, so there a job not seen before may be an old one.
    const reallyNew = !old && Boolean(prev?.since) && !cameBack && seed.ats !== 'site';
    if (reallyNew) newCount++;
    const locations = p.locations.map(cleanLocation).filter(Boolean);
    // Only the list was read tonight: what the job's own page said on an earlier night still stands.
    const read = p.listOnly && old && old.title === title && hasDetail(old) ? old : null;
    const form = p.form ?? old?.form;
    const text = read ? '' : readable(p.description);
    const description = read?.description ?? storedDescription(text);
    // Pay and years are read from the whole posting, not the stored part.
    const pay = read ? read.pay : (p.pay ?? parsePay(`${title}\n${text}`));
    const told = p.told ?? (read ? read.told : taggedWorkplace(p.description));
    jobs.push({
      id,
      board: key,
      ats: seed.ats,
      company: p.company?.trim() || company,
      title,
      locations,
      states: [...new Set(locations.flatMap(statesIn))].sort(),
      country: countryOf(locations),
      workplace: settleWorkplace(title, description, workplaceFrom(locations, description, p.remote, told)),
      ...(told ? { told } : {}),
      ...((p.starter ?? read?.starter) ? { starter: true as const } : {}),
      field: fieldOf(title),
      level: levelOf(title),
      pay: pay ? { min: pay.min, max: pay.max, period: pay.period } : null,
      ...(p.workType?.trim() ? { workType: p.workType.trim().slice(0, 60) } : {}),
      ...(p.opening ? { opening: p.opening } : {}),
      yearsMin: read ? read.yearsMin : extractYearsRequired(text),
      skills: postingSkills(title, description, p.company?.trim() || company),
      description,
      url: trustedUrl(seed, p)!,
      postedAt: seed.ats === 'site' ? sitePostedAt(p.postedAt, old, prev?.since, today, filling) : earlier(p.postedAt, old?.postedAt),
      firstSeen: old?.firstSeen ?? today,
      firstSeenIsNew: old ? Boolean(old.firstSeenIsNew) : reallyNew,
      lastSeen: today,
      ...(form ? { form } : {}),
      ...(old?.formRead ? { formRead: old.formRead } : {}),
      ...(p.numbered ? { numbered: p.numbered } : {}),
      ...(p.listOnly === false ? { pageRead: today } : read ? { pageRead: read.pageRead } : {}),
    });
    if (p.order) order.set(jobs.at(-1)!, p.order);
  }
  // From the newest number down: a job with no date yet is at least as old as the oldest one numbered after it.
  let oldest: string | undefined;
  for (const [j] of [...order].sort((a, b) => b[1] - a[1])) {
    if (j.postedAt) oldest = !oldest || j.postedAt < oldest ? j.postedAt : oldest;
    else if (oldest && !hasDetail(j)) j.olderThan = oldest;
  }
  // A capped read (Workday and SmartRecruiters stop after a set number of pages) didn't reach every job:
  // jobs it didn't cover stay as they were, aging out after STALE_DAYS if the board really dropped them, unless their own page says so.
  if (read.truncated) for (const old of prev?.jobs ?? []) if (!seen.has(old.id) && !read.gone?.has(old.id)) jobs.push(old);
  return { company, jobs, newCount, filtered, closed: noteReposts(jobs, prev, today, read.truncated ? (read.gone ?? new Set()) : null, new Set((read.tooOld ?? []).map((x) => jobId(key, x)))) };
}

/** A job put up again within this many days of coming down is the same opening again. */
export const REPOST_DAYS = 30;
/** One board's memory of closed jobs, newest first. */
const CLOSED_KEPT = 500;
/** A board that puts most of its jobs up again on one night has moved or been reset: that says nothing about the jobs. */
const RESET = { jobs: 5, share: 0.5 };

const repostKey = (j: Pick<IndexedJob, 'company' | 'title' | 'locations'>) => createHash('sha256').update(sameJobKey(j)).digest('hex').slice(0, 12);

/** A few places say enough about a job that is gone. */
const wasJob = (j: IndexedJob): WasJob => ({ company: j.company, title: j.title, locations: j.locations.slice(0, 3), field: j.field, workplace: j.workplace, country: j.country });

/**
 * Marks the jobs that are an earlier one put up again (same title and places, a new posting), and returns the jobs
 * that left the board lately, to compare the next reads with. A second opening next to one still listed is no repost.
 */
function noteReposts(jobs: IndexedJob[], prev: BoardState | null, today: string, onlyGone: ReadonlySet<string> | null, tooOld: ReadonlySet<string>): ClosedJob[] {
  const before = new Map((prev?.jobs ?? []).map((j) => [j.id, j]));
  // Too old to show, but still on the board: not closed, so a second opening like it is no repost.
  const now = new Set([...jobs.map((j) => j.id), ...tooOld]);
  for (const j of jobs) {
    const times = before.get(j.id)?.reposted;
    if (times) j.reposted = times;
  }
  const recent = (prev?.closed ?? []).filter((c) => !now.has(c.id) && (Date.parse(today) - Date.parse(c.lastSeen)) / DAY <= REPOST_DAYS);
  // A read that stopped early can't tell a closed job from one it didn't reach: only those asked about count.
  const left = [...before.values()].filter((j) => !now.has(j.id) && (!onlyGone || onlyGone.has(j.id))).map((j): ClosedJob => ({ id: j.id, key: repostKey(j), lastSeen: j.lastSeen, ...(j.reposted ? { reposted: j.reposted } : {}), ...(j.country !== 'intl' ? { was: wasJob(j) } : {}) }));
  const closed = [...left, ...recent];
  const byKey = new Map<string, ClosedJob[]>();
  for (const c of closed) byKey.set(c.key, [...(byKey.get(c.key) ?? []), c]);
  const again: Array<[IndexedJob, ClosedJob]> = [];
  if (byKey.size) {
    const fresh = jobs.filter((j) => !before.has(j.id) && j.firstSeenIsNew && j.firstSeen === today);
    for (const j of fresh) {
      const was = byKey.get(repostKey(j))?.shift();
      if (was) again.push([j, was]);
    }
  }
  const reset = again.length >= RESET.jobs && again.length >= before.size * RESET.share;
  if (!reset) for (const [j, was] of again) j.reposted = (was.reposted ?? 0) + 1;
  const used = new Set(again.map(([, was]) => was.id));
  return closed.filter((c) => !used.has(c.id)).slice(0, CLOSED_KEPT);
}

/** The first URL a reader requests, checked against robots.txt before reading. */
export function probeUrl(seed: Seed): string {
  const s = encodeURIComponent(seed.slug);
  switch (seed.ats) {
    case 'greenhouse':
      return `https://boards-api.greenhouse.io/v1/boards/${s}/jobs?content=true`;
    case 'lever':
      return `https://api.lever.co/v0/postings/${s}?mode=json`;
    case 'ashby':
      return `https://api.ashbyhq.com/posting-api/job-board/${s}?includeCompensation=true`;
    case 'smartrecruiters':
      return `https://api.smartrecruiters.com/v1/companies/${s}/postings?limit=100&offset=0`;
    case 'workable':
      return `https://apply.workable.com/api/v1/widget/accounts/${s}?details=true`;
    case 'recruitee':
      return `https://${s}.recruitee.com/api/offers/`;
    case 'bamboohr':
      return `https://${s}.bamboohr.com/careers/list`;
    case 'breezy':
      return `https://${s}.breezy.hr/json`;
    case 'personio':
      return `https://${seed.host ?? `${s}.jobs.personio.de`}/xml`;
    case 'gem':
      return `https://api.gem.com/job_board/v0/${s}/job_posts/`;
    case 'teamtailor':
      return `https://${s}.teamtailor.com/jobs.rss`;
    case 'jazzhr':
      return `https://${s}.applytojob.com/apply`;
    case 'hireology':
      return `https://api.hireology.com/v2/public/careers/${s}?page_size=100&page=1`;
    case 'paylocity':
      return `https://recruiting.paylocity.com/recruiting/jobs/All/${s}`;
    case 'oracle':
      return oracleList(seed.slug, seed.sites?.[0] ?? 'CX_1');
    case 'isolved':
      return `https://${seed.host}/jobs/`;
    case 'applitrack':
      return appliTrackList(seed.slug);
    case 'site':
      return employerSite(seed.slug)?.sitemap ?? `https://${seed.slug}/sitemap.xml`;
    case 'usajobs':
      return 'https://data.usajobs.gov/api/search';
    case 'workday': {
      const [tenant, site] = seed.slug.split('/') as [string, string];
      return `https://${seed.host}/wday/cxs/${encodeURIComponent(tenant)}/${encodeURIComponent(site)}/jobs`;
    }
  }
}

export async function crawl(opts: CrawlOptions): Promise<CrawlReport> {
  const clock = opts.clock ?? Date.now;
  const start = clock();
  const deadline = start + opts.budgetMs;
  const today = isoDay(opts.now);
  const log = opts.log ?? (() => {});
  const report: CrawlReport = {
    day: today,
    boardsPlanned: 0,
    boardsRead: 0,
    boardsFailed: 0,
    boardsGone: 0,
    boardsBlockedByRobots: 0,
    boardsBackedOff: 0,
    boardsNotReached: 0,
    boardsTruncated: 0,
    boardsExcluded: 0,
    jobsSeen: 0,
    jobsFiltered: 0,
    newJobs: 0,
    requests: 0,
    rateLimited: [],
    elapsedMs: 0,
    bySource: {},
  };
  const count = (ats: string): SourceCounts => (report.bySource[ats] ??= { planned: 0, read: 0, notReached: 0, gone: 0, failed: 0, blockedByRobots: 0 });

  // Oldest-read boards first, so a run that runs out of time picks up tomorrow where it stopped.
  // Only the day is kept here: all the saved boards together are larger than the memory (it ran out on Dec 24, 2026).
  const planned: Array<{ seed: Seed; lastRead: string; more?: () => Promise<void> }> = [];
  /** Read earlier today, with forms still to ask for. */
  const formsOnly: Array<{ seed: Seed; waiting: number }> = [];
  const unique = new Map(opts.seeds.map((s) => [seedKey(s), s]));
  for (const seed of unique.values()) {
    const prev = await opts.store.readBoard(seedKey(seed));
    if (backedOff(prev, today)) {
      report.boardsBackedOff++;
      continue;
    }
    // Read earlier today: a second look, after all the others, only at a board with job pages left to read or a list that costs one request.
    if (prev?.lastRead === today && !pagesOf(prev.jobs, today).waiting && !worthAgain(prev, opts.now)) {
      const waiting = formsWaiting(prev.jobs, today).length;
      if (waiting) formsOnly.push({ seed, waiting });
      continue;
    }
    planned.push({ seed, lastRead: prev?.lastRead ?? '' });
  }
  planned.sort((a, b) => a.lastRead.localeCompare(b.lastRead));
  report.boardsPlanned = planned.length;
  for (const p of planned) count(p.seed.ats).planned++;

  const byHost = new Map<string, typeof planned>();
  for (const p of planned) {
    const h = hostOf(p.seed);
    if (!byHost.has(h)) byHost.set(h, []);
    byHost.get(h)!.push(p);
  }

  /** After every list is read: how long the forms of one board's jobs are, some at a time. */
  const queueForms = (seed: Seed) => {
    const h = hostOf(seed);
    if (!byHost.has(h)) byHost.set(h, []);
    byHost.get(h)!.push({ seed, lastRead: today, more: () => readForms(seed) });
  };
  const startForms = (seed: Seed, waiting: number) => {
    if (!waiting) return;
    const c = count(seed.ats);
    c.formsRead ??= 0;
    c.formsWaiting = (c.formsWaiting ?? 0) + waiting;
    queueForms(seed);
  };
  const readForms = async (seed: Seed) => {
    // Loaded again on each turn, not held: all the boards together are larger than the memory.
    const state = await opts.store.readBoard(seedKey(seed));
    if (!state || excluded.has(state.key) || excludedCompanies.has(state.company.toLowerCase())) return;
    const waiting = formsWaiting(state.jobs, today);
    const c = count(seed.ats);
    let done = 0;
    let stopped = false;
    for (const j of waiting.slice(0, FORMS_A_TURN)) {
      const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(seed.slug)}/jobs/${greenhouseJobId(j.url)}?questions=true`;
      if (clock() > deadline || (await opts.robots.check(url)) !== 'allowed') {
        stopped = true;
        break;
      }
      try {
        const form = greenhouseForm(await opts.http.json<GreenhouseForm>(url));
        if (form) j.form = form;
      } catch (err) {
        // Closed since the list was read: its form isn't asked for again. Anything else: the next run tries.
        const status = err instanceof HttpError ? err.status : 0;
        if (status !== 404 && status !== 410) {
          stopped = true;
          break;
        }
      }
      j.formRead = today;
      done++;
    }
    if (done) await opts.store.writeBoard(state);
    c.formsRead! += done;
    c.formsWaiting! -= done;
    if (!stopped && waiting.length > done) queueForms(seed);
  };
  for (const { seed, waiting } of formsOnly) startForms(seed, waiting);

  const excluded = new Set(opts.exclusions?.boards.map((b) => b.toLowerCase()) ?? []);
  const excludedCompanies = new Set(opts.exclusions?.companies.map((c) => c.toLowerCase()) ?? []);

  const unreachableLogged = new Map<string, number>();
  const readOne = async (seed: Seed) => {
    const key = seedKey(seed);
    const prev = await opts.store.readBoard(key);
    const company = prev?.company ?? seed.name ?? nameFromSlug(seed.slug.split('/')[0]!);
    const base = { key, seed, company, lastRead: prev?.lastRead ?? null, ...(prev?.readAt ? { readAt: prev.readAt } : {}), since: prev?.since ?? null, ...(prev?.closed?.length ? { closed: prev.closed } : {}), ...(prev?.siteId ? { siteId: prev.siteId } : {}) };
    /** A real failure of this board: counted toward its back-off. */
    const fail = async (status: number | null, message: string, dropJobs: boolean) => {
      const count = (prev?.lastError?.count ?? 0) + 1;
      await opts.store.writeBoard({ ...base, lastError: { day: today, status, message: message.slice(0, 300), count }, jobs: dropJobs ? [] : (prev?.jobs ?? []) });
    };
    if (excluded.has(key) || excludedCompanies.has(company.toLowerCase())) {
      await opts.store.writeBoard({ ...base, lastError: { day: today, status: null, message: 'excluded at the employer’s request', count: 99 }, jobs: [] });
      report.boardsExcluded++;
      return;
    }
    // Its robots.txt keeps crawlers out of the API. We come with a key it gave us for reading it, which is its yes.
    const robots = seed.ats === 'usajobs' && opts.usajobsKey ? 'allowed' : await opts.robots.check(probeUrl(seed));
    if (robots === 'unreachable') {
      // Not the board's fault and nothing changed: leave its state alone and try next run.
      report.boardsNotReached++;
      count(seed.ats).notReached++;
      const host = hostOf(seed);
      const n = (unreachableLogged.get(host) ?? 0) + 1;
      unreachableLogged.set(host, n);
      if (n <= 3) log(`  ${key}: not reached (robots.txt unreadable)`);
      return;
    }
    if (robots === 'disallowed') {
      report.boardsBlockedByRobots++;
      count(seed.ats).blockedByRobots++;
      await fail(null, 'robots.txt does not allow reading this board', true);
      return;
    }
    try {
      const saved = new Map((prev?.jobs ?? []).map((j) => [j.id, j]));
      const read = await READERS[seed.ats](seed, {
        http: opts.http,
        now: opts.now,
        knownCompany: prev?.company ?? seed.name,
        siteId: prev?.siteId,
        ...(opts.usajobsKey ? { usajobsKey: opts.usajobsKey } : {}),
        known: (sourceJobId, title) => {
          const old = saved.get(jobId(key, sourceJobId));
          return old !== undefined && old.title === title.trim() && hasDetail(old);
        },
        again: (sourceJobId) => {
          const old = saved.get(jobId(key, sourceJobId));
          return old !== undefined && pageSaysMore(old, today);
        },
        savedJobs: prev?.jobs ?? [],
        saved: (sourceJobId) => saved.get(jobId(key, sourceJobId)),
        allowed: async (url) => (await opts.robots.check(url)) === 'allowed',
        later: (more, what) => {
          byHost.get(hostOf(seed))!.push({ seed, lastRead: today, more: () => readMore(more, what) });
        },
      });
      const save = async (indexed: ReturnType<typeof indexPostings>) =>
        opts.store.writeBoard({ ...base, company: indexed.company, lastRead: today, readAt: new Date(opts.now.getTime() + clock() - start).toISOString(), since: prev?.since ?? today, ...(read.siteId ? { siteId: read.siteId } : {}), lastError: null, jobs: indexed.jobs, closed: indexed.closed });
      // Two workers can be at this board at once, one reading job pages and one asking what closed: their saves take turns.
      let saving: Promise<unknown> = Promise.resolve();
      /** More job pages of a board whose list is already read: the same postings, now with more of their text. */
      const readMore = async (more: () => Promise<number>, what?: 'closed') => {
        const got = await more();
        if (!got) return;
        const turn = saving.then(async () => save(indexPostings(seed, read, await opts.store.readBoard(key), today)));
        saving = turn.catch(() => {});
        await turn;
        const c = count(seed.ats);
        if (what !== 'closed') {
          c.pagesRead = (c.pagesRead ?? 0) + got;
          c.pagesWaiting = Math.max(0, (c.pagesWaiting ?? 0) - got);
        }
        byHost.get(hostOf(seed))!.push({ seed, lastRead: today, more: () => readMore(more, what) });
      };
      const indexed = indexPostings(seed, read, prev, today);
      await save(indexed);
      startForms(seed, formsWaiting(indexed.jobs, today).length);
      if (read.truncated) {
        report.boardsTruncated++;
        log(`  ${key}: more jobs than the page cap; read the first ${read.postings.length}`);
      }
      report.boardsRead++;
      count(seed.ats).read++;
      if (read.postings.some((p) => p.listOnly !== undefined)) {
        const c = count(seed.ats);
        const pages = pagesOf(indexed.jobs, today);
        c.pagesRead = (c.pagesRead ?? 0) + pages.read - (prev?.lastRead === today ? pagesOf(prev.jobs, today).read : 0);
        c.pagesWaiting = (c.pagesWaiting ?? 0) + pages.waiting;
      }
      report.jobsSeen += indexed.jobs.length;
      report.jobsFiltered += indexed.filtered;
      report.newJobs += indexed.newCount;
    } catch (err) {
      const status = err instanceof HttpError ? err.status : null;
      const message = err instanceof HttpError ? err.message : networkErrorText(err);
      // Rate limiting and network trouble say nothing about this board: keep its state, retry next run.
      // So does a server that is down (502 to 504): in one night Gem was, and 569 employers were each put off as if their board were broken.
      if (status === 429 || (status !== null && status >= 502 && status <= 504) || !(err instanceof HttpError)) {
        report.boardsNotReached++;
        count(seed.ats).notReached++;
        log(`  ${key}: not reached (${status ?? message})`);
        return;
      }
      // 404/410: the board is gone (company moved systems or closed it); its jobs are closed too.
      const gone = status === 404 || status === 410;
      if (gone) {
        report.boardsGone++;
        count(seed.ats).gone++;
      } else {
        report.boardsFailed++;
        count(seed.ats).failed++;
      }
      await fail(status, message, gone);
      log(`  ${key}: ${gone ? 'gone' : 'failed'} (${status})`);
    }
  };

  await Promise.all(
    [...byHost.entries()].flatMap(([host, queue]) => {
      const workers = opts.workersPerHost?.[host] ?? 1;
      return Array.from({ length: workers }, async () => {
        for (;;) {
          const next = queue.shift();
          if (!next) return;
          if (clock() > deadline) {
            // A board that only had more job pages to read was reached.
            for (const q of [next, ...queue]) {
              if (q.more) continue;
              report.boardsNotReached++;
              count(q.seed.ats).notReached++;
            }
            queue.length = 0;
            return;
          }
          try {
            await (next.more ? next.more() : readOne(next.seed));
          } catch (err) {
            // One board's trouble never ends the crawl of all the others.
            log(`  ${seedKey(next.seed)}: stopped (${networkErrorText(err)})`);
          }
        }
      });
    }),
  );

  report.requests = opts.http.requestCount;
  report.rateLimited = opts.http.rateLimitedGroups();
  report.elapsedMs = clock() - start;
  log(
    `${today}: read ${report.boardsRead}/${report.boardsPlanned} boards, ${report.jobsSeen} jobs (${report.newJobs} new, ${report.jobsFiltered} left out as untrusted); ` +
      `${report.boardsFailed} failed, ${report.boardsGone} gone, ${report.boardsBlockedByRobots} blocked by robots.txt, ` +
      `${report.boardsNotReached} not reached (kept for next run), ${report.boardsBackedOff} backed off, ${report.boardsTruncated} capped; ${report.requests} requests in ${Math.round(report.elapsedMs / 1000)}s`,
  );
  for (const [ats, c] of Object.entries(report.bySource).sort(([a], [b]) => a.localeCompare(b))) {
    log(`  source ${ats}: read ${c.read}/${c.planned}, not reached ${c.notReached}, gone ${c.gone}, failed ${c.failed}, blocked by robots.txt ${c.blockedByRobots}${c.pagesRead === undefined ? '' : `; job pages read ${c.pagesRead}, still waiting ${c.pagesWaiting}`}${c.formsRead === undefined ? '' : `; forms read ${c.formsRead}, still waiting ${c.formsWaiting}`}`);
  }
  log(`  time: ${Math.round(report.elapsedMs / 60_000)} of ${Math.round(opts.budgetMs / 60_000)} minutes used`);
  return report;
}
