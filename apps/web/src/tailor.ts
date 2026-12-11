/**
 * The tailored one-page resume, built only in the visitor's browser with the same core rules as the extension:
 * lines are picked from their own resume word for word, the validator runs before and after, and it must fit
 * on one page. The resume it reads is the one they confirmed on /resume/, kept in this browser's storage.
 */
import { writeCoverLetter } from '@applypilot/core/tailoring/cover-letter.ts';
import { describeFinding, toneFindings } from '@applypilot/core/tailoring/tone.ts';
import { tailorConfig } from '@applypilot/core/onboard/setup.ts';
import { tailorForJob } from '@applypilot/core/tailoring/fit.ts';
import type { TailoredResume } from '@applypilot/core/tailoring/types.ts';
import type { Violation } from '@applypilot/core/tailoring/validator.ts';
import type { StoredResume } from './resume-checks.ts';

export { resumeProblems, type StoredResume } from './resume-checks.ts';

export interface TailorOutcome {
  ok: boolean;
  pdf: Uint8Array | null;
  resume: TailoredResume;
  violations: Violation[];
  /** Bullets kept on the page, and how many the whole resume has. */
  used: number;
  total: number;
}

type Render = (r: TailoredResume) => Promise<{ pdf: Uint8Array; pages: number }>;

export async function tailorResume(stored: StoredResume, titles: string[], job: { title: string; description: string }, render: Render): Promise<TailorOutcome> {
  const config = tailorConfig(stored.master, titles.length ? titles : stored.master.experience.map((e) => e.title));
  const fit = await tailorForJob(config, { title: job.title, descriptionText: job.description }, render);
  const count = (r: { experience: Array<{ bullets: unknown[] }>; projects: Array<{ bullets: unknown[] }> }) =>
    [...r.experience, ...r.projects].reduce((n, x) => n + x.bullets.length, 0);
  return { ok: fit.ok, pdf: fit.pdf, resume: fit.resume, violations: fit.violations, used: count(fit.resume), total: count(config.master) };
}

/** The validator's findings as sentences a job seeker can act on. */
export function explainViolation(v: Violation): string {
  if (v.rule === 'page_limit') return 'Even with one bullet per role your resume runs past one page. Shorten the summary or remove a role on your resume, then add it again.';
  return `A line couldn’t be traced to your resume (${v.detail}). Nothing was changed; add your resume again if you edited it.`;
}

/**
 * The cover letter beside the tailored resume: the same summary and bullets, word for word (core
 * tailoring/cover-letter.ts). Tone findings point at the person's own resume wording; nothing is rewritten.
 */
export async function coverLetter(resume: TailoredResume, job: { title: string; company: string }, render: (l: { text: string }, name: string) => Promise<{ pdf: Uint8Array }>) {
  const letter = writeCoverLetter(resume, job);
  const { pdf } = await render(letter, resume.contact.name);
  return { text: letter.text, pdf, tone: toneFindings(letter.text).map(describeFinding) };
}
