import type { MasterResume } from '../config/schema.ts';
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
}
export const START_LIMITS: FormLimits = { jobs: MAX_JOBS, lines: 12, chars: 300, titleChars: 120, placeChars: 80, summaryChars: 600, education: 6, skills: 60, skillChars: 60 };

/** Set when a field was longer than its cap, so the form can say so instead of cutting quietly. */
let cut: string[] = [];
const one = (s: string, max = 300, label = '') => {
  const v = s.replace(/\s+/g, ' ').trim();
  if (v.length > max) cut.push(label || `“${v.slice(0, 30)}…”`);
  return v.slice(0, max);
};
const lines = (s: string, max = 300) => s.split(/\r?\n/).map((l) => one(l.replace(/^\s*[-•*·–]\s*/, ''), max)).filter(Boolean);
/** A date the resume reader understands: "2021-06", "2021" or a month and year. */
const DATE_OK = /^(\d{4}(-\d{2})?|present)$/;
const month = (s: string) => {
  const v = one(s, 40);
  return v ? toYearMonth(v) : '';
};
/** A school line as the form shows it: the line, then its dates or honors when the resume gave them. */
const eduLine = (e: MasterResume['education'][number]) => (e.detail ? `${e.line} | ${e.detail}` : e.line);

export function draftFromForm(f: StartResumeInput, now = new Date(), limits: FormLimits = START_LIMITS): ResumeDraft {
  cut = [];
  const warnings: string[] = [];
  const experience: MasterResume['experience'] = [];
  const used = new Set<string>(limits.taken ?? []);
  for (const j of f.jobs.slice(0, limits.jobs)) {
    const title = one(j.title, limits.titleChars);
    const company = one(j.company, limits.titleChars);
    const all = lines(j.did, limits.chars);
    const bullets = all.slice(0, limits.lines);
    if (!title && !bullets.length) continue;
    if (!title || !bullets.length) {
      warnings.push(`${title || company || 'A job'}: add ${title ? 'at least one thing you did' : 'the job title'}, or it is left out.`);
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
  const typed = f.skills
    .split(/\r?\n/)
    .flatMap(splitOutsideParens)
    .map((s) => one(s, limits.skillChars))
    .filter((s) => s && !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase()));
  if (typed.length > limits.skills) warnings.push(`Skills: keep it to ${limits.skills} (there are ${typed.length}).`);
  const items = typed.slice(0, limits.skills);
  const schools = lines(f.education, limits.chars);
  if (schools.length > limits.education) warnings.push(`School and training: keep it to ${limits.education} lines (there are ${schools.length}).`);
  // Read before the "too long" check below, so a long name or summary is reported, never cut quietly.
  const contact = { name: one(f.name, 120), location: one(f.location, 80), phone: one(f.phone, 40), email: one(f.email, 200) };
  const summary = one(f.summary, limits.summaryChars);
  if (!contact.name) warnings.push('Add your name.');
  if (cut.length) warnings.push(`Some text is too long and would be cut: ${[...new Set(cut)].slice(0, 3).join(', ')}. Shorten it or split it into more lines.`);
  if (!experience.length) warnings.push('Add at least one job (paid, volunteer, school or family work all count) with something you did there.');
  return {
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
    },
  };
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
  };
}

/**
 * The saved resume with what the person changed on the form. What the form doesn't show is kept: projects,
 * certifications, links, any other summary, and which group each skill sits in. A skill they took out is removed
 * from its group, a new one joins the first group, and a school line they left alone keeps its dates.
 */
export function draftFromEdit(prev: MasterResume, f: StartResumeInput, now = new Date()): ResumeDraft {
  const d = draftFromForm(f, now, limitsFor(prev));
  const typed = d.master.skills.flatMap((s) => s.items);
  // Each skill keeps its place; the spelling is the one just typed ("javascript" fixed to "JavaScript").
  const spelling = new Map(typed.map((s) => [s.toLowerCase(), s]));
  const skills = prev.skills
    .map((g) => ({ category: g.category, items: g.items.filter((i) => spelling.has(i.toLowerCase())).map((i) => spelling.get(i.toLowerCase())!) }))
    .filter((g) => g.items.length);
  const had = new Set(prev.skills.flatMap((g) => g.items.map((i) => i.toLowerCase())));
  const added = typed.filter((s) => !had.has(s.toLowerCase()));
  if (added.length) {
    if (skills[0]) skills[0].items.push(...added);
    else skills.push({ category: 'Skills', items: added });
  }
  const schools = new Map(prev.education.map((e) => [one(eduLine(e), Infinity), e]));
  // The summary the form showed is the one that changes.
  const shown = prev.summaries.find((x) => x.approved) ?? prev.summaries[0];
  const text = d.master.summaries[0]!.text;
  return {
    ...d,
    linkedin: prev.contact.linkedin ?? '',
    github: prev.contact.github ?? '',
    master: {
      ...d.master,
      contact: { ...prev.contact, ...d.master.contact },
      summaries: shown ? prev.summaries.map((x) => (x === shown ? { ...x, text } : x)) : [{ id: 'sum-resume', approved: true, text }],
      skills,
      projects: prev.projects,
      certifications: prev.certifications,
      education: d.master.education.map((e) => schools.get(e.line) ?? e),
    },
  };
}
