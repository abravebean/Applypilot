/**
 * Everything personal lives here, in this browser's localStorage, and nowhere else.
 * Reads and writes are wrapped: storage can be full, disabled, or throw in private windows.
 */
import type { MatchProfile } from '../match.ts';
import type { Job } from '../shared.ts';
import type { StoredResume } from '../tailor.ts';

const KEYS = { profile: 'ap.profile.v1', tracked: 'ap.tracked.v1', resume: 'ap.resume.v1', google: 'ap.google.v1', search: 'ap.search.v1', visit: 'ap.visit.v1' } as const;

function read<T>(key: string): T | null {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}
function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export const getProfile = () => {
  const p = read<MatchProfile>(KEYS.profile);
  return p && p.v === 1 && Array.isArray(p.skills) ? p : null;
};
export const saveProfile = (p: MatchProfile) => write(KEYS.profile, p);

export const isStoredResume = (r: unknown): r is StoredResume =>
  !!r && typeof r === 'object' && (r as StoredResume).v === 1 && !!(r as StoredResume).master && Array.isArray((r as StoredResume).master.experience);

/** The whole resume as the person confirmed it (contact lines, summary, roles and bullets), for tailoring. */
export const getResume = (): StoredResume | null => {
  const r = read<unknown>(KEYS.resume);
  return isStoredResume(r) ? r : null;
};
export const saveResume = (r: StoredResume) => write(KEYS.resume, r);

export type TrackState = 'saved' | 'applied' | 'interview';
export interface Tracked {
  state: TrackState;
  /** Enough to show the job after it leaves the index. */
  job: Pick<Job, 'id' | 'title' | 'company' | 'location'> & { url?: string };
  /** yyyy-mm-dd the state was set. */
  day: string;
}

export const getTracked = (): Record<string, Tracked> => read<Record<string, Tracked>>(KEYS.tracked) ?? {};
export function setTracked(id: string, t: Tracked | null): boolean {
  const all = getTracked();
  if (t) all[id] = t;
  else delete all[id];
  return write(KEYS.tracked, all);
}

/** The last search on the jobs list (its URL query), so a return visit starts there. */
export const getLastSearch = () => read<string>(KEYS.search);
export const saveLastSearch = (q: string | null) => (q ? write(KEYS.search, q) : (localStorage.removeItem(KEYS.search), true));

/**
 * When the visitor was last here: `prev` is the start of their previous visit (a visit ends after 3 quiet hours),
 * so "new since your last visit" stays the same while they browse. Null on a first visit.
 */
export function lastVisit(now = Date.now()): number | null {
  const v = read<{ prev: number | null; cur: number; seen: number }>(KEYS.visit);
  const next = !v ? { prev: null, cur: now, seen: now } : now - v.seen > 3 * 3600_000 ? { prev: v.cur, cur: now, seen: now } : { ...v, seen: now };
  write(KEYS.visit, next);
  return next.prev;
}

/** "Delete my data": everything this site stored in this browser. */
export function deleteEverything() {
  try {
    for (const k of Object.values(KEYS)) localStorage.removeItem(k);
  } catch {
    // Nothing stored, or storage unavailable: nothing to delete.
  }
}

/** Name and email from "Continue with Google", kept only in this browser to fill the profile. */
export const getGoogle = () => read<{ name: string; email: string }>(KEYS.google);
export const saveGoogle = (g: { name: string; email: string }) => write(KEYS.google, g);

export function boot(): { base: string; day: string; ext?: string; google?: string } {
  try {
    return JSON.parse(document.getElementById('boot')?.textContent ?? '{}');
  } catch {
    return { base: '/', day: new Date().toISOString().slice(0, 10) };
  }
}
