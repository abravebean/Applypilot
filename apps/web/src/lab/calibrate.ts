/**
 * Trains the evidence matcher and measures it, every run, on the visitor's device.
 *
 * Matchers are logistic regressions on similarity features, fitted by Newton's method (so every run gives the
 * same weights), with every weight but the intercept kept non-negative (more similarity never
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
  /** At the cut-offs, per requirement (best line in its field): precision and recall of "met", and the share left unsure. */
  precision: number;
  recall: number;
  unsure: number;
  /** AUC of the proof line against each kind of non-proof line: look-alikes that share its words, near misses
   *  (same topic, not what is asked), and other lines from the same field. Pooled AUC hides the hard kinds. */
  byKind: { lookalike: number; near: number; other: number };
  /** Share of requirements whose proof line scores highest among the lines labelled for it. */
  top1: number;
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
  /** Out-of-fold check at the requirement level (best line in the field's pool): share of requirements without their proof line called met, and with it called not met. */
  falseYes: number;
  falseNo: number;
  /** False when the matcher in use is no better than chance (its AUC interval reaches 0.5): its calls are not evidence. */
  informative: boolean;
  /** How the cut-offs were set. */
  cutoffs: 'conformal' | 'hand-set';
  /** A plain note on the comparison (e.g. a fusion that gave its extra signals no weight). */
  note: string;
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

/** Solves A x = b (small, symmetric positive definite) by Gaussian elimination with partial pivoting. */
function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((r, i) => [...r, b[i]!]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[p]![c]!)) p = r;
    [M[c], M[p]] = [M[p]!, M[c]!];
    for (let r = c + 1; r < n; r++) {
      const f = M[r]![c]! / M[c]![c]!;
      for (let k = c; k <= n; k++) M[r]![k] = M[r]![k]! - f * M[c]![k]!;
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let v = M[r]![n]!;
    for (let k = r + 1; k < n; k++) v -= M[r]![k]! * x[k]!;
    x[r] = v / M[r]![r]!;
  }
  return x;
}

/**
 * L2-regularised logistic regression by Newton's method, with every weight but the intercept kept >= 0
 * (active set: a feature whose weight would go negative is fixed at 0 and the rest refitted). Deterministic.
 */
export function fit(xs: number[][], ys: number[], l2 = 1e-3): number[] {
  const d = xs[0]!.length;
  const free = new Set(Array.from({ length: d }, (_, k) => k));
  for (;;) {
    const idx = [...free];
    let w = new Array<number>(idx.length).fill(0);
    for (let it = 0; it < 30; it++) {
      const g = new Array<number>(idx.length).fill(0);
      const H = idx.map(() => new Array<number>(idx.length).fill(0));
      xs.forEach((x, i) => {
        const p = sigmoid(idx.reduce((z, k, a) => z + x[k]! * w[a]!, 0));
        const r = p * (1 - p);
        idx.forEach((k, a) => {
          g[a] = g[a]! + (p - ys[i]!) * x[k]!;
          idx.forEach((k2, b) => (H[a]![b] = H[a]![b]! + r * x[k]! * x[k2]!));
        });
      });
      idx.forEach((k, a) => {
        g[a] = g[a]! / xs.length + (k ? l2 * w[a]! : 0);
        idx.forEach((_, b) => (H[a]![b] = H[a]![b]! / xs.length + (a === b ? (k ? l2 : 1e-9) : 0)));
      });
      const step = solve(H, g);
      w = w.map((v, a) => v - step[a]!);
      if (Math.max(...step.map(Math.abs)) < 1e-10) break;
    }
    const worst = idx.map((k, a) => [k, w[a]!] as const).filter(([k, v]) => k && v < 0).sort((a, b) => a[1] - b[1])[0];
    if (!worst) {
      const out = new Array<number>(d).fill(0);
      idx.forEach((k, a) => (out[k] = w[a]!));
      return out;
    }
    free.delete(worst[0]);
  }
}
const score = (w: number[], x: number[]) => sigmoid(x.reduce((z, v, k) => z + v * w[k]!, 0));

