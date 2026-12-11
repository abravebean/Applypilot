/**
 * The evidence matrix: how likely each line of the person's resume is to show what each requirement line
 * of the posting asks. It never writes anything: it only scores pairs of existing lines, so the validator's
 * guarantee is untouched. Scores come from a lexical similarity (below) and, when the on-device sentence
 * model has run, its cosine; a logistic model trained on labelled pairs (calibrate.ts) turns them into a
 * probability.
 *
 * Pairing: each requirement gets its own piece of evidence by solving the assignment problem (Hungarian
 * algorithm, maximum total similarity), so one generic line can't claim every requirement.
 */
import { findSkills, withImplied, type SkillDef } from '@applypilot/core/ranking/skills.ts';

export interface Unit { id: string; text: string; kind: 'summary' | 'bullet' | 'skill' | 'cert' | 'education'; where: string }
export interface Requirement { text: string; weight: number; context: 'required' | 'preferred' | 'other' }
/** `call`: yes = evidenced, unsure = the matcher can't tell (the person decides), no = nothing likely enough. */
export interface Pair { req: number; unit: number | null; sim: number; call: 'yes' | 'unsure' | 'no'; /** Proven by the skill-list rule, not the matcher. */ listed?: boolean }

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
  /** sim[r][u]: the matcher's probability that unit u shows what requirement r asks (0..1). */
  sim: number[][];
  /** The lexical score behind each probability, and the sentence-model cosine when the model ran. */
  lex: number[][];
  sem: number[][] | null;
  /** The matcher's cut-offs: above `hi` a pairing is evidence; below `lo` it is not; in between, unsure. */
  hi: number;
  lo: number;
  /** listed[r][u]: the skill-list rule fired (every skill the requirement names is listed, word for word, in skills line u). */
  listed: boolean[][];
  /** The assignment: one distinct unit per requirement (null when nothing is likely enough). */
  pairs: Pair[];
}


/**
 * Lexical similarity of every line in `a` to every line in `b`: 0.45 · cosine of character-trigram TF-IDF
 * vectors + 0.35 · IDF-weighted share of a's word stems found in b + 0.35 if both name the same canonical
 * skill (implied skills count), capped at 1. IDF comes from `corpus` (default: a and b together).
 */
export function lexicalMatrix(a: readonly string[], b: readonly string[], extra: readonly SkillDef[], corpus: readonly string[] = [...a, ...b]): number[][] {
  const df = new Map<string, number>();
  const wdf = new Map<string, number>();
  for (const d of corpus) {
    for (const k of trigrams(d).keys()) df.set(k, (df.get(k) ?? 0) + 1);
    for (const k of new Set(wordsOf(d))) wdf.set(k, (wdf.get(k) ?? 0) + 1);
  }
  const n = corpus.length;
  const idf = (d: number | undefined) => Math.log(1 + n / (d ?? 1));
  const vec = (text: string) => {
    const v = new Map<string, number>();
    let norm = 0;
    for (const [k, c] of trigrams(text)) {
      const x = (1 + Math.log(c)) * idf(df.get(k));
      v.set(k, x);
      norm += x * x;
    }
    return { v, norm: Math.sqrt(norm) || 1, stems: new Set(wordsOf(text)), skills: withImplied(findSkills(text, extra)) };
  };
  const A = a.map(vec);
  const B = b.map(vec);
  return A.map((x) =>
    B.map((y) => {
      const [s, l] = x.v.size < y.v.size ? [x, y] : [y, x];
      let dot = 0;
      for (const [k, w] of s.v) dot += w * (l.v.get(k) ?? 0);
      let have = 0;
      let all = 0;
      for (const w of x.stems) {
        const f = idf(wdf.get(w));
        all += f;
        if (y.stems.has(w)) have += f;
      }
      const shared = [...x.skills].some((k) => y.skills.has(k));
      return Math.min(1, 0.45 * (dot / (x.norm * y.norm)) + 0.35 * (all ? have / all : 0) + (shared ? 0.35 : 0));
    }),
  );
}

/** Turns scores into a probability of "this line is evidence"; trained by calibrate.ts. */
export interface Scorer { predict(lex: number, sem: number | null, late: number | null): number; hi: number; lo: number }

export function buildMatrix(reqs: Requirement[], units: Unit[], extra: readonly SkillDef[], scorer: Scorer, sem: number[][] | null = null, late: number[][] | null = null): Matrix {
  const lex = lexicalMatrix(reqs.map((r) => r.text), units.map((u) => u.text), extra);
  const num = (x: number | undefined) => (x !== undefined && Number.isFinite(x) ? x : null);
  const listed = skillListed(reqs, units, extra);
  // A skill-list hit is proof by rule: put it just above the "met" cut-off (a matcher score already higher stays).
  const sim = lex.map((row, r) => row.map((l, u) => {
    const p = scorer.predict(l, num(sem?.[r]?.[u]), num(late?.[r]?.[u]));
    return listed[r]![u] ? Math.max(p, Math.min(1, scorer.hi + 0.01)) : p;
  }));
  const m: Matrix = { reqs, units, sim, lex, sem, hi: scorer.hi, lo: scorer.lo, listed, pairs: [] };
  m.pairs = solveMatrix(m);
  return m;
}

/**
 * The skill-list rule: a short requirement that names skills ("SQL and PostgreSQL") is proven by a skills line that
 * lists every one of them. Only skills written on the line count (implied skills are for scoring, never proof), and a
 * requirement with a number in it ("5 years of SQL") is never proven by a list.
 */
export function skillListed(reqs: readonly Requirement[], units: readonly Unit[], extra: readonly SkillDef[]): boolean[][] {
  const lists = units.map((u) => (u.kind === 'skill' ? findSkills(u.text, extra) : null));
  return reqs.map((r) => {
    const want = /\d/.test(r.text) || wordsOf(r.text).length > 8 ? new Set<string>() : findSkills(r.text, extra);
    return lists.map((have) => !!have && want.size > 0 && [...want].every((k) => have.has(k)));
  });
}

/** The assignment for a matrix (re-run it after changing similarities). */
export function solveMatrix(m: Matrix): Pair[] {
  const pick = hungarian(m.sim);
  return m.reqs.map((_, r) => {
    const j = pick[r] ?? -1;
    const s = j >= 0 ? m.sim[r]![j]! : 0;
    const call = j < 0 || s < m.lo ? 'no' : s > m.hi ? 'yes' : 'unsure';
    return { req: r, unit: call === 'no' ? null : j, sim: s, call, ...(j >= 0 && m.listed[r]?.[j] ? { listed: true } : {}) };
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

/** Weighted share of requirements a set of units answers (each takes its best unit in the set; a unit at the evidence cut-off counts in full). */
export function evidenceScore(m: Matrix, unitIds: ReadonlySet<number>, reqIdx: readonly number[] = m.reqs.map((_, i) => i)): number {
  let got = 0;
  let all = 0;
  for (const r of reqIdx) {
    const req = m.reqs[r]!;
    all += req.weight;
    let best = 0;
    for (const u of unitIds) best = Math.max(best, m.sim[r]![u]!);
    got += req.weight * Math.min(1, best / (m.hi || 1));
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
