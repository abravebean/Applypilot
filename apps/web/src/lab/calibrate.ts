/**
 * Trains the evidence matcher and measures it, every run, on the visitor's device.
 *
 * Matchers are logistic regressions on similarity features, fitted by plain gradient descent from zero (so every
 * run gives the same weights), with every weight but the intercept kept non-negative (more similarity never
 * lowers the probability). They are fitted without class weights, so their output is a probability at the
 * labelled set's own base rate, and that is measured (Brier score, expected calibration error, reliability bins).
 *
 * Evaluation is 5-fold cross-validation grouped by requirement: every pair about one requirement is in the same
 * fold, and the lexical IDF is fitted on the training folds only. AUC has a 95% bootstrap interval that resamples
 * requirements, not pairs. Compared on the same folds: word overlap (a fixed curve; see below), sentence cosine
 * only, and a fusion of word overlap, cosine and token-level late interaction; the learned one with the best AUC is used.
 *
 * Decisions are not made at an arbitrary 0.5. A class-conditional (Mondrian) conformal rule on the out-of-fold
 * scores sets two cut-offs: above `hi`, a line that doesn't prove the requirement is called proof at most `alpha`
 * of the time; below `lo`, a line that proves it is missed at most `alpha` of the time. Between them the matcher
 * says "unsure" and the pairing goes to the person. The cut-offs come from cross-validation (the usual
 * cross-conformal approximation) and hold for data like this labelled set, not for every posting.
 */
import { lexicalMatrix, rng, type Scorer } from './matrix.ts';
import { EVAL_ITEMS, EVAL_PAIRS } from './eval-set.ts';

export interface Metrics {
  n: number;
  auc: number;
  aucLo: number;
  aucHi: number;
  brier: number;
  ece: number;
  /** At the conformal cut-offs: precision and recall of "evidenced", and the share of pairs left unsure. */
  precision: number;
  recall: number;
  unsure: number;
}
export interface ModelReport { name: string; metrics: Metrics; used: boolean }
export interface Reliability { p: number; rate: number; n: number }
export interface Matcher extends Scorer {
  mode: 'lexical' | 'semantic';
  /** Feature weights of the matcher in use, with their names. */
  weights: Array<[string, number]>;
  models: ModelReport[];
  /** Out-of-fold reliability of the matcher in use. */
  reliability: Reliability[];
  alpha: number;
  items: number;
  pairs: number;
  /** Out-of-fold check of the conformal rule: share of non-proof lines called proof, and of proof lines called no. */
  falseYes: number;
  falseNo: number;
}

/** Features for (lexical, sentence cosine, late interaction). */
type Feats = (l: number, s: number, t: number) => number[];
type Candidate = { name: string; names: string[]; f: Feats };
const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
const FOLDS = 5;
/** Without the sentence model: a fixed curve on the word-overlap score, with hand-set cut-offs (not learned). */
const LEXICAL = (l: number) => sigmoid(12 * (l - 0.34));
const LEXICAL_CUT = { hi: 0.5, lo: 0.3 };
export const ALPHA = 0.1;

function fit(xs: number[][], ys: number[], steps = 1500, lr = 2, l2 = 1e-3): number[] {
  const w = new Array<number>(xs[0]!.length).fill(0);
  for (let t = 0; t < steps; t++) {
    const g = new Array<number>(w.length).fill(0);
    xs.forEach((x, i) => {
      const err = sigmoid(x.reduce((z, v, k) => z + v * w[k]!, 0)) - ys[i]!;
      x.forEach((v, k) => (g[k] = g[k]! + err * v));
    });
    for (let k = 0; k < w.length; k++) w[k] = Math.max(k ? 0 : -Infinity, w[k]! - lr * (g[k]! / xs.length + (k ? l2 * w[k]! : 0)));
  }
  return w;
}
const score = (w: number[], x: number[]) => sigmoid(x.reduce((z, v, k) => z + v * w[k]!, 0));

/** ROC AUC by the rank statistic (ties count half). */
export function auc(ps: readonly number[], ys: readonly number[]): number {
  let pairs = 0;
  let wins = 0;
  ps.forEach((p, i) => {
    if (ys[i] !== 1) return;
    ps.forEach((q, j) => {
      if (ys[j] !== 0) return;
      pairs++;
      wins += p > q ? 1 : p === q ? 0.5 : 0;
    });
  });
  return pairs ? wins / pairs : 0.5;
}

