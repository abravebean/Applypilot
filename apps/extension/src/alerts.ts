import type { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { refreshFeed } from './feed.ts';
import { getConfig } from './profile.ts';
import { getPrefs, type KV } from './store.ts';

/**
 * The daily check: refresh the feed once a day and, when new strong matches (80+) showed up, tell the person,
 * because applying in the first days after a job is posted is when it counts. Off when they turn it off in
 * Settings, and silent when there is nothing new worth their attention.
 */
export interface Alert {
  title: string;
  message: string;
}

export async function dailyCheck(kv: KV, http: PoliteHttp, now = new Date()): Promise<Alert | null> {
  const prefs = await getPrefs(kv);
  if (!prefs.dailyAlert) return null;
  const config = await getConfig(kv);
  if (!config) return null;
  const r = await refreshFeed(kv, config, http, now);
  const n = r.newStrong.length;
  if (!n) return null;
  const first = r.newStrong[0]!;
  return {
    title: `${n} new strong match${n === 1 ? '' : 'es'}`,
    message: n === 1 ? `${first.title} at ${first.company}. Apply early: open ApplyPilot.` : `${first.title} at ${first.company} and ${n - 1} more. Apply early: open ApplyPilot.`,
  };
}

/** Next 8:00 in the person's local time, so the alert arrives at the start of their day. */
export function nextMorning(now = new Date(), hour = 8): number {
  const t = new Date(now);
  t.setHours(hour, 0, 0, 0);
  if (t.getTime() <= now.getTime()) t.setDate(t.getDate() + 1);
  return t.getTime();
}
