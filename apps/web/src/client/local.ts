/**
 * Everything personal lives here, in this browser's localStorage, and nowhere else.
 * Reads and writes are wrapped: storage can be full, disabled, or throw in private windows.
 */
import type { SavedSearch } from '../alerts.ts';
import { readStories, type SavedStory } from '@applypilot/core/tailoring/story.ts';
import { readAnswers, type SavedAnswer } from '../answers.ts';
import { readApplyList, type ApplyList } from '../apply-list.ts';
import { dueStep, personsDay } from '../follow-up.ts';
import type { MatchProfile } from '../match.ts';
import { refreshProfile, stampProfile, type StoredProfile } from '../profile-refresh.ts';
import type { Filters, Job } from '../shared.ts';
import type { StoredResume } from '../tailor.ts';

<<<<<<< HEAD
const KEYS = { profile: 'ap.profile.v1', tracked: 'ap.tracked.v1', resume: 'ap.resume.v1', google: 'ap.google.v1', search: 'ap.search.v1', words: 'ap.search-words.v1', page: 'ap.page.v1', swipe: 'ap.swipe.v1', visit: 'ap.visit.v1', seen: 'ap.seen.v1', hidden: 'ap.hidden.v1', hiddenJobs: 'ap.hidden-jobs.v1', hiddenRoles: 'ap.hidden-roles.v1', searches: 'ap.searches.v1', backup: 'ap.backup.v1', stateAsked: 'ap.state-asked.v1', answers: 'ap.answers.v1', phone: 'ap.phone.v1' } as const;
=======
const KEYS = { profile: 'ap.profile.v1', tracked: 'ap.tracked.v1', resume: 'ap.resume.v1', google: 'ap.google.v1', search: 'ap.search.v1', words: 'ap.search-words.v1', page: 'ap.page.v1', swipe: 'ap.swipe.v1', visit: 'ap.visit.v1', seen: 'ap.seen.v1', hidden: 'ap.hidden.v1', hiddenJobs: 'ap.hidden-jobs.v1', hiddenRoles: 'ap.hidden-roles.v1', searches: 'ap.searches.v1', backup: 'ap.backup.v1', stateAsked: 'ap.state-asked.v1', answers: 'ap.answers.v1', stories: 'ap.stories.v1' } as const;
>>>>>>> origin/main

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

export const getProfile = (): MatchProfile | null => {
  const p = read<StoredProfile>(KEYS.profile);
  if (!(p && p.v === 1 && Array.isArray(p.skills))) return null;
  // Saved before the skill list grew: read the saved resume again for the skills it now knows, once.
  const current = refreshProfile(p, getResume);
  if (current !== p) write(KEYS.profile, current);
  return current;
};
export const saveProfile = (p: MatchProfile) => write(KEYS.profile, stampProfile(p));

export const isStoredResume = (r: unknown): r is StoredResume =>
  !!r && typeof r === 'object' && (r as StoredResume).v === 1 && !!(r as StoredResume).master && Array.isArray((r as StoredResume).master.experience);

/** The whole resume as the person confirmed it (contact lines, summary, roles and bullets), for tailoring. */
export const getResume = (): StoredResume | null => {
  const r = read<unknown>(KEYS.resume);
  return isStoredResume(r) ? r : null;
};
export const saveResume = (r: StoredResume) => write(KEYS.resume, r);

/** Where a job stands for this person. `closed` is shown as "Not selected": turned down, or given up on. */
export const TRACK_STATES = ['saved', 'applied', 'interview', 'offer', 'closed'] as const;
export type TrackState = (typeof TRACK_STATES)[number];
export interface Tracked {
  state: TrackState;
  /** Enough to show the job after it leaves the index. */
  job: Pick<Job, 'id' | 'title' | 'company' | 'location'> & {
    url?: string;
    /** Typed in by the person: a job found elsewhere, with no page on this site. */
    own?: true;
  };
  /** yyyy-mm-dd the state was set. */
  day: string;
  /** yyyy-mm-dd they applied, kept once the job moves on to an interview, an offer or "Not selected". */
  applied?: string;
  /** yyyy-mm-dd it became an interview, kept the same way, so My jobs can say which applications led to one. */
  interviewed?: string;
  /** The person's own notes, and the date of their next step (yyyy-mm-dd). */
  notes?: string;
  next?: string;
  /** yyyy-mm-dd they followed up, so My jobs stops asking. */
  followed?: string;
}

export const getTracked = (): Record<string, Tracked> => read<Record<string, Tracked>>(KEYS.tracked) ?? {};
export function setTracked(id: string, t: Tracked | null): boolean {
  const all = getTracked();
  if (t) all[id] = t;
  else delete all[id];
  return write(KEYS.tracked, all);
}

/** The last search on the jobs list (its URL query), so a return visit starts there. */
/** The filters that came from the last search's own words, and what they were before it (jobs.ts). */
export interface SearchWords { q: string; set: Partial<Filters>; before: Partial<Filters> }
export const getSearchWords = () => read<SearchWords>(KEYS.words);
export const saveSearchWords = (w: SearchWords | null) => (w ? write(KEYS.words, w) : (localStorage.removeItem(KEYS.words), true));
export const getLastSearch = () => read<string>(KEYS.search);
export const saveLastSearch = (q: string | null) => {
  if (q) return write(KEYS.search, q);
  for (const k of [KEYS.search, KEYS.words]) localStorage.removeItem(k);
  return true;
};

