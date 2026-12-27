import { describe, expect, it } from 'vitest';
import { staffOnly } from '../src/open.ts';
import { postingText, readable, tellsNothing } from '../src/readable.ts';

describe('a posting reads as text', () => {
  it.each([
    ['marks for code', 'Full-time\n```Duties```\nOperate machines.', 'Full-time\nDuties\nOperate machines.'],
    ['a value the board left empty', 'Hiring Range Minimum and Maximum Per Period: null\nWe care for residents.\nTravel: N/A', 'We care for residents.\nTravel: N/A'],
    ['a tracking code with its meaning', 'This is not a remote position.\nRelocation Assistance Provided: No\n#LI-Remote - This is a remote position', 'This is not a remote position.\nRelocation Assistance Provided: No'],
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
    ['a heading stuck to a sentence', 'Performs other duties as assigned.Responsibilities\n- Assesses the patient', 'Performs other duties as assigned.\nResponsibilities\n- Assesses the patient'],
    ['sentences run together', 'You earn monthly bonuses.Factors which may change it.', 'You earn monthly bonuses. Factors which may change it.'],
    ['bullets on lines of their own', 'Duties:\n-\nLead audits\n- \n\n$5 for gas\n-\n- Plan', 'Duties:\n- Lead audits\n- $5 for gas\n-\n- Plan'],
    ['an address said twice', 'See acme.com http://acme.com. Or acme.com https://www.acme.com/jobs today', 'See acme.com. Or acme.com https://www.acme.com/jobs today'],
    ['escaped characters', 'Birthday off \\uD83C\\uDF82 and more', 'Birthday off 🎂 and more'],
    ['a word processor’s own bullets', 'Duties:\n\uf0b7 Lead audits\n- \uf0a7\tPlan\nPerks: \uf0b7 Tips \uf04a', 'Duties:\n- Lead audits\n- Plan\nPerks: • Tips'],
    ['signs written as code', 'BALLAST WAX &middot; Great Place to Work&reg;, Farm Caf&eacute;, &iexcl;Aplica hoy! requirements must be met&colon; a r&Eacute;sum&eacute;', 'BALLAST WAX · Great Place to Work®, Farm Café, ¡Aplica hoy! requirements must be met: a rÉsumé'],
    ['a bullet misread and then written as code', '&acirc;&euro;&cent;Mechanically inclined', '•Mechanically inclined'],
    ['a code without its end', 'Monday&ndash Friday & R&D', 'Monday– Friday & R&D'],
    ['dashes misread', 'Quality Healthcare â€\\" Teamwork â€" Wholeness (SOCÂ 2)', 'Quality Healthcare – Teamwork – Wholeness (SOC 2)'],
    ['lost apostrophes', 'exceed customers\ufffd service expectations', 'exceed customers’ service expectations'],
    ['lost quotes', 'delivery of \ufffdgreat time, every times\ufffd to guests, shop at popshelf\ufffd. Bring a r\ufffdsum\ufffd', 'delivery of great time, every times to guests, shop at popshelf. Bring a résumé'],
    ['a lost dash', 'The Technologist\ufffdCardiovascular Lab, 10\ufffd12 hours', 'The Technologist-Cardiovascular Lab, 10–12 hours'],
    ['labels and headings run together', 'violation history may be required.Preferred Qualifications:Certifications in one', 'violation history may be required. Preferred Qualifications: Certifications in one'],
    ['a label before a sentence', "The Drexel Way:We don't just sell. Note to Candidates:This is a posting", "The Drexel Way: We don't just sell. Note to Candidates: This is a posting"],
    ['sentences and items run together', 'AI fluency.You’ve tried. A related field).Relevant work, prepare page turns.- Assist with drawings', 'AI fluency. You’ve tried. A related field). Relevant work, prepare page turns.\n- Assist with drawings'],
    ['a long address in a sentence', `not for everyone https://blog.example.com/${'a'.repeat(70)}. Our work`, 'not for everyone. Our work'],
    ['headings run in with capitals', 'the values we espouse daily.Pay Transparency The posted pay', 'the values we espouse daily. Pay Transparency The posted pay'],
    ['a second kind of bullet', 'Working knowledge of:\no Cleanroom systems\no 401K\n¨ Answers calls', 'Working knowledge of:\n- Cleanroom systems\n- 401K\n- Answers calls'],
    ['links written as code', 'Learn more at [hingehealth.com](https://www.hingehealth.com) or [here](mailto:jobs@acme.com).', 'Learn more at hingehealth.com or here.'],
    ['picture addresses', ':dart: [https://a.slack-edge.com/emoji/apple-medium/1f3af.png]\nAbout\n[https://app.ashbyhq.com/api/images/user-content/c94ed652/ebcd0fad]\nThe role', 'About\n\nThe role'],
    ['a long address after its words', `Check out our Fintech 50 https://www.forbes.com/sites/someone/2026/02/23/${'a'.repeat(60)}\nNext`, 'Check out our Fintech 50\nNext'],
    ['rows of tags', 'We are hiring.\n#nowhiring #OhioJobs, #RN\n[Hashtags]\n#INDL\nNext', 'We are hiring.\n\nNext'],
    ['rows of dashes', 'Hybrid.\n---------------------\nWho we are ------------ See below', 'Hybrid.\n\nWho we are\nSee below'],
    ['a list item with nothing in it', 'You will:\n- Read prints\n- undefined\n- Lay in wire\n* undefined', 'You will:\n- Read prints\n- Lay in wire'],
    ['an address in four lines of a form', 'Pay Basis: Hourly Rate*\nAdditional Information: * based on job, location, and schedule\nLocation Country: US\nLocation City: Atlanta\nLocation State: GA\nLocation Postal Code: 30326\nSell shoes.', 'Pay Basis: Hourly Rate\nSell shoes.'],
    ['Oracle’s own words for its fields', 'Shift: Day\nWorkplace: ORA_ON_SITE\nRecruiting Type: ORA_HOURLY\nSell shoes.', 'Shift: Day\nWorkplace: On-site\nSell shoes.'],
    ['a note to the recruiter', '<The following paragraphs should always be included at the end of every job posting:>\nInterested? undefinedRequisition 5', 'Interested? Requisition 5'],
    ['a paragraph said twice', `${'We build boats. '.repeat(12)}\nYou will weld.\n${'We build boats. '.repeat(12)}`, `${'We build boats. '.repeat(12).trim()}\nYou will weld.`],
    ['codes written twice', 'the job&amp;#39;s duties &amp;amp; hours', "the job's duties & hours"],
  ])('%s', (_, from, to) => expect(readable(from)).toBe(to));

  it.each([
    'Work with Node.Js and asp.Net daily. See Careers.Acme.com or write to Jo.Lee@acme.com for help.',
    'Pay: $20 - $24/hour. C++ & C#, 5 * 3 shifts, a >= b, R&D.',
    'Refugee under 8 U.S.C. § 1157, blood type o negative, #1 in Ohio\n#1 rated team',
    'Ever.Ag and Collier.Simon use Generate:Biomedicines; Kolleg:innen, Kolleg:Innen; node.Js. Work 9:00 at Life.Church.',
    `How to apply: https://recruiting.example.com/${'a'.repeat(90)}`,
    `Schedule a time here https://recruiting.example.com/${'a'.repeat(90)}`,
    'Be part of #MakingCandyFun with us. AT&T; Smith&Wesson; x&y;',
    'Se busca técnico en CAFÉ’S bar, São Paulo, SÃO JOÃO. “À la carte” – Straße.',
    'Use {name} in templates and [optional] tools; we like C# (#1 team).',
  ])('leaves ordinary words alone: %s', (text) => expect(readable(text)).toBe(text));

  it('the signs people type for a bullet are bullets, and letters no one can see are gone', () => {
    expect(readable('Requirements\n✔ Two years of sales\n✅ A car\n➢ Spanish')).toBe('Requirements\n- Two years of sales\n- A car\n- Spanish');
    expect(readable('? High school diploma\n? A driver’s license')).toBe('- High school diploma\n- A driver’s license');
    expect(readable('Do you like people?\n✅ Apply today')).toBe('Do you like people?\n✅ Apply today');
    expect(readable('Pack\u200b boxes\ufeff')).toBe('Pack boxes');
    expect(readable('- Health\u200c, Vision, and Dental \u200cInsurance\u200c \u200c')).toBe('- Health, Vision, and Dental Insurance');
    expect(readable('A family 👨\u200d👩\u200d👧 place, and \u0646\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645')).toBe('A family 👨\u200d👩\u200d👧 place, and \u0646\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645');
  });
  it('an odd space or dash is a plain one, also when nothing else of the text changes', () => {
    expect(readable('Full\u2011time, 5\u20107 years. We \ufb01nd homes.\u2028Apply\tnow')).toBe('Full-time, 5-7 years. We find homes.\nApply now');
    expect(readable('This is not yet\u00a0an approved position.')).toBe('This is not yet an approved position.');
    expect(readable('Pay: $20\u202f-\u2009$25\u00a0\u00a0per hour')).toBe('Pay: $20 - $25 per hour');
  });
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

it('leaves out a picture that counts readers, and a line break written as letters', () => {
  expect(readable('Privacy Notice <img height="1" width="1" style="display:none;" alt="" src="https://ads.example/px"> applies.')).toBe('Privacy Notice applies.');
  expect(readable('See 3-4 patients a\\n hour, saved in C:\\new')).toBe('See 3-4 patients a hour, saved in C:\\new');
});

it.each([
  ['Five years of leadership experience requiredThree years of healthcare experience required', 'Five years of leadership experience required\nThree years of healthcare experience required'],
  ['3K Hire On BonusThe Staff Nurse is a nurse', '3K Hire On Bonus\nThe Staff Nurse is a nurse'],
  ['Inclusion at AcmeWe’re committed to fairness', 'Inclusion at Acme\nWe’re committed to fairness'],
  ['in a related fieldBachelor’s Degree in business', 'in a related field\nBachelor’s Degree in business'],
  ['Location: Carver CountyPay Rate: $19 - $23 per hour', 'Location: Carver County\nPay Rate: $19 - $23 per hour'],
  ['!--StartFragment--]Please apply here.', 'Please apply here.'],
  ['Job RequirementsRequired', 'Job Requirements\nRequired'],
  ['Minimum QualificationsValid state-issued driver’s license.', 'Minimum Qualifications\nValid state-issued driver’s license.'],
  ['Minimum RequiredPreferred/Desired\n2 years required. AnswerThis helps, HealthiestYou and Calm', 'Minimum RequiredPreferred/Desired\n2 years required. AnswerThis helps, HealthiestYou and Calm'], // the heads of two columns, and names
  ['SentinelOne and OpenShift, DailyPay: get paid, CaptureOne in use, ScrumMaster (CSM), YouTube the way', 'SentinelOne and OpenShift, DailyPay: get paid, CaptureOne in use, ScrumMaster (CSM), YouTube the way'],
])('lines that ran together: %s', (text, want) => expect(readable(text)).toBe(want));

it('makes a list of duties that ran together into one line', () => {
  const duties = ['Assists the club manager with the supervision of associates by assigning duties and training them on processes '.repeat(3).trim(), 'Maintains safety of the facility according to company policies by conducting safety sweeps '.repeat(3).trim(), 'Supports the pickup service in the club by helping members with their orders'];
  expect(readable(`What you'll do\n${duties.join('')}`)).toBe(`What you'll do\n${duties.map((d) => `- ${d}`).join('\n')}`);
  const names = `We use ServiceNow and SentinelOne every day. ${'Then we write down what we learned from it. '.repeat(16)}`.trim();
  expect(readable(names)).toBe(names);
});
