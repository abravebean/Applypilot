import type { MasterResume, Rules } from '../config/schema.ts';
import { pageSections, resumeSections, STANDARD_HEADINGS } from './layout.ts';
import type { Bullet, TailoredResume } from './types.ts';

/**
 * The no-invention guarantee, enforced in code. A tailored resume may only
 * select and reorder master content; any line that cannot be traced to the
 * master, or that breaks one of the user's resume rules, blocks the application.
 */
export type ViolationRule =
  | 'contact_mismatch'
  | 'untraceable_summary'
  | 'untraceable_bullet'
  | 'role_mismatch'
  | 'missing_role'
  | 'locked_title'
  | 'forbidden_title'
  | 'untraceable_skill'
  | 'untraceable_project'
  | 'untraceable_certification'
  | 'education_line'
  | 'untraceable_section'
  | 'name_letters'
  | 'forbidden_term'
  | 'forbidden_pattern'
  | 'degree_claim'
  | 'page_limit';

export interface Violation {
  rule: ViolationRule;
  detail: string;
}

// Dotted forms end in "." so they use (?!\w) rather than \b; "masters" counts only before in/of/degree.
const DEGREE_CLAIM =
  /(?<!\w)(bachelor(['’]?s)?|master['’]s|masters?(?=\s+(in|of|degree)\b)|associate['’]?s degree|[bm]\.\s?[sa]\.|ph\.?\s?d\.?|(bs|ba|ms)(?=\s+(in|degree)\b)|degree in)(?!\w)/i;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Whole-term match that also works for terms starting or ending in a symbol (C++, C#, .NET). */
const termRegex = (term: string) => new RegExp(`(?<!\\w)${escape(term)}(?!\\w)`, 'i');

/** The full resume built straight from the master: the baseline every rule must accept. */
export function fromMaster(master: MasterResume): TailoredResume {
  const summary = master.summaries.find((s) => s.approved) ?? master.summaries[0]!;
  return {
    contact: { ...master.contact },
    summary: { id: summary.id, text: summary.text },
    skills: master.skills.map((s) => ({ category: s.category, items: [...s.items] })),
    experience: master.experience.map((e) => ({
      id: e.id,
      title: e.title,
      company: e.company,
      location: e.location,
      start: e.start,
      end: e.end,
      ...(e.dates ? { dates: e.dates } : {}),
      ...(e.detail ? { detail: e.detail } : {}),
      bullets: e.bullets.map((b) => ({ ...b })),
    })),
    projects: master.projects.map((p) => ({ id: p.id, name: p.name, url: p.url, ...(p.detail ? { detail: p.detail } : {}), bullets: p.bullets.map((b) => ({ ...b })) })),
    certifications: [...master.certifications],
    education: master.education.map((e) => e.line),
    sections: pageSections(master),
  };
}

/**
 * The person's whole resume as it stands, for a plain copy to download: every line, nothing picked or dropped,
 * and each school line with the dates or honors the resume gave beside it. Unlike a tailored resume it may still
 * lack a summary, skills or dates; the page simply leaves those parts out.
 */
export function fullResume(master: MasterResume): TailoredResume {
  const summary = master.summaries.find((s) => s.approved) ?? master.summaries[0] ?? { id: '', text: '' };
  return {
    ...fromMaster({ ...master, summaries: [{ ...summary, approved: true }] }),
    education: master.education.map((e) => (e.detail ? `${e.line} | ${e.detail}` : e.line)),
  };
}

/** Every string that ends up on the page. */
export function resumeText(r: TailoredResume): string {
  return [
    ...Object.values(r.contact).filter((v): v is string => typeof v === 'string'),
    r.summary.text,
    ...r.skills.flatMap((s) => [s.category, ...s.items]),
    ...r.experience.flatMap((e) => [e.title, e.company, e.detail ?? '', e.location ?? '', e.dates ?? '', ...e.bullets.flatMap((b) => [b.under ?? '', b.text])]),
    ...r.projects.flatMap((p) => [p.name, p.url ?? '', p.detail ?? '', ...p.bullets.flatMap((b) => [b.under ?? '', b.text])]),
    ...r.certifications,
    ...r.education,
    ...(r.sections ?? []).flatMap((s) => [s.heading, ...(s.kind === 'other' ? (s.lines ?? []).map((l) => l.text) : [])]),
  ].join('\n');
}

/** The master holds this very line, under the same subheading if any. */
const holds = (own: readonly Bullet[], b: Bullet) => own.some((x) => x.id === b.id && x.text === b.text && x.under === b.under);

export function validateResume(r: TailoredResume, master: MasterResume, rules: Rules['resume_rules']): Violation[] {
  const v: Violation[] = [];
  const add = (rule: ViolationRule, detail: string) => v.push({ rule, detail });

  // contact
  const mc = master.contact;
  for (const key of Object.keys({ ...mc, ...r.contact }) as Array<keyof typeof mc>) {
    if (r.contact[key] !== mc[key]) add('contact_mismatch', `${key}: "${String(r.contact[key])}"`);
  }

  // summary: an approved master summary, verbatim, or none (an objective written for another job is left off)
  const summary = master.summaries.find((s) => s.id === r.summary.id);
  if (!summary || !summary.approved || (r.summary.text !== '' && summary.text !== r.summary.text)) {
    add('untraceable_summary', r.summary.text.slice(0, 80));
  }

  // experience: same roles, same facts, bullets verbatim from that same role
  const masterRoles = new Map(master.experience.map((e) => [e.id, e]));
  for (const role of r.experience) {
    const m = masterRoles.get(role.id);
    if (!m) {
      add('role_mismatch', `unknown role "${role.id}"`);
      continue;
    }
    for (const field of ['title', 'company', 'location', 'start', 'end', 'dates', 'detail'] as const) {
      if (role[field] !== m[field]) add('role_mismatch', `${role.id}.${field}: "${String(role[field])}" (master: "${String(m[field])}")`);
    }
    const locked = rules.locked_titles[role.id];
    if (locked !== undefined && role.title !== locked) add('locked_title', `${role.id} must be titled "${locked}"`);
    for (const word of rules.forbidden_titles_for[role.id] ?? []) {
      if (termRegex(word).test(role.title)) add('forbidden_title', `${role.id} titled "${role.title}"`);
    }
    for (const b of role.bullets) {
      if (!holds(m.bullets, b)) add('untraceable_bullet', `${role.id}: "${b.text.slice(0, 80)}"`);
    }
  }
  const present = new Set(r.experience.map((e) => e.id));
  for (const m of master.experience) if (!present.has(m.id)) add('missing_role', `${m.title} at ${m.company}`);

  // skills: each item verbatim, under its master category
  const masterSkills = new Map(master.skills.map((s) => [s.category, new Set(s.items)]));
  for (const group of r.skills) {
    for (const item of group.items) {
      if (!masterSkills.get(group.category)?.has(item)) add('untraceable_skill', `${group.category}: ${item}`);
    }
  }

  // projects
  const masterProjects = new Map(master.projects.map((p) => [p.id, p]));
  for (const p of r.projects) {
    const m = masterProjects.get(p.id);
    if (!m || m.name !== p.name || m.url !== p.url || m.detail !== p.detail) {
      add('untraceable_project', p.name);
      continue;
    }
    for (const b of p.bullets) if (!holds(m.bullets, b)) add('untraceable_bullet', `${p.id}: "${b.text.slice(0, 80)}"`);
  }

  // certifications and education
  const certs = new Set(master.certifications);
  for (const c of r.certifications) if (!certs.has(c)) add('untraceable_certification', c);
  if (rules.required_education_line) {
    if (r.education.length !== 1 || r.education[0] !== rules.required_education_line) {
      add('education_line', `must be exactly "${rules.required_education_line}"`);
    }
  } else {
    // No fixed line set (most people): every education line must come from the master resume.
    const lines = new Set(master.education.map((e) => e.line));
    for (const e of r.education) if (!lines.has(e)) add('education_line', `"${e}" is not in the master resume`);
  }

  // sections: the resume's own headings, and only lines the resume holds under them
  if (r.sections) {
    const own = resumeSections(master);
    const headings = new Set([...own.map((s) => s.heading), ...Object.values(STANDARD_HEADINGS)]);
    const otherLines = new Set(own.flatMap((s) => (s.lines ?? []).map((l) => l.text)));
    const listLines = new Set([
      ...master.certifications,
      ...master.education.flatMap((e) => [e.line, ...(e.detail ? [`${e.line} | ${e.detail}`] : [])]),
      ...(rules.required_education_line ? [rules.required_education_line] : []),
    ]);
    for (const s of r.sections) {
      if (!headings.has(s.heading)) add('untraceable_section', `heading "${s.heading}"`);
      const allowed = s.kind === 'other' ? otherLines : listLines;
      for (const l of s.lines ?? []) if (!allowed.has(l.text)) add('untraceable_section', `${s.heading}: "${l.text.slice(0, 80)}"`);
    }
  }

  // rules over the whole page
  const text = resumeText(r);
  for (const term of rules.forbidden_terms) {
    if (termRegex(term).test(text)) add('forbidden_term', term);
  }
  for (const pattern of rules.forbidden_patterns) {
    if (new RegExp(pattern, 'i').test(text)) add('forbidden_pattern', pattern);
  }
  if (rules.forbid_degree_claims) {
    const m = text.match(DEGREE_CLAIM);
    if (m) add('degree_claim', m[0]);
  }
  return v;
}
