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
 * scores of the line each requirement would cite sets two cut-offs: above `hi`, a cited line that isn't the proof
 * is called proof at most `alpha` of the time; below `lo`, a cited line that is the proof is missed at most `alpha`
 * of the time (that covers only requirements whose proof ranks first; the page reports the miss rate over all of
 * them, 1 − recall, which is far higher). Between them the matcher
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
  /** Of requirements with a proof line, the share whose cited line falls below `lo` (called unmet). */
  calledNo: number;
  /** True when its "met" calls count as proof: better than chance, and held out at least MIN_PRECISION of them cite the right line. */
  informative: boolean;
  /** True when it ranks lines better than chance (AUC interval above 0.5): good enough to suggest a line, not to prove. */
  ranks: boolean;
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
/** Held-out share of "met" calls that cite the right line, below which the matcher only suggests. */
export const MIN_PRECISION = 0.5;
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
 * L2-regularised logistic regression with every weight but the intercept kept >= 0. The matcher has at most four
 * features, so the constrained optimum is found exactly: every subset of features is fitted unconstrained (damped
 * Newton with a backtracking line search), and the feasible fit with the lowest loss wins. Deterministic.
 */
export function fit(xs: number[][], ys: number[], l2 = 1e-3): number[] {
  const d = xs[0]!.length;
  const loss = (w: number[]) =>
    xs.reduce((s, x, i) => {
      const z = x.reduce((a, v, k) => a + v * w[k]!, 0);
      // log(1 + e^z) - y z, computed stably.
      return s + (z > 0 ? z + Math.log1p(Math.exp(-z)) : Math.log1p(Math.exp(z))) - ys[i]! * z;
    }, 0) / xs.length + w.reduce((a, v, k) => a + (k ? (l2 / 2) * v * v : 0), 0);
  let best: { w: number[]; f: number } | null = null;
  for (let mask = 0; mask < 1 << (d - 1); mask++) {
    const idx = [0, ...Array.from({ length: d - 1 }, (_, k) => k + 1).filter((k) => mask & (1 << (k - 1)))];
    const full = (v: number[]) => {
      const out = new Array<number>(d).fill(0);
      idx.forEach((k, a) => (out[k] = v[a]!));
      return out;
    };
    let w = new Array<number>(idx.length).fill(0);
    for (let it = 0; it < 50; it++) {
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
      if (step.some((v) => !Number.isFinite(v))) break;
      // Backtracking: halve the step until the loss goes down (near-separable data can overshoot).
      const f0 = loss(full(w));
      let t = 1;
      let next = w.map((v, a) => v - step[a]!);
      while (t > 1e-6 && !(loss(full(next)) <= f0)) {
        t /= 2;
        next = w.map((v, a) => v - t * step[a]!);
      }
      w = next;
      if (t * Math.max(...step.map(Math.abs)) < 1e-10) break;
    }
    const wf = full(w);
    if (wf.some((v, k) => k && v < 0) || wf.some((v) => !Number.isFinite(v))) continue;
    const f = loss(wf);
    if (!best || f < best.f - 1e-12) best = { w: wf, f };
  }
  return best!.w;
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
/** Requirement-level scores of cited lines: right citations (pos) and wrong ones (neg), with each one's fold. */
interface Req {
  pos: number[]; neg: number[]; posF: number[]; negF: number[]; items: number;
  /** Per requirement, with its proof line in the pool: the cited line's score, whether it is the proof, its fold. */
  cited: Array<{ s: number; right: boolean; f: number }>;
}
function heldCut(req: Req, fold: number) {
  return conformal(req.neg.filter((_, j) => req.negF[j] !== fold), req.pos.filter((_, j) => req.posF[j] !== fold));
}

/** Ranking and calibration are measured per pair; precision, recall and the unsure share per requirement (its best line, with and without its proof line in the pool), since that is the call the mission makes. */
function measure(ps: number[], ys: number[], item: number[], cut: { hi: number; lo: number } | 'held', req: Req, rank: number[] = ps): Metrics {
  // 'held': conformal cut-offs set without each requirement's fold, so precision and recall are out of sample too.
  const cutAt = (fold: number) => (cut === 'held' ? heldCut(req, fold) : cut);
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
  const tp = req.pos.filter((p, i) => callOf(p, cutAt(req.posF[i]!)) === 'yes').length;
  const fp = req.neg.filter((p, i) => callOf(p, cutAt(req.negF[i]!)) === 'yes').length;
  // Recall over every requirement that has a proof line: a wrong citation is a miss.
  const pos = req.items;
  const un = req.pos.filter((p, i) => callOf(p, cutAt(req.posF[i]!)) === 'unsure').length + req.neg.filter((p, i) => callOf(p, cutAt(req.negF[i]!)) === 'unsure').length;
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
export function trainMatcher(cos?: (a: string, b: string) => number | undefined, late?: (a: string, b: string) => number | undefined, signal = 'cosine'): Matcher {
  // Without the model nothing depends on the visitor's input, so the lexical result is computed once per page.
  // `signal` names the model score (sentence cosine, or entailment) in the candidates and weights shown.
  if (!cos) return (lexicalOnly ??= train());
  return train(cos, late, signal);
}

function train(cos?: (a: string, b: string) => number | undefined, late?: (a: string, b: string) => number | undefined, signal = 'cosine'): Matcher {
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

  // Requirement-level calibration. The mission cites one line as the proof of a requirement: the best-scoring one. So
  // the cut-offs are set on that cited line's score, over the lines labelled for each requirement (its proof,
  // look-alike, near miss and two other lines from its field), scored by the model that never saw this requirement.
  // A call is right only when the cited line is the proof line: a look-alike that outscores the proof counts as a
  // wrong "met", and so does the best line of the pool with the proof taken out. Only labelled pairs are used.
  const pools = EVAL_ITEMS.map((_, i) => EVAL_PAIRS.filter(([, , , j]) => j === i).map(([, b]) => b));
  const reqLevel = (s: (k: number, r: number, l: number, a: string, b: string) => number) => {
    const out: Req = { pos: [], neg: [], posF: [], negF: [], items: EVAL_ITEMS.length, cited: [] };
    EVAL_ITEMS.forEach((it, i) => {
      const k = i % FOLDS;
      const r = reqs.indexOf(it.req);
      let yes = -Infinity;
      let other = -Infinity;
      for (const b of pools[i]!) {
        const v = s(k, r, lines.indexOf(b), it.req, b);
        if (b === it.yes) yes = v;
        else other = Math.max(other, v);
      }
      // With the proof in the pool: right if the proof is cited (strictly best). Without it, whatever is cited is wrong.
      // Each distinct score enters the calibration once: when the proof isn't cited, both cases cite the same line.
      if (yes > other) (out.pos.push(yes), out.posF.push(k));
      out.neg.push(other);
      out.negF.push(k);
      out.cited.push({ s: Math.max(yes, other), right: yes > other, f: k });
    });
    return out;
  };

  const candidates: Candidate[] = [];
  if (semantic) {
    const title = signal === 'cosine' ? 'Sentence cosine' : signal[0]!.toUpperCase() + signal.slice(1);
    candidates.push({ name: `${title} only`, names: ['bias', signal], f: (_l, s) => [1, 4 * s] });
    candidates.push(
      hasLate
        ? { name: `Lexical + ${signal} + late interaction`, names: ['bias', 'lexical', signal, 'late interaction'], f: (l, s, t) => [1, 4 * l, 4 * s, 4 * t] }
        : { name: `Lexical + ${signal}`, names: ['bias', 'lexical', signal], f: (l, s) => [1, 4 * l, 4 * s] },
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
    return { name, raw, oof, cut, req, ws, metrics: measure(oof, ys, item, 'held', req, raw) };
  };
  // The word-overlap matcher is a fixed, hand-set curve, not trained: this set's look-alikes are written to share
  // words with the requirement, so a monotone fit gives word overlap no weight at all. It is measured all the same.
  const lexOof = EVAL_PAIRS.map((_, i) => LEXICAL(lexFold[fold(i)]![i]!));
  const lexReq = reqLevel((k, r, l) => LEXICAL(lexFoldM[k]!.m[r]![l]!));
  const lexResult = { name: 'Word overlap (hand-set curve)', raw: lexOof, oof: lexOof, cut: LEXICAL_CUT, req: lexReq, ws: [] as number[][], metrics: measure(lexOof, ys, item, LEXICAL_CUT, lexReq) };
  const all = candidates.map(evaluate);
  // A fusion that gives its extra signals no weight is the cosine matcher again: shown once, with a note.
  const same = (a: number[], b: number[]) => a.every((x, i) => Math.abs(x - b[i]!) < 1e-9);
  const learned = all.filter((r, k) => !all.slice(0, k).some((q) => same(q.raw, r.raw)));
  const dropped = candidates.slice(1).flatMap((c) => c.names.filter((n) => n !== 'bias' && n !== signal));
  const note = learned.length < all.length ? `Fusing ${dropped.join(' and ')} with the ${signal} gave ${dropped.length > 1 ? 'them' : 'it'} zero weight on this set (scores identical to ${signal} alone), so the simpler matcher is used.` : '';
  // The learned matcher with the best cross-validated AUC is used (the simpler one on a tie).
  const pickAt = learned.reduce((b, r, k) => (r.metrics.auc > learned[b]!.metrics.auc + 1e-9 ? k : b), 0);
  const use = learned.length ? candidates.find((c) => c.name === learned[pickAt]!.name) : undefined;
  const chosen = use ? learned[pickAt]! : lexResult;
  const { oof, cut, req } = chosen;
  // Cross-conformal: live scores are the average of the fold models, the same models whose held-out scores set the
  // cut-offs (a refit on all the data would be a different model from the one that was calibrated).
  const ws = chosen.ws;
  const w = use ? ws[0]!.map((_, k) => ws.reduce((a, v) => a + v[k]!, 0) / ws.length) : [-12 * 0.34, 12];
  const live = (x: number[]) => ws.reduce((a, v) => a + score(v, x), 0) / ws.length;
  // The check of the cut-offs is itself held out: each requirement is judged by cut-offs set without its fold.
  const cutFor = (fold: number) => (use ? heldCut(req, fold) : cut);
  const falseYes = req.neg.filter((p, i) => p > cutFor(req.negF[i]!).hi).length / req.neg.length;
  // Of every requirement that has a proof line: the share not called "met" with that line (unmet, unsure, or met
  // with the wrong line). This is 1 − recall, so the page can't report a miss rate over the easy cases only.
  const falseNo = req.cited.filter((c) => !(c.right && callOf(c.s, cutFor(c.f)) === 'yes')).length / req.cited.length;
  const calledNo = req.cited.filter((c) => callOf(c.s, cutFor(c.f)) === 'no').length / req.cited.length;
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
    calledNo,
    // Its "met" calls count as proof only if, held out, at least half of them cite the right line.
    informative: chosen.metrics.aucLo > 0.5 && chosen.metrics.precision >= MIN_PRECISION,
    ranks: chosen.metrics.aucLo > 0.5,
    cutoffs: use ? 'conformal' : 'hand-set',
    note,
    hi: cut.hi,
    lo: cut.lo,
    predict: (l, s, t) => {
      if (!use) return LEXICAL(l);
      if (s !== null && (!hasLate || t !== null)) return live(use.f(l, s, t ?? 0));
      // A cell the model has no scores for (a line derived from role dates): the word-overlap matcher's call,
      // placed on this matcher's scale so "yes", "unsure" and "no" mean the same.
      const c = callOf(LEXICAL(l), LEXICAL_CUT);
      return c === 'yes' ? Math.min(1, cut.hi + 0.05) : c === 'no' ? cut.lo / 2 : (cut.lo + cut.hi) / 2;
    },
  };
}
