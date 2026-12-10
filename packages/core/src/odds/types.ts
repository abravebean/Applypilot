import type { SkillDef } from '../ranking/skills.ts';

/**
 * The Interview-Odds Score answers one question: if this person applies to this job, how much more or less
 * likely than a typical application is a real interview (a scheduled conversation with a recruiter or hiring
 * manager; an auto-reply or an assessment link does not count)?
 *
 * Design: /mnt/project-files/applypilot/02-scoring-design.md (odds multipliers; walls are not multipliers).
 */

/** What the score needs to know about one person. Built by the app from the person's own confirmed answers. */
export interface OddsProfile {
  yearsExperience: number;
  /** Canonical skill names the person's own resume shows (run through `withImplied`). */
  skills: ReadonlySet<string>;
  /** US state codes where the person lives or would commute. */
  states: readonly string[];
  remoteOk: boolean;
  willRelocate: boolean;
  /** Yearly USD. Jobs that state a maximum below it are walls. */
  minPayUsd?: number;
  hasDegree: boolean;
  canObtainClearance: boolean;
  usCitizen: boolean;
  needsSponsorship: boolean;
  /** Title words the person never wants ("avionics", "technician"). Their own list; nothing is assumed. */
  avoidTitleWords?: readonly string[];
}

/** The part of an indexed job posting the score reads. All of it is untrusted text from the open web. */
export interface OddsJob {
  id: string;
  title: string;
  company: string;
  locations: string[];
  states: string[];
  country: 'us' | 'intl' | 'mixed' | 'unknown';
  workplace: 'remote' | 'hybrid' | 'onsite';
  level: string;
  yearsMin: number | null;
  pay: { min: number; max: number; period: 'year' | 'hour' } | null;
  description: string;
  url: string;
  postedAt: string | null;
}

export type WarmPath = 'referral' | 'former_employer';

export interface Calibration {
  /** Applications with a counted outcome (interview, rejection or no reply). */
  totalN: number;
  /** The person's overall interview rate per application, smoothed toward 5% while there is little data. */
  baseRate: number;
  /** Keyed `${factor}:${level}`. Replaces the starting multiplier for that level. */
  levels: Record<string, { multiplier: number; n: number }>;
}

export interface ScoreContext {
  /** The caller supplies the clock; nothing in here reads it. */
  now: Date;
  /** Is this title one the person is looking for? Supplied by the app (the bot's title matcher, or custom terms). */
  titleFits: (title: string, description: string) => boolean;
  /** Facts about the job's company board that one posting cannot show. */
  board?: { sameRoleListings: number };
  /** Set only when the person says so: the posting cannot tell us. */
  warmPath?: WarmPath;
  calibration?: Calibration;
  /** The person's own resume skills that the built-in dictionary does not know (non-QA fields). */
  extraSkills?: readonly SkillDef[];
}

export type FactorId = 'mustHaves' | 'seniority' | 'freshness' | 'repeats' | 'workplace' | 'wording' | 'warmPath';

/** observed: a cited study's direction and size; guess: a starting rule with no study behind it; tuned: from this person's outcomes. */
export type Basis = 'observed' | 'guess' | 'tuned';

export interface ScoreReason {
  factor: FactorId;
  /** Which bucket of the factor applied; the key used to tune it from outcomes. */
  level: string;
  effect: 'helps' | 'hurts' | 'neutral';
  multiplier: number;
  basis: Basis;
  /** Plain words, e.g. "posted 6 hours ago". */
  text: string;
}

export type WallId = 'not-hiring' | 'degree' | 'clearance' | 'citizenship' | 'sponsorship' | 'location' | 'pay' | 'title';
export interface Wall {
  id: WallId;
  text: string;
}

export type Tier = 'strong' | 'okay' | 'weak';

export type OddsScore =
  | {
      kind: 'ranked';
      /** Times as likely as a typical application (1 = typical). */
      odds: number;
      /** 50 is typical; every doubling is 15 points. For sorting and display only. */
      points: number;
      tier: Tier;
      reasons: ScoreReason[];
      /** The level every factor was at (including the quiet ones), for recording with the application. */
      levels: Record<string, string>;
      /** Share of must-haves met, for tie-breaking; null when the posting lists too few to judge. */
      mustHaveShare: number | null;
    }
  | { kind: 'excluded'; walls: Wall[] };

/** What happened to an application. Only 'interview' is a win; 'assessment' and 'auto_reply' are not counted either way. */
export type Outcome = 'interview' | 'assessment' | 'auto_reply' | 'rejection' | 'no_reply';

/** One finished application, with the level each factor was at when the person applied. */
export interface Observation {
  levels: Partial<Record<FactorId, string>> | Record<string, string>;
  outcome: Outcome;
}
