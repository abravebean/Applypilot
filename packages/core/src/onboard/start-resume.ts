import type { MasterResume } from '../config/schema.ts';
import { toYearMonth, yearsOfExperience, type ResumeDraft } from './parse-resume.ts';

/**
 * "No resume yet? Start one": what a person types into the short form on the resume page, turned into the same
 * draft the resume reader makes, so matching, tailoring and the fit report work the same way. Every line is the
 * person's own words, as typed (only bullet marks and extra spaces are trimmed); nothing is suggested or added.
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

export function draftFromForm(f: StartResumeInput, now = new Date()): ResumeDraft {
  cut = [];
  const warnings: string[] = [];
  const experience: MasterResume['experience'] = [];
  const used = new Set<string>();
  for (const j of f.jobs.slice(0, MAX_JOBS)) {
    const title = one(j.title, 120);
    const bullets = lines(j.did).slice(0, 12);
    if (!title && !bullets.length) continue;
    if (!title || !bullets.length) {
      warnings.push(`${title || one(j.company, 120) || 'A job'}: add ${title ? 'at least one thing you did' : 'the job title'}, or it is left out.`);
      continue;
    }
    const base = (one(j.company, 120) || title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'job';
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
      company: one(j.company, 120),
      location: one(j.location, 80) || null,
      start,
      end,
      bullets: bullets.map((text, i) => ({ id: `${id}-${i + 1}`, text })),
    });
  }
  const seen = new Set<string>();
  // The first spelling of each skill is kept; the same skill typed again in other case is dropped.
  const items = f.skills.split(/[,\n;]/).map((s) => one(s, 60)).filter((s) => s && !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase())).slice(0, 60);
  if (!one(f.name)) warnings.push('Add your name.');
  if (cut.length) warnings.push(`Some text is too long and would be cut: ${[...new Set(cut)].slice(0, 3).join(', ')}. Shorten it or split it into more lines.`);
  if (!experience.length) warnings.push('Add at least one job (paid, volunteer, school or family work all count) with something you did there.');
  return {
    name: one(f.name, 120),
    email: one(f.email, 200),
    phone: one(f.phone, 40),
    location: one(f.location, 80),
    linkedin: '',
    github: '',
    experienceYears: yearsOfExperience(experience, now),
    warnings,
    master: {
      contact: { name: one(f.name, 120), location: one(f.location, 80), phone: one(f.phone, 40), email: one(f.email, 200) },
      summaries: [{ id: 'sum-resume', approved: true, text: one(f.summary, 600) }],
      skills: items.length ? [{ category: 'Skills', items }] : [],
      experience,
      projects: [],
      certifications: [],
      education: lines(f.education).slice(0, 6).map((line) => ({ line })),
    },
  };
}
