import { FACTORS, PRIORS } from './factors.ts';
import { wallsFor } from './walls.ts';
import type { Calibration, OddsJob, OddsProfile, OddsScore, ScoreContext, ScoreReason, Tier } from './types.ts';

const ODDS_MIN = 0.05;
const ODDS_MAX = 4;
const MIN_OUTCOMES_FOR_A_PERCENTAGE = 30;

const tierOf = (odds: number): Tier => (odds >= 1.5 ? 'strong' : odds >= 0.8 ? 'okay' : 'weak');
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/**
 * Walls first (a job you cannot take, or that is not open, is excluded with the reason). Otherwise multiply
 * each factor's odds from a typical application (1.0) and explain every one that mattered.
 */
export function scoreJob(job: OddsJob, profile: OddsProfile, ctx: ScoreContext): OddsScore {
  const walls = wallsFor(job, profile, ctx);
  if (walls.length > 0) return { kind: 'excluded', walls };

  let product = 1;
  let mustHaveShare: number | null = null;
  const reasons: ScoreReason[] = [];
  const levels: Record<string, string> = {};
  for (const factor of FACTORS) {
    const r = factor(job, profile, ctx);
    if (!r) continue;
    const key = `${r.factor}:${r.level}`;
    const prior = PRIORS[key]!;
    const tuned = ctx.calibration?.levels[key];
    const multiplier = tuned ? tuned.multiplier : prior.multiplier;
    product *= multiplier;
    levels[r.factor] = r.level;
    if (r.factor === 'mustHaves') mustHaveShare = r.share ?? null;
    if (r.quiet && multiplier === 1) continue;
    reasons.push({
      factor: r.factor,
      level: r.level,
      effect: multiplier > 1.02 ? 'helps' : multiplier < 0.98 ? 'hurts' : 'neutral',
      multiplier,
      basis: tuned ? 'tuned' : prior.basis,
      text: tuned ? `${r.text} (tuned: ${multiplier.toFixed(2)}x, from ${tuned.n} of your applications)` : r.text,
    });
  }
  const odds = clamp(product, ODDS_MIN, ODDS_MAX);
  const points = Math.round(clamp(50 + 15 * Math.log2(odds), 0, 100));
  return { kind: 'ranked', odds, points, tier: tierOf(odds), reasons, levels, mustHaveShare };
}

/** A percentage chance only once there are enough real outcomes behind it; before that it would be a made-up number. */
export function expectedRate(score: OddsScore, calibration: Calibration): number | null {
  if (score.kind !== 'ranked' || calibration.totalN < MIN_OUTCOMES_FOR_A_PERCENTAGE) return null;
  return Math.min(0.95, calibration.baseRate * score.odds);
}

export interface RankInput {
  job: OddsJob;
  board?: ScoreContext['board'];
  warmPath?: ScoreContext['warmPath'];
}

export function rankJobs(items: readonly RankInput[], profile: OddsProfile, base: Omit<ScoreContext, 'board' | 'warmPath'>) {
  const ranked: Array<{ job: OddsJob; score: Extract<OddsScore, { kind: 'ranked' }> }> = [];
  const excluded: Array<{ job: OddsJob; walls: Extract<OddsScore, { kind: 'excluded' }>['walls'] }> = [];
  for (const { job, board, warmPath } of items) {
    const score = scoreJob(job, profile, { ...base, board, warmPath });
    if (score.kind === 'ranked') ranked.push({ job, score });
    else excluded.push({ job, walls: score.walls });
  }
  const posted = (j: OddsJob) => (j.postedAt ? Date.parse(j.postedAt) || 0 : 0);
  ranked.sort(
    (a, b) =>
      b.score.odds - a.score.odds ||
      (b.score.mustHaveShare ?? 0.5) - (a.score.mustHaveShare ?? 0.5) ||
      posted(b.job) - posted(a.job) ||
      a.job.id.localeCompare(b.job.id),
  );
  return { ranked, excluded };
}
