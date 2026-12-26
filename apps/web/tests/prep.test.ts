import { describe, expect, it } from 'vitest';
import type { MasterResume } from '@applypilot/core/config/schema.ts';
import { glassdoorInterviewUrl, interviewPrep, MAX_QUESTIONS, standardQuestions } from '../src/interview.ts';
import { daysSince, dueStep, followUpNote, needsFollowUp, newsNote, nextStep, referralNote, shortDay, stepDone, inviteReply, thankYouNote } from '../src/follow-up.ts';

const master: MasterResume = {
  contact: { name: 'Sam Rivera', location: 'Austin, TX', phone: '', email: '' },
  summaries: [{ id: 's', approved: true, text: 'Analyst.' }],
  skills: [{ category: 'Skills', items: ['SQL', 'Excel'] }],
  experience: [
    { id: 'acme', title: 'Data Analyst', company: 'Acme Corp', location: null, start: '2021-01', end: 'present', bullets: [
      { id: 'a1', text: 'Built weekly sales reports in Excel for 12 stores' },
      { id: 'a2', text: 'Wrote SQL queries that cut report time by half' },
    ] },
  ],
  projects: [],
  certifications: [],
  education: [],
};
const posting = `About us: we sell shoes.
Requirements:
- 2+ years writing SQL
- Advanced Excel
- Experience with Python
- Strong communication skills with stakeholders
- Comfortable in a fast-paced environment
Benefits: health and dental`;

describe('interview prep', () => {
  it('asks about each skill and offers the person’s own line naming it, word for word', () => {
    const items = interviewPrep(posting, master);
    const bySkill = Object.fromEntries(items.filter((i) => i.skill).map((i) => [i.skill, i]));
    expect(bySkill.SQL!.question).toMatch(/^Tell me about a time you used SQL\./);
    expect(bySkill.SQL!.line).toEqual({ text: 'Wrote SQL queries that cut report time by half', where: 'Data Analyst, Acme Corp' });
    expect(bySkill.Excel!.line!.text).toBe('Built weekly sales reports in Excel for 12 stores');
    // Nothing on the resume names Python: no line, never a made-up one.
    expect(bySkill.Python!.line).toBeUndefined();
    const all = master.experience.flatMap((e) => e.bullets.map((b) => b.text));
    for (const i of items) if (i.line) expect(all).toContain(i.line.text);
  });

  it('turns skill-free asks into a theme question once, and skips benefits and the company pitch', () => {
    const items = interviewPrep(posting, master);
    const qs = items.map((i) => i.question);
    expect(qs.some((q) => /explaining something complicated/.test(q))).toBe(true);
    expect(qs.some((q) => /too much to do/.test(q))).toBe(true);
    expect(new Set(qs).size).toBe(qs.length);
    expect(items.map((i) => i.ask).join(' ')).not.toMatch(/Benefits|shoes/);
    expect(items.length).toBeLessThanOrEqual(MAX_QUESTIONS);
  });

  it('works without a resume, and the same input gives the same list', () => {
    const items = interviewPrep(posting, null);
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => !i.line)).toBe(true);
    expect(interviewPrep(posting, master)).toEqual(interviewPrep(posting, master));
    expect(interviewPrep('', master)).toEqual([]);
    expect(standardQuestions('Acme')[1]).toBe('Why do you want to work at Acme?');
  });
});

describe('interview prep, skills listed but not shown in use', () => {
  it('says the skill is on the resume when only the Skills list names it, spelled as the posting writes it', () => {
    const m = { ...master, skills: [{ category: 'Skills', items: ['SQL', 'Excel', 'Python'] }] };
    const py = interviewPrep(posting, m).find((i) => i.skill === 'Python')!;
    expect(py.line).toBeUndefined();
    expect(py.listedOnly).toBe(true);
    expect(interviewPrep(posting, master).find((i) => i.skill === 'Python')!.listedOnly).toBeUndefined();
  });
});

