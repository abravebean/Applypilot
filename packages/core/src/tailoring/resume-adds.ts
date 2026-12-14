import type { MasterResume } from '../config/schema.ts';

/**
 * Keywords the person said they really have, and where on their resume they belong. Only the person's own words
 * go in: a skill name, or a line they confirmed (and could edit) for their summary, a role or a project.
 * Nothing here is guessed; the popup asks.
 */
export interface ResumeAdd {
  kw: string;
  where: 'skills' | 'summary' | `exp:${string}` | `proj:${string}`;
  line?: string;
}

export interface Place { value: ResumeAdd['where']; label: string }

export function placesFor(m: MasterResume): Place[] {
  return [
    { value: 'skills', label: 'Skills list' },
    ...(m.summaries.length ? [{ value: 'summary' as const, label: 'Summary' }] : []),
    ...m.experience.map((e) => ({ value: `exp:${e.id}` as const, label: [e.title, e.company].filter(Boolean).join(', ') })),
    ...m.projects.map((p) => ({ value: `proj:${p.id}` as const, label: `Project: ${p.name}` })),
  ];
}

/** The suggested line, which the person edits until it's true. */
export function suggestLine(kw: string, where: ResumeAdd['where']): string {
  if (where === 'skills') return '';
  return where === 'summary' ? `Experienced with ${kw}.` : `Used ${kw} to `;
}

