/**
 * The evidence matrix: how well each line of the person's resume answers each requirement line of the
 * posting, by meaning-bearing overlap rather than a fixed skill list. It never writes anything: it only
 * scores pairs of existing lines, so the validator's guarantee is untouched.
 *
 * Similarity of two lines = 0.45 · cosine of character-trigram TF-IDF vectors (catches "licensed" ~ "license",
 * "Texas RN" ~ "RN license (Texas)") + 0.35 · IDF-weighted share of the requirement's word stems the
 * evidence has + 0.35 if both name the same canonical skill (implied skills count), capped at 1.
 * IDF comes from the posting and the resume together, so words every line uses ("experience") count little.
 *
 * Pairing: each requirement gets its own piece of evidence by solving the assignment problem (Hungarian
 * algorithm, maximum total similarity), so one generic line can't claim every requirement.
 */
import { findSkills, withImplied, type SkillDef } from '@applypilot/core/ranking/skills.ts';

export interface Unit { id: string; text: string; kind: 'summary' | 'bullet' | 'skill' | 'cert' | 'education'; where: string }
export interface Requirement { text: string; weight: number; context: 'required' | 'preferred' | 'other' }
export interface Pair { req: number; unit: number | null; sim: number }

const STOP = new Set('a an and or the of to in on for with at by from as is are be will you your our we us this that who what have has it its their they them can able strong plus work working years year experience including such using use etc into across within per'.split(' '));
const stem = (w: string) => w.replace(/(ings|ing|ed|es|s|ly)$/, '').replace(/(e)$/, '');
const wordsOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9+#/ ]+/g, ' ').split(/[\s/]+/).filter((w) => w.length > 1 && !STOP.has(w)).map(stem).filter(Boolean);
function trigrams(s: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const w of wordsOf(s)) {
    const t = ` ${w} `;
    for (let i = 0; i + 3 <= t.length; i++) m.set(t.slice(i, i + 3), (m.get(t.slice(i, i + 3)) ?? 0) + 1);
  }
  return m;
}

export interface Matrix {
  reqs: Requirement[];
  units: Unit[];
  /** sim[r][u] in 0..1 */
  sim: number[][];
  /** The assignment: one distinct unit per requirement (null when nothing is close enough). */
  pairs: Pair[];
}

/** Similarity at or above this counts as evidence. */
export const COVERED = 0.34;

export function buildMatrix(reqs: Requirement[], units: Unit[], extra: readonly SkillDef[]): Matrix {
  const docs = [...reqs.map((r) => r.text), ...units.map((u) => u.text)];
  const grams = docs.map(trigrams);
  const stems = docs.map((d) => new Set(wordsOf(d)));
  const skills = docs.map((d) => withImplied(findSkills(d, extra)));
  const df = new Map<string, number>();
  const wdf = new Map<string, number>();
  for (const g of grams) for (const k of g.keys()) df.set(k, (df.get(k) ?? 0) + 1);
  for (const s of stems) for (const k of s) wdf.set(k, (wdf.get(k) ?? 0) + 1);
  const n = docs.length;
  const idf = (d: number) => Math.log(1 + n / d);
  const vecs = grams.map((g) => {
    const v = new Map<string, number>();
    let norm = 0;
    for (const [k, c] of g) {
      const x = (1 + Math.log(c)) * idf(df.get(k)!);
      v.set(k, x);
      norm += x * x;
    }
    return { v, norm: Math.sqrt(norm) || 1 };
  });
  const cos = (a: number, b: number) => {
    const [x, y] = vecs[a]!.v.size < vecs[b]!.v.size ? [vecs[a]!, vecs[b]!] : [vecs[b]!, vecs[a]!];
    let dot = 0;
    for (const [k, w] of x.v) dot += w * (y.v.get(k) ?? 0);
    return dot / (x.norm * y.norm);
  };
  const sim = reqs.map((_, r) =>
    units.map((_, j) => {
      const u = reqs.length + j;
      const rs = stems[r]!;
      let have = 0;
      let all = 0;
      for (const w of rs) {
        const x = idf(wdf.get(w)!);
        all += x;
        if (stems[u]!.has(w)) have += x;
      }
      const shared = [...skills[r]!].some((s) => skills[u]!.has(s));
      return Math.min(1, 0.45 * cos(r, u) + 0.35 * (all ? have / all : 0) + (shared ? 0.35 : 0));
    }),
  );
  const m: Matrix = { reqs, units, sim, pairs: [] };
  m.pairs = solveMatrix(m);
  return m;
}

