import type { MasterResume, ResumeSection, SectionKind } from '../config/schema.ts';
import type { PageSection, TailoredResume } from './types.ts';

/**
 * Which section each part of a resume sits under, and in what order: the person's own headings and order when the
 * resume was read from their file, the standard ones otherwise. Every job, project, skill group, school and
 * certification is placed exactly once, so a section is never merged into another and nothing is left off.
 */
export const STANDARD_HEADINGS: Readonly<Record<SectionKind, string>> = {
  summary: 'Professional Summary',
  skills: 'Skills',
  experience: 'Work Experience',
  projects: 'Projects',
  certifications: 'Certifications',
  education: 'Education',
  other: 'Other',
};

type Pool = 'experience' | 'projects' | 'skills' | 'list';
const poolOf = (kind: SectionKind): Pool | null =>
  kind === 'education' || kind === 'certifications' ? 'list' : kind === 'experience' || kind === 'projects' || kind === 'skills' ? kind : null;

/** A count of each key, taken from as sections claim them. */
class Bag {
  private readonly n = new Map<string, number>();
  constructor(keys: readonly string[]) {
    for (const k of keys) this.n.set(k, (this.n.get(k) ?? 0) + 1);
  }
  take(k: string): boolean {
    const c = this.n.get(k) ?? 0;
    if (c > 0) this.n.set(k, c - 1);
    return c > 0;
  }
}

/**
 * The master's sections with every entry placed once. A heading's entries that are gone (removed in an edit) drop
 * out; an entry no heading names (added in an edit, or a resume saved before sections existed) goes under the first
 * section of its kind, or a new section with the standard heading.
 */
export function resumeSections(m: MasterResume): ResumeSection[] {
  const bags: Record<Pool, Bag> = {
    experience: new Bag(m.experience.map((e) => e.id)),
    projects: new Bag(m.projects.map((p) => p.id)),
    skills: new Bag(m.skills.map((s) => s.category)),
    list: new Bag([...m.education.map((e) => e.line), ...m.certifications]),
  };
  const out: ResumeSection[] = [];
  let summary = false;
  for (const s of m.sections ?? []) {
    if (s.kind === 'summary') {
      if (!summary) out.push({ heading: s.heading, kind: 'summary' });
      summary = true;
      continue;
    }
    if (s.kind === 'other') {
      if (s.lines?.length) out.push({ heading: s.heading, kind: 'other', lines: s.lines.map((l) => ({ ...l })) });
      continue;
    }
    const bag = bags[poolOf(s.kind)!];
    out.push({ heading: s.heading, kind: s.kind, items: (s.items ?? []).filter((k) => bag.take(k)) });
  }
  // A school goes under the person's own "Certifications & Education" when they have no Education heading; a
  // standard heading made here for certifications never takes schools.
  const theirs = new Set(out);
  const first = (kind: SectionKind, fallback: SectionKind[]) =>
    out.find((s) => s.kind === kind) ?? fallback.map((k) => out.find((s) => s.kind === k && theirs.has(s))).find(Boolean);
  const place = (kind: SectionKind, keys: string[], at: () => number, fallback: SectionKind[] = []) => {
    const bag = bags[poolOf(kind)!];
    const left = keys.filter((k) => bag.take(k));
    if (!left.length) return;
    const home = first(kind, fallback);
    if (home) home.items = [...(home.items ?? []), ...left];
    else out.splice(at(), 0, { heading: STANDARD_HEADINGS[kind], kind, items: left });
  };
  if (!summary && m.summaries.some((s) => s.text.trim())) out.unshift({ heading: STANDARD_HEADINGS.summary, kind: 'summary' });
  const end = () => out.length;
  place('skills', m.skills.map((s) => s.category), () => (out[0]?.kind === 'summary' ? 1 : 0));
  place('experience', m.experience.map((e) => e.id), end);
  place('projects', m.projects.map((p) => p.id), end);
  place('certifications', m.certifications, end, ['education']);
  place('education', m.education.map((e) => e.line), end, ['certifications']);
  return out;
}

/** The master's sections as a page shows them; an education line carries the dates, GPA or honors the resume gives beside it. */
export function pageSections(m: MasterResume): PageSection[] {
  const schools = new Map<string, Array<MasterResume['education'][number]>>();
  for (const e of m.education) schools.set(e.line, [...(schools.get(e.line) ?? []), e]);
  return resumeSections(m).map((s): PageSection => {
    if (s.kind === 'summary') return { heading: s.heading, kind: s.kind };
    if (s.kind === 'other') return { heading: s.heading, kind: s.kind, lines: (s.lines ?? []).map((l) => ({ ...l })) };
    if (s.kind === 'education' || s.kind === 'certifications') {
      const lines = (s.items ?? []).map((item) => {
        const e = schools.get(item)?.shift();
        return { text: e?.detail ? `${e.line} | ${e.detail}` : item, ...(e?.bullet ? { bullet: true } : {}) };
      });
      return { heading: s.heading, kind: s.kind, lines };
    }
    return { heading: s.heading, kind: s.kind, ids: [...(s.items ?? [])] };
  });
}

/**
 * The sections to draw for a page: its own, or the standard ones for a page built without them. Anything on the
 * page that no section names is still drawn, under its standard heading, so a part is never silently dropped.
 */
export function pageLayout(r: TailoredResume): PageSection[] {
  const out: PageSection[] = (r.sections ?? []).map((s) => ({ ...s }));
  const named = (kind: SectionKind) => new Set(out.filter((s) => s.kind === kind).flatMap((s) => s.ids ?? []));
  const listed = new Set(out.filter((s) => s.kind === 'education' || s.kind === 'certifications').flatMap((s) => (s.lines ?? []).map((l) => l.text)));
  const add = (kind: SectionKind, at: number, part: Partial<PageSection>) => {
    const home = out.find((s) => s.kind === kind);
    if (home) Object.assign(home, { ids: [...(home.ids ?? []), ...(part.ids ?? [])], lines: [...(home.lines ?? []), ...(part.lines ?? [])] });
    else out.splice(Math.min(at, out.length), 0, { heading: STANDARD_HEADINGS[kind], kind, ...part });
  };
  if (!out.some((s) => s.kind === 'summary')) out.unshift({ heading: STANDARD_HEADINGS.summary, kind: 'summary' });
  const skills = r.skills.map((g) => g.category).filter((c) => !named('skills').has(c));
  if (skills.length) add('skills', 1, { ids: skills });
  const jobs = r.experience.map((e) => e.id).filter((id) => !named('experience').has(id));
  if (jobs.length) add('experience', out.length, { ids: jobs });
  const projects = r.projects.map((p) => p.id).filter((id) => !named('projects').has(id));
  if (projects.length) add('projects', out.length, { ids: projects });
  const certs = r.certifications.filter((c) => !listed.has(c));
  if (certs.length) add('certifications', out.length, { lines: certs.map((text) => ({ text })) });
  // A school drawn with its dates or GPA beside it ("School | May 2018") is listed too.
  const schools = r.education.filter((e) => !listed.has(e) && ![...listed].some((l) => l.startsWith(`${e} | `)));
  if (schools.length) add('education', out.length, { lines: schools.map((text) => ({ text })) });
  return out;
}
