import type { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { normalizeJob } from '@applypilot/core/discovery/normalize-job.ts';
import { extensionFills, fromPack, packOf, SITE_JOB_ID, type Job } from '@applypilot/web/src/shared.ts';
import { wholeJob } from '@applypilot/web/src/same-text.ts';
import { scoredJob } from './feed.ts';
import { samePosting } from './fill-context.ts';
import { INDEX_KEY, rawFromDetail, SITE, type Detail } from './index-feed.ts';
import { getConfig } from './profile.ts';
import { getJobs, getResumes, KEYS, oneAtATime, type KV, type StoredJob } from './store.ts';

/**
 * "Fill with extension" on a job page of the ApplyPilot website. The page only says which job (its id); the
 * extension reads that job's file from the site itself, keeps the job in the person's list, and opens the
 * company's own form, where the form filler does the rest and the person submits. The page is told only
 * whether it worked, never anything about the person, and it can't make the extension open any other address.
 */
export type SiteFillResult =
  | { ok: true; url: string; jobId: string; from: 'page' | 'popup' }
  | { ok: false; reason: 'setup' | 'bad-id' | 'unavailable' | 'not-fillable'; message: string };

export const SITE_FILL_MESSAGES = {
  setup: 'Set up the ApplyPilot extension first: it fills forms only from answers you gave it. Setup is open in a new tab.',
  'bad-id': 'That isn’t a job ApplyPilot knows.',
  unavailable: 'Couldn’t read this job just now. Refresh the page and try again.',
  'not-fillable': 'This button doesn’t know this company’s form. Open it yourself, click the ApplyPilot icon and press Fill this form.',
} as const;

const fail = (reason: keyof typeof SITE_FILL_MESSAGES): SiteFillResult => ({ ok: false, reason, message: SITE_FILL_MESSAGES[reason] });

export async function pickFromSite(kv: KV, http: PoliteHttp, siteId: string, now = new Date()): Promise<SiteFillResult> {
  if (typeof siteId !== 'string' || !SITE_JOB_ID.test(siteId)) return fail('bad-id');
  const config = await getConfig(kv);
  if (!config) return fail('setup');
  let file: Job & Detail;
  try {
    const read = async (id: string, fresh = false) => fromPack<Job & Detail>(await http.request(`${SITE}/${packOf(id)}${fresh ? `?v=${now.getTime()}` : ''}`), id);
    const found = await wholeJob(await read(siteId), read);
    if (!found) return fail('unavailable');
    file = found;
  } catch {
    return fail('unavailable');
  }
  if (typeof file?.url !== 'string' || typeof file.title !== 'string' || typeof file.company !== 'string' || typeof file.description !== 'string') return fail('unavailable');
  const from = extensionFills(file.url);
  if (!from) return fail('not-fillable');

  return oneAtATime(async () => {
    const jobs = await getJobs(kv);
    // Already in their list (from the site or a company's own board): one record, so the filler finds one job.
    const have = Object.values(jobs).find((j) => j.id === `${INDEX_KEY}:${siteId}` || samePosting(file.url, j.applyUrl) || samePosting(file.url, j.listingUrl));
    if (have) {
      // Its text went to make room (see `saveJobs`): it is needed again now.
      if (!have.descriptionText) await kv.set(KEYS.jobs, { ...jobs, [have.id]: { ...have, descriptionText: file.description } });
      return { ok: true, url: file.url, jobId: have.id, from };
    }

    const id = `${INDEX_KEY}:${siteId}`;
    const at = now.toISOString();
    const job = normalizeJob(rawFromDetail({ ...file, id: siteId, location: String(file.location ?? ''), otherPlaces: Array.isArray(file.otherPlaces) ? file.otherPlaces : [], states: Array.isArray(file.states) ? file.states : [] }, file), config);
    jobs[id] = { ...scoredJob(job, id, INDEX_KEY, at, config), firstSeenAt: at, status: 'new', fromSite: true };
    await saveJobs(kv, jobs);
    return { ok: true as const, url: file.url, jobId: id, from };
  });
}

/** This many jobs keep their whole text and the resume made for them: Chrome gives an extension 10 MB in all. */
export const KEPT_WHOLE = 200;
/** Saves the jobs. Ones picked longest ago keep only their record, so none is applied to twice, without their text and resume. */
async function saveJobs(kv: KV, jobs: Record<string, StoredJob>): Promise<void> {
  const old = Object.values(jobs).sort((a, b) => b.firstSeenAt.localeCompare(a.firstSeenAt)).slice(KEPT_WHOLE).filter((j) => j.descriptionText);
  if (old.length) {
    for (const j of old) jobs[j.id] = { ...j, descriptionText: '' };
    const ids = new Set(old.map((j) => j.id));
    await kv.set(KEYS.resumes, Object.fromEntries(Object.entries(await getResumes(kv)).filter(([id]) => !ids.has(id))));
  }
  await kv.set(KEYS.jobs, jobs);
}
