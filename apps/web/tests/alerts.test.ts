import { describe, expect, it } from 'vitest';
import { googleReminder, isNewIn, newestDay, openedNow, reminderFile } from '../src/alerts.ts';

const job = (id: string, firstSeen: string, posted = firstSeen) => ({ id, firstSeen, posted });
const nurse = { name: 'Nurse', query: '?q=nurse' };

describe('new jobs in a saved search', () => {
  it('counts jobs listed later the same day, and not the ones already there', () => {
    const s = openedNow(nurse, [job('a', '2026-12-24'), job('b', '2026-12-20')], '2026-12-24');
    const now = [job('a', '2026-12-24'), job('b', '2026-12-20'), job('c', '2026-12-24'), job('d', '2026-12-25')];
    expect(now.filter(isNewIn(s)).map((j) => j.id)).toEqual(['c', 'd']);
  });
  it('reads a search saved before this existed, and one restored with something odd', () => {
    const old = { ...nurse, seen: '2026-12-24' };
    expect([job('a', '2026-12-24'), job('b', '2026-12-25')].filter(isNewIn(old)).map((j) => j.id)).toEqual(['b']);
    expect(isNewIn({ ...old, had: 'x' as unknown as string[] })(job('a', '2026-12-24'))).toBe(false);
  });
  it('goes by when the site listed a job, or its date when that is unknown', () => {
    const s = openedNow(nurse, [], '2026-12-24');
    expect(isNewIn(s)(job('a', '2026-12-25', '2026-12-01'))).toBe(true);
    expect(isNewIn(s)({ id: 'b', posted: '2026-12-23' })).toBe(false);
  });
  it('keeps no list for a search wider than 500 jobs in a day', () => {
    const many = Array.from({ length: 501 }, (_, i) => job(`j${i}`, '2026-12-24'));
    expect(openedNow(nurse, many, '2026-12-24').had).toBeUndefined();
  });
  it('takes the newest day from the list, never past today', () => {
    expect(newestDay([job('a', '2026-12-22'), job('b', '2026-12-23'), job('c', '2027-01-09')], '2026-12-24')).toBe('2026-12-23');
    expect(newestDay([], '2026-12-24')).toBe('2026-12-24');
  });
});

describe('the reminder', () => {
  it('is a daily event at 9 AM local time with an alert and the link', () => {
    const ics = reminderFile('https://x.test/', '2026-12-24');
    expect(ics).toContain('\r\nDTSTART:20261224T090000\r\n');
    expect(ics).toContain('RRULE:FREQ=DAILY');
    expect(ics).toContain('BEGIN:VALARM');
    expect(ics).toContain('URL:https://x.test/?new=1');
    expect(ics.split('\r\n').every((l) => l.length <= 75 || l.startsWith('DESCRIPTION'))).toBe(true);
  });
  it('fills Google Calendar with the same event', () => {
    const p = new URL(googleReminder('https://x.test/', '2026-12-24')).searchParams;
    expect([p.get('recur'), p.get('dates')]).toEqual(['RRULE:FREQ=DAILY', '20261224T090000/20261224T091000']);
    expect(p.get('details')).toContain('https://x.test/?new=1');
  });
});
