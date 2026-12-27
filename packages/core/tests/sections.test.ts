import { describe, expect, it } from 'vitest';
import { findBlockers } from '../src/ranking/blockers.ts';
import { askLines, classifyLines, headingPart, listAsks, isBoilerplateLine, isCompanyBlurb, sentences } from '../src/ranking/sections.ts';

// A whole job page pasted in: the ad, then the pay, legal footer and the apply form.
const PASTED_PAGE = `Mechanical Engineer Intern (Spring 2027)
Role
Design, build, and test satellite hardware.
Requirements
Currently pursuing a B.S. in mechanical, aerospace, or equivalent technical degree
Demonstrated ability to personally design, build, and test hardware from scratch
Don't meet them all? Not a problem, please apply even if you do not meet all these criteria
Bonus
Experience with CAD
Experience with control system modeling and design
The base pay for this position is $29.00 per hour.
Base Hourly Pay
$29 - $29 USD
Astranis SMS Terms of Service
Opt-Out: You can cancel this service at any time by replying STOP.
Create a Job Alert
Apply for this job
First Name*
Email*`;

describe('classifyLines', () => {
  const lines = classifyLines(PASTED_PAGE);
  const of = (c: string) => lines.filter((l) => l.context === c).map((l) => l.text);

  it('keeps only the real requirements as required', () => {
    expect(of('required')).toEqual([
      'Currently pursuing a B.S. in mechanical, aerospace, or equivalent technical degree',
      'Demonstrated ability to personally design, build, and test hardware from scratch',
    ]);
  });

  it('does not mistake a short "Experience with X" bullet for a section header', () => {
    expect(of('preferred')).toEqual(
      expect.arrayContaining(['Experience with CAD', 'Experience with control system modeling and design']),
    );
  });

  it('stops at the apply form and drops pay and SMS terms', () => {
    const all = lines.map((l) => l.text).join('\n');
    expect(all).not.toMatch(/First Name|Email\*/);
    expect(of('required').concat(of('preferred')).join('\n')).not.toMatch(/STOP|\$29/);
  });

  it('still treats a bare "Experience" or "Skills and Experience" line as a header', () => {
    const out = classifyLines('Nice to have\nGo\nSkills and Experience\n5 years of Go');
    expect(out.find((l) => l.text === '5 years of Go')?.context).toBe('required');
  });
});

describe('isBoilerplateLine', () => {
  it.each([
    'We offer medical, dental and vision insurance and a 401(k) match.',
    'Perks: unlimited PTO, a home office stipend and mental health days',
    'Acme is an equal opportunity employer.',
    'We provide reasonable accommodations to applicants with disabilities.',
    'Employment is subject to a background check and drug screen.',
    'We do not accept unsolicited resumes from staffing agencies.',
    'See our candidate privacy notice for how we handle your data.',
    'Follow us on LinkedIn and Instagram.',
  ])('a benefit or a notice: %s', (line) => expect(isBoilerplateLine(line)).toBe(true));

  it.each([
    'Valid driver\'s license and a clean driving record',
    '3+ years of customer service experience',
    'Administer the 401(k) plan and process parental leave requests', // running benefits is the job here
    'Experience in mental health counseling',
    'Applicants must hold an active RN license',
    'Must be able to lift 50 pounds, with or without reasonable accommodation',
    'Working knowledge of how health plans pay for care',
    '3 to 7 years of experience with government health plans',
  ])('an ask: %s', (line) => expect(isBoilerplateLine(line)).toBe(false));
});

describe('isCompanyBlurb', () => {
  it.each([
    ['Acme Robotics is a leading maker of warehouse robots.', 'Acme Robotics'],
    ['At Acme, we believe in customer success.', 'Acme Robotics, Inc.'],
    ['Acme Industries is a defense technology company.', 'Acme'],
    ['Our mission is to bring machine learning to every clinic.', ''],
    ['We’re a fast-growing SaaS company.', ''],
  ])('about the employer: %s', (line, company) => expect(isCompanyBlurb(line, company)).toBe(true));

  it.each([
    ['Acme Robotics is seeking a Field Technician with PLC experience.', 'Acme Robotics'],
    ['- Acme is a customer, so experience with their robots helps', 'Acme Robotics'],
    ['Experience with warehouse robots is required.', 'Acme Robotics'],
    ['Advanced Excel skills', 'Advanced Micro Devices'],
    ['Data is cleaned in SQL before each release.', 'IO'],
  ])('about the job: %s', (line, company) => expect(isCompanyBlurb(line, company)).toBe(false));
});


