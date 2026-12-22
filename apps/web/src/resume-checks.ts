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

/** What stops this resume from being tailored, in plain words. Empty = ready. */
export function resumeProblems(m: MasterResume): string[] {
  const out: string[] = [];
  if (!m.contact.name.trim()) out.push('Add your name.');
  if (!m.summaries.some((s) => s.text.trim())) out.push('Add a short summary: it goes at the top of every tailored resume.');
  if (!m.experience.length) out.push('No work experience with bullet points was found. Try the PDF, or paste the text with each role’s bullets under it.');
  for (const e of m.experience) {
    if (!DATE.test(e.start) || !DATE.test(e.end)) out.push(`${roleLabel(e)}: add its start and end dates, like Jun 2015 (or just the year if that’s what your resume says).`);
    if (!e.title.trim()) out.push(`A role at ${e.company || 'one employer'} has no job title.`);
  }
  return out;
}

/**
 * A resume saved before it kept its own headings holds no text to read them from: it asks, in one line, for the file
 * again. Empty when the resume has them.
 */
export function headingsNote(m: MasterResume): string {
  return m.sections ? '' : 'Added your resume from a file before December 21, 2026? Choose the file again so tailored resumes keep your own section headings, like Clubs or Volunteering.';
}
