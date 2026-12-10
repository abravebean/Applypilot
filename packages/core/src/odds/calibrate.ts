import { PRIORS } from './factors.ts';
import type { Calibration, Observation } from './types.ts';

const PRIOR_STRENGTH = 20; // a starting guess is worth about 20 applications of evidence
const MIN_N_PER_LEVEL = 5;
const MULT_MIN = 0.25;
const MULT_MAX = 3;
const BASE_PRIOR_RATE = 0.05; // a typical mass application, from the 3.4% to 6.0% channel rates in Huntr's Q3 2026 report

/**
 * Turns finished applications into new multipliers. For each factor level, the interview rate seen at that
 * level is blended with the starting guess (as if the guess were 20 earlier applications), so a few outcomes
 * move it a little and many move it a lot. Assessment links and auto-replies are not interviews, and not
 * failures either, so they are left out. Nothing here is a model: one level at a time, in plain counts.
 */
export function fitCalibration(observations: readonly Observation[]): Calibration {
  const counted = observations.filter((o) => o.outcome === 'interview' || o.outcome === 'rejection' || o.outcome === 'no_reply');
  const wins = counted.filter((o) => o.outcome === 'interview').length;
  const baseRate = (wins + BASE_PRIOR_RATE * PRIOR_STRENGTH) / (counted.length + PRIOR_STRENGTH);

  const per = new Map<string, { n: number; k: number }>();
  for (const o of counted) {
    for (const [factor, level] of Object.entries(o.levels)) {
      const key = `${factor}:${level}`;
      const c = per.get(key) ?? { n: 0, k: 0 };
      c.n += 1;
      if (o.outcome === 'interview') c.k += 1;
      per.set(key, c);
    }
  }
  const levels: Calibration['levels'] = {};
  for (const [key, { n, k }] of per) {
    const prior = PRIORS[key];
    if (!prior || n < MIN_N_PER_LEVEL) continue;
    const rate = (k + PRIOR_STRENGTH * baseRate * prior.multiplier) / (n + PRIOR_STRENGTH);
    levels[key] = { multiplier: Math.min(MULT_MAX, Math.max(MULT_MIN, rate / baseRate)), n };
  }
  return { totalN: counted.length, baseRate, levels };
}
