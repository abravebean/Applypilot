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

/**
 * Ready-made lines for a keyword at the chosen place, to tap and then edit. They name only the keyword and the
 * person's own role or project (nothing about results is made up); the person keeps only what is true.
 */
export function exampleLines(m: MasterResume, kw: string, where: ResumeAdd['where']): string[] {
  if (where === 'skills') return [];
  if (where === 'summary') return [`Experienced with ${kw}.`, `Hands-on experience with ${kw}.`, `Comfortable working with ${kw}.`];
  const [kind, id] = where.split(/:(.*)/s) as ['exp' | 'proj', string];
  if (kind === 'proj') {
    const name = m.projects.find((p) => p.id === id)?.name ?? 'this project';
    return [`Used ${kw} to build ${name}.`, `Applied ${kw} throughout ${name}.`, `Worked with ${kw} on ${name}.`];
  }
  const e = m.experience.find((x) => x.id === id);
  const title = e?.title || 'my role';
  return [`Used ${kw} in day-to-day work as ${title}.`, `Applied ${kw} on team projects${e?.company ? ` at ${e.company}` : ''}.`, `Worked hands-on with ${kw} as ${title}.`];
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