/** The page of the last search the visitor was on. Kept for the day only: tomorrow's list starts with tomorrow's jobs. */
export const getLastPage = (day: string) => {
  const p = read<{ day: string; page: number }>(KEYS.page);
  return p?.day === day && Number.isInteger(p.page) && p.page > 0 ? p.page : 0;
};
export const saveLastPage = (day: string, page: number) => write(KEYS.page, { day, page });

/** Whether the visitor knows about swiping a job on a phone: they did it, or pressed "Got it". */
export const knowsSwipe = () => read<boolean>(KEYS.swipe) === true;
export const setKnowsSwipe = () => write(KEYS.swipe, true);

/** Whether the "Where do you want to work?" question on the jobs list was answered or dismissed, so it is asked once. */
export const stateAsked = () => read<boolean>(KEYS.stateAsked) === true;
export const setStateAsked = () => write(KEYS.stateAsked, true);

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

/** Jobs the visitor opened (newest last, capped), so the list can mark or hide them. */
export const getSeen = (): string[] => read<string[]>(KEYS.seen) ?? [];
export function markSeen(id: string) {
  const s = getSeen().filter((x) => x !== id);
  s.push(id);
  write(KEYS.seen, s.slice(-3000));
}
/** Companies the visitor chose to hide from the list. */
export const getHiddenCompanies = (): string[] => read<string[]>(KEYS.hidden) ?? [];
export const setHiddenCompanies = (c: string[]) => write(KEYS.hidden, [...new Set(c)].slice(0, 500));

/** Jobs the visitor marked "Not for me" (newest last, capped). */
export const getHiddenJobs = (): string[] => read<string[]>(KEYS.hiddenJobs) ?? [];
export const setHiddenJobs = (ids: string[]) => write(KEYS.hiddenJobs, [...new Set(ids)].slice(-3000));
/** Kinds of job (roleOf) the visitor doesn't want to see. */
export const getHiddenRoles = (): string[] => read<string[]>(KEYS.hiddenRoles) ?? [];
export const setHiddenRoles = (r: string[]) => write(KEYS.hiddenRoles, [...new Set(r)].slice(-300));

export const getSearches = (): SavedSearch[] => read<SavedSearch[]>(KEYS.searches) ?? [];
export const setSearches = (s: SavedSearch[]) => write(KEYS.searches, s.slice(0, 20));

/** The usual form answers, as the person typed them (My answers page). */
export const getAnswers = (): SavedAnswer[] => readAnswers(read(KEYS.answers));
export const setAnswers = (a: SavedAnswer[]) => write(KEYS.answers, a);
/** Their “Tell us about a time when…” stories, in their own words, one per question. */
export const getStories = (): SavedStory[] => readStories(read(KEYS.stories));
export const setStories = (s: SavedStory[]) => write(KEYS.stories, s);

/** What the phone's Fill bookmark is made from, as typed on /phone/ (phone/setup.ts checks it). */
export const getPhone = (): unknown => read(KEYS.phone);
export const setPhone = (p: unknown) => write(KEYS.phone, p);

/** The saved jobs being gone through one by one: this tab only, gone when it closes. */
const APPLY_LIST = 'ap.apply-list.v1';
export function getApplyList(): ApplyList | null {
  try {
    return readApplyList(JSON.parse(sessionStorage.getItem(APPLY_LIST) ?? 'null'));
  } catch {
    return null;
  }
}
export function setApplyList(l: ApplyList | null): boolean {
  try {
    if (l) sessionStorage.setItem(APPLY_LIST, JSON.stringify(l));
    else sessionStorage.removeItem(APPLY_LIST);
    return true;
  } catch {
    return false;
  }
}

/** Day of the last backup download, for the "back up your list" reminder. */
export const getBackupDay = () => read<string>(KEYS.backup);
export const setBackupDay = (d: string) => write(KEYS.backup, d);

/** Everything a backup file holds, read back with checks: unknown or broken parts are skipped. */
export function backupData() {
  const out: Record<string, unknown> = { app: 'applypilot', v: 1 };
  for (const [k, key] of Object.entries(KEYS)) if (!['backup', 'visit', 'page', 'swipe', 'words'].includes(k)) out[k] = read(key);
  return out;
}
/**
 * Reads a backup back. A job that has moved on here since the backup was made (a later day, or the same day and a
 * later stage) keeps what it has now: `kept` counts those. `resume: false` leaves the resume and profile saved here alone.
 */
