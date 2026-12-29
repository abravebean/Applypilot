import { describe, expect, it } from 'vitest';
import { postingTerms, scan } from '../src/ranking/keyword-scan.ts';
import { coreTitle, extractTerms, normalizeText, recruiterScan } from '../src/ranking/recruiter-scan.ts';

const JOB = `What you bring
- 3+ years of QA with test automation using Playwright and TypeScript
- Testing on AWS
- Experience with Terraform is a plus
- Strong communication skills`;

describe('recruiterScan', () => {
  it('matches phrases word for word and lists the rest as missing', () => {
    const r = recruiterScan('QA Engineer II - Payments', JOB, 'QA Engineer. Playwright, TypeScript, test automation. Strong communication skills.', '');
    expect(r.matched).toEqual(expect.arrayContaining(['playwright', 'typescript']));
    expect(r.missing.map((m) => m.term)).toContain('aws');
    expect(r.missing.map((m) => m.term)).not.toContain('terraform'); // only a plus, not a requirement
    expect(r.title).toEqual({ posting: 'qa engineer', found: true });
    expect(r.score).toBeGreaterThan(50);
  });

  it('gives no synonym credit', () => {
    const r = recruiterScan('', 'Required: test automation. Test automation frameworks.', 'Wrote UI automation scripts.', '');
    expect(r.matched).not.toContain('test automation');
  });
});

describe('what counts as a keyword', () => {
  const terms = (posting: string) => extractTerms('', posting).map((t) => t.term);

  // Each of these used to come back as "missing keywords": "000 80", "quickbooks 65", "austin", "tx", "monday friday".
  it('pay, places and hours on a line are not a list of tools', () => {
    expect(terms('Requirements\nExcel, QuickBooks. $65,000 - $80,000 per year')).toEqual(['excel', 'quickbooks']);
    expect(terms('Locations: Austin, TX / Denver, CO / Remote')).toEqual([]);
    expect(terms('Offices in Austin, TX, Denver, CO, and Portland, OR')).toEqual([]);
    expect(terms('Schedule: Monday - Friday, 8:00 AM - 5:00 PM, some weekends')).toEqual([]);
    expect(terms('Monday through Friday, 8am - 5pm, weekends, holidays')).toEqual([]);
  });

  it('a list of tools still is, and a state code after a tool is not a place', () => {
    expect(terms('Tools: Java, SAP ABAP, Python, VB Script')).toEqual(expect.arrayContaining(['java', 'sap abap', 'python', 'vb script']));
    expect(terms('Excel, AR, AP, QuickBooks')).toEqual(expect.arrayContaining(['excel', 'ar', 'ap', 'quickbooks']));
  });

  // "+ 150+ countries" and "+ 800+ payment methods" were offered to add to a resume: the employer's own figures.
  it("a list of the employer's figures gives no keywords", () => {
    // The industry word stays, as it does in any line about the employer.
    expect(terms('Lumora at a glance: 150+ countries, 800+ payment methods, 24/7 support, 10M+ users')).toEqual(['payment']);
    expect(terms('Trusted by Fortune 500 companies, 50+ offices, 3,000 employees, 1 million merchants, Top 10 fintech')).toEqual([]);
    expect(terms('Tools: C++, C#, .NET, Python 3, Section 508, S3, OAuth 2.0, 3D Printing, Office 365, 3M Filtrete')).toEqual(
      expect.arrayContaining(['c++', 'c#', '.net', 'python 3', 'section 508', 's3', 'oauth 2.0', '3d printing', 'office 365', '3m filtrete']),
    );
  });

  it('a benefits list or a legal notice gives no keywords', () => {
    expect(terms('We offer Medical, Dental, Vision, 401(k) and paid time off.')).toEqual([]);
    expect(terms('We are an equal opportunity employer and consider applicants without regard to race, color, religion or disability.')).toEqual([]);
  });

  it('reads postings outside software: the nurse posting that used to match nothing', () => {
    const posting = 'Requirements\n- Active RN license\n- BLS and ACLS\n- 2+ years of ICU experience\n- Epic charting';
    expect(terms(posting)).toEqual(expect.arrayContaining(['rn license', 'bls', 'acls', 'icu', 'epic charting']));
    const r = recruiterScan('Registered Nurse', posting, 'Registered Nurse. RN license, BLS, ACLS. ICU float pool.', '');
    expect(r.matched).toEqual(expect.arrayContaining(['rn license', 'bls', 'acls', 'icu']));
    expect(r.missing.map((m) => m.term)).toEqual(['epic charting']);
  });

  it('takes the posting\'s own words, not the dictionary\'s name for them', () => {
    expect(terms('Must be a Registered Nurse with Basic Life Support')).toEqual(expect.arrayContaining(['registered nurse', 'basic life support']));
  });

  it('an apostrophe makes no difference to a keyword search', () => {
    expect(normalizeText("Valid driver's license")).toBe('valid drivers license');
    const r = recruiterScan('', "Requirements\n- Valid driver's license", 'Drivers license, clean record', '');
    expect(r.missing).toEqual([]);
  });
});

