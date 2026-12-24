/**
 * Light checks on the stored resume, with no schema library, so the resume page stays small.
 * The full schema check runs when a resume is actually tailored (see tailor.ts).
 */
import type { MasterResume } from '@applypilot/core/config/schema.ts';

export interface StoredResume {
  v: 1;
  master: MasterResume;
}

/** A month, a year alone (when that is all the resume says), or present. */
export const DATE = /^(\d{4}-(0[1-9]|1[0-2])|\d{4}|present)$/;
const roleLabel = (e: { title: string; company: string }) => [e.title, e.company].filter(Boolean).join(' at ') || 'A role';

const noJobs = (m: MasterResume) => !m.experience.length && !m.projects.some((p) => p.bullets.length);
/** Someone who hasn't worked yet: no jobs, and no heading for them either, so none was missed. Their schooling, skills and activities are the resume. */
export const firstJob = (m: MasterResume) =>
  noJobs(m) && !!m.sections && !m.sections.some((s) => s.kind === 'experience' || s.kind === 'projects') && (m.education.length > 0 || m.skills.some((s) => s.items.length > 0) || m.sections.some((s) => !!s.lines?.length));

/** What stops this resume from being tailored, in plain words. Empty = ready. */
export function resumeProblems(m: MasterResume): string[] {
  const out: string[] = [];
  if (!m.contact.name.trim()) out.push('Add your name.');
  if (noJobs(m) && !firstJob(m)) out.push('No jobs or projects were found. If your resume has any, try the PDF, or paste the text with what you did under each job.');
  for (const e of m.experience) {
    if (!DATE.test(e.start) || !DATE.test(e.end)) out.push(`${roleLabel(e)}: add its start and end dates, like Jun 2015 (or just the year if that’s what your resume says).`);
    if (!e.title.trim()) out.push(`A role at ${e.company || 'one employer'} has no job title.`);
  }
  return out;
}

/** Its own headings are Spanish. */
const inSpanish = (m: MasterResume) => !!m.sections?.some((s) => /^(?:experiencia|historial|educaci[oó]n|formaci[oó]n|habilidades)\b/i.test(s.heading));

/**
 * A resume saved before it kept its own headings holds no text to read them from: it asks, in one line, for the file
 * again. Empty when the resume has them.
 */
export function headingsNote(m: MasterResume): string {
  if (inSpanish(m)) return 'Your resume is in Spanish, and your resume PDFs will be too. Many of these employers read only English, so add an English one if you can. / Tu currículum está en español y tus PDF también lo estarán. Muchas empresas solo leen inglés: si puedes, agrega uno en inglés.';
  return m.sections ? '' : 'Added your resume from a file before December 21, 2026? Choose the file again so tailored resumes keep your own section headings, like Clubs or Volunteering.';
}