export function restoreBackup(data: unknown, use: { resume: boolean } = { resume: true }): { restored: number; kept: number; resume: boolean } {
  if (!data || typeof data !== 'object' || (data as { app?: unknown }).app !== 'applypilot') throw new Error('This isn’t an ApplyPilot backup file.');
  let restored = 0;
  let kept = 0;
  const d = data as Record<string, unknown>;
  const tracked = d['tracked'];
  if (tracked && typeof tracked === 'object') {
    const mine = getTracked();
    const ok: Record<string, Tracked> = {};
    const further = (a: Tracked, b: Tracked) => a.day > b.day || (a.day === b.day && TRACK_STATES.indexOf(a.state) >= TRACK_STATES.indexOf(b.state));
    for (const [id, t] of Object.entries(tracked as Record<string, Tracked>)) {
      if (/^[0-9a-z]{6,20}$/.test(id) && t && TRACK_STATES.includes(t.state) && typeof t.day === 'string' && t.job && typeof t.job.title === 'string' && typeof t.job.company === 'string') {
        if (mine[id] && further(mine[id], t) && JSON.stringify(mine[id]) !== JSON.stringify(t)) {
          kept++;
          continue;
        }
        const date = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
        ok[id] = { ...t, notes: typeof t.notes === 'string' ? t.notes.slice(0, 2000) : undefined, next: date(t.next), applied: date(t.applied), interviewed: date(t.interviewed), followed: date(t.followed) };
        restored++;
      }
    }
    write(KEYS.tracked, { ...mine, ...ok });
  }
  const resume = use.resume && isStoredResume(d['resume']) && JSON.stringify(d['resume']) !== JSON.stringify(getResume());
  if (resume) write(KEYS.resume, d['resume']);
  if (use.resume && d['profile'] && typeof d['profile'] === 'object') write(KEYS.profile, d['profile']);
  if (Array.isArray(d['hidden'])) setHiddenCompanies((d['hidden'] as unknown[]).filter((x): x is string => typeof x === 'string'));
  if (Array.isArray(d['hiddenJobs'])) setHiddenJobs([...getHiddenJobs(), ...(d['hiddenJobs'] as unknown[]).filter((x): x is string => typeof x === 'string' && /^[0-9a-z]{6,20}$/.test(x))]);
  if (Array.isArray(d['hiddenRoles'])) setHiddenRoles([...getHiddenRoles(), ...(d['hiddenRoles'] as unknown[]).filter((x): x is string => typeof x === 'string' && x.length <= 60)]);
  // Answers here now win over the backup's; it only adds the ones missing.
  if (Array.isArray(d['answers'])) setAnswers(readAnswers([...getAnswers(), ...(d['answers'] as unknown[])]));
<<<<<<< HEAD
  if (d['phone'] && typeof d['phone'] === 'object' && !getPhone()) setPhone(d['phone']);
  if (Array.isArray(d['searches'])) setSearches((d['searches'] as SavedSearch[]).filter((s) => s && typeof s.name === 'string' && typeof s.query === 'string' && s.query.startsWith('?')).map((s) => ({ name: s.name.slice(0, 60), query: s.query.slice(0, 2000), seen: String(s.seen ?? '') })));
=======
  if (Array.isArray(d['stories'])) setStories(readStories([...getStories(), ...(d['stories'] as unknown[])]));
  if (Array.isArray(d['searches'])) setSearches((d['searches'] as SavedSearch[]).filter((s) => s && typeof s.name === 'string' && typeof s.query === 'string' && s.query.startsWith('?')).map((s) => ({ name: s.name.slice(0, 60), query: s.query.slice(0, 2000), seen: String(s.seen ?? ''), ...(Array.isArray(s.had) ? { had: s.had.filter((x) => typeof x === 'string').slice(0, 500) } : {}) })));
>>>>>>> origin/main
  return { restored, kept, resume };
}

/** "Delete my data": everything this site stored in this browser. */
export function deleteEverything() {
  try {
    for (const k of Object.values(KEYS)) localStorage.removeItem(k);
    sessionStorage.removeItem(APPLY_LIST);
  } catch {
    // Nothing stored, or storage unavailable: nothing to delete.
  }
}

/** Name and email from "Continue with Google", kept only in this browser to fill the profile. */
export const getGoogle = () => read<{ name: string; email: string }>(KEYS.google);
export const saveGoogle = (g: { name: string; email: string }) => write(KEYS.google, g);

/** How many jobs have something to do now, next to "My jobs" in the menu. */
export function showDue(day: string) {
  const link = document.querySelector('header nav a[href$="/saved/"]');
  if (!link) return;
  const n = Object.values(getTracked()).filter((t) => dueStep(t, day)).length;
  link.querySelector('.due')?.remove();
  if (n) link.insertAdjacentHTML('beforeend', ` <span class="n due">${n}<span class="sr"> to do now</span></span>`);
}

export function boot(): { base: string; day: string; ext?: string; google?: string } {
  // The page's file is the same for everyone; someone with a resume saved here is not asked to add one.
  if (getProfile()) for (const a of document.querySelectorAll('.top-actions a[href$="/resume/"], footer a[href$="/resume/"]')) a.textContent = 'My resume';
  try {
    const b = JSON.parse(document.getElementById('boot')?.textContent ?? '{}');
    if (b.day) showDue(personsDay(b.day));
    return b;
  } catch {
    return { base: '/', day: new Date().toISOString().slice(0, 10) };
  }
}
