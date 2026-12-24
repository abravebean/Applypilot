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
    // "Barista" is a known skill now (main's wider dictionary reads it from the job title), so it stays.
    expect(p.skills).toEqual(['barista', 'python', 'sql', 'zendesk']);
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
    // "Barista" was already off their list, so renaming that job doesn't put it back; their wanted title stays.
    expect(p.titles).toEqual(['Support Engineer', 'Customer Success Manager']);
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

  it('a renamed job keeps its place in the titles; a new job never pushes out a title they chose', () => {
    const f = formFromMaster(before);
    f.jobs[1]!.title = 'Barista and Cashier';
    const mine = { ...profile(), titles: ['Customer Success Manager', 'Barista', 'Support Engineer'] };
    expect(profileAfterEdit(mine, before, draftFromEdit(before, f, NOW).master, NOW).titles).toEqual(['Customer Success Manager', 'Barista and Cashier', 'Support Engineer']);
    // Ten titles is the most the list holds: a new job's title waits rather than dropping one of theirs.
    const ten = { ...profile(), titles: ['Support Engineer', 'Barista', ...Array.from({ length: 8 }, (_, i) => `Wanted ${i + 1}`)] };
    const g = formFromMaster(before);
    g.jobs.push({ title: 'Tutor', company: 'City College', location: '', start: '2016', end: '2017', now: false, did: 'Tutored 5 students in math' });
    expect(profileAfterEdit(ten, before, draftFromEdit(before, g, NOW).master, NOW).titles).toEqual(ten.titles);
    expect(profileAfterEdit({ ...ten, titles: ten.titles.slice(0, 9) }, before, draftFromEdit(before, g, NOW).master, NOW).titles).toEqual(['Support Engineer', 'Barista', 'Tutor', ...ten.titles.slice(2, 9)]);
  });

  it('puts the newest job’s title in front, an old one after the jobs above it, and no title for years at home', () => {
    const add = (title: string, start: string, end: string, now = false) => {
      const f = formFromMaster(before);
      f.jobs.push({ title, company: 'City College', location: '', start, end, now, did: 'Helped 5 people a day' });
      return profileAfterEdit(profile(), before, draftFromEdit(before, f, NOW).master, NOW).titles;
    };
    expect(add('Support Lead', '2025-02', '', true)).toEqual(['Support Lead', 'Support Engineer', 'Barista']);
    expect(add('Tutor', '2016', '2017')).toEqual(['Support Engineer', 'Barista', 'Tutor']);
    expect(add('Stay-at-home mom', '2025-02', '', true)).toEqual(['Support Engineer', 'Barista']);
  });

  it('years follow an edit even when the profile was saved months ago and a current job has added time since', () => {
    const current = parseResume(
      textLines(`Sam Park
Austin, TX | sam@example.com | 512-555-0101
EXPERIENCE
Support Engineer
Helpdesk Co, Austin, TX | Jan 2021 - Present
- Closed 40 tickets a week in Zendesk
Barista
Bean Cafe | Jan 2018 - Dec 2020
- Served 200 customers a day`),
    ).master;
    // Saved in January: 8 years. By December the same resume adds up to 9, and nobody touched the number.
    const saved = { ...profile(), years: 8 };
    const f = formFromMaster(current);
    f.jobs.push({ title: 'Tutor', company: 'City College', location: '', start: '2014-01', end: '2017-12', now: false, did: 'Tutored 5 students in math' });
    const december = new Date('2026-12-17');
    // The edit adds a four-year job: the number moves by four (it used to stay at 8).
    expect(profileAfterEdit(saved, current, draftFromEdit(current, f, december).master, december).years).toBe(12);
    // An edit that leaves the dates alone leaves the number alone, corrected by hand or not.
    expect(profileAfterEdit(saved, current, draftFromEdit(current, formFromMaster(current), december).master, december).years).toBe(8);
  });

  it('follows a keyword line added on a job page', () => {
    const after = applyAdds(before, [{ kw: 'SQL', where: 'skills' }]);
    expect(profile().skills).not.toContain('sql');
    expect(profileAfterEdit(profile(), before, after, NOW).skills).toContain('sql');
  });
});
