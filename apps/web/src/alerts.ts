/**
 * New jobs in a saved search, and the calendar reminder that brings a person back to them. The site has no server and
 * no accounts, so nothing can be sent to anyone: their own calendar does the alerting, on any phone or computer.
 */

/** A saved search. `seen` is the newest listing day when it was last opened; `had` its jobs from that very day. */
export interface SavedSearch {
  name: string;
  query: string;
  seen: string;
  had?: string[];
}
interface Listed { id: string; posted: string; firstSeen?: string | undefined }

const listedOn = (j: Listed) => j.firstSeen || j.posted;
/** A search wide enough to pass this in one day only counts the days after. */
const HAD_MAX = 500;

/**
 * Whether a job came after the search was last opened. Jobs are read about twice a day, so one listed later on the
 * same day is new too, unless it was already there.
 */
export function isNewIn(s: SavedSearch): (j: Listed) => boolean {
  const had = Array.isArray(s.had) ? new Set(s.had) : null;
  return (j) => listedOn(j) > s.seen || (had !== null && listedOn(j) === s.seen && !had.has(j.id));
}

/** The search as opened now, with these jobs in it. `newest` is the newest day on the whole list. */
export function openedNow(s: Pick<SavedSearch, 'name' | 'query'>, found: readonly Listed[], newest: string): SavedSearch {
  const had = found.filter((j) => listedOn(j) === newest).map((j) => j.id);
  return { name: s.name, query: s.query, seen: newest, ...(had.length <= HAD_MAX ? { had } : {}) };
}

/** The newest listing day on the list, never past today. */
export function newestDay(jobs: readonly Listed[], today: string): string {
  let d = '';
  for (const j of jobs) if (listedOn(j) > d && listedOn(j) <= today) d = listedOn(j);
  return d || today;
}

const TITLE = 'Check my new jobs';
const NOTE = 'Opens your saved searches on ApplyPilot, new jobs first.';
/** The address a reminder opens: the same for everyone, so it says nothing about anyone's search. */
export const REMINDER_PATH = '?new=1';

/** A daily event at 9:00 wherever the person is (no time zone, so the calendar uses its own), with an alert. */
export function reminderFile(site: string, today: string): string {
  const d = today.replace(/-/g, '');
  const url = `${site}${REMINDER_PATH}`;
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ApplyPilot//New jobs//EN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
    'UID:new-jobs@applypilot', `DTSTAMP:${d}T000000Z`, `DTSTART:${d}T090000`, 'DURATION:PT10M', 'RRULE:FREQ=DAILY',
    `SUMMARY:${TITLE}`, `DESCRIPTION:${NOTE.replace(/,/g, '\\,')}\\n${url}`, `URL:${url}`, 'TRANSP:TRANSPARENT',
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${TITLE}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}

/** Google Calendar, filled in: the person presses Save there. */
export function googleReminder(site: string, today: string): string {
  const d = today.replace(/-/g, '');
  const p = new URLSearchParams({ action: 'TEMPLATE', text: TITLE, dates: `${d}T090000/${d}T091000`, recur: 'RRULE:FREQ=DAILY', details: `${NOTE}\n${site}${REMINDER_PATH}` });
  return `https://calendar.google.com/calendar/render?${p}`;
}