/** Ten equal-width bins: mean predicted probability, observed rate, count (empty bins left out). */
export function reliability(ps: readonly number[], ys: readonly number[]): Reliability[] {
  const bins = Array.from({ length: 10 }, () => ({ s: 0, y: 0, n: 0 }));
  ps.forEach((p, i) => {
    const b = bins[Math.min(9, Math.floor(p * 10))]!;
    b.s += p;
    b.y += ys[i]!;
    b.n++;
  });
  return bins.filter((b) => b.n).map((b) => ({ p: b.s / b.n, rate: b.y / b.n, n: b.n }));
}

/** Class-conditional conformal cut-offs from the scores of known negatives and positives. */
export function conformal(neg: readonly number[], pos: readonly number[], alpha = ALPHA): { hi: number; lo: number } {
  const n = [...neg].sort((a, b) => a - b);
  const p = [...pos].sort((a, b) => a - b);
  const kHi = Math.ceil((n.length + 1) * (1 - alpha)) - 1;
  const kLo = Math.floor((p.length + 1) * alpha) - 1;
  return { hi: kHi >= n.length ? 1 : n[kHi]!, lo: kLo < 0 ? 0 : p[kLo]! };
}
export type Call = 'yes' | 'unsure' | 'no';
export const callOf = (p: number, c: { hi: number; lo: number }): Call => (p > c.hi ? 'yes' : p < c.lo ? 'no' : 'unsure');

function measure(ps: number[], ys: number[], item: number[], cut: { hi: number; lo: number }): Metrics {
  // Bootstrap over requirements (all of a requirement's pairs move together), seeded.
  const ids = [...new Set(item)];
  const rows = new Map(ids.map((id) => [id, [] as number[]]));
  item.forEach((id, i) => rows.get(id)!.push(i));
  const rand = rng(11);
  const boots: number[] = [];
  for (let b = 0; b < 400; b++) {
    const pick = Array.from({ length: ids.length }, () => rows.get(ids[Math.floor(rand() * ids.length)]!)!).flat();
    boots.push(auc(pick.map((i) => ps[i]!), pick.map((i) => ys[i]!)));
  }
  boots.sort((a, b) => a - b);
  const rel = reliability(ps, ys);
  let tp = 0, fp = 0, pos = 0, un = 0;
  ps.forEach((p, i) => {
    const c = callOf(p, cut);
    if (ys[i]) pos++;
    if (c === 'unsure') un++;
    if (c === 'yes') ys[i] ? tp++ : fp++;
  });
  return {
    n: ps.length,
    auc: auc(ps, ys),
    aucLo: boots[Math.floor(0.025 * boots.length)]!,
    aucHi: boots[Math.floor(0.975 * boots.length)]!,
    brier: ps.reduce((s, p, i) => s + (p - ys[i]!) ** 2, 0) / ps.length,
    ece: rel.reduce((s, b) => s + (b.n / ps.length) * Math.abs(b.p - b.rate), 0),
    precision: tp + fp ? tp / (tp + fp) : 0,
    recall: pos ? tp / pos : 0,
    unsure: un / ps.length,
  };
}

/**
 * `cos(a, b)`: the sentence model's cosine for two texts; `late(a, b)`: its token-level late interaction.
 * Without them (model not loaded) the trained lexical matcher is used.
 */
let lexicalOnly: Matcher | null = null;
export function trainMatcher(cos?: (a: string, b: string) => number | undefined, late?: (a: string, b: string) => number | undefined): Matcher {
  // Without the model nothing depends on the visitor's input, so the lexical result is computed once per page.
  if (!cos) return (lexicalOnly ??= train());
  return train(cos, late);
}