describe('follow-up nudge', () => {
  it('shows only for applied jobs 7 or more days old', () => {
    expect(daysSince('2026-12-10', '2026-12-17')).toBe(7);
    expect(needsFollowUp({ state: 'applied', day: '2026-12-10' }, '2026-12-17')).toBe(true);
    expect(needsFollowUp({ state: 'applied', day: '2026-12-11' }, '2026-12-17')).toBe(false);
    expect(needsFollowUp({ state: 'saved', day: '2026-11-01' }, '2026-12-17')).toBe(false);
    expect(needsFollowUp({ state: 'interview', day: '2026-11-01' }, '2026-12-17')).toBe(false);
  });

  it('uses only the saved job, the applied day and the name', () => {
    const note = followUpNote({ title: 'Barista', company: 'Bean Cafe' }, '2026-12-03', 'Sam Rivera');
    expect(note).toContain('Subject: Following up on my application for Barista');
    expect(note).toContain('the Barista position at Bean Cafe on December 3');
    expect(note.endsWith('Sam Rivera')).toBe(true);
    expect(followUpNote({ title: 'A', company: 'B' }, '2026-12-03', ' ')).toMatch(/\[Your name\]$/);
  });
});

describe('what to do next, and when', () => {
  const applied = { state: 'applied', day: '2026-12-05' };

  it('one follow-up, a week after applying, that stops asking after a month', () => {
    expect(nextStep(applied)).toEqual({ on: '2026-12-12', kind: 'follow' });
    expect(dueStep(applied, '2026-12-11')).toBeNull();
    expect(dueStep(applied, '2026-12-12')).toEqual({ on: '2026-12-12', kind: 'follow' });
    expect(dueStep(applied, '2027-01-04')).not.toBeNull();
    expect(dueStep(applied, '2027-01-05')).toBeNull();
    expect(nextStep({ state: 'saved', day: '2026-12-05' })).toBeNull();
    expect(nextStep({ state: 'applied', day: 'broken' })).toBeNull();
  });

  it('a date they set wins, at any stage but "Not selected"', () => {
    expect(dueStep({ ...applied, next: '2026-12-20' }, '2026-12-15')).toBeNull();
    expect(dueStep({ ...applied, next: '2026-12-07' }, '2026-12-07')).toEqual({ on: '2026-12-07', kind: 'next' });
    expect(dueStep({ state: 'interview', day: '2026-12-05', next: '2026-12-07' }, '2026-12-08')?.kind).toBe('next');
    expect(dueStep({ state: 'closed', day: '2026-12-05', next: '2026-12-07' }, '2026-12-08')).toBeNull();
  });

  it('done: an early step leaves the weekly follow-up for later; from a week on it is the follow-up', () => {
    const early = stepDone({ ...applied, next: '2026-12-07' }, '2026-12-07');
    expect(nextStep(early)).toEqual({ on: '2026-12-12', kind: 'follow' });
    const late = stepDone(applied, '2026-12-14');
    expect(late).toMatchObject({ followed: '2026-12-14' });
    expect(nextStep(late)).toBeNull();
  });

  it('asks for news once, 10 days after an interview, counted from the interview itself when they gave its date', () => {
    const talk = { state: 'interview', day: '2026-12-05', followed: '2026-12-04' };
    expect(dueStep(talk, '2026-12-14')).toBeNull();
    expect(dueStep(talk, '2026-12-15')).toEqual({ on: '2026-12-15', kind: 'news' });
    expect(dueStep(talk, '2027-01-05')).toBeNull();
    const after = stepDone({ ...talk, next: '2026-12-12' }, '2026-12-13');
    expect(after).toMatchObject({ next: undefined, talked: '2026-12-12' });
    expect(nextStep(after)).toEqual({ on: '2026-12-22', kind: 'news' });
    expect(nextStep(stepDone(after, '2026-12-22'))).toBeNull();
    expect(nextStep({ state: 'interview', day: 'broken' })).toBeNull();
    expect(nextStep({ state: 'offer', day: '2026-12-05' })).toBeNull();
    const note = newsNote({ title: 'Line Cook', company: 'Diner Inc' }, 'Sam Rivera');
    expect(note).toContain('talking with me about the Line Cook position at Diner Inc. Is there any news about the next steps?');
    expect(note).toMatch(/Sam Rivera$/);
  });

  it('says the year only when it is another one', () => {
    expect(shortDay('2026-12-05', '2026-12-24')).toBe('Dec 5');
    expect(shortDay('2025-12-05', '2026-12-24')).toBe('Dec 5, 2025');
    expect(shortDay('broken', '2026-12-24')).toBe('broken');
  });
});

