import type { BotConfig } from '@applypilot/core/config/types.ts';
import { tailorForJob } from '@applypilot/core/tailoring/fit.ts';
import { renderResumePdf } from './resume-pdf.ts';
import { getJobs, getResumes, KEYS, type KV, type ResumeResult } from './store.ts';

/**
 * Builds this job's one-page resume in the browser with the core rules: verbatim lines from the person's own
 * resume, the validator before and after, and the page limit. The result (not the PDF) is remembered, so the
 * job page can say whether a resume is ready; the PDF is rebuilt on demand, byte-for-byte the same content.
 */
export async function tailorJob(kv: KV, config: BotConfig, jobId: string, now = new Date()): Promise<ResumeResult & { pdf: Uint8Array | null }> {
  const job = (await getJobs(kv))[jobId];
  if (!job) throw new Error('That job is no longer in your list');
  const fit = await tailorForJob(config, { title: job.title, descriptionText: job.descriptionText, company: job.company }, renderResumePdf);
  const result: ResumeResult = { ok: fit.ok, pages: fit.pages, violations: fit.violations, resume: fit.resume, builtAt: now.toISOString() };
  const all = await getResumes(kv);
  all[jobId] = result;
  await kv.set(KEYS.resumes, all);
  return { ...result, pdf: fit.pdf };
}

export { resumeFileName } from './resume-pdf.ts';
