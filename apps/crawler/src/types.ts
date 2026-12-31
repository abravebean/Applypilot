/**
 * The shared job index holds public job postings only. Nothing about any job seeker is ever stored here:
 * matching a person to these jobs happens in that person's own browser.
 */

import type { FormSize } from '@applypilot/core/apply/form-time.ts';
import type { Pay } from '@applypilot/core/discovery/pay.ts';

export type Ats = 'greenhouse' | 'lever' | 'ashby' | 'smartrecruiters' | 'workable' | 'recruitee' | 'bamboohr' | 'breezy' | 'personio' | 'gem' | 'teamtailor' | 'jazzhr' | 'hireology' | 'paylocity' | 'oracle' | 'isolved' | 'applitrack' | 'workday' | 'site' | 'usajobs';

/** One company job board to read. */
export interface Seed {
  ats: Ats;
  /** Board slug (greenhouse, lever, ashby, smartrecruiters, workable, recruitee, bamboohr, breezy, teamtailor or jazzhr (applytojob.com) subdomain, a Gem or Hireology board name, the id in a Paylocity careers address, the part of an Oracle careers host before .oraclecloud.com, the first part of an iSolved careers host, a school district's name in an AppliTrack address, or a Personio subdomain), Workday "tenant/site", or for an employer's own careers site (employer-sites.ts) its host. */
  slug: string;
  /** Workday, Personio and iSolved: the career site's host, e.g. acme.wd5.myworkdayjobs.com, acme.jobs.personio.de or acme.isolvedhire.com. */
  host?: string;
  /** Oracle: the career sites seen on that host. One employer often has several, listing the same jobs. */
  sites?: string[];
  /** Company name when a seed list gave one; otherwise the board's own name or the slug. */
  name?: string;
}

export const seedKey = (s: Seed) => `${s.ats}:${s.slug}`.toLowerCase();

/** Companies and jobs taken out at an employer's request, or because a board only recruits agents (seeds/excluded.json); the crawler skips them and the site never lists them. */
export interface Exclusions {
  /** Board keys, e.g. "greenhouse:acme". */
  boards: string[];
  /** Company names, compared case-insensitively. */
  companies: string[];
  /** Job ids. */
  jobs: string[];
}

/** A posting as one board listed it, before classification. */
export interface Posting {
  sourceJobId: string;
  title: string;
  locations: string[];
  /** Plain text; empty when the board's list doesn't include it (Workday, SmartRecruiters). */
  description: string;
  url: string;
  /** ISO date when the board says when it was posted. */
  postedAt: string | null;
  /** True when the board itself marks the job remote. */
  remote?: boolean;
  /** What a field of the board's own says about where the work is done, when it is not simply remote. */
  told?: 'hybrid' | 'onsite';
  /** True when a field of the board's own calls the job entry level. */
  starter?: boolean;
  /** Pay the board gives as its own field; it wins over amounts read from the text. */
  pay?: Pay | null;
  /** The board's own words for full-time, part-time or contract, when it has such a field. */
  workType?: string | null;
  /** The system's number for the opening itself, the same on every posting of it, on whichever board. */
  opening?: string | null;
  /** On a board whose list has no text: true when only the list was read this time (what an earlier night read still stands), false when the job's own page was read too. */
  listOnly?: boolean;
  /** How long its application form is, when what was read says so. */
  form?: FormSize | null;
  /** Where the job stands on a board that numbers its jobs in order. */
  order?: number;
  /** The employer this one job is for, on a board that several share (a dealer group's stores). */
  company?: string;
  /** On a system that numbers all companies' jobs in one order and dates only when a job was first written up. */
  numbered?: { n: number; written: string };
}

/** What one board read returned. */
export interface BoardRead {
  /** Name the board reports for the company, when it reports one. */
  company?: string;
  postings: Posting[];
  /** What only the careers page tells, so it is read only once. iSolved: the number its job list is asked for by. AppliTrack: the district's town. */
  siteId?: string;
  /** True when the board has more jobs than one night's page cap reads. */
  truncated?: boolean;
  /** The board's own ids of jobs left out because they are too old to show: still listed, so not closed. */
  tooOld?: string[];
  /** On such a board: the ids of saved jobs that weren't on the pages read, and whose own page says they are closed. */
  gone?: Set<string>;
  /** Many of its jobs are read for the first time today, so "posted today" on their pages is not believed (crawl.ts). */
  filling?: boolean;
}

