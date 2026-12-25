import { getApplications, getJobs, KEYS, oneAtATime, type Application, type KV } from './store.ts';

/**
 * "I applied" tracking. The person records an application after they submit it themselves; ApplyPilot never
 * submits for them. A job can be recorded only once (never apply twice).
 */
export const markApplied = (kv: KV, jobId: string, now = new Date()): Promise<Application> => oneAtATime(() => record(kv, jobId, now));

async function record(kv: KV, jobId: string, now: Date): Promise<Application> {
  const [jobs, apps] = await Promise.all([getJobs(kv), getApplications(kv)]);
  const job = jobs[jobId];
  if (!job) throw new Error('That job is no longer in your list');
  if (apps[jobId]) throw new Error('Already recorded as applied');
  const at = now.toISOString();
  const app: Application = {
    jobId,
    company: job.company,
    title: job.title,
    url: job.applyUrl ?? job.listingUrl,
    appliedAt: at,
    status: 'applied',
    history: [{ status: 'applied', at }],
  };
  apps[jobId] = app;
  job.status = 'applied';
  await kv.set(KEYS.applications, apps);
  await kv.set(KEYS.jobs, jobs);
  return app;
}
