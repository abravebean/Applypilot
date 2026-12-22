/**
 * What the person's own My jobs list can tell them: whether they already applied to this opening, and which of
 * their applications led to an interview. Worked out in the browser from that list alone; counts only, no guesses.
 */
import { normalizeCompany } from '@applypilot/core/discovery/dedupe.ts';
import { normalizeTitle } from '@applypilot/core/discovery/normalize.ts';
import type { Tracked } from './client/local.ts';
import { roleOf } from './shared.ts';

/** The day they applied, or null for a job only saved. A job moved past "applied" long ago may not have kept it. */
const appliedOn = (t: Tracked): string | null => (t.state === 'saved' ? null : (t.applied ?? t.day));
const newestFirst = (a: Tracked, b: Tracked) => appliedOn(b)!.localeCompare(appliedOn(a)!);

export interface AppliedBefore {
  /** Applications with this title at this company, under another listing: maybe the same opening. */
  same: Tracked[];
  /** Their other applications at this company. */
  others: Tracked[];
}

/** Earlier applications at this job's company, leaving out this listing itself. Newest first. */
export function appliedBefore(tracked: Record<string, Tracked>, job: { id: string; title: string; company: string }): AppliedBefore {
  const company = normalizeCompany(job.company);
  const title = normalizeTitle(job.title);
  const out: AppliedBefore = { same: [], others: [] };
  if (!company) return out;
  for (const [id, t] of Object.entries(tracked)) {
    if (id === job.id || appliedOn(t) === null || normalizeCompany(t.job.company) !== company) continue;
    (normalizeTitle(t.job.title) === title ? out.same : out.others).push(t);
  }
  out.same.sort(newestFirst);
  out.others.sort(newestFirst);
  return out;
}

/** Fewer applications than this say nothing about what works. */
export const MIN_APPLIED = 10;
/** A role is compared only once it has this many. */
export const MIN_ROLE = 4;

export interface Results {
  applied: number;
  interviews: number;
  /** Roles applied to at least MIN_ROLE times, best interview rate first; empty unless there are two to compare. */
  roles: Array<{ role: string; applied: number; interviews: number }>;
}

/** Applications and how many reached an interview, or null while there are too few to say anything. */
export function resultsOf(tracked: Record<string, Tracked>): Results | null {
  const reached = (t: Tracked) => t.state === 'interview' || t.state === 'offer' || !!t.interviewed;
  const sent = Object.values(tracked).filter((t) => appliedOn(t) !== null);
  if (sent.length < MIN_APPLIED) return null;
  const by = new Map<string, { role: string; applied: number; interviews: number }>();
  for (const t of sent) {
    const role = roleOf(t.job.title);
    if (!role) continue;
    const key = role.toLowerCase();
    const r = by.get(key) ?? { role, applied: 0, interviews: 0 };
    r.applied++;
    if (reached(t)) r.interviews++;
    by.set(key, r);
  }
  const roles = [...by.values()]
    .filter((r) => r.applied >= MIN_ROLE)
    .sort((a, b) => b.interviews / b.applied - a.interviews / a.applied || b.applied - a.applied || a.role.localeCompare(b.role));
  return { applied: sent.length, interviews: sent.filter(reached).length, roles: roles.length > 1 ? roles.slice(0, 5) : [] };
}