const WORD = /[a-z0-9+#.]{3,}/g;
const STOP = new Set(['and', 'the', 'for', 'with', 'you', 'our', 'are', 'will', 'your', 'this', 'that', 'from', 'have', 'work', 'experience']);
const bag = (t: string) => new Set((t.toLowerCase().match(WORD) ?? []).filter((w) => !STOP.has(w)));

/**
 * Where the keyword most likely belongs: the role or project whose title and lines share the most words with the
 * posting's sentences that mention it. Plain word overlap on this computer, a suggestion the person can change;
 * 'skills' when nothing on the resume is close.
 */
export function bestPlace(m: MasterResume, kw: string, posting: string): ResumeAdd['where'] {
  const near = posting.split(/(?<=[.!?\n])\s+/).filter((s) => s.toLowerCase().includes(kw.toLowerCase()));
  const ask = bag(`${kw} ${near.join(' ')}`);
  let best: { where: ResumeAdd['where']; n: number } = { where: 'skills', n: 1 };
  const score = (t: string) => [...bag(t)].filter((w) => ask.has(w)).length;
  for (const e of m.experience) {
    const n = score([e.title, ...e.bullets.map((b) => b.text)].join(' '));
    if (n > best.n) best = { where: `exp:${e.id}`, n };
  }
  for (const p of m.projects) {
    const n = score([p.name, ...p.bullets.map((b) => b.text)].join(' '));
    if (n > best.n) best = { where: `proj:${p.id}`, n };
  }
  return best.where;
}

/** What kind of keyword it is, so the example lines lead with verbs that fit it. */
type Kind = 'test' | 'data' | 'people' | 'build';
export function keywordKind(kw: string): Kind {
  const k = kw.toLowerCase();
  if (/test|qa\b|quality|debug|bug|defect|monitor|incident|security|reliab|uptime|sla|regression|selenium|playwright|cypress|postman/.test(k)) return 'test';
  if (/data|sql|analy|bigquery|snowflake|excel|tableau|power bi|looker|statistic|research|metric|kpi|report|dataset|pandas|forecast/.test(k)) return 'data';
  if (/stakeholder|negotiat|sales|client|customer|vendor|partner|leader|mentor|communicat|agile|scrum|budget|hiring|cross.functional|presentation|training/.test(k)) return 'people';
  return 'build';
}

/** One way to say it: a strong verb, worded for a role (title, " at Company"), a project name, or the summary. */
type Say = { exp: (k: string, t: string, at: string) => string; proj: (k: string, n: string) => string; sum: (k: string) => string };
const SAY: Record<Kind, Say[]> = {
  build: [
    { exp: (k, t) => `Architected ${k} solutions as ${t}.`, proj: (k, n) => `Architected ${n} with ${k}.`, sum: (k) => `Architects reliable systems with ${k}.` },
    { exp: (k, _t, at) => `Automated team workflows with ${k}${at}.`, proj: (k, n) => `Automated ${n} workflows using ${k}.`, sum: (k) => `Automates manual work with ${k}.` },
    { exp: (k, t) => `Scaled ${k} services as ${t}.`, proj: (k, n) => `Scaled ${n} with ${k}.`, sum: (k) => `Scales products with ${k}.` },
    { exp: (k, _t, at) => `Overhauled legacy systems with ${k}${at}.`, proj: (k, n) => `Overhauled ${n} using ${k}.`, sum: (k) => `Overhauls legacy systems with ${k}.` },
    { exp: (k, t) => `Engineered ${k} features end to end as ${t}.`, proj: (k, n) => `Engineered ${n} features with ${k}.`, sum: (k) => `Engineers features end to end with ${k}.` },
    { exp: (k, _t, at) => `Spearheaded the move to ${k}${at}.`, proj: (k, n) => `Spearheaded ${n} using ${k}.`, sum: (k) => `Spearheads new work with ${k}.` },
  ],
  test: [
    { exp: (k, t) => `Automated ${k} checks as ${t}.`, proj: (k, n) => `Automated ${k} checks for ${n}.`, sum: (k) => `Automates quality checks with ${k}.` },
    { exp: (k, _t, at) => `Uncovered critical defects using ${k}${at}.`, proj: (k, n) => `Uncovered ${n} defects using ${k}.`, sum: (k) => `Uncovers defects early with ${k}.` },
    { exp: (k, t) => `Debugged production issues with ${k} as ${t}.`, proj: (k, n) => `Debugged ${n} issues with ${k}.`, sum: (k) => `Debugs hard issues with ${k}.` },
    { exp: (k, _t, at) => `Eliminated recurring bugs with ${k}${at}.`, proj: (k, n) => `Eliminated ${n} bugs with ${k}.`, sum: (k) => `Eliminates recurring bugs with ${k}.` },
    { exp: (k, t) => `Resolved release blockers using ${k} as ${t}.`, proj: (k, n) => `Resolved ${n} blockers using ${k}.`, sum: (k) => `Resolves release blockers with ${k}.` },
    { exp: (k, _t, at) => `Expedited releases with ${k}${at}.`, proj: (k, n) => `Expedited ${n} releases with ${k}.`, sum: (k) => `Expedites releases with ${k}.` },
  ],
  data: [
    { exp: (k, t) => `Quantified results with ${k} as ${t}.`, proj: (k, n) => `Quantified ${n} results with ${k}.`, sum: (k) => `Quantifies results with ${k}.` },
    { exp: (k, _t, at) => `Synthesized insights from ${k}${at}.`, proj: (k, n) => `Synthesized ${n} data using ${k}.`, sum: (k) => `Synthesizes insights from ${k}.` },
    { exp: (k, t) => `Uncovered trends using ${k} as ${t}.`, proj: (k, n) => `Uncovered trends in ${n} with ${k}.`, sum: (k) => `Uncovers trends with ${k}.` },
    { exp: (k, _t, at) => `Transformed raw data into reports with ${k}${at}.`, proj: (k, n) => `Transformed ${n} data with ${k}.`, sum: (k) => `Transforms raw data into decisions with ${k}.` },
    { exp: (k, t) => `Modeled key metrics in ${k} as ${t}.`, proj: (k, n) => `Modeled ${n} metrics in ${k}.`, sum: (k) => `Models key metrics in ${k}.` },
    { exp: (k, _t, at) => `Streamlined reporting with ${k}${at}.`, proj: (k, n) => `Streamlined ${n} reporting with ${k}.`, sum: (k) => `Streamlines reporting with ${k}.` },
  ],
  people: [
    { exp: (k, t) => `Drove results with ${k} as ${t}.`, proj: (k, n) => `Drove ${n} results with ${k}.`, sum: (k) => `Drives results with ${k}.` },
    { exp: (k, _t, at) => `Secured buy-in with ${k}${at}.`, proj: (k, n) => `Secured buy-in for ${n} with ${k}.`, sum: (k) => `Secures buy-in with ${k}.` },
    { exp: (k, t) => `Negotiated priorities with ${k} as ${t}.`, proj: (k, n) => `Negotiated ${n} priorities with ${k}.`, sum: (k) => `Negotiates priorities with ${k}.` },
    { exp: (k, _t, at) => `Championed ${k} across teams${at}.`, proj: (k, n) => `Championed ${k} on ${n}.`, sum: (k) => `Champions ${k} across teams.` },
    { exp: (k, t) => `Aligned teams through ${k} as ${t}.`, proj: (k, n) => `Aligned the ${n} team through ${k}.`, sum: (k) => `Aligns teams through ${k}.` },
    { exp: (k, _t, at) => `Mobilized partners through ${k}${at}.`, proj: (k, n) => `Mobilized ${n} partners through ${k}.`, sum: (k) => `Mobilizes partners through ${k}.` },
  ],
};
/** A small stable number from the keyword, so different keywords start on different verbs. */
const spin = (kw: string) => [...kw.toLowerCase()].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261) % 997;

