import type { MasterResume } from '../config/schema.ts';
import { redated } from './dates.ts';
import { splitOutsideParens, toYearMonth, yearsOfExperience, type ResumeDraft } from './parse-resume.ts';

/**
 * "No resume yet? Start one": what a person types into the short form on the resume page, turned into the same
 * draft the resume reader makes, so matching, tailoring and the fit report work the same way. Every line is the
 * person's own words, as typed (only bullet marks and extra spaces are trimmed); nothing is suggested or added.
 *
 * The same form edits a resume that is already saved (`formFromMaster` fills it, `draftFromEdit` reads it back):
 * whatever the form doesn't show (projects, certifications, links, skill groups) is kept as it was.
 */
export interface StartJob {
  title: string;
  company: string;
  location: string;
  /** "2021-06" (a month field), "2021" or "Jun 2021"; blank when not given. */
  start: string;
  end: string;
  /** Still working here: the end is "present". */
  now: boolean;
  /** What they did, one thing per line. */
  did: string;
}
export interface StartResumeInput {
  name: string;
  email: string;
  phone: string;
  location: string;
  summary: string;
  jobs: StartJob[];
  /** One school or course per line. */
  education: string;
  /** Comma- or line-separated. */
  skills: string;
}

export const MAX_JOBS = 5;

/** How much the form takes. A saved resume that already holds more raises these, so editing never cuts it. */
export interface FormLimits {
  jobs: number;
  /** Lines per job, and characters per line. */
  lines: number;
  chars: number;
  /** Characters in a job title or employer, in a job's city, and in the summary. */
  titleChars: number;
  placeChars: number;
  summaryChars: number;
  education: number;
  skills: number;
  skillChars: number;
  /** Ids used elsewhere on the resume (its projects), so a job never shares one. */
  taken?: readonly string[];
  /**
   * Lines already on the resume being edited (job lines, school lines), by their text with spaces evened out.
   * A typed line equal to one of them is kept letter for letter, even when it starts with a dash or a star.
   */
  kept?: { lines: ReadonlyMap<string, string>; schools: ReadonlyMap<string, string> };
  /** Rows whose job had no lines on the resume, so it may stay that way. */
  bare?: ReadonlySet<number>;
}
export const START_LIMITS: FormLimits = { jobs: MAX_JOBS, lines: 12, chars: 300, titleChars: 120, placeChars: 80, summaryChars: 600, education: 6, skills: 60, skillChars: 60 };

/** Set when a field was longer than its cap, so the form can say so instead of cutting quietly. */
let cut: string[] = [];
const squeeze = (s: string) => s.replace(/\s+/g, ' ').trim();
const one = (s: string, max = 300, label = '') => {
  const v = squeeze(s);
  if (v.length > max) cut.push(label || `“${v.slice(0, 30)}…”`);
  return v.slice(0, max);
};
/** One entry per typed line, without its bullet mark. A line that is already on the resume (`kept`) is not touched at all. */
const lines = (s: string, max = 300, kept?: ReadonlyMap<string, string>) =>
  s
    .split(/\r?\n/)
    .map((l) => kept?.get(squeeze(l)) ?? one(l.replace(/^\s*[-•*·–]\s*/, ''), max))
    .filter(Boolean);
const byText = (xs: string[]) => new Map(xs.filter((x) => squeeze(x)).map((x) => [squeeze(x), x] as const));
/** Typed skills, split on commas, semicolons and line breaks outside brackets. A bracket that never closes doesn't swallow the rest. */
const skillParts = (s: string) =>
  s
    .split(/\r?\n/)
    .flatMap(splitOutsideParens)
    .flatMap((x) => ((x.match(/[([]/g)?.length ?? 0) > (x.match(/[)\]]/g)?.length ?? 0) ? x.split(/[,;|•·]/).map((y) => y.trim()).filter(Boolean) : [x]));
