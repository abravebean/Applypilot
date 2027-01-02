import { withPlainHighSchool, type RememberedAnswers } from '@applypilot/core/apply/remembered.ts';
import type { Employer } from '@applypilot/core/config/schema.ts';
import type { PersonSetup } from '@applypilot/core/onboard/setup.ts';
import type { NormalizedJob } from '@applypilot/core/discovery/types.ts';
import type { Pay, Workplace } from '@applypilot/core/discovery/pay.ts';
import type { Ranking } from '@applypilot/core/ranking/score.ts';
import type { TailoredResume } from '@applypilot/core/tailoring/types.ts';
import type { Violation } from '@applypilot/core/tailoring/validator.ts';

/**
 * Everything ApplyPilot keeps lives in chrome.storage.local, on the person's own computer: their setup
 * (resume and answers), the jobs it found with their rankings, tailored-resume results, and applications.
 * Nothing is synced or sent to a server. `KV` is the small slice of storage the app uses, so tests run on
 * an in-memory copy.
 */
export interface KV {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
}

export const chromeKV: KV = {
  async get<T>(key: string) {
    return (await chrome.storage.local.get(key))[key] as T | undefined;
  },
  set: (key, value) => chrome.storage.local.set({ [key]: value }),
  remove: (key) => chrome.storage.local.remove(key),
};

/** Emptied when Chrome closes. */
export const sessionKV: KV = {
  async get<T>(key: string) {
    return (await chrome.storage.session.get(key))[key] as T | undefined;
  },
  set: (key, value) => chrome.storage.session.set({ [key]: value }),
  remove: (key) => chrome.storage.session.remove(key),
};

export function memoryKV(seed: Record<string, unknown> = {}): KV & { data: Record<string, unknown> } {
  const data: Record<string, unknown> = structuredClone(seed);
  return {
    data,
    get: async <T>(k: string) => (k in data ? (structuredClone(data[k]) as T) : undefined),
    set: async (k, v) => {
      data[k] = structuredClone(v);
    },
    remove: async (k) => {
      delete data[k];
    },
  };
}

/** The person's setup, minus the id and manager fields the extension never uses (it is always "me"). */
export type Setup = Omit<PersonSetup, 'id' | 'managedBy' | 'authorization' | 'targets'> & {
  targets: PersonSetup['targets'] & { employers: Employer[] };
};

export type JobStatus = 'new' | 'dismissed' | 'applied' | 'closed';

export interface StoredJob extends NormalizedJob {
  /** "<source>:<sourceJobId>", stable across refreshes. */
  id: string;
  /** The board it came from, "<ats>:<board>", so jobs of a removed or renamed company can be found. */
  employerKey: string;
  firstSeenAt: string;
  lastSeenAt: string;
  status: JobStatus;
  ranking: Ranking;
  /** Pay the posting states, or null; never estimated. */
  pay: Pay | null;
  workplace: Workplace;
  /** Picked on the website ("Fill with extension"), so it stays even when it isn't one of their titles or area. */
  fromSite?: boolean;
}

/** When a job was posted, or first seen when the board doesn't say. */
export const postedOf = (j: Pick<StoredJob, 'postedAt' | 'firstSeenAt'>) => j.postedAt ?? j.firstSeenAt;

/** App preferences: the fields picked in setup, the daily alert, and whether Fill keeps new answers. */
export interface Prefs {
  rememberAnswers: boolean;
  /** Sites (sites.ts fillSite) where a form is filled as soon as it opens. */
  autoFillSites: string[];
  /** Which resume Fill attaches: one made for each job, or their own file. */
  attachResume: 'made' | 'own';
  /** Keep a copy of the answers on each form they send. */
  saveSent: boolean;
}
export const DEFAULT_PREFS: Prefs = { rememberAnswers: true, autoFillSites: [], attachResume: 'made', saveSent: true };

export interface ResumeResult {
  ok: boolean;
  pages: number | null;
  violations: Violation[];
  resume: TailoredResume;
  builtAt: string;
}

export type ApplicationStatus = 'applied' | 'response' | 'interview' | 'offer' | 'rejected' | 'withdrawn';

export interface Application {
  jobId: string;
  company: string;
  title: string;
  url: string | null;
  appliedAt: string;
  status: ApplicationStatus;
  history: Array<{ status: ApplicationStatus; at: string; note?: string }>;
}

export const KEYS = { setup: 'setup', jobs: 'jobs', resumes: 'resumes', applications: 'applications', feed: 'feedMeta', prefs: 'prefs', remembered: 'remembered', places: 'places', stories: 'stories', ownResume: 'ownResume', sent: 'sent' } as const;
/** The toolbar popup's resume scan keeps its own resume and added keywords. */
export const SCAN_KEYS = { resume: 'scanResume', adds: 'scanAdds' } as const;

/** "Delete all my data": every key the extension stores about the person, the popup's scan included. */
export async function deleteAllData(kv: KV): Promise<void> {
  for (const k of [...Object.values(KEYS), ...Object.values(SCAN_KEYS)]) await kv.remove(k);
  await globalThis.chrome?.storage?.session?.clear();
}

export async function getPrefs(kv: KV): Promise<Prefs> {
  return { ...DEFAULT_PREFS, ...((await kv.get<Partial<Prefs>>(KEYS.prefs)) ?? {}) };
}
let last: Promise<unknown> = Promise.resolve();
/**
 * One read-and-save at a time, across the background and the extension's pages, or two at once would each save without
 * the other. Never call it from inside itself.
 */
export function oneAtATime<T>(change: () => Promise<T>): Promise<T> {
  const next = last.then(() => (navigator.locks ? navigator.locks.request('applypilot-saved', change) : change())) as Promise<T>;
  last = next.catch(() => undefined);
  return next;
}

const changePrefs = (kv: KV, patch: (now: Prefs) => Partial<Prefs>): Promise<Prefs> =>
  oneAtATime(async () => {
    const now = await getPrefs(kv);
    const next = { ...now, ...patch(now) };
    await kv.set(KEYS.prefs, next);
    return next;
  });
export const setPrefs = (kv: KV, patch: Partial<Prefs>): Promise<Prefs> => changePrefs(kv, () => patch);
/** Whether forms on this site fill as soon as they open. */
export const setAutoFill = (kv: KV, site: string, on: boolean): Promise<Prefs> => changePrefs(kv, (p) => ({ autoFillSites: [...p.autoFillSites.filter((s) => s !== site), ...(on ? [site] : [])] }));

export async function getJobs(kv: KV): Promise<Record<string, StoredJob>> {
  return (await kv.get<Record<string, StoredJob>>(KEYS.jobs)) ?? {};
}
export async function getApplications(kv: KV): Promise<Record<string, Application>> {
  return (await kv.get<Record<string, Application>>(KEYS.applications)) ?? {};
}
export async function getResumes(kv: KV): Promise<Record<string, ResumeResult>> {
  return (await kv.get<Record<string, ResumeResult>>(KEYS.resumes)) ?? {};
}

/** What they answered on earlier forms. A high school kept before schools had details of their own is read as one. */
export const getRemembered = async (kv: KV): Promise<RememberedAnswers> => withPlainHighSchool((await kv.get<RememberedAnswers>(KEYS.remembered)) ?? {});