// A made-up employer. Its name, and its product named after it, used to come back as "missing keywords", and a tap
// on "+ acme" (or "What if I had all") put the company's name in the person's skills.
const ACME = `Acme Corp is a leading logistics platform. At Acme, we move freight.
About the role
You will own Acme Cloud quality.
Responsibilities
- Test the Acme Cloud dashboard with Selenium and JavaScript
- Build pipelines in Jenkins for Acme Cloud
Requirements
- 3+ years of QA with Selenium
- Experience with Acme products is a plus
- Tools: Acme, Postman, Jira, SQL`;

describe('places and spellings', () => {
  it('a city the posting names as a place is not a keyword, even when the word is one elsewhere', () => {
    const posting = 'We are hiring in Mobile, AL and Phoenix, Arizona.\nRequirements\n- Python and SQL\n- Work from our Mobile office';
    expect(extractTerms('', posting).map((t) => t.term)).not.toContain('mobile');
    // Mobile the skill still counts.
    expect(extractTerms('', 'Requirements\n- Mobile and web testing with Appium').map((t) => t.term)).toContain('mobile');
  });

  it('one skill spelled two ways is one keyword, matched by either spelling', () => {
    const posting = 'Requirements\n- NodeJS, React.js, PostgreSQL\n- Experience with React and Node.js services';
    const r = scan('Built Node.js APIs with React.', posting);
    const all = [...r.matched, ...r.missing];
    expect(all.filter((t) => /node/.test(t))).toHaveLength(1);
    expect(all.filter((t) => /^react/.test(t))).toHaveLength(1);
    expect(r.missing.filter((t) => /node|react/.test(t))).toEqual([]);
  });
});

describe('the employer is never a keyword', () => {
  const missing = (posting: string, company: string) => scan('Tester who used Python.', posting, 'QA Analyst', company).missing;

  it("the company's name, its words and a product named after it are left out", () => {
    const m = missing(ACME, 'Acme Corp');
    expect(m.filter((t) => /acme|cloud/.test(t))).toEqual([]);
    // What the posting really asks for is still there.
    expect(m).toEqual(expect.arrayContaining(['selenium', 'jenkins', 'postman', 'jira', 'sql']));
    // The extension knows only the tab's title, which on Greenhouse names the employer.
    expect(scan('Tester.', ACME, 'Job Application for QA Analyst at Acme Corp').missing.filter((t) => /acme|cloud/.test(t))).toEqual([]);
  });

  it('works with a several-word name and a possessive', () => {
    const posting = `Requirements\n- Blue Harbor's Harbor Pay app, Python, Excel, Tableau\n- Blue Harbor Pay reporting in Tableau\n- Harbor Pay reporting`;
    const m = missing(posting, 'Blue Harbor Financial, Inc.');
    expect(m.filter((t) => /harbor|blue/.test(t))).toEqual([]);
    expect(m).toEqual(expect.arrayContaining(['excel', 'tableau']));
  });

  it('a dictionary tool that is the employer itself is left out too', () => {
    const posting = 'Requirements\n- Experience with Datadog dashboards and Python\n- Datadog monitoring';
    expect(missing(posting, 'Datadog')).not.toContain('datadog');
  });
});


