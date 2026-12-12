/**
 * The entailment model reads each (requirement, line) pair together, which is too slow for every pair in a browser.
 * So MiniLM's cosine picks the `k` likeliest lines per requirement, and only those pairs are read by the entailment
 * model. A line outside the shortlist scores 0 (MiniLM ranked it out); a text that wasn't embedded (a line derived
 * from role dates) gets no score, so the mission's own fallback handles it.
 */
import type { Similarity } from './minilm.ts';

export const SHORTLIST = 4;

export function shortlist(sim: Pick<Similarity, 'cosine'>, reqs: readonly string[], units: readonly string[], k = SHORTLIST): Array<[string, string]> {
  return reqs.flatMap((r) =>
    units
      .map((u) => [u, sim.cosine(r, u) ?? -Infinity] as const)
      .sort((a, b) => b[1] - a[1])
      .slice(0, k)
      .map(([u]) => [r, u] as [string, string]),
  );
}

/** A Similarity whose "cosine" is the entailment probability: scored pairs, then the labelled set's, then 0 inside the texts the shortlist saw. */
export function entailmentSimilarity(base: Similarity, scored: ReadonlyMap<string, number>, evalScores: Readonly<Record<string, number>>, texts: ReadonlySet<string>): Similarity {
  const key = (a: string, b: string) => `${a}\u0000${b}`;
  return {
    ...base,
    cosine: (a: string, b: string) => scored.get(key(a, b)) ?? evalScores[key(a, b)] ?? (texts.has(a) && texts.has(b) ? 0 : undefined),
    late: () => undefined,
  };
}