/** A date the resume reader understands: "2021-06", "2021" or a month and year. */
const DATE_OK = /^(\d{4}(-\d{2})?|present)$/;
const month = (s: string) => {
  const v = one(s, 40);
  return v ? toYearMonth(v) : '';
};
/** A school line as the form shows it: the line, then its dates or honors when the resume gave them. */
const eduLine = (e: MasterResume['education'][number]) => (e.detail ? `${e.line} | ${e.detail}` : e.line);

export const draftFromForm = (f: StartResumeInput, now = new Date(), limits: FormLimits = START_LIMITS): ResumeDraft => build(f, now, limits).draft;

/** The draft, and for each job in it the row of the form it was typed in. */
function build(f: StartResumeInput, now: Date, limits: FormLimits): { draft: ResumeDraft; rows: number[] } {
  cut = [];
  const warnings: string[] = [];
  const experience: MasterResume['experience'] = [];
  const rows: number[] = [];
  const used = new Set<string>(limits.taken ?? []);
  for (const [row, j] of f.jobs.slice(0, limits.jobs).entries()) {
    const title = one(j.title, limits.titleChars);
    const company = one(j.company, limits.titleChars);
    const all = lines(j.did, limits.chars, limits.kept?.lines);
    const bullets = all.slice(0, limits.lines);
    if (!title && !bullets.length) {
      // A row with only a place or dates is half a job: say so. A row left empty is just skipped.
      if (company || squeeze(j.location) || squeeze(j.start) || squeeze(j.end) || j.now) warnings.push(`${company || 'A job'}: add the job title and at least one thing you did, or clear it.`);
      continue;
    }
    if (!title || (!bullets.length && !limits.bare?.has(row))) {
      warnings.push(`${title || company || 'A job'}: add ${title ? 'at least one thing you did, or clear its title to leave it out' : 'the job title'}.`);
      continue;
    }
    // More lines than fit are never dropped quietly.
    if (all.length > limits.lines) warnings.push(`${title}: keep it to your ${limits.lines} best lines (it has ${all.length}).`);
    const base = (company || title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'job';
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
    used.add(id);
    const start = month(j.start);
    const end = j.now ? 'present' : month(j.end);
    const bad = [start, end].filter((d) => d && !DATE_OK.test(d));
    if (bad.length) warnings.push(`${title}: write dates like “Jun 2021” or “2021”.`);
    else if (start && end && end !== 'present' && end < start) warnings.push(`${title}: the end date is before the start date.`);
    rows.push(row);
    experience.push({
      id,
      title,
      company,
      location: one(j.location, limits.placeChars) || null,
      start,
      end,
      bullets: bullets.map((text, i) => ({ id: `${id}-${i + 1}`, text })),
    });
  }
  const seen = new Set<string>();
  // The first spelling of each skill is kept; the same skill typed again in other case is dropped.
  const typed = skillParts(f.skills)
    .map((s) => one(s, limits.skillChars))
    .filter((s) => s && !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase()));
  if (typed.length > limits.skills) warnings.push(`Skills: keep it to ${limits.skills} (there are ${typed.length}).`);
  const items = typed.slice(0, limits.skills);
  const schools = lines(f.education, limits.chars, limits.kept?.schools);
  if (schools.length > limits.education) warnings.push(`School and training: keep it to ${limits.education} lines (there are ${schools.length}).`);
  // Read before the "too long" check below, so a long name or summary is reported, never cut quietly.
  const contact = { name: one(f.name, 120), location: one(f.location, 80), phone: one(f.phone, 40), email: one(f.email, 200) };
  const summary = one(f.summary, limits.summaryChars);
  if (!contact.name) warnings.push('Add your name.');
  if (cut.length) warnings.push(`Some text is too long and would be cut: ${[...new Set(cut)].slice(0, 3).join(', ')}. Shorten it or split it into more lines.`);
  // Someone looking for a first job has none to give: school or skills are enough then, as with a resume read from a file.
  if (!experience.length && (warnings.length || !(schools.length || items.length))) warnings.push('Add at least one job (paid, volunteer, school or family work all count) with something you did there.');
  const draft: ResumeDraft = {
    name: contact.name,
    email: contact.email,
    phone: contact.phone,
    location: contact.location,
    linkedin: '',
    github: '',
    experienceYears: yearsOfExperience(experience, now),
    warnings,
    master: {
      contact,
      summaries: [{ id: 'sum-resume', approved: true, text: summary }],
      skills: items.length ? [{ category: 'Skills', items }] : [],
      experience,
      projects: [],
      certifications: [],
      education: schools.slice(0, limits.education).map((line) => ({ line })),
      // Typed here, so there are no headings of its own to keep: the standard ones are used.
      sections: [],
    },
  };
  return { draft, rows };
}

