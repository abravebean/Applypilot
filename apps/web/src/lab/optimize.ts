/**
 * Exact line selection: searches every page that can be made from the person's own lines (every subset of
 * each role's lines within the role limits, each approved summary) and returns the one the screeners score
 * highest that fits the page budget. When a resume is too large to search whole, each role is cut to its
 * strongest lines first, and the result says so. It also returns the Pareto front between the keyword
 * screen and the hiring-manager screen, so the trade-off is visible rather than hidden in one weighted score.
 *
 * Which line leads each role is part of the search (the six-second skim reads it); the rest follow in value order.
 */
import type { MasterResume } from '@applypilot/core/config/schema.ts';
import { findSkills, withImplied, type SkillDef } from '@applypilot/core/ranking/skills.ts';
import { pageSections } from '@applypilot/core/tailoring/layout.ts';
import { bySubheading, leadWord } from '@applypilot/core/tailoring/select.ts';
import type { TailoredResume } from '@applypilot/core/tailoring/types.ts';

export interface Lexicon { asked: Map<string, number>; total: number; extra: readonly SkillDef[]; titleWords: Set<string> }
export interface Screen { ats: number; manager: number; skim: number; total: number }

export const words = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9+#]+/).filter((w) => w.length > 2));
export const skillsIn = (text: string, lex: Lexicon) => [...withImplied(findSkills(text, lex.extra))].filter((s) => lex.asked.has(s));
const weightOf = (skills: Iterable<string>, lex: Lexicon) => [...new Set(skills)].reduce((n, s) => n + (lex.asked.get(s) ?? 0), 0);
export const bulletsOf = (r: TailoredResume) => [...r.experience.flatMap((e) => e.bullets), ...r.projects.flatMap((p) => p.bullets)];
export const chars = (r: TailoredResume) => r.summary.text.length + bulletsOf(r).reduce((n, b) => n + b.text.length, 0);
/** How much a line is worth to this posting: skills it shows, plus a little for a stated result. */
export const lineValue = (text: string, lex: Lexicon) => weightOf(skillsIn(text, lex), lex) + (/\d/.test(text) ? 0.3 : 0);
const quality = (text: string, lex: Lexicon) => (skillsIn(text, lex).length ? 1 : 0.35) * (/\d/.test(text) ? 1 : 0.75);

/** Keyword screen: share of the posting's weighted skills that the summary and lines (not just the skills list) show. */
function ats(r: TailoredResume, lex: Lexicon): number {
  if (!lex.total) return 0.5;
  return Math.min(1, weightOf([r.summary.text, ...bulletsOf(r).map((b) => b.text)].flatMap((t) => skillsIn(t, lex)), lex) / lex.total);
}
/** Hiring manager: each line should be on topic and show a result; six strong lines is a full story, fewer read thin. */
function manager(r: TailoredResume, lex: Lexicon): number {
  const bs = bulletsOf(r);
  return bs.reduce((a, b) => a + quality(b.text, lex), 0) / Math.max(bs.length, 6);
}
/** Six-second skim: the summary, the newest title and the first line of each role. */
function skim(r: TailoredResume, lex: Lexicon): number {
  const top = [r.summary.text, ...r.experience.map((e) => e.bullets[0]?.text ?? '')];
  const cover = lex.total ? Math.min(1, weightOf(top.flatMap((t) => skillsIn(t, lex)), lex) / lex.total) : 0.5;
  return 0.7 * cover + 0.3 * titleOverlap(r.experience[0]?.title ?? '', lex);
}
const titleOverlap = (title: string, lex: Lexicon) => Math.min(1, 1.5 * ([...words(title)].filter((w) => lex.titleWords.has(w)).length / Math.max(1, lex.titleWords.size)));
/** The unrounded screen score: the search maximises this, so ties in the rounded score don't decide the pick. */
const exactScore = (a: number, m: number, s: number, fill: number) => 100 * (0.4 * a + 0.35 * m + 0.25 * s) * (0.8 + 0.2 * fill);
const combine = (a: number, m: number, s: number, fill: number) => Math.round(exactScore(a, m, s, fill));

/** The parts of the screen that weights apply to, for robustness checks: score = (w · parts) · fill. */
export function screenParts(r: TailoredResume, lex: Lexicon, budget: number): { parts: [number, number, number]; fill: number } {
  return { parts: [ats(r, lex), manager(r, lex), skim(r, lex)], fill: 0.8 + 0.2 * Math.min(1, chars(r) / (0.8 * budget)) };
}
export const weighted = (p: ReturnType<typeof screenParts>, w: readonly [number, number, number]) => (w[0] * p.parts[0] + w[1] * p.parts[1] + w[2] * p.parts[2]) * p.fill;

