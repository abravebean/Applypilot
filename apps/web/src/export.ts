/**
 * Saved and applied jobs as a CSV file that opens in Excel, Numbers and Google Sheets.
 * Built in the visitor's browser from their own local list; nothing is sent anywhere.
 */
import type { Tracked } from './client/local.ts';
import { safeUrl } from './shared.ts';

const HEADER = ['Status', 'Date', 'Title', 'Company', 'Location', 'Apply link', 'ApplyPilot page'];

/** Job-board text is untrusted: a leading = + - @ tab or CR would run as a formula, so it gets a leading apostrophe. */
function cell(v: string): string {
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function trackedCsv(tracked: Record<string, Tracked>, siteUrl: string): string {
  const order = (t: Tracked) => ({ interview: 0, applied: 1, saved: 2 })[t.state];
  const rows = Object.entries(tracked)
    .sort(([, a], [, b]) => order(a) - order(b) || b.day.localeCompare(a.day))
    .map(([id, t]) => {
      const url = t.job.url ? safeUrl(t.job.url) : '';
      return [
        { interview: 'Interview', applied: 'Applied', saved: 'Saved' }[t.state],
        t.day,
        t.job.title,
        t.job.company,
        t.job.location,
        url === '#' ? '' : url,
        `${siteUrl}job/?id=${encodeURIComponent(id)}`,
      ];
    });
  return '﻿' + [HEADER, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
}