describe('a posting written as one paragraph', () => {
  const texts = (description: string, company = 'Acme') => askLines(description, company).map((l) => l.text);

  it('cuts sentences after a word, a number or an acronym, never inside "U.S.", "St." or an initial', () => {
    expect(sentences('Open to U.S. citizens only. Reports to J. Smith in St. Louis. Uses Node.js and SQL. Python a plus! Pays $20. Remote?')).toEqual([
      'Open to U.S. citizens only.',
      'Reports to J. Smith in St. Louis.',
      'Uses Node.js and SQL.',
      'Python a plus!',
      'Pays $20.',
      'Remote?',
    ]);
  });

  it('a pay sentence is ignored, the requirement written next to it is not', () => {
    expect(classifyLines('Requirements: 3+ years with Playwright and SQL. Salary range $90,000 - $120,000 per year.')).toEqual([
      { text: '3+ years with Playwright and SQL.', context: 'required' },
      { text: 'Salary range $90,000 - $120,000 per year.', context: 'ignore' },
    ]);
    // A line that is only the pay stays one ignored line.
    expect(classifyLines('The base pay for this position is $29.00 per hour')).toEqual([{ text: 'The base pay for this position is $29.00 per hour', context: 'ignore' }]);
  });

  it('keeps the asks around a benefits sentence, and drops what follows it until the posting turns back to the job', () => {
    expect(texts('We need a nurse with BLS and ACLS. We offer health insurance and a 401(k). Staff also get free Salesforce courses. Must have a CDL Class A.')).toEqual([
      'We need a nurse with BLS and ACLS.',
      'Must have a CDL Class A.',
    ]);
  });

  it('a paragraph about the employer stays out whole, until it says who they are looking for', () => {
    expect(texts('Acme is a leading fintech company. We build payment APIs used by millions. Our platform runs on Kubernetes and Go.')).toEqual([]);
    expect(texts('Acme is a leading provider of cloud security. We are looking for a Sales Engineer with Salesforce experience.')).toEqual([
      'We are looking for a Sales Engineer with Salesforce experience.',
    ]);
  });

  it('a bullet is read the same way, and is never taken for a line about the employer', () => {
    expect(texts("- Maintain a valid driver's license. Background check required. Must have CDL.")).toEqual(["- Maintain a valid driver's license.", 'Must have CDL.']);
    expect(texts('- Acme is a customer, so experience with their robots helps')).toEqual(['- Acme is a customer, so experience with their robots helps']);
  });

  it('keeps each line\'s section', () => {
    expect(askLines('Requirements\n- SQL\nNice to have\n- Python\nBenefits\n- Dental')).toEqual([
      { text: '- SQL', context: 'required' },
      { text: '- Python', context: 'preferred' },
    ]);
  });
});

describe('a heading and its first line in one', () => {
  it('keeps what follows the colon, in that heading\'s section', () => {
    expect(classifyLines('Nice to have: AWS\n- Terraform')).toEqual([
      { text: 'AWS', context: 'preferred' },
      { text: '- Terraform', context: 'preferred' },
    ]);
    expect(classifyLines('Required: CDL')).toEqual([{ text: 'CDL', context: 'required' }]);
    expect(classifyLines('Responsibilities: stock shelves')).toEqual([{ text: 'stock shelves', context: 'other' }]);
  });

  it('a one-line fact about pay or benefits is ignored by itself; the lines after it are still read', () => {
    expect(classifyLines('Compensation: $20/hr\nMust have a CDL.')).toEqual([
      { text: 'Compensation: $20/hr', context: 'ignore' },
      { text: 'Must have a CDL.', context: 'other' },
    ]);
    expect(classifyLines('Benefits: health and dental\nForklift experience')).toEqual([
      { text: 'Benefits: health and dental', context: 'ignore' },
      { text: 'Forklift experience', context: 'other' },
    ]);
  });

  it('a heading by itself still opens its section', () => {
    expect(classifyLines('Benefits\n- Gym\nRequirements:\n- SQL')).toEqual([
      { text: '- Gym', context: 'ignore' },
      { text: '- SQL', context: 'required' },
    ]);
  });
});

describe('a perks label with its first perk on the same line', () => {
  it('keeps ignoring the perks that follow', () => {
    const lines = classifyLines('What we offer: great pay\n- Free gym and yoga classes\n- Excel training');
    expect(lines.every((l) => l.context === 'ignore')).toBe(true);
  });
});

