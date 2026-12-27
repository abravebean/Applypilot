import type { Ats } from '../config/schema.ts';
import type { PoliteHttp } from './http.ts';
import type { Pay } from './pay.ts';

export type SourceName =
  | 'greenhouse'
  | 'lever'
  | 'ashby'
  | 'smartrecruiters'
  | 'workday'
  | 'oracle'
  | 'google_jobs'
  | 'gmail_alert'
  | 'manual';

/** A job exactly as one source reported it, before normalization. */
export interface RawJob {
  source: SourceName;
  sourceJobId: string;
  company: string;
  title: string;
  /** Every location string the source gave (primary first). */
  locations: string[];
  descriptionText: string;
  /** Public posting page. */
  listingUrl: string;
  /** Company-owned application page, or null when it could not be resolved. */
  applyUrl: string | null;
  /** Every apply link an aggregator offered, kept so resolution can be re-run for free. */
  applyLinks?: string[];
  ats: Ats;
  /** Pay the source gives as its own field, beside the text. */
  pay?: Pay | null;
  /** The source's own words for full-time, part-time or contract ("Regular Part-Time"). */
  workType?: string | null;
  /** What a field of the source's own says about where the work is done, when it is not simply remote. */
  told?: 'hybrid' | 'onsite';
  /** True when a field of the source's own calls the job entry level. */
  starter?: boolean;
  /** The system's number for the opening itself, the same on every posting of it, on whichever board. */
  opening?: string | null;
  /** ISO-8601 date or datetime, when the source gives one. */
  postedAt: string | null;
}

export type LocationFit = 'dfw' | 'remote_us' | 'other';

/** A RawJob plus the fields discovery derives from it. */
export interface NormalizedJob extends RawJob {
  titleNorm: string;
  locationFit: LocationFit;
  /** Minimum years of experience the posting asks for, when stated. */
  yearsMin: number | null;
  dedupeKey: string;
}

export interface SourceContext {
  http: PoliteHttp;
  searchTerms: string[];
  /** Cheap title-only check used to skip detail requests for irrelevant jobs. */
  titleLooksRelevant: (title: string) => boolean;
}