/** The assignment for a matrix (re-run it after changing similarities). */
export function solveMatrix(m: Matrix): Pair[] {
  const pick = hungarian(m.sim);
  return m.reqs.map((_, r) => {
    const j = pick[r] ?? -1;
    const s = j >= 0 ? m.sim[r]![j]! : 0;
    return { req: r, unit: j >= 0 && s >= COVERED ? j : null, sim: s };
  });
}

/**
 * Maximum-weight assignment of rows to distinct columns (Hungarian algorithm, O(n²m) with potentials).
 * Returns the column for each row, or -1 when there are more rows than columns and the row got none.
 */
export function hungarian(w: number[][]): number[] {
  const rows = w.length;
  const cols = rows ? w[0]!.length : 0;
  if (!rows || !cols) return Array(rows).fill(-1);
  // Square cost matrix (minimise 1 - w), padded with zero-similarity dummies.
  const n = Math.max(rows, cols);
  const cost = (i: number, j: number) => (i < rows && j < cols ? 1 - w[i]![j]! : 1);
  const u = new Float64Array(n + 1);
  const v = new Float64Array(n + 1);
  const p = new Int32Array(n + 1);
  const way = new Int32Array(n + 1);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Float64Array(n + 1).fill(Infinity);
    const used = new Uint8Array(n + 1);
    do {
      used[j0] = 1;
      const i0 = p[j0]!;
      let delta = Infinity;
      let j1 = 0;
      for (let j = 1; j <= n; j++) {
        if (used[j]) continue;
        const cur = cost(i0 - 1, j - 1) - u[i0]! - v[j]!;
        if (cur < minv[j]!) {
          minv[j] = cur;
          way[j] = j0;
        }
        if (minv[j]! < delta) {
          delta = minv[j]!;
          j1 = j;
        }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) {
          u[p[j]!] = u[p[j]!]! + delta;
          v[j] = v[j]! - delta;
        } else minv[j] = minv[j]! - delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = way[j0]!;
      p[j0] = p[j1]!;
      j0 = j1;
    } while (j0);
  }
  const out = Array<number>(rows).fill(-1);
  for (let j = 1; j <= n; j++) if (p[j]! >= 1 && p[j]! <= rows && j <= cols) out[p[j]! - 1] = j - 1;
  return out;
}

/** Weighted share of requirements a set of units answers (each requirement takes its best unit in the set). */
export function evidenceScore(m: Matrix, unitIds: ReadonlySet<number>, reqIdx: readonly number[] = m.reqs.map((_, i) => i)): number {
  let got = 0;
  let all = 0;
  for (const r of reqIdx) {
    const req = m.reqs[r]!;
    all += req.weight;
    let best = 0;
    for (const u of unitIds) best = Math.max(best, m.sim[r]![u]!);
    got += req.weight * Math.min(1, best / 0.6);
  }
  return all ? got / all : 0;
}

/** Small seeded PRNG (mulberry32) so bootstrap intervals replay identically. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Bootstrap over the posting's requirement lines: how much of the difference between two resumes would
 * survive if the posting had asked for a resampled set of things. Returns the mean and a 95% interval, in points.
 */
export function bootstrapLift(m: Matrix, a: ReadonlySet<number>, b: ReadonlySet<number>, samples = 1000, seed = 7): { mean: number; lo: number; hi: number } {
  const n = m.reqs.length;
  if (!n) return { mean: 0, lo: 0, hi: 0 };
  const rand = rng(seed);
  const out: number[] = [];
  for (let s = 0; s < samples; s++) {
    const idx = Array.from({ length: n }, () => Math.floor(rand() * n));
    out.push(100 * (evidenceScore(m, b, idx) - evidenceScore(m, a, idx)));
  }
  out.sort((x, y) => x - y);
  const mean = out.reduce((x, y) => x + y, 0) / out.length;
  return { mean, lo: out[Math.floor(0.025 * samples)]!, hi: out[Math.floor(0.975 * samples)]! };
}
