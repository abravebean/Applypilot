import { APPLICATION_STATUSES, getApplications, getJobs, KEYS, oneAtATime, type Application, type ApplicationStatus, type KV } from './store.ts';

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

export async function setApplicationStatus(kv: KV, jobId: string, status: ApplicationStatus, now = new Date()): Promise<Application> {
  if (!(APPLICATION_STATUSES as readonly string[]).includes(status)) throw new Error(`Status must be one of ${APPLICATION_STATUSES.join(', ')}`);
  const apps = await getApplications(kv);
  const app = apps[jobId];
  if (!app) throw new Error('No application recorded for that job');
  if (app.status !== status) {
    app.status = status;
    app.history.push({ status, at: now.toISOString() });
    await kv.set(KEYS.applications, apps);
  }
  return app;
}

export async function listApplications(kv: KV): Promise<Application[]> {
  return Object.values(await getApplications(kv)).sort((a, b) => b.appliedAt.localeCompare(a.appliedAt));
}