/** ROC AUC by the rank statistic (Mann–Whitney; ties count half), in O(n log n). */
export function auc(ps: readonly number[], ys: readonly number[]): number {
  const order = ps.map((p, i) => [p, ys[i]!] as const).sort((a, b) => a[0] - b[0]);
  let pos = 0;
  let neg = 0;
  let rankSum = 0;
  for (let i = 0; i < order.length; ) {
    let j = i;
    while (j < order.length && order[j]![0] === order[i]![0]) j++;
    const mid = (i + 1 + j) / 2; // average rank of the tie group (1-based)
    for (let k = i; k < j; k++) if (order[k]![1] === 1) (rankSum += mid), pos++;
    else neg++;
    i = j;
  }
  return pos && neg ? (rankSum - (pos * (pos + 1)) / 2) / (pos * neg) : 0.5;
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

type Kind = 'yes' | 'lookalike' | 'near' | 'other';
const KIND: Kind[] = EVAL_PAIRS.map(([, b, y, i]) => (y ? 'yes' : b === EVAL_ITEMS[i]!.pun ? 'lookalike' : b === EVAL_ITEMS[i]!.near ? 'near' : 'other'));

/** Conformal cut-offs for requirement i, set on the other folds' requirements only. */
function heldCut(req: { pos: number[]; neg: number[] }, i: number) {
  const out = (j: number) => j % FOLDS !== i % FOLDS;
  return conformal(req.neg.filter((_, j) => out(j)), req.pos.filter((_, j) => out(j)));
}

/** Ranking and calibration are measured per pair; precision, recall and the unsure share per requirement (its best line, with and without its proof line in the pool), since that is the call the mission makes. */
function measure(ps: number[], ys: number[], item: number[], cut: { hi: number; lo: number } | 'held', req: { pos: number[]; neg: number[] }, rank: number[] = ps): Metrics {
  // 'held': conformal cut-offs set without each requirement's fold, so precision and recall are out of sample too.
  const cutAt = (i: number) => (cut === 'held' ? heldCut(req, i) : cut);
  // Bootstrap over requirements (all of a requirement's pairs move together), seeded.
  const ids = [...new Set(item)];
  const rows = new Map(ids.map((id) => [id, [] as number[]]));
  item.forEach((id, i) => rows.get(id)!.push(i));
  const rand = rng(11);
  const boots: number[] = [];
  for (let b = 0; b < 400; b++) {
    const pick = Array.from({ length: ids.length }, () => rows.get(ids[Math.floor(rand() * ids.length)]!)!).flat();
    boots.push(auc(pick.map((i) => rank[i]!), pick.map((i) => ys[i]!)));
  }
  boots.sort((a, b) => a - b);
  const rel = reliability(ps, ys);
  const sub = (k: Kind) => {
    const idx = ys.map((_, i) => i).filter((i) => ys[i] || KIND[i] === k);
    return auc(idx.map((i) => rank[i]!), idx.map((i) => ys[i]!));
  };
  const top = ids.filter((id) => {
    const r = rows.get(id)!;
    const b = r.reduce((x, i) => (rank[i]! > rank[x]! ? i : x), r[0]!);
    return ys[b] === 1;
  }).length;
  const tp = req.pos.filter((p, i) => callOf(p, cutAt(i)) === 'yes').length;
  const fp = req.neg.filter((p, i) => callOf(p, cutAt(i)) === 'yes').length;
  const pos = req.pos.length;
  const un = req.pos.filter((p, i) => callOf(p, cutAt(i)) === 'unsure').length + req.neg.filter((p, i) => callOf(p, cutAt(i)) === 'unsure').length;
  return {
    n: ps.length,
    auc: auc(rank, ys),
    aucLo: boots[Math.floor(0.025 * boots.length)]!,
    aucHi: boots[Math.floor(0.975 * boots.length)]!,
    brier: ps.reduce((s, p, i) => s + (p - ys[i]!) ** 2, 0) / ps.length,
    ece: rel.reduce((s, b) => s + (b.n / ps.length) * Math.abs(b.p - b.rate), 0),
    precision: tp + fp ? tp / (tp + fp) : 0,
    recall: pos ? tp / pos : 0,
    unsure: un / (req.pos.length + req.neg.length),
    byKind: { lookalike: sub('lookalike'), near: sub('near'), other: sub('other') },
    top1: top / ids.length,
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
    return { m, pairs: EVAL_PAIRS.map(([a, b]) => m[reqs.indexOf(a)]![lines.indexOf(b)]!) };
  };
  const lexFoldM = Array.from({ length: FOLDS }, (_, f) => lexWith((i) => fold(i) !== f));
  const lexFold = lexFoldM.map((x) => x.pairs);
  const lexAll = lexWith(() => true).pairs;

  // Requirement-level calibration. The mission asks "is this requirement met by any line?", so the cut-offs are set on
  // the best score over the lines labelled for each requirement (its proof, look-alike, near miss and two other lines
  // from its field), scored by the model that never saw this requirement. With its proof line in the pool the
  // requirement is met; without it, it is not. Only labelled pairs are used: no line is assumed to be a non-match.
  const pools = EVAL_ITEMS.map((_, i) => EVAL_PAIRS.filter(([, , , j]) => j === i).map(([, b]) => b));
  const reqLevel = (s: (k: number, r: number, l: number, a: string, b: string) => number) => {
    const pos: number[] = [];
    const neg: number[] = [];
    EVAL_ITEMS.forEach((it, i) => {
      const k = i % FOLDS;
      const r = reqs.indexOf(it.req);
      let withYes = -Infinity;
      let without = -Infinity;
      for (const b of pools[i]!) {
        const v = s(k, r, lines.indexOf(b), it.req, b);
        withYes = Math.max(withYes, v);
        if (b !== it.yes) without = Math.max(without, v);
      }
      pos.push(withYes);
      neg.push(without);
    });
    return { pos, neg };
  };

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
    const raw = new Array<number>(ys.length).fill(0);
    const ws: number[][] = [];
    for (let k = 0; k < FOLDS; k++) {
      const x = (i: number) => f(lexFold[k]![i]!, sem[i]!, lat[i]!);
      const tr = ys.map((_, i) => i).filter((i) => fold(i) !== k);
      const w = fit(tr.map(x), tr.map((i) => ys[i]!));
      ws.push(w);
      ys.forEach((_, i) => {
        if (fold(i) === k) raw[i] = score(w, x(i));
      });
    }
    const oof = raw;
    const req = reqLevel((k, r, l, a, b) => score(ws[k]!, f(lexFoldM[k]!.m[r]![l]!, cos?.(a, b) ?? 0, late?.(a, b) ?? 0)));
    const cut = conformal(req.neg, req.pos);
    return { name, raw, oof, cut, req, metrics: measure(oof, ys, item, 'held', req, raw) };
  };
  // The word-overlap matcher is a fixed, hand-set curve, not trained: this set's look-alikes are written to share
  // words with the requirement, so a monotone fit gives word overlap no weight at all. It is measured all the same.
  const lexOof = EVAL_PAIRS.map((_, i) => LEXICAL(lexFold[fold(i)]![i]!));
  const lexReq = reqLevel((k, r, l) => LEXICAL(lexFoldM[k]!.m[r]![l]!));
  const lexResult = { name: 'Word overlap (hand-set curve)', raw: lexOof, oof: lexOof, cut: LEXICAL_CUT, req: lexReq, metrics: measure(lexOof, ys, item, LEXICAL_CUT, lexReq) };
  const all = candidates.map(evaluate);
  // A fusion that gives its extra signals no weight is the cosine matcher again: shown once, with a note.
  const same = (a: number[], b: number[]) => a.every((x, i) => Math.abs(x - b[i]!) < 1e-9);
  const learned = all.filter((r, k) => !all.slice(0, k).some((q) => same(q.raw, r.raw)));
  const note = learned.length < all.length ? `Fusing word overlap and late interaction with the cosine gave them zero weight on this set (scores identical to cosine alone), so the simpler matcher is used.` : '';
  // The learned matcher with the best cross-validated AUC is used (the simpler one on a tie).
  const pickAt = learned.reduce((b, r, k) => (r.metrics.auc > learned[b]!.metrics.auc + 1e-9 ? k : b), 0);
  const use = learned.length ? candidates.find((c) => c.name === learned[pickAt]!.name) : undefined;
  const chosen = use ? learned[pickAt]! : lexResult;
  const { oof, cut, req } = chosen;
  const w = use ? fit(EVAL_PAIRS.map((_, i) => use.f(lexAll[i]!, sem[i]!, lat[i]!)), ys) : [-12 * 0.34, 12];
  // The check of the cut-offs is itself held out: each requirement is judged by cut-offs set without its fold.
  const cutFor = (i: number) => (use ? heldCut(req, i) : cut);
  const falseYes = req.neg.filter((p, i) => p > cutFor(i).hi).length / req.neg.length;
  const falseNo = req.pos.filter((p, i) => p < cutFor(i).lo).length / req.pos.length;
  return {
    mode: semantic ? 'semantic' : 'lexical',
    weights: use ? use.names.map((n, k) => [n, w[k]!]) : [['bias', w[0]!], ['word overlap', w[1]!]],
    models: [lexResult, ...learned].map((r) => ({ name: r.name, metrics: r.metrics, used: r === chosen })),
    reliability: reliability(oof, ys),
    alpha: ALPHA,
    items: EVAL_ITEMS.length,
    pairs: EVAL_PAIRS.length,
    falseYes,
    falseNo,
    informative: chosen.metrics.aucLo > 0.5,
    cutoffs: use ? 'conformal' : 'hand-set',
    note,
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
