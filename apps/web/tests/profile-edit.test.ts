/** The matching profile after the person changes their resume: it follows the new text and keeps what they chose by hand. */
import { parseResume, textLines } from '@applypilot/core/onboard/parse-resume.ts';
import { draftFromEdit, formFromMaster } from '@applypilot/core/onboard/start-resume.ts';
import { applyAdds } from '@applypilot/core/tailoring/resume-adds.ts';
import { describe, expect, it } from 'vitest';
import { profileFromDraft } from '../src/match.ts';
import { profileAfterEdit } from '../src/profile-edit.ts';

const NOW = new Date('2026-12-01');
const draft = parseResume(
  textLines(`Sam Park
Austin, TX | sam@example.com | 512-555-0101
SUMMARY
Support engineer who likes hard tickets.
SKILLS
Python, Zendesk
EXPERIENCE
Support Engineer
Helpdesk Co, Austin, TX | Jan 2021 - Dec 2024
- Closed 40 tickets a week in Zendesk
Barista
Bean Cafe | Jan 2018 - Dec 2020
- Served 200 customers a day`),
);
const before = draft.master;
const profile = () => ({ ...profileFromDraft(draft), states: ['TX'], remoteOk: false });

describe('profile after a resume edit', () => {
  it('is unchanged by an edit that changes nothing', () => {
    const p = profile();
    expect(profileAfterEdit(p, before, draftFromEdit(before, formFromMaster(before), NOW).master, NOW)).toEqual(p);
  });

  it('picks up a new skill, a new job’s title and the added years, and keeps states and remote', () => {
    const f = formFromMaster(before);
    f.skills += ', SQL';
    f.jobs.unshift({ title: 'Support Lead', company: 'Helpdesk Co', location: '', start: '2025-01', end: '', now: true, did: 'Led 5 support engineers' });
    const p = profileAfterEdit(profile(), before, draftFromEdit(before, f, NOW).master, NOW);
    expect(p.skills).toEqual(['python', 'sql', 'zendesk']);
    expect(p.skillItems).toContain('SQL');
    expect(p.titles).toEqual(['Support Lead', 'Support Engineer', 'Barista']);
    expect(p.years).toBe(9);
    expect(p).toMatchObject({ states: ['TX'], remoteOk: false });
  });

  it('keeps what the person chose by hand: a title they want, a skill they added, one they took off, years they corrected', () => {
    const mine = { ...profile(), titles: ['Support Engineer', 'Customer Success Manager'], skills: ['salesforce', 'zendesk'], skillItems: ['Zendesk', 'salesforce'], years: 4 };
    const f = formFromMaster(before);
    f.jobs[1]!.title = 'Shift Lead';
    f.jobs[1]!.did += '\nWrote the weekly schedule in Excel';
    const p = profileAfterEdit(mine, before, draftFromEdit(before, f, NOW).master, NOW);
    // "Barista" was already off their list and stays off; the renamed job's new title is added; their wanted title stays.
    expect(p.titles).toEqual(['Shift Lead', 'Support Engineer', 'Customer Success Manager']);
    // Python stays off (they removed it), their own "salesforce" stays, and Excel from the new line is found.
    expect(p.skills).toEqual(['excel', 'salesforce', 'zendesk']);
    expect(p.skillItems).toEqual(['Zendesk', 'salesforce']);
    expect(p.years).toBe(4);
  });

  it('drops the title of a job that was renamed or removed, unless they still hold it elsewhere', () => {
    const f = formFromMaster(before);
    f.jobs.splice(1, 1);
    expect(profileAfterEdit(profile(), before, draftFromEdit(before, f, NOW).master, NOW).titles).toEqual(['Support Engineer']);
  });

  it('follows a keyword line added on a job page', () => {
    const after = applyAdds(before, [{ kw: 'SQL', where: 'skills' }]);
    expect(profile().skills).not.toContain('sql');
    expect(profileAfterEdit(profile(), before, after, NOW).skills).toContain('sql');
  });
});