/** A saved resume as the form's fields, so the person can change any of it. */
export function formFromMaster(m: MasterResume): StartResumeInput {
  return {
    name: m.contact.name,
    email: m.contact.email,
    phone: m.contact.phone,
    location: m.contact.location,
    summary: (m.summaries.find((s) => s.approved) ?? m.summaries[0])?.text ?? '',
    jobs: m.experience.map((e) => ({
      title: e.title,
      company: e.company,
      location: e.location ?? '',
      start: e.start === 'present' ? '' : e.start,
      end: e.end === 'present' ? '' : e.end,
      now: e.end === 'present',
      did: e.bullets.map((b) => b.text).join('\n'),
    })),
    education: m.education.map(eduLine).join('\n'),
    skills: m.skills.flatMap((s) => s.items).join(', '),
  };
}

/** The form's limits for editing this resume: never smaller than what it already holds, with room for one more job. */
export function limitsFor(m: MasterResume): FormLimits {
  const len = (xs: string[]) => Math.max(0, ...xs.map((x) => x.length));
  return {
    jobs: Math.max(MAX_JOBS, m.experience.length + 1),
    lines: Math.max(START_LIMITS.lines, ...m.experience.map((e) => e.bullets.length)),
    chars: Math.max(START_LIMITS.chars, len(m.experience.flatMap((e) => e.bullets.map((b) => b.text))), len(m.education.map(eduLine))),
    titleChars: Math.max(START_LIMITS.titleChars, len(m.experience.flatMap((e) => [e.title, e.company]))),
    placeChars: Math.max(START_LIMITS.placeChars, len(m.experience.map((e) => e.location ?? ''))),
    summaryChars: Math.max(START_LIMITS.summaryChars, len(m.summaries.map((s) => s.text))),
    education: Math.max(START_LIMITS.education, m.education.length),
    skills: Math.max(START_LIMITS.skills, m.skills.reduce((n, s) => n + s.items.length, 0)),
    skillChars: Math.max(START_LIMITS.skillChars, len(m.skills.flatMap((s) => s.items))),
    taken: m.projects.map((p) => p.id),
    bare: new Set(m.experience.flatMap((e, i) => (e.bullets.length ? [] : [i]))),
    kept: { lines: byText(m.experience.flatMap((e) => e.bullets.map((b) => b.text))), schools: byText(m.education.map(eduLine)) },
  };
}

/** When a job was held, for ordering only: a year alone counts as its last month for an end, its first for a start. */
const when = (ym: string, end: boolean) => (ym === 'present' ? Infinity : DATE_OK.test(ym) ? Number(ym.slice(0, 4)) * 12 + (ym.length > 4 ? Number(ym.slice(5, 7)) - 1 : end ? 11 : 0) : NaN);
type Role = MasterResume['experience'][number];
/** True when `a` is the more recent job: it ended later (a job still held is latest), or ended the same month and started later. Unknown dates decide nothing. */
const newer = (a: Role, b: Role) => (when(a.end, true) === when(b.end, true) ? when(a.start, false) > when(b.start, false) : when(a.end, true) > when(b.end, true));

/**
 * The saved resume with what the person changed on the form. A line they left alone comes back letter for letter.
 * What the form doesn't show is kept: projects, certifications, links, any other summary, and which group each
 * skill sits in. Saved jobs keep their order; a job typed into a spare row goes where its dates put it (newest
 * first), not under older jobs. Skills keep the order typed; one that is new is not filed under a named group the
 * person never chose.
 */