describe('a short "preferred" line in a plain list', () => {
  const contexts = (t: string) => classifyLines(t).map((l) => `${l.context}: ${l.text}`);
  it('is one line, not the start of a preferred section', () => {
    expect(contexts('Requirements\nMBA preferred\nSQL\nSpanish is a plus\nExcel')).toEqual(['preferred: MBA preferred', 'required: SQL', 'preferred: Spanish is a plus', 'required: Excel']);
  });
  it('reads a heading for both as what is asked', () => {
    for (const h of ['REQUIREMENTS AND PREFERRED BACKGROUND/EXPERIENCE', 'Required/Preferred Skills:', 'Preferred and Required Qualifications', 'Minimum and Preferred Qualifications:'])
      expect(headingPart(h), h).toBe('required');
    for (const h of ['Preferred Requirements', 'Desired requirements', 'Helpful, but not required', 'Preferred (not required)'])
      expect(headingPart(h), h).toBe('preferred');
  });

  it('still starts one when it is only heading words', () => {
    for (const h of ['Preferred', 'Preferred Qualifications', 'Skills & Experience Preferred', 'Qualifications desired', 'Nice to have'])
      expect(contexts(`Requirements\nSQL\n${h}\nTableau`), h).toEqual(['required: SQL', 'preferred: Tableau']);
  });
});

it('a heading in capitals, or any "… qualifications", ends the preferred part', () => {
  const contexts = (t: string) => classifyLines(t).map((l) => l.context);
  expect(contexts('Nice to have\nTableau\nCORE ACCOUNTING EXPERIENCE\n- Excel')).toEqual(['preferred', 'other', 'other']);
  expect(contexts('Bonus points\nSpanish\nLead teacher qualifications:\n- CPR')).toEqual(['preferred', 'required']);
  // A skill in capitals is not a heading.
  expect(contexts('Nice to have\nAWS SQL\nTableau')).toEqual(['preferred', 'preferred']);
});

