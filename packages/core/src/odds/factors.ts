import { SUSPICIOUS } from '../ranking/blockers.ts';
import { findSkills } from '../ranking/skills.ts';
import { mustHavesOf, label } from './mustHaves.ts';
import type { Basis, FactorId, OddsJob, OddsProfile, ScoreContext, ScoreReason } from './types.ts';

/**
 * Every starting multiplier, in one table, keyed `${factor}:${level}`. "Times as likely as a typical
 * application". Calibration replaces a row once the person's own outcomes say otherwise.
 * Basis: observed = direction and size from a cited public dataset; guess = my rule, no study found.
 */
export const PRIORS: Record<string, { multiplier: number; basis: Basis }> = {
  'mustHaves:all': { multiplier: 1.5, basis: 'guess' },
  'mustHaves:most': { multiplier: 1.2, basis: 'guess' },
  'mustHaves:half': { multiplier: 0.9, basis: 'guess' },
  'mustHaves:few': { multiplier: 0.5, basis: 'guess' },
  'mustHaves:none': { multiplier: 0.3, basis: 'guess' },
  // Too few must-haves to judge. Below 1.0 on purpose: found in the first dry run, where 1.0 put sparse hardware-test postings above real software-QA jobs with a missing skill.
  'mustHaves:unknown': { multiplier: 0.9, basis: 'guess' },
  'mustHaves:noskills': { multiplier: 0.6, basis: 'guess' },
  'seniority:unstated': { multiplier: 1.0, basis: 'guess' },
  'seniority:ok': { multiplier: 1.0, basis: 'guess' },
  'seniority:overqualified': { multiplier: 0.8, basis: 'guess' },
  'seniority:over1': { multiplier: 0.8, basis: 'guess' },
  'seniority:over2': { multiplier: 0.55, basis: 'guess' },
  'seniority:over3': { multiplier: 0.3, basis: 'guess' },
  'seniority:senior_title': { multiplier: 0.4, basis: 'guess' },
  'seniority:intern': { multiplier: 0.3, basis: 'guess' },
  'freshness:d3': { multiplier: 1.25, basis: 'guess' },
  'freshness:d14': { multiplier: 1.1, basis: 'guess' },
  'freshness:d30': { multiplier: 1.0, basis: 'guess' },
  'freshness:d60': { multiplier: 0.8, basis: 'guess' },
  'freshness:older': { multiplier: 0.6, basis: 'guess' },
  'freshness:unknown': { multiplier: 0.9, basis: 'guess' },
  'repeats:one': { multiplier: 1.0, basis: 'guess' },
  'repeats:two': { multiplier: 0.7, basis: 'guess' },
  'repeats:many': { multiplier: 0.5, basis: 'guess' },
  // Huntr Q3 2026, same people: remote-only 3.4% vs hybrid/onsite 5.5% (about 0.62x); own state 6.1% vs 4.9% (about 1.25x), both observational.
  'workplace:remote': { multiplier: 0.7, basis: 'observed' },
  'workplace:local': { multiplier: 1.15, basis: 'observed' },
  'workplace:other': { multiplier: 1.0, basis: 'observed' },
  'wording:clean': { multiplier: 1.0, basis: 'guess' },
  'wording:thin': { multiplier: 0.85, basis: 'guess' },
  'wording:soft': { multiplier: 0.5, basis: 'guess' },
  'wording:spam': { multiplier: 0.4, basis: 'guess' },
  // Huntr: former employer 17.6% vs 8.6% (2x). Ashby: referred 40% vs inbound 3% to interview; shrunk to 3x on purpose.
  'warmPath:referral': { multiplier: 3.0, basis: 'observed' },
  'warmPath:former_employer': { multiplier: 2.0, basis: 'observed' },
};

/** A factor's answer before calibration and before deciding whether it is worth a line of explanation. */
export interface FactorResult {
  factor: FactorId;
  level: string;
  text: string;
  /** Quiet factors are scored but not listed, unless tuning made them matter. */
  quiet: boolean;
  /** Set by mustHaves only. */
  share?: number | null;
}

type Factor = (job: OddsJob, profile: OddsProfile, ctx: ScoreContext) => FactorResult | null;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const MS_DAY = 86_400_000;

export const mustHaves: Factor = (job, profile, ctx) => {
  const all = mustHavesOf(job.title, job.description, ctx.extraSkills);
  if (all.length < 3) {
    if (findSkills(`${job.title}\n${job.description}`, ctx.extraSkills).size === 0) {
      return { factor: 'mustHaves', level: 'noskills', quiet: false, share: null, text: 'names none of the skills on your resume or that this kind of role usually asks for, so it may be a different kind of job' };
    }
    return { factor: 'mustHaves', level: 'unknown', quiet: false, share: null, text: `lists ${plural(all.length, 'must-have')}, too few to judge your fit` };
  }
  const missing = all.filter((m) => !m.anyOf.some((s) => profile.skills.has(s)));
  const met = all.length - missing.length;
  const share = met / all.length;
  const level = share === 1 ? 'all' : share >= 0.75 ? 'most' : share >= 0.5 ? 'half' : share > 0 ? 'few' : 'none';
  const shown = missing.slice(0, 4).map(label);
  const more = missing.length > 4 ? `, and ${missing.length - 4} more` : '';
  const text = missing.length === 0 ? `meets all ${all.length} must-haves` : `meets ${met} of ${all.length} must-haves (missing: ${shown.join(', ')}${more})`;
  return { factor: 'mustHaves', level, quiet: false, share, text };
};