// A made-up posting in the shape of the real ones: the company's story first, perks and notices last.
const CLINIC = `Harborview Clinics runs payroll software and radiology labs for 200 hospitals. Our platform uses HTML/CSS and Kubernetes.
We are looking for a Front Desk Coordinator to greet patients.
What You'll Do:
- Answer phones and schedule appointments in Epic
- Collaborate with nurses, and collaborate on insurance verification
What you'll bring
- Data entry and medical terminology
- Excel in a fast-paced clinic, and go above and beyond
It'd be great if you also had:
- Spanish and phlebotomy
Work Schedule
- Monday to Friday, forklift traffic nearby
What's in it for you?
- Tuition help for coding and accounting courses
How to apply
- Send your resume through Workday`;

describe('keywords come only from the summary, the duties and the required skills', () => {
  const kw = (posting: string, title = 'Front Desk Coordinator') => scan('x', posting, title, '').missing;

  it('leaves out the company, the nice-to-haves, the schedule, the perks and how to apply', () => {
    const k = kw(CLINIC);
    expect(k).toEqual(expect.arrayContaining(['front desk coordinator', 'epic', 'insurance verification', 'data entry', 'medical terminology']));
    expect(k.filter((t) => /payroll|radiology|html|css|kubernetes|spanish|phlebotomy|forklift|coding|accounting|workday/.test(t))).toEqual([]);
  });

  it('plain words are not tool names, and one soft skill is listed once', () => {
    const k = kw(CLINIC);
    expect(k).not.toContain('excel');
    expect(k).not.toContain('go');
    expect(k.filter((t) => /collaborat/.test(t))).toHaveLength(1);
  });

  it('reads the job again after the perks, whatever the heading over it says', () => {
    const k = kw(`Our benefits
- Dental and a gym
Responsibilities of the Front Desk Coordinator
- Schedule appointments in Epic
Candidate Qualifications (Knowledge, Skills and Other Abilities)
- Medical terminology
- Typing 50 wpm`);
    expect(k).toEqual(expect.arrayContaining(['epic', 'medical terminology']));
  });

  it('a posting with no headings is read whole, less what is plainly not the job', () => {
    const k = kw('We need someone who knows Salesforce and Excel. You will write SQL reports. We offer dental insurance and free Python classes.', 'Analyst');
    expect(k).toEqual(expect.arrayContaining(['salesforce', 'excel', 'sql']));
    expect(k).not.toContain('python');
  });

  it('names with "&" stay whole, and a general word counts only when the posting is about it', () => {
    const lines = ['Own the P&L and FP&A', 'Work with marketing', 'Greet guests', 'Stock shelves', 'Open the store', 'Close the store', 'Count cash', 'Clean up', 'Lock doors', 'Unpack boxes'];
    const k = kw(`Responsibilities\n${lines.map((l) => `- ${l}`).join('\n')}`, 'Store Lead');
    expect(k.join(' | ')).not.toMatch(/\bp l\b|\bfp a\b|marketing/);
    expect(kw(`Responsibilities\n- Plan marketing emails\n- Run marketing events\n- Report on marketing spend`, 'Store Lead')).toContain('marketing');
  });

  it('the role in a title, without what surrounds it', () => {
    expect(['FT - Police Officer - New Hire', 'Remote QA Analyst II', 'Austin - Site Engineer', 'Member of Technical Staff', '2027 PhD Resident, Vision'].map(coreTitle)).toEqual([
      'police officer', 'qa analyst', 'site engineer', 'member of technical staff', 'phd resident',
    ]);
  });
});