function train(cos?: (a: string, b: string) => number | undefined, late?: (a: string, b: string) => number | undefined): Matcher {
  const reqs = [...new Set(EVAL_PAIRS.map(([a]) => a))];
  const lines = [...new Set(EVAL_PAIRS.map(([, b]) => b))];
  const ys = EVAL_PAIRS.map(([, , y]) => y as number);
  const item = EVAL_PAIRS.map(([, , , i]) => i);
  const fold = (i: number) => item[i]! % FOLDS;
  const semRaw = EVAL_PAIRS.map(([a, b]) => cos?.(a, b));
  const latRaw = EVAL_PAIRS.map(([a, b]) => late?.(a, b));
  const semantic = !!cos && semRaw.every((x) => typeof x === 'number');
  const hasLate = semantic && !!late && latRaw.every((x) => typeof x === 'number');
  const sem = semRaw.map((x) => x ?? 0);
  const lat = latRaw.map((x) => x ?? 0);

  // Lexical scores with IDF from the texts the model may see: the training folds, or all for the final fit.
  const lexWith = (inCorpus: (i: number) => boolean) => {
    const corpus = [...new Set(EVAL_PAIRS.flatMap(([a, b], i) => (inCorpus(i) ? [a, b] : [])))];
    const m = lexicalMatrix(reqs, lines, [], corpus);
    return EVAL_PAIRS.map(([a, b]) => m[reqs.indexOf(a)]![lines.indexOf(b)]!);
  };
  const lexFold = Array.from({ length: FOLDS }, (_, f) => lexWith((i) => fold(i) !== f));
  const lexAll = lexWith(() => true);

  const candidates: Candidate[] = [];
  if (semantic) {
    candidates.push({ name: 'Sentence cosine only', names: ['bias', 'cosine'], f: (_l, s) => [1, 4 * s] });
    candidates.push(
      hasLate
        ? { name: 'Lexical + cosine + late interaction', names: ['bias', 'lexical', 'cosine', 'late interaction'], f: (l, s, t) => [1, 4 * l, 4 * s, 4 * t] }
        : { name: 'Lexical + cosine', names: ['bias', 'lexical', 'cosine'], f: (l, s) => [1, 4 * l, 4 * s] },
    );
  }

  const evaluate = ({ name, f }: Candidate) => {
    const oof = new Array<number>(ys.length).fill(0);
    for (let k = 0; k < FOLDS; k++) {
      const x = (i: number) => f(lexFold[k]![i]!, sem[i]!, lat[i]!);
      const tr = ys.map((_, i) => i).filter((i) => fold(i) !== k);
      const w = fit(tr.map(x), tr.map((i) => ys[i]!));
      ys.forEach((_, i) => {
        if (fold(i) === k) oof[i] = score(w, x(i));
      });
    }
    const cut = conformal(oof.filter((_, i) => !ys[i]), oof.filter((_, i) => ys[i]));
    return { name, oof, cut, metrics: measure(oof, ys, item, cut) };
  };
  // The word-overlap matcher is a fixed, hand-set curve, not trained: this set's look-alikes are written to share
  // words with the requirement, so a monotone fit gives word overlap no weight at all. It is measured all the same.
  const lexOof = EVAL_PAIRS.map((_, i) => LEXICAL(lexFold[fold(i)]![i]!));
  const lexResult = { name: 'Word overlap (hand-set curve)', oof: lexOof, cut: LEXICAL_CUT, metrics: measure(lexOof, ys, item, LEXICAL_CUT) };
  const learned = candidates.map(evaluate);
  // The learned matcher with the best cross-validated AUC is used (the simpler one on a tie).
  const pickAt = learned.reduce((b, r, k) => (r.metrics.auc > learned[b]!.metrics.auc + 1e-9 ? k : b), 0);
  const use = candidates[pickAt];
  const chosen = use ? learned[pickAt]! : lexResult;
  const { oof, cut } = chosen;
  const w = use ? fit(EVAL_PAIRS.map((_, i) => use.f(lexAll[i]!, sem[i]!, lat[i]!)), ys) : [-12 * 0.34, 12];
  const negs = oof.filter((_, i) => !ys[i]);
  const poss = oof.filter((_, i) => ys[i]);
  return {
    mode: semantic ? 'semantic' : 'lexical',
    weights: use ? use.names.map((n, k) => [n, w[k]!]) : [['bias', w[0]!], ['word overlap', w[1]!]],
    models: [lexResult, ...learned].map((r) => ({ name: r.name, metrics: r.metrics, used: r === chosen })),
    reliability: reliability(oof, ys),
    alpha: ALPHA,
    items: EVAL_ITEMS.length,
    pairs: EVAL_PAIRS.length,
    falseYes: negs.filter((p) => p > cut.hi).length / negs.length,
    falseNo: poss.filter((p) => p < cut.lo).length / poss.length,
    hi: cut.hi,
    lo: cut.lo,
    predict: (l, s, t) => {
      if (!use) return LEXICAL(l);
      if (s !== null && (!hasLate || t !== null)) return score(w, use.f(l, s, t ?? 0));
      // A cell the model has no scores for (a line derived from role dates): the word-overlap matcher's call,
      // placed on this matcher's scale so "yes", "unsure" and "no" mean the same.
      const c = callOf(LEXICAL(l), LEXICAL_CUT);
      return c === 'yes' ? Math.min(1, cut.hi + 0.05) : c === 'no' ? cut.lo / 2 : (cut.lo + cut.hi) / 2;
    },
  };
}
