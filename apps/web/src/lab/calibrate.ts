/**
 * Trains the evidence matcher and reports how good it is, every run, on the visitor's device.
 *
 * A logistic regression turns similarity scores into "probability this resume line shows what this
 * requirement asks". It is fitted on half the requirements of the hand-labelled set (eval-set.ts) by plain gradient
 * descent from zero (so it is deterministic), with every weight but the intercept kept non-negative, and
 * measured on the other half, which it never saw: ROC AUC, and precision / recall / F1 at probability 0.5.
 * Without the sentence model, a fixed curve on the lexical score is used and measured the same way, so the
 * page can show what the model adds.
 */
import { lexicalMatrix, type Scorer } from './matrix.ts';
import { EVAL_PAIRS, EVAL_TEXTS } from './eval-set.ts';

export interface Metrics { n: number; auc: number; precision: number; recall: number; f1: number; accuracy: number }
export interface Matcher extends Scorer { mode: 'lexical' | 'semantic'; weights: number[]; test: Metrics; lexicalTest: Metrics }

type Features = (lex: number, sem: number | null) => number[];
const FUSED: Features = (l, s) => [1, 4 * l, 4 * (s ?? 0), 8 * l * (s ?? 0)];
const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

/** Class-balanced logistic regression (each class weighs the same in total), so 0.5 is a fair cut-off. */
function fit(xs: number[][], ys: number[], steps = 4000, lr = 2, l2 = 1e-3): number[] {
  const w = new Array<number>(xs[0]!.length).fill(0);
  const pos = ys.filter((y) => y === 1).length;
  const cw = (y: number) => (y === 1 ? ys.length / (2 * pos) : ys.length / (2 * (ys.length - pos)));
  for (let t = 0; t < steps; t++) {
    const g = new Array<number>(w.length).fill(0);
    xs.forEach((x, i) => {
      const err = (sigmoid(x.reduce((z, v, k) => z + v * w[k]!, 0)) - ys[i]!) * cw(ys[i]!);
      x.forEach((v, k) => (g[k] = g[k]! + err * v));
    });
    // Monotone: more similarity never makes evidence less likely, so every weight but the intercept stays >= 0.
    for (let k = 0; k < w.length; k++) w[k] = Math.max(k ? 0 : -Infinity, w[k]! - lr * (g[k]! / xs.length + (k ? l2 * w[k]! : 0)));
  }
  return w;
}

/** ROC AUC by the rank statistic (ties count half), and thresholded scores at 0.5. */
export function metrics(ps: number[], ys: number[]): Metrics {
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
  let tp = 0, fp = 0, fn = 0, ok = 0;
  ps.forEach((p, i) => {
    const yes = p >= 0.5;
    if (yes && ys[i] === 1) tp++;
    if (yes && ys[i] === 0) fp++;
    if (!yes && ys[i] === 1) fn++;
    if (yes === (ys[i] === 1)) ok++;
  });
  const precision = tp + fp ? tp / (tp + fp) : 0;
  const recall = tp + fn ? tp / (tp + fn) : 0;
  return { n: ps.length, auc: pairs ? wins / pairs : 0.5, precision, recall, f1: precision + recall ? (2 * precision * recall) / (precision + recall) : 0, accuracy: ok / ps.length };
}

/** `cos(a, b)`: the sentence model's cosine for two eval texts, or undefined when the model isn't loaded. */
export function trainMatcher(cos?: (a: string, b: string) => number | undefined): Matcher {
  const reqs = [...new Set(EVAL_PAIRS.map(([a]) => a))];
  const lines = [...new Set(EVAL_PAIRS.map(([, b]) => b))];
  const all = lexicalMatrix(reqs, lines, [], EVAL_TEXTS);
  const lex = EVAL_PAIRS.map(([a, b]) => all[reqs.indexOf(a)]![lines.indexOf(b)]!);
  const sem = cos ? EVAL_PAIRS.map(([a, b]) => cos(a, b)) : [];
  const semantic = !!cos && sem.every((x) => typeof x === 'number');
  const ys = EVAL_PAIRS.map(([, , y]) => y);
  // Whole requirements go to one side, so the test half asks about requirements the model never saw.
  const train = (i: number) => EVAL_PAIRS[i]![3] % 2 === 0;
  const run = (f: Features, useSem: boolean) => {
    const x = EVAL_PAIRS.map((_, i) => f(lex[i]!, useSem ? sem[i]! : null));
    const w = fit(x.filter((_, i) => train(i)), ys.filter((_, i) => train(i)));
    const p = (l: number, s: number | null) => sigmoid(f(l, s).reduce((z, v, k) => z + v * w[k]!, 0));
    const test = metrics(EVAL_PAIRS.map((_, i) => p(lex[i]!, useSem ? sem[i]! : null)).filter((_, i) => !train(i)), ys.filter((_, i) => !train(i)));
    return { w, p, test };
  };
  // Without the model, a fixed curve centred on the lexical score that earlier versions used as their cut-off
  // (0.34): on paraphrased requirements it is weak, and the page says so with its measured scores.
  const prior = (l: number) => sigmoid(12 * (l - 0.34));
  const lexicalTest = metrics(EVAL_PAIRS.map((_, i) => prior(lex[i]!)).filter((_, i) => !train(i)), ys.filter((_, i) => !train(i)));
  if (!semantic) return { mode: 'lexical', weights: [-12 * 0.34, 12], test: lexicalTest, lexicalTest, predict: (l) => prior(l) };
  const fused = run(FUSED, true);
  return { mode: 'semantic', weights: fused.w, test: fused.test, lexicalTest, predict: (l, s) => (s === null ? prior(l) : fused.p(l, s)) };
}