describe('one keyword for one thing', () => {
  const missing = (resume: string, ask: string) => scan(resume, `Requirements\n- ${ask}\n- Forklift`, 'Clerk', 'Acme').missing;

  it.each([
    ['PostgreSQL', 'Postgres'],
    ['SOPs', 'standard operating procedures'],
    ['Troubleshooting pumps', 'Troubleshoot equipment'],
    ['Microsoft Office', 'MS Office'],
    ['Reconciled accounts', 'Account reconciliations'],
  ])('a resume that says "%s" has "%s"', (has, ask) => {
    expect(missing('Warehouse work', ask)).not.toEqual(['clerk', 'forklift']);
    expect(missing(has, ask)).toEqual(['clerk', 'forklift']);
  });

  it('never credits a related skill', () => {
    expect(missing('Azure', 'AWS')).toContain('aws');
    expect(missing('Jest', 'Cypress')).toContain('cypress');
  });

  it('lists a thing named twice once', () => {
    const terms = postingTerms('Clerk', 'Requirements\n- Write standard operating procedures\n- Keep SOPs current\n- Google Cloud\n- GCP', 'Acme').map((t) => t.term);
    expect(terms.filter((t) => /sop|standard/.test(t))).toHaveLength(1);
    expect(terms.filter((t) => /gcp|google/.test(t))).toHaveLength(1);
  });

  it('reads everyday work words when a posting names few skills, and only then', () => {
    const terms = (d: string) => postingTerms('Housekeeper', d, 'Acme').map((t) => t.term);
    expect(terms('Duties\n- Mop floors and do laundry\n- Restock linens')).toEqual(expect.arrayContaining(['mop', 'laundry', 'restock', 'linens']));
    expect(terms('Requirements\n- Python, SQL, AWS, Docker, Kubernetes, Terraform, Kafka, Redis, Airflow\n- Keep the inventory service clean')).not.toContain('inventory');
  });

  it('takes no keyword from how to apply, perks or social links', () => {
    const terms = postingTerms('Law Clerk', 'Requirements\n- Westlaw\n- Flexible Spending Account (Health, Dependent Care, and Commuter)\nFollow us on Instagram and Slack\nApply today', 'Acme').map((t) => t.term);
    expect(terms).toEqual(['law clerk', 'westlaw']);
  });

  it('names the role, not half of it', () => {
    expect(coreTitle('Cloud Security Engineer #5070')).toBe('cloud security engineer');
    expect(coreTitle('Accounting Manager / Senior Accounting Manager')).toBe('accounting manager');
    expect(coreTitle('Psychiatric Nurse Practitioner (PMHNP) in Exton, PA')).toBe('psychiatric nurse practitioner');
    expect(postingTerms('Senior Manager, Torch Relay', 'Requirements\n- Budgeting', 'Acme').map((t) => t.term)).toEqual(['budgeting']);
  });
});

describe('keywords, read by eye on real postings', () => {
  const words = (title: string, text: string) => extractTerms(title, text).map((t) => t.term);
  const JOB = 'Requirements\n- Forklift experience\n- Inventory control\n';

  it.each([
    ['Senior Fraud, Waste, and Abuse Operations Associate', 'fraud waste and abuse operations associate'],
    ['Mid - Senior Level System Engineer (AI)', 'system engineer'],
    ['Level 2 Systems Administrator', 'systems administrator'],
    ['In Home Caregiver (Overnights) $200 Hiring Bonus', 'in home caregiver'],
    ['Temp-to-Perm Staff Attorney, Veterans Practice', 'attorney'],
    ['QA Engineer, Payments, and Risk', 'qa engineer'],
    ['The Arc Residential Program Specialist', 'arc residential program specialist'],
  ])('"%s" is the job "%s"', (title, core) => expect(coreTitle(title)).toBe(core));

  it('pictures and web addresses pasted as letters give no keywords', () => {
    const plain = words('Warehouse Clerk', JOB);
    expect(words('Warehouse Clerk', `${JOB}- [data:image/png;base64,iVBORw0KGgo/AAANSUhEUg+4tWR7hlUq8/T03wFPDH/ERP=] https://youtu.be/O8Tora5T7O4?q=CRM,SQL\n`)).toEqual(plain);
  });

  it('who is encouraged to apply and what to upload are not asks', () => {
    const got = words('Cook', `${JOB}- Female, LGBTQ+, BIPOC, and diverse candidates are encouraged to apply\n- To complete your application, please upload a Resume, Cover Letter, and References\n`);
    expect(got.filter((t) => /female|bipoc|cover letter|resume/.test(t))).toEqual([]);
    expect(words('Agent', `${JOB}- Bilingual Spanish-speaking candidates are encouraged to apply`)).toContain('bilingual spanish');
  });

  it('a plural and its singular are one keyword, but AWS is no plural', () => {
    const got = words('Platform Engineer', 'Requirements\n- GPU clusters, GPUs and AWS\n- GPU scheduling on GPUs in AWS\n');
    expect(got.filter((t) => /^gpus?$/.test(t))).toHaveLength(1);
    expect(got).toContain('aws');
  });
});