describe('thank-you and referral notes', () => {
  const job = { title: 'Barista', company: 'Bean Cafe' };

  it('the thank-you note names the job and leaves the interview detail for the person to write', () => {
    const note = thankYouNote(job, 'Sam Rivera');
    expect(note.split('\n')[0]).toBe('Subject: Thank you for the Barista interview');
    expect(note).toContain('about the Barista position at Bean Cafe');
    expect(note).toContain('[Add one thing from the interview that you liked or learned.]');
    expect(note.endsWith('Thank you again,\nSam Rivera')).toBe(true);
    expect(thankYouNote(job, '')).toMatch(/\[Your name\]$/);
  });

  it('the answer to an invitation says yes and leaves the times for the person to write', () => {
    const note = inviteReply(job, 'Sam Rivera');
    expect(note.split('\n')[0]).toBe('Subject: Re: Barista interview');
    expect(note).toContain('[two or three days and times, with your time zone]');
    expect(note).toContain('who I will be meeting with');
    expect(note.endsWith('Thank you,\nSam Rivera')).toBe(true);
  });

  it('the referral note says nothing about the person but their name, and links the posting only when it is https', () => {
    const note = referralNote({ ...job, url: 'https://boards.example.com/bean/1' }, 'Sam Rivera');
    expect(note).toBe(
      "Hi [their name], hope you're doing well!\n\nI saw Bean Cafe is hiring a Barista and I'm applying:\nhttps://boards.example.com/bean/1\n\nI think my background is a good fit. Would you be comfortable referring me, or pointing me to the hiring manager? Happy to send my resume.\n\nThanks either way!\nSam Rivera",
    );
    for (const url of [undefined, '', 'javascript:alert(1)', 'http://boards.example.com/1']) {
      const plain = referralNote({ ...job, url }, ' ');
      expect(plain).toContain("I saw Bean Cafe is hiring a Barista and I'm applying.\n");
      expect(plain).not.toMatch(/javascript|http:/);
      expect(plain).toMatch(/\[Your name\]$/);
    }
  });
});

describe('Glassdoor interview link', () => {
  it('is the keyword search page: lower-case hyphenated name, then the name\'s length', () => {
    expect(glassdoorInterviewUrl('Acme')).toBe('https://www.glassdoor.com/Interview/acme-interview-questions-SRCH_KE0,4.htm');
    expect(glassdoorInterviewUrl('Ledger & Co.')).toBe('https://www.glassdoor.com/Interview/ledger-co-interview-questions-SRCH_KE0,9.htm');
    expect(glassdoorInterviewUrl('  Hope   Health, Inc  ')).toBe('https://www.glassdoor.com/Interview/hope-health-inc-interview-questions-SRCH_KE0,15.htm');
  });
  it('has no link when the name has no letters or digits, and never lets markup into the address', () => {
    expect(glassdoorInterviewUrl('')).toBe('');
    expect(glassdoorInterviewUrl('&&&')).toBe('');
    expect(glassdoorInterviewUrl('"><img src=x onerror=1>')).toMatch(/^https:\/\/www\.glassdoor\.com\/Interview\/[a-z0-9-]+-interview-questions-SRCH_KE0,\d+\.htm$/);
  });
});
