import type { BotConfig } from '@applypilot/core/config/types.ts';
import { postingKey } from '@applypilot/core/apply/application-id.ts';
import { getConfig } from './profile.ts';
import { getJobs, type KV, type StoredJob } from './store.ts';
import { resumeFileName, tailorJob } from './tailor.ts';

/**
 * What a form filler needs on a company's application page, from the person's own stored data:
 * their config (contact details and the answers only they gave; EEO always "decline"), the job this page
 * belongs to (matched by its application or posting URL), and that job's one-page resume as a file.
 *
 * The filler fills; the person reviews and presses Submit. Nothing here submits or sends anything.
 */
export interface FillContext {
  config: BotConfig;
  job: StoredJob | null;
  resume: { file: File; name: string } | null;
}

// One rule for "same posting" everywhere: core's, which application ids are built from too.
export { postingKey } from '@applypilot/core/apply/application-id.ts';

export function samePosting(pageUrl: string, jobUrl: string | null): boolean {
  if (!jobUrl) return false;
  const a = postingKey(pageUrl);
  return a !== '' && a === postingKey(jobUrl);
}

/** Greenhouse's embeddable form names the board and job in its query instead of the path. */
function greenhouseEmbed(pageUrl: string): string | null {
  try {
    const u = new URL(pageUrl);
    if (!/greenhouse\.io$/.test(u.hostname) || !u.pathname.startsWith('/embed/job_app')) return null;
    const board = u.searchParams.get('for');
    const token = u.searchParams.get('token');
    return board && token ? `https://job-boards.greenhouse.io/${board}/jobs/${token}` : null;
  } catch {
    return null;
  }
}

export async function fillContextFor(kv: KV, pageUrl: string): Promise<FillContext | null> {
  const config = await getConfig(kv);
  if (!config) return null; // not set up: the filler should say so instead of guessing
  const url = greenhouseEmbed(pageUrl) ?? pageUrl;
  // Exactly one job must match; with two candidates the wrong resume could be attached, so neither is used.
  const matches = Object.values(await getJobs(kv)).filter((j) => samePosting(url, j.applyUrl) || samePosting(url, j.listingUrl));
  const job = matches.length === 1 ? matches[0]! : null;
  let resume: FillContext['resume'] = null;
  if (job) {
    const r = await tailorJob(kv, config, job.id);
    if (r.ok && r.pdf) {
      const name = resumeFileName(config.profile.display_name, job.company);
      resume = { name, file: new File([r.pdf as BlobPart], name, { type: 'application/pdf' }) };
    }
  }
  return { config, job, resume };
}