describe('headings as real postings write them', () => {
  // Each was on dozens of real postings and used to be read as plain text, so the part before it ran on.
  it.each([
    ["What you'll bring", 'required'], ["🎯 What We're Looking For", 'required'], ['Knowledge, Skills, and Abilities', 'required'], ["You'll thrive here if you:", 'required'],
    ['What success looks like in your first year', 'duties'], ['Essential Duties and Responsibilities', 'duties'], ['A day in the life', 'duties'], ['Our tech stack', 'duties'],
    ['Position Overview', 'summary'], ['Why this role matters', 'summary'], ['What will set you apart', 'preferred'], ["It'd be great if you had:", 'preferred'],
    ["What's in it for you?", 'ignore'], ['We offer', 'ignore'], ["Why you'll love working here", 'ignore'], ['Pay & Benefits', 'ignore'], ['What sets us apart', 'ignore'],
    ['Physical Requirements', 'aside'], ['Work Schedule', 'aside'], ['How to Apply', 'aside'], ['About the team', 'aside'],
    ["SKILLS YOU'LL BRING", 'required'], ['You might be a fit if you', 'required'], ['Minimum Skills, Knowledge & Capabilities', 'required'], ['Clearance Requirement:', 'required'],
    ['An ideal candidate has', 'required'], ['To Excel, You Will Bring:', 'required'], ['Your Skills and Abilities Include', 'required'], ['Who tends to thrive here', 'required'],
    ['Desired Experience / Nice to Have', 'preferred'], ['Special knowledge (nice to have, but not required)', 'preferred'], ['A strong plus:', 'preferred'],
    ['Great to have Qualifications and Skills', 'preferred'], ['Our technology stack includes:', 'duties'], ['Physical Requirement:', 'aside'],
  ])('%s → %s', (line, part) => expect(headingPart(line)).toBe(part));

  // Kinds of work, and lines of a list: not headings.
  it.each(['Benefits Administration', 'Customer Experience', 'Project Management', 'Physical Therapist', 'Experience with CAD', '- Requirements'])('%s is no heading', (line) => expect(headingPart(line)).toBeNull());

  it('a heading glued to its text, or a label before a long sentence, still starts its part', () => {
    const at = (t: string, w: string) => askLines(t).find((l) => l.text.includes(w));
    expect(at('Benefits\n- Gym\nJOB SUMMARY: Assist students with special needs under the direction of the lead teacher all day.', 'Assist')).toBeTruthy();
    expect(at('Benefits\n- Gym\nPosition SummaryThe Clerk files records with SAP. Gym', 'SAP')).toBeTruthy();
  });

  it('of a line that is a plus only in part, the rest is still required', () => {
    const asks = (l: string) => askLines(`Requirements\n- Typing\n${l}`, '', { preferred: false }).map((x) => x.text).slice(1);
    expect(asks('- CPA preferred, 2+ years GAAP, Excel')).toEqual(['2+ years GAAP, Excel']);
    expect(asks('- Strong SQL; Python is a plus')).toEqual(['- Strong SQL']);
    expect(asks('- AWS, Kubernetes and Go preferred')).toEqual([]);
  });

  it.each([
    ['What we do all day', 'You might thrive in this role if you:', 'required'],
    ['About the team', 'What will make you successful', 'required'],
    ['Benefits', 'We want dependable people who are at least 18 and have:', 'required'],
    ['Requirements', 'You’ll Go The Extra Mile If You Have:', 'preferred'],
    ['Requirements', 'Experience that sets you apart', 'preferred'],
  ])('a list of asks under "%s", then a heading of its own making "%s", is %s', (before, heading, context) => {
    const lines = classifyLines(`${before}\n- Pack boxes\n${heading}\n- 5+ years of welding\n- Ability to read a drawing\n- A steady hand`);
    expect(lines.find((l) => l.text.includes('welding'))!.context).toBe(context);
  });

  it('a list of duties, perks or heavy lifting under an unknown heading is not one of asks', () => {
    expect(listAsks('Kitchen work', ['- Wash the dishes', '- Cook with experience and care', '- Set the tables'])).toBeNull();
    expect(listAsks('What you will learn', ['- Knowledge of trains', '- Ability to drive one'])).toBeNull();
    expect(listAsks('The day', ['- Ability to stand for 8 hours', '- Able to lift 50 pounds'])).toBeNull();
    expect(listAsks('You', ['- 5 years of sales'])).toBeNull();
  });

  it('a heading taken for asks by its list ends with that list', () => {
    const lines = classifyLines('Duties\n- Weld pipe\nYou bring\u2026 the following to us\n- 5+ years of welding\n- Ability to read a drawing\nImprovement Activities\n- Collects data for the yearly review\nThe shop opens at six.');
    expect(lines.map((l) => [l.text.slice(0, 12), l.context])).toEqual([['- Weld pipe', 'other'], ['- 5+ years o', 'required'], ['- Ability to', 'required'], ['Improvement ', 'other'], ['- Collects d', 'other'], ['The shop ope', 'other']]);
  });

  it('"must-haves, nice-to-haves" and "examples of desirable skills" are not only a plus', () => {
    const list = ['- 5+ years of front desk work', '- Knowledge of hotels'];
    expect(['Must-haves, nice-to-haves, and maybe some bonus points', 'Examples of desirable skills, knowledge and experience', 'Better yet (but not necessary) skills & experience'].map((h) => listAsks(h, list))).toEqual(['required', 'required', 'preferred']);
  });

  it('reads a plus in the sentence that brings in the list, and no asks in bonus tables', () => {
    const list = ['- 2 years of hotel sales', '- Knowledge of the area'];
    expect(['Hotel experience is always a plus! Applicants should have:', 'Bilingual strongly preferred, but not required', 'Good to know (but not required):', 'Sign-On Bonus (qualified external candidates only)'].map((h) => listAsks(h, list))).toEqual(['required', 'required', 'preferred', null]);
  });

  it('a sign-on bonus is a perk, and "strongly preferred" a heading', () => {
    expect(['$2,500 sign-on bonus', 'Pay/Benefits Information:', 'Strongly Preferred:', 'Certifications Preferred', 'Valued Experience'].map(headingPart)).toEqual(['ignore', 'ignore', 'preferred', 'preferred', 'preferred']);
  });

  it('a visa rule under the perks is still a blocker', () => {
    expect(findBlockers(classifyLines('Benefits\n- Gym\nWe are unable to sponsor visas for this role.'), { requiresSponsorship: true }).map((b) => b.kind)).toEqual(['sponsorship']);
  });
});

describe('an ask that is short like a heading', () => {
  const kept = (line: string) => classifyLines(`${line}\nMust be friendly with guests`).some((l) => l.text === line);
  it.each(['Must have 2 years experience', 'You must have a car', 'Must have retail experience', 'Must have Secret clearance', 'Must be 21', 'Required 3 years in sales'])('kept: %s', (line) => expect(kept(line)).toBe(true));
  it.each(['Must Haves', 'Must have skills', 'Must have experience', 'Must have:', 'You must have the following', 'Requirements'])('a heading: %s', (line) => expect(kept(line)).toBe(false));
  it('still opens the list under it', () => expect(classifyLines('Must have 2 years experience\nForklift license').at(-1)!.context).toBe('required'));
  it('"Preferred 2 years experience" is one wish; what follows is not', () => {
    const [wish, next] = classifyLines('Preferred 2 years experience\nValid license and clean record');
    expect([wish!.context, next!.context]).toEqual(['preferred', 'other']);
  });
});
