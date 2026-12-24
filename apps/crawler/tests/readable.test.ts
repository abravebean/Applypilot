import { describe, expect, it } from 'vitest';
import { staffOnly } from '../src/open.ts';
import { postingText, readable, tellsNothing } from '../src/readable.ts';

describe('a posting reads as text', () => {
  it.each([
    ['tracking codes', 'We move freight. #LI-Remote #LI-VN1\nApply today.\n#LI-CL1 #LI-On-site', 'We move freight.\nApply today.'],
    ['a line for a form', 'Paid holidays.\n__________________\nAbout us: - OSHA 10: ______ - HVAC', 'Paid holidays.\n\nAbout us: - OSHA 10: - HVAC'],
    ['entities escaped twice', 'Dental &amp; vision at the property&#39;s gate, 2,500&#43; people', "Dental & vision at the property's gate, 2,500+ people"],
    ['text read with the wrong code page', 'as\u00e2\u20ac\u00afdirected, 2\u00e2\u20ac\u201c4 years, t\u00c3\u00a9cnicos', 'as directed, 2–4 years, técnicos'],
    ['lost characters', 'the department\ufffds work \ufffd· Runs copy machines', 'the department’s work · Runs copy machines'],
    ['an image as code', `[data:image/png;base64,${'iVBORw0KGgo'.repeat(40)}]\nWe build robots.`, 'We build robots.'],
    ['editor notes', 'About<!--TgQPHd||||[]--> Key work<!--kB0Yic|||[[2,[null]]]--> here', 'About Key work here'],
    ['style rules', 'Description a { text-decoration: none; color: #464feb; } tr th, tr td { border: 1px solid #e6e6e6; } Lead the team.', 'Description Lead the team.'],
    ['template braces', 'Onsite in {{Dallas, Texas}} at [[Acme Institute]].', 'Onsite in Dallas, Texas at Acme Institute.'],
    ['blanks nobody filled in', 'Type: Full-time\nSchedule: [Insert hours]\nPay: $24 an hour', 'Type: Full-time\n\nPay: $24 an hour'],
    ['markdown', '## The job\n**ACTIVE CLEARANCE REQUIRED** We build.\n***Bonus***', 'The job\nACTIVE CLEARANCE REQUIRED We build.\nBonus'],
    ['arrows around a banner', '>>>>> Best in town <<<<< Come see.', 'Best in town Come see.'],
    ['sentences run together', 'You earn monthly bonuses.Factors which may change it.', 'You earn monthly bonuses. Factors which may change it.'],
    ['bullets on lines of their own', 'Duties:\n-\nLead audits\n- \n\n$5 for gas\n-\n- Plan', 'Duties:\n- Lead audits\n- $5 for gas\n-\n- Plan'],
    ['an address said twice', 'See acme.com http://acme.com. Or acme.com https://www.acme.com/jobs today', 'See acme.com. Or acme.com https://www.acme.com/jobs today'],
    ['escaped characters', 'Birthday off \\uD83C\\uDF82 and more', 'Birthday off 🎂 and more'],
    ['a word processor’s own bullets', 'Duties:\n\uf0b7 Lead audits\n- \uf0a7\tPlan\nPerks: \uf0b7 Tips \uf04a', 'Duties:\n- Lead audits\n- Plan\nPerks: • Tips'],
    ['codes written twice', 'the job&amp;#39;s duties &amp;amp; hours', "the job's duties & hours"],
  ])('%s', (_, from, to) => expect(readable(from)).toBe(to));

  it.each([
    'Work with Node.Js and asp.Net daily. See Careers.Acme.com or write to Jo.Lee@acme.com for help.',
    'Pay: $20 - $24/hour. C++ & C#, 5 * 3 shifts, a >= b, R&D.',
    'Se busca técnico en CAFÉ’S bar, São Paulo, SÃO JOÃO. “À la carte” – Straße.',
    'Use {name} in templates and [optional] tools; we like C# (#1 team).',
  ])('leaves ordinary words alone: %s', (text) => expect(readable(text)).toBe(text));

  it('knows a text that tells nothing of the work', () => {
    for (const t of ['', 'x', 'JD to be added', 'Job type: Intern\nNA', 'Job Type Full-time\nDescription\n.', 'Compensation: $13 per hour\nEnter Job Description Here']) expect(tellsNothing(t), t).toBe(true);
    for (const t of ['CHHA needed, live-in case', 'Job type: full-time\nBusy dealership needs a driver.']) expect(tellsNothing(t), t).toBe(false);
  });
  it('says nothing when the posting says nothing', () => {
    for (const x of ['.', 'TBD', 'Job type: full-time\nTBD', 'Job description', 'TEST', 'Job type: Full-Time\nEnter Job Description Here', '#LI-JC1', '']) expect(postingText(x)).toBe('');
    expect(postingText('Custodial & floor tech roles for Fort Bliss.')).toBe('Custodial & floor tech roles for Fort Bliss.');
  });

  it('a note to the company’s own recruiters is not a job', () => {
    expect(staffOnly('Walk-In', 'Hi manager, please upload walk-in candidate via this post.')).toBe(true);
    expect(staffOnly('Caregiver leads', "Kept internal as we DON'T want this job going out to job boards.")).toBe(true);
    expect(staffOnly('Recruiter', 'You upload candidates to our system.')).toBe(false);
  });
});
