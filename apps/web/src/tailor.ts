/**
 * The tailored one-page resume, built only in the visitor's browser with the same core rules as the extension:
 * lines are picked from their own resume word for word, the validator runs before and after, and it must fit
 * on one page (two when one can't hold every job). The resume it reads is the one they confirmed on /resume/, kept in this browser's storage.
 */
import { writeCoverLetter } from '@applypilot/core/tailoring/cover-letter.ts';
import { writeWhyHereLengths } from '@applypilot/core/tailoring/why-here.ts';
import { describeFinding, toneFindings } from '@applypilot/core/tailoring/tone.ts';
import { tailorConfig } from '@applypilot/core/onboard/setup.ts';
import { tailorForJob, type Render } from '@applypilot/core/tailoring/fit.ts';
import type { TailoredResume } from '@applypilot/core/tailoring/types.ts';
import type { Violation } from '@applypilot/core/tailoring/validator.ts';
import type { StoredResume } from './resume-checks.ts';

export { resumeProblems, type StoredResume } from './resume-checks.ts';

export interface TailorOutcome {
  ok: boolean;
  pdf: Uint8Array | null;
  resume: TailoredResume;
  pages: number;
  violations: Violation[];
  /** Bullets kept on the page, and how many the whole resume has. */
  used: number;
  total: number;
}

export async function tailorResume(stored: StoredResume, titles: string[], job: { title: string; description: string; company?: string }, render: Render): Promise<TailorOutcome> {
  const config = tailorConfig(stored.master, titles.length ? titles : stored.master.experience.map((e) => e.title));
  const fit = await tailorForJob(config, { title: job.title, descriptionText: job.description, ...(job.company ? { company: job.company } : {}) }, render);
  const count = (r: { experience: Array<{ bullets: unknown[] }>; projects: Array<{ bullets: unknown[] }> }) =>
    [...r.experience, ...r.projects].reduce((n, x) => n + x.bullets.length, 0);
  return { ok: fit.ok, pdf: fit.pdf, resume: fit.resume, pages: fit.pages ?? 0, violations: fit.violations, used: count(fit.resume), total: count(config.master) };
}

/** The validator's findings as sentences a job seeker can act on. */
export function explainViolation(v: Violation): string {
  if (v.rule === 'page_limit') return 'Even with one bullet per role your resume runs past two pages. Shorten the summary or remove a job on the resume page, then try again.';
  if (v.rule === 'name_letters') return `${v.detail}, then try again.`;
  return `A line couldn’t be traced to your resume (${v.detail}). Nothing was changed. Try again, or add your resume again.`;
}

/**
 * The cover letter beside the tailored resume: the same summary and bullets, word for word (core
 * tailoring/cover-letter.ts). Tone findings point at the person's own resume wording; nothing is rewritten.
 */
export async function coverLetter(resume: TailoredResume, job: { title: string; company: string; description?: string }, render: (l: { text: string }, name: string) => Promise<{ pdf: Uint8Array }>) {
  const letter = writeCoverLetter(resume, job);
  const { pdf } = await render(letter, resume.contact.name);
  return { text: letter.text, why: writeWhyHereLengths(resume, job), pdf, tone: toneFindings(letter.text).map(describeFinding) };
}