/**
 * Ready-made lines for a keyword at the chosen place, to tap and then edit. Three lines, each with a different strong
 * action verb that fits the keyword, and different keywords start on different verbs so a resume doesn't repeat one.
 * They name only the keyword and the person's own role or project: no results or numbers are made up, and they are
 * only suggestions the person changes until they are true.
 */
export function exampleLines(m: MasterResume, kw: string, where: ResumeAdd['where']): string[] {
  if (where === 'skills') return [];
  // Verbs that already open a line on the resume (or a line added earlier) go last, so suggestions don't repeat them.
  const used = new Set([...m.experience.flatMap((e) => e.bullets), ...m.projects.flatMap((p) => p.bullets)].map((b) => b.text.split(' ')[0]!.toLowerCase()));
  const all = SAY[keywordKind(kw)];
  const turn = all.map((_, i) => all[(spin(kw) + i) % all.length]!);
  const first = (x: Say) => x.proj('k', 'n').split(' ')[0]!.toLowerCase();
  const pick = [...turn.filter((x) => !used.has(first(x))), ...turn.filter((x) => used.has(first(x)))].slice(0, 3);
  if (where === 'summary') return pick.map((x) => x.sum(kw));
  const [place, id] = where.split(/:(.*)/s) as ['exp' | 'proj', string];
  if (place === 'proj') {
    const n = m.projects.find((p) => p.id === id)?.name ?? 'this project';
    return pick.map((x) => x.proj(kw, n));
  }
  const e = m.experience.find((x) => x.id === id);
  const t = e?.title || 'my role';
  const at = e?.company ? ` at ${e.company}` : '';
  return pick.map((x) => x.exp(kw, t, at));
}

export function applyAdds(master: MasterResume, adds: readonly ResumeAdd[], idPrefix = 'added'): MasterResume {
  const m: MasterResume = structuredClone(master);
  adds.forEach((a, i) => {
    const line = a.line?.trim();
    if (a.where === 'skills') {
      if (m.skills.some((s) => s.items.some((x) => x.toLowerCase() === a.kw.toLowerCase()))) return;
      if (m.skills[0]) m.skills[0].items.push(a.kw);
      else m.skills.push({ category: 'Skills', items: [a.kw] });
      return;
    }
    if (!line) return;
    if (a.where === 'summary') {
      for (const s of m.summaries) s.text = `${s.text.trim()} ${line}`.trim();
      return;
    }
    const [kind, id] = a.where.split(/:(.*)/s) as ['exp' | 'proj', string];
    const item = kind === 'exp' ? m.experience.find((e) => e.id === id) : m.projects.find((p) => p.id === id);
    item?.bullets.push({ id: `${idPrefix}-${i}`, text: line });
  });
  return m;
}

/** What the scan should count as on the resume, besides its text. */
export const addedText = (adds: readonly ResumeAdd[]) => adds.map((a) => `${a.kw} ${a.line ?? ''}`).join('\n');