export function screen(r: TailoredResume, lex: Lexicon, budget: number): Screen {
  const s = { ats: ats(r, lex), manager: manager(r, lex), skim: skim(r, lex) };
  return { ...s, total: combine(s.ats, s.manager, s.skim, Math.min(1, chars(r) / (0.8 * budget))) };
}

// ---------------------------------------------------------------- exact search

export interface Optimum {
  resume: TailoredResume;
  screen: Screen;
  /** The score the search computed incrementally; equals screen.total (tested). */
  leafScore: number;
  /** Pages scored. */
  searched: number;
  /** Branches of the search cut because they could not fit the page (each may hold many pages). */
  overBudget: number;
  /** True when every page was searched; false when roles were first cut to their strongest lines. */
  complete: boolean;
  /** Non-dominated (keyword, manager) points, and a sample of all pages for the scatter. */
  front: Array<[number, number]>;
  cloud: Array<[number, number]>;
}

interface Line { id: string; text: string; len: number; skills: number[]; q: number; value: number }
interface Section { kind: 'experience' | 'projects'; id: string; min: number; max: number; lines: Line[] }

const LIMIT = 300_000;
const MAX_PER_ROLE = 5;

function* subsets(lines: Line[], min: number, max: number, start = 0, cur: Line[] = []): Generator<Line[]> {
  if (cur.length >= min) yield cur;
  if (cur.length === max) return;
  for (let i = start; i < lines.length; i++) yield* subsets(lines, min, max, i + 1, [...cur, lines[i]!]);
}
const choose = (n: number, k: number) => { let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return r; };
/** Pages per section: every subset, times (for roles) the choice of which line leads, since the skim reads it. */
const count = (s: Section) => { let c = 0; for (let k = s.min; k <= Math.min(s.max, s.lines.length); k++) c += choose(s.lines.length, k) * (s.kind === 'experience' ? Math.max(1, k) : 1); return c; };

/** No two lines in one section start with the same word ("Ran ... Ran ..."), unless every one of them is forced. */
function leadsDiffer(sub: readonly Line[], forced: (l: Line) => boolean): boolean {
  const by = new Map<string, Line[]>();
  for (const l of sub) {
    const w = leadWord(l.text);
    if (w) by.set(w, [...(by.get(w) ?? []), l]);
  }
  return [...by.values()].every((ls) => ls.length < 2 || ls.every(forced));
}

/**
 * `force`: line ids ("<section>:<line>") that must be on the page (the critic's requests).
 * Returns null when no page fits (then the caller keeps the production default).
 */
