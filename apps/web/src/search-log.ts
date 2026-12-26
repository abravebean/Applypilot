/**
 * The job search log: what someone applied to in one week, for states that ask for a record with an unemployment claim.
 * Sunday to Saturday, as claim weeks run in Texas; the page names both days so a state that counts otherwise is easy to spot.
 * It lists only applications the person marked themselves. Contact people, phone numbers and other kinds of effort (a job fair,
 * a workshop) aren't known here, so the page says a state may ask for them.
 */
import type { Tracked, TrackState } from './client/local.ts';
import { safeUrl } from './shared.ts';

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The Sunday that starts this day's week. */
export const weekOf = (day: string): string => iso(Date.parse(day) - new Date(`${day}T00:00:00Z`).getUTCDay() * DAY);
export const lastDayOf = (sunday: string): string => iso(Date.parse(sunday) + 6 * DAY);

/** The day they applied, or null when it isn't an application or its day is unknown. */
const appliedDay = (t: Tracked): string | null => {
  const on = t.applied ?? (t.state === 'applied' ? t.day : undefined);
  return t.state !== 'saved' && on && !Number.isNaN(Date.parse(on)) ? on : null;
};

export interface LogRow { day: string; title: string; company: string; link: string; result: string }
const RESULT: Record<TrackState, string> = { saved: '', applied: 'Applied', interview: 'Interview', offer: 'Offer', closed: 'Not selected' };

export function weekLog(tracked: Record<string, Tracked>, sunday: string): LogRow[] {
  const end = lastDayOf(sunday);
  return Object.values(tracked)
    .flatMap((t) => {
      const day = appliedDay(t);
      if (!day || day < sunday || day > end) return [];
      const link = t.job.url ? safeUrl(t.job.url) : '#';
      return [{ day, title: t.job.title, company: t.job.company, link: link === '#' ? '' : link, result: RESULT[t.state] ?? '' }];
    })
    .sort((a, b) => a.day.localeCompare(b.day) || a.company.localeCompare(b.company));
}

/** This week, and every earlier one with an application in it, newest first. */
export function logWeeks(tracked: Record<string, Tracked>, today: string): string[] {
  const now = weekOf(today);
  const weeks = new Set([now]);
  for (const t of Object.values(tracked)) {
    const day = appliedDay(t);
    if (day && weekOf(day) < now) weeks.add(weekOf(day));
  }
  return [...weeks].sort().reverse();
}

const us = (day: string) => `${day.slice(5, 7)}/${day.slice(8, 10)}/${day.slice(0, 4)}`;
/** "12/20/2026 to 12/26/2026". */
export const weekName = (sunday: string): string => `${us(sunday)} to ${us(lastDayOf(sunday))}`;

export function logText(rows: readonly LogRow[], sunday: string, name: string): string {
  const line = (s: string) => s.replace(/\s+/g, ' ').trim();
  return [
    `Job search log${name.trim() ? `: ${line(name)}` : ''}`,
    `Week of ${weekName(sunday)}`,
    ...rows.flatMap((r, i) => ['', `${i + 1}. ${us(r.day)}`, `Employer: ${line(r.company)}`, `Job: ${line(r.title)}`, ...(r.link ? [`Website: ${r.link}`] : []), `Result: ${r.result}`]),
  ].join('\n');
}

/** The most applications a week someone can aim for here. */
export const MAX_GOAL = 50;
export const readGoal = (raw: unknown): number => (Number.isInteger(raw) && (raw as number) > 0 && (raw as number) <= MAX_GOAL ? (raw as number) : 0);
