/**
 * Everything personal lives here, in this browser's localStorage, and nowhere else.
 * Reads and writes are wrapped: storage can be full, disabled, or throw in private windows.
 */
import type { MatchProfile } from '../match.ts';
import type { Job } from '../shared.ts';

const KEYS = { profile: 'ap.profile.v1', tracked: 'ap.tracked.v1' } as const;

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

export type TrackState = 'saved' | 'applied';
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

/** "Delete my data": everything this site stored in this browser. */
export function deleteEverything() {
  try {
    for (const k of Object.values(KEYS)) localStorage.removeItem(k);
  } catch {
    // Nothing stored, or storage unavailable: nothing to delete.
  }
}

export function boot(): { base: string; day: string } {
  try {
    return JSON.parse(document.getElementById('boot')?.textContent ?? '{}');
  } catch {
    return { base: '/', day: new Date().toISOString().slice(0, 10) };
  }
}