export function optimize(master: MasterResume, lex: Lexicon, budget: number, force: ReadonlySet<string> = new Set()): Optimum | null {
  const skillIdx = new Map([...lex.asked.keys()].map((s, i) => [s, i]));
  const weights = [...lex.asked.values()];
  const toLine = (b: { id: string; text: string }): Line => ({
    id: b.id, text: b.text, len: b.text.length, skills: skillsIn(b.text, lex).map((s) => skillIdx.get(s)!), q: quality(b.text, lex), value: lineValue(b.text, lex),
  });
  const byValue = (a: Line, b: Line) => b.value - a.value;
  const sections: Section[] = [
    ...master.experience.map((e) => ({ kind: 'experience' as const, id: e.id, min: e.bullets.length ? 1 : 0, max: MAX_PER_ROLE, lines: e.bullets.map((b) => toLine(b)).sort(byValue) })),
    ...master.projects.map((p) => ({ kind: 'projects' as const, id: p.id, min: 0, max: Math.min(2, p.bullets.length), lines: p.bullets.map((b) => toLine(b)).sort(byValue) })),
  ];
  const summaries = master.summaries.filter((s) => s.approved);
  // Too many pages to search whole: cut the role with the most options to its strongest lines, keeping forced ones.
  let complete = true;
  const total = () => sections.reduce((n, s) => n * count(s), summaries.length);
  while (total() > LIMIT) {
    // The section with the most options that still has a line it may drop (not forced, above its minimum).
    const cut = [...sections]
      .sort((a, b) => count(b) - count(a))
      .map((s) => ({ s, drop: s.lines.length > Math.max(1, s.min) ? [...s.lines].reverse().find((l) => !force.has(`${s.id}:${l.id}`)) : undefined }))
      .find((x) => x.drop);
    if (!cut) break;
    cut.s.lines = cut.s.lines.filter((l) => l !== cut.drop);
    complete = false;
  }
  // Each option is a subset with one of its lines leading; the rest follow in value order.
  const options = sections.map((s) =>
    [...subsets(s.lines, s.min, s.max)]
      .filter((sub) => [...force].every((f) => !f.startsWith(`${s.id}:`) || sub.some((l) => `${s.id}:${l.id}` === f)))
      .filter((sub) => leadsDiffer(sub, (l) => force.has(`${s.id}:${l.id}`)))
      .flatMap((sub) => (s.kind !== 'experience' || sub.length < 2 ? [sub] : sub.map((lead) => [lead, ...sub.filter((l) => l !== lead)]))),
  );
  const titleTerm = titleOverlap(master.experience[0]?.title ?? '', lex);

  const counts = new Int32Array(weights.length);
  const topCounts = new Int32Array(weights.length);
  let got = 0, topGot = 0;
  const add = (skills: number[], arr: Int32Array, top: boolean, sign: 1 | -1) => {
    for (const i of skills) {
      const before = arr[i]!;
      arr[i] = before + sign;
      const w = weights[i]!;
      if (sign === 1 && before === 0) { if (top) topGot += w; else got += w; }
      if (sign === -1 && before === 1) { if (top) topGot -= w; else got -= w; }
    }
  };
  let best: { score: number; summary: number; picks: Line[][] } | null = null;
  let searched = 0, overBudget = 0;
  const front: Array<[number, number]> = [];
  const grid = new Set<string>();
  const cloud: Array<[number, number]> = [];
  const picks: Line[][] = [];
  const nRoles = master.experience.length;

  const leaf = (sumIdx: number, len: number, q: number, n: number) => {
    searched++;
    const a = lex.total ? Math.min(1, got / lex.total) : 0.5;
    const m = q / Math.max(n, 6);
    const s = 0.7 * (lex.total ? Math.min(1, topGot / lex.total) : 0.5) + 0.3 * titleTerm;
    const score = exactScore(a, m, s, Math.min(1, len / (0.8 * budget)));
    if (!best || score > best.score + 1e-9) best = { score, summary: sumIdx, picks: picks.map((p) => p) };
    const key = `${Math.round(a * 60)}:${Math.round(m * 60)}`;
    if (!grid.has(key)) { grid.add(key); cloud.push([a, m]); }
    if (!front.some(([x, y]) => x >= a && y >= m)) {
      for (let i = front.length - 1; i >= 0; i--) if (front[i]![0] <= a && front[i]![1] <= m) front.splice(i, 1);
      front.push([a, m]);
    }
  };
  const dfs = (k: number, sumIdx: number, len: number, q: number, n: number) => {
    if (len > budget) { overBudget++; return; }
    if (k === sections.length) return leaf(sumIdx, len, q, n);
    for (const sub of options[k]!) {
      const subLen = sub.reduce((x, l) => x + l.len, 0);
      if (len + subLen > budget) { overBudget++; continue; }
      for (const l of sub) add(l.skills, counts, false, 1);
      if (k < nRoles && sub[0]) add(sub[0].skills, topCounts, true, 1);
      picks[k] = sub;
      dfs(k + 1, sumIdx, len + subLen, q + sub.reduce((x, l) => x + l.q, 0), n + sub.length);
      for (const l of sub) add(l.skills, counts, false, -1);
      if (k < nRoles && sub[0]) add(sub[0].skills, topCounts, true, -1);
    }
  };
  summaries.forEach((s, i) => {
    const sk = skillsIn(s.text, lex).map((x) => skillIdx.get(x)!);
    add(sk, counts, false, 1);
    add(sk, topCounts, true, 1);
    dfs(0, i, s.text.length, 0, 0);
    add(sk, counts, false, -1);
    add(sk, topCounts, true, -1);
  });
  const win = best as { score: number; summary: number; picks: Line[][] } | null;
  if (!win) return null;
  const summary = summaries[win.summary]!;
  const chosen = (own: MasterResume['experience'][number]['bullets'], picked: Line[]) => bySubheading(picked.map((l) => ({ ...own.find((b) => b.id === l.id)! })));
  const resume: TailoredResume = {
    contact: { ...master.contact },
    summary: { id: summary.id, text: summary.text },
    skills: master.skills.map((g) => ({ category: g.category, items: [...g.items].sort((a, b) => lineValue(b, lex) - lineValue(a, lex)) })),
    experience: master.experience.map((e, i) => ({ ...e, bullets: chosen(e.bullets, win.picks[i]!) })),
    // A project left with none of its lines is off the page; one the resume only names stays.
    projects: master.projects.map((p, j) => ({ ...p, bullets: chosen(p.bullets, win.picks[nRoles + j]!) })).filter((p, j) => p.bullets.length > 0 || !master.projects[j]!.bullets.length),
    certifications: [...master.certifications],
    education: master.education.map((e) => e.line),
    sections: pageSections(master),
  };
  return { resume, screen: screen(resume, lex, budget), leafScore: Math.round(win.score), searched, overBudget, complete, front: front.sort((a, b) => a[0] - b[0]), cloud };
}