export type Field =
  | 'software'
  | 'data'
  | 'qa'
  | 'security'
  | 'it'
  | 'product'
  | 'design'
  | 'healthcare'
  | 'finance'
  | 'sales'
  | 'marketing'
  | 'support'
  | 'operations'
  | 'people'
  | 'legal'
  | 'education'
  | 'engineering'
  | 'trades'
  | 'hospitality'
  | 'admin'
  | 'science'
  | 'other';

export type Level = 'intern' | 'entry' | 'mid' | 'senior' | 'lead';
export type Workplace = 'remote' | 'hybrid' | 'onsite';

/** One job in the index, as stored per board between runs. */
export interface IndexedJob {
  /** Stable short id: same posting, same id, every day. */
  id: string;
  board: string;
  ats: Ats;
  company: string;
  title: string;
  locations: string[];
  /** US state codes the locations name. */
  states: string[];
  /** 'us' when every location is in the US or remote-US; 'intl' when none is; 'mixed' or 'unknown' otherwise. */
  country: 'us' | 'intl' | 'mixed' | 'unknown';
  workplace: Workplace;
  field: Field;
  level: Level;
  pay: { min: number; max: number; period: 'year' | 'hour' } | null;
  /** The board's own field for full-time, part-time or contract, as it writes it. */
  workType?: string;
  /** Where the work is done as the board's own field or the recruiter's tag ("#LI-Hybrid") puts it, when it is not simply remote. */
  told?: 'hybrid' | 'onsite';
  /** The board's own field calls it entry level. */
  starter?: true;
  /** Greenhouse: the number of the opening, the same on every board it is posted on. */
  opening?: string;
  yearsMin: number | null;
  /** Built-in skill names the posting mentions (for fast matching before the full text loads). */
  skills: string[];
  description: string;
  url: string;
  postedAt: string | null;
  /** How long its application form is; left out when the board doesn't say. */
  form?: FormSize;
  /** Greenhouse: the day the form's questions were asked for, which is done once. */
  formRead?: string;
  /** The day the job's own page was read, on boards whose list has no text. */
  pageRead?: string;
  /**
   * For a job whose own page hasn't been read yet, on a board that numbers its jobs in order: the oldest posting day
   * among the jobs numbered after it, so it was very likely made no later. Never shown; it only hides old listings.
   */
  olderThan?: string;
  /** On a system that numbers all companies' jobs in one order: the number, and the day the job was first written up (see dateByNumber). */
  numbered?: { n: number; written: string };
  /** First day this index saw the posting (yyyy-mm-dd). */
  firstSeen: string;
  /**
   * True when firstSeen is a real "appeared on" date: the board had been read before and this job wasn't on it.
   * On a board's first read every job is "first seen" that day, which says nothing about when it was posted.
   */
  firstSeenIsNew: boolean;
  /** Last day a successful read of its board still listed it. */
  lastSeen: string;
  /** How many times the company took this job (same title and places) down and put it up again as a new posting, as far as this index saw. */
  reposted?: number;
}

/** A job that left its board not long ago, kept to notice when the same one is put up again. */
export interface ClosedJob {
  id: string;
  /** Title and places (see repostKey). */
  key: string;
  lastSeen: string;
  reposted?: number;
  /** What the job was, for someone who opens an old link to it. Not kept for jobs abroad, nor for those that closed before December 27, 2026. */
  was?: WasJob;
}

/** What is still said about a job that left the list. */
export type WasJob = Pick<IndexedJob, 'company' | 'title' | 'locations' | 'field' | 'workplace' | 'country'>;

/** Everything known about one board, saved between runs. */
export interface BoardState {
  key: string;
  seed: Seed;
  company: string;
  /** Last successful read (yyyy-mm-dd), null if never. */
  lastRead: string | null;
  /** The same to the minute (ISO time): a list worth a second read the same day waits `AGAIN_AFTER_HOURS`. */
  readAt?: string;
  /** First successful read (yyyy-mm-dd). */
  since?: string | null;
  siteId?: string;
  /** Last failure, kept to stop retrying dead boards every day. */
  lastError: { day: string; status: number | null; message: string; count: number } | null;
  jobs: IndexedJob[];
  closed?: ClosedJob[];
}
