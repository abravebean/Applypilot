import { describe, expect, it } from 'vitest';
import type { Tracked } from '../src/client/local.ts';
import { OFFER_REPLIES, offerNote, type OfferReply } from '../src/follow-up.ts';
import { lastDayOf, logText, logWeeks, readGoal, weekLog, weekOf } from '../src/search-log.ts';

const t = (state: Tracked['state'], day: string, company: string, more: Partial<Tracked> = {}): Tracked => ({ state, day, job: { id: company, title: 'Line  Cook', company, location: '', url: 'https://jobs.example.com/1' }, ...more });

describe('the job search log', () => {
  it('runs Sunday to Saturday, over a month and a year', () => {
    expect(['2026-12-20', '2026-12-26', '2026-12-27', '2027-01-02'].map(weekOf)).toEqual(['2026-12-20', '2026-12-20', '2026-12-27', '2026-12-27']);
    expect(lastDayOf('2026-12-27')).toBe('2027-01-02');
  });

  const all = {
    a: t('applied', '2026-12-26', 'Beta'),
    b: t('interview', '2026-12-26', 'Alpha', { applied: '2026-12-21' }),
    c: t('saved', '2026-12-22', 'Only saved'),
    // Applied before the list kept that day: moved on today, but nothing says when they applied.
    d: t('closed', '2026-12-23', 'No day known'),
    e: t('applied', '2026-12-10', 'Earlier'),
    f: t('applied', 'broken', 'Bad day'),
  };

  it('lists only applications with a known day, by the day they applied', () => {
    expect(weekLog(all, '2026-12-20').map((r) => [r.day, r.company, r.result])).toEqual([['2026-12-21', 'Alpha', 'Interview'], ['2026-12-26', 'Beta', 'Applied']]);
    expect(logWeeks(all, '2026-12-28')).toEqual(['2026-12-27', '2026-12-20', '2026-12-06']);
  });

  it('is plain text to paste, without a link it can’t vouch for', () => {
    const rows = weekLog({ a: t('applied', '2026-12-26', 'Beta'), x: { ...t('applied', '2026-12-26', 'Zed'), job: { id: 'x', title: 'Cook', company: 'Zed', location: '', url: 'javascript:alert(1)' } } }, '2026-12-20');
    expect(logText(rows, '2026-12-20', 'Dana Reyes')).toBe(
      ['Job search log: Dana Reyes', 'Week of 12/20/2026 to 12/26/2026', '', '1. 12/26/2026', 'Employer: Beta', 'Job: Line Cook', 'Website: https://jobs.example.com/1', 'Result: Applied', '', '2. 12/26/2026', 'Employer: Zed', 'Job: Cook', 'Result: Applied'].join('\n'),
    );
  });

  it('takes only a whole number from 1 to 50 as a goal', () => {
    expect([5, 0, -1, 2.5, 51, '5', null].map(readGoal)).toEqual([5, 0, 0, 0, 0, 0, 0]);
  });
});

it('a reply to an offer never makes up an amount or a date', () => {
  for (const kind of Object.keys(OFFER_REPLIES) as OfferReply[]) {
    const note = offerNote(kind, { title: 'Line Cook', company: 'Diner Inc' }, '');
    expect(note).toContain('Line Cook position at Diner Inc');
    expect(note).toContain('[Your name]');
    expect(note).not.toMatch(/\d/);
  }
});