export function draftFromEdit(prev: MasterResume, f: StartResumeInput, now = new Date()): ResumeDraft {
  const { draft: d, rows } = build(f, now, limitsFor(prev));
  const was = formFromMaster(prev);

  // What the form doesn't show about a job stays with it: other header words, dates in its own words, subheadings.
  d.master.experience = d.master.experience.map((e, i) => {
    const was = prev.experience[rows[i]!];
    if (!was) return e;
    const { dates } = redated(was, e.start, e.end);
    const under = new Map(was.bullets.map((b) => [squeeze(b.text), b.under]));
    return {
      ...e,
      ...(dates ? { dates } : {}),
      ...(was.detail ? { detail: was.detail } : {}),
      bullets: e.bullets.map((b) => (under.get(squeeze(b.text)) ? { ...b, under: under.get(squeeze(b.text)) } : b)),
    };
  });
  const experience = d.master.experience.filter((_, i) => rows[i]! < prev.experience.length);
  for (const e of d.master.experience.filter((_, i) => rows[i]! >= prev.experience.length)) {
    const at = experience.findIndex((x) => newer(e, x));
    experience.splice(at < 0 ? experience.length : at, 0, e);
  }

  let skills = prev.skills;
  if (squeeze(f.skills) !== squeeze(was.skills)) {
    const typed = d.master.skills.flatMap((s) => s.items);
    const groupOf = new Map<string, number>();
    prev.skills.forEach((g, n) => g.items.forEach((i) => groupOf.has(i.toLowerCase()) || groupOf.set(i.toLowerCase(), n)));
    const groups = prev.skills.map((g) => ({ category: g.category, items: [] as string[] }));
    if (groups.length === 1) groups[0]!.items = typed;
    else {
      // Each skill stays in its group, spelled and ordered as typed. A new one gets a plain group.
      const added = typed.filter((s) => {
        const n = groupOf.get(s.toLowerCase());
        if (n !== undefined) groups[n]!.items.push(s);
        return n === undefined;
      });
      if (added.length) {
        let plain = groups.find((g) => /^(?:skills|other)$/i.test(g.category.trim()));
        if (!plain) groups.push((plain = { category: groups.length ? 'Other' : 'Skills', items: [] }));
        plain.items.push(...added);
      }
    }
    skills = groups.filter((g) => g.items.length);
  }

  const schools = new Map(prev.education.map((e) => [eduLine(e), e]));
  // The resume's own sections stay as they were; a saved job keeps its place under its heading even if its id changed.
  const idFor = new Map<string, string>();
  d.master.experience.forEach((e, i) => {
    const was = prev.experience[rows[i]!];
    if (was) idFor.set(was.id, e.id);
  });
  const sections = prev.sections?.map((s) => (s.kind === 'experience' ? { ...s, items: (s.items ?? []).flatMap((id) => (idFor.has(id) ? [idFor.get(id)!] : [])) } : s));
  // The summary the form showed is the one that changes.
  const shown = prev.summaries.find((x) => x.approved) ?? prev.summaries[0];
  const typedSummary = d.master.summaries[0]!.text;
  const text = shown && squeeze(shown.text) === typedSummary ? shown.text : typedSummary;
  // An older resume without its headings stays one without, so the page can still ask for the file again.
  const { sections: _, ...typed } = d.master;
  return {
    ...d,
    linkedin: prev.contact.linkedin ?? '',
    github: prev.contact.github ?? '',
    master: {
      ...typed,
      contact: { ...prev.contact, ...d.master.contact },
      summaries: shown ? prev.summaries.map((x) => (x === shown ? { ...x, text } : x)) : [{ id: 'sum-resume', approved: true, text }],
      skills,
      experience,
      projects: prev.projects,
      certifications: prev.certifications,
      education: d.master.education.map((e) => schools.get(e.line) ?? e),
      ...(sections ? { sections } : {}),
    },
  };
}