const SENIOR_WORD = /\b(senior|sr|lead|staff|principal|manager|director|head|architect)\b/i;

export const seniority: Factor = (job, profile) => {
  const years = profile.yearsExperience;
  const candidates: Array<{ level: string; text: string }> = [];
  if (job.yearsMin !== null) {
    const gap = job.yearsMin - years;
    const asks = `asks ${job.yearsMin}+ years; you have ${years}`;
    if (gap <= 0) {
      if (years > job.yearsMin + 4) candidates.push({ level: 'overqualified', text: `${asks} (may read as overqualified)` });
      else candidates.push({ level: 'ok', text: asks });
    } else candidates.push({ level: gap <= 1 ? 'over1' : gap <= 2 ? 'over2' : 'over3', text: asks });
  }
  if (job.level === 'intern') candidates.push({ level: 'intern', text: 'an internship, which usually asks for current students' });
  const senior = job.title.match(SENIOR_WORD)?.[0];
  if (senior && years < 4) candidates.push({ level: 'senior_title', text: `senior-level title ("${senior}") and you have ${years} years` });
  if (candidates.length === 0) return { factor: 'seniority', level: 'unstated', quiet: true, text: 'states no years requirement' };
  const lowest = candidates.reduce((a, b) => (PRIORS[`seniority:${b.level}`]!.multiplier < PRIORS[`seniority:${a.level}`]!.multiplier ? b : a));
  return { factor: 'seniority', quiet: false, ...lowest };
};

export const freshness: Factor = (job, _profile, ctx) => {
  const posted = job.postedAt ? Date.parse(job.postedAt) : NaN;
  if (Number.isNaN(posted)) return { factor: 'freshness', level: 'unknown', quiet: false, text: 'no posting date shown' };
  const days = Math.max(0, (ctx.now.getTime() - posted) / MS_DAY);
  const level = days <= 3 ? 'd3' : days <= 14 ? 'd14' : days <= 30 ? 'd30' : days <= 60 ? 'd60' : 'older';
  const hours = Math.floor(days * 24);
  const text =
    days < 1 ? (hours < 1 ? 'posted under an hour ago' : `posted ${plural(hours, 'hour')} ago`) : `posted ${plural(Math.floor(days), 'day')} ago`;
  return { factor: 'freshness', level, quiet: false, text };
};

export const repeats: Factor = (_job, _profile, ctx) => {
  const n = ctx.board?.sameRoleListings ?? 1;
  const level = n >= 4 ? 'many' : n >= 2 ? 'two' : 'one';
  return { factor: 'repeats', level, quiet: level === 'one', text: `same role listed ${n} times on this company's board (likely a repost or an always-open posting)` };
};

export const workplace: Factor = (job, profile) => {
  if (job.workplace === 'remote') return { factor: 'workplace', level: 'remote', quiet: false, text: 'remote role (remote-only roles drew fewer interviews in a public dataset)' };
  if (job.states.some((s) => profile.states.includes(s))) return { factor: 'workplace', level: 'local', quiet: false, text: `${job.workplace} in your state` };
  return { factor: 'workplace', level: 'other', quiet: true, text: `${job.workplace} outside your state` };
};

/** The company's own words that it is gathering names, not hiring. Boilerplate like "equal opportunity" and "ongoing basis" is deliberately not here. */
const PIPELINE = /\b(talent pipeline|evergreen|pipeline (role|position|requisition|posting)|building a (talent )?(pool|pipeline|bench))\b/i;

const TESTER = /\b(?:qa|testers?|testing|quality assurance)\b/i;

export const wording: Factor = (job) => {
  // Said of a software tester it is a lure; said of a cashier or a caregiver it is simply true.
  if (TESTER.test(job.title) && SUSPICIOUS.test(job.description)) return { factor: 'wording', level: 'spam', quiet: false, text: 'wording typical of low-quality "no experience needed" postings' };
  if (PIPELINE.test(job.description)) return { factor: 'wording', level: 'soft', quiet: false, text: 'talent-pipeline wording, so it may not be an open role' };
  if (job.description.length < 400) return { factor: 'wording', level: 'thin', quiet: false, text: 'very short description, little to judge by' };
  return { factor: 'wording', level: 'clean', quiet: true, text: 'no red-flag wording' };
};

export const warmPath: Factor = (_job, _profile, ctx) => {
  if (!ctx.warmPath) return null;
  const text = ctx.warmPath === 'referral' ? 'you have a referral here (your input)' : 'you worked here before (your input)';
  return { factor: 'warmPath', level: ctx.warmPath, quiet: false, text };
};

export const FACTORS: readonly Factor[] = [mustHaves, seniority, freshness, repeats, workplace, wording, warmPath];

export type { ScoreReason };
