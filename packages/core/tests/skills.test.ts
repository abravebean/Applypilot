import { describe, expect, it } from 'vitest';
import { PhraseIndex } from '../src/ranking/phrases.ts';
import { askedSkills, KIND_WEIGHT, postingSkills } from '../src/ranking/score.ts';
import { currentSkillNames, employerSkills, findSkills, IMPLIED_SKILLS, resumeSkillDefs, SKILL_KIND, skillMentions, SKILLS, withImplied } from '../src/ranking/skills.ts';
import { VOCAB } from '../src/ranking/vocab.ts';

const found = (text: string) => [...findSkills(text)].sort();

describe('skills for every line of work', () => {
  it.each([
    ['nursing', 'Active RN license, BLS and ACLS, 2+ years of ICU experience, Epic charting', ['acls', 'bls', 'epic', 'icu', 'rn']],
    ['driving', "Class A CDL, clean driving record, hazmat endorsement a plus", ['cdl class a', 'clean driving record', 'hazmat endorsement']],
    ['warehouse', 'Forklift certified. Picking and packing with an RF scanner; inventory control', ['forklift certification', 'inventory management', 'picking and packing', 'rf scanner']],
    ['accounting', 'Month-end close, bank reconciliations and AP/AR in NetSuite. GAAP knowledge', ['accounts payable', 'accounts receivable', 'gaap', 'month-end close', 'netsuite', 'reconciliation']],
    ['sales', 'B2B SaaS sales: cold calling, pipeline management in Salesforce, hitting quota', ['b2b', 'cold calling', 'pipeline management', 'quota attainment', 'saas', 'salesforce']],
    ['retail', 'Customer service, cash handling and a POS system. Food handler card required', ['cash handling', 'customer service', 'food handler card', 'pos']],
    ['office', 'Calendar management, travel arrangements, Microsoft Office (Word, Excel, Outlook)', ['calendar management', 'excel', 'microsoft office', 'outlook', 'travel arrangements', 'word']],
    ['trades', 'EPA 608 certified HVAC technician: electrical troubleshooting, blueprint reading, OSHA 10', ['blueprint reading', 'electrical work', 'epa 608', 'hvac', 'osha 10']],
    ['marketing', 'SEO, Google Analytics, email marketing in HubSpot and paid social', ['email marketing', 'google analytics', 'hubspot', 'paid social', 'seo']],
    ['teaching', 'State teaching license. Classroom management, lesson planning, IEP experience', ['classroom management', 'lesson planning', 'special education', 'teaching license']],
    ['software', 'React and TypeScript on the front end, Go services on Kubernetes, Terraform', ['frontend', 'go', 'kubernetes', 'react', 'terraform', 'typescript']],
  ])('%s', (_field, text, expected) => {
    expect(found(text)).toEqual(expected);
  });

  it('a license or certification counts fully, a practice half', () => {
    expect(SKILL_KIND.get('rn')).toBe('credential');
    expect(SKILL_KIND.get('epic')).toBe('tool');
    expect(SKILL_KIND.get('patient care')).toBe('practice');
    expect(KIND_WEIGHT.credential).toBe(KIND_WEIGHT.tool);
    expect(KIND_WEIGHT.practice).toBe(0.5);
  });

  it('knows other ways to say the same thing', () => {
    expect(found('Registered Nurse with Basic Life Support')).toEqual(['bls', 'rn']);
    expect(found("Commercial driver's license")).toEqual(['cdl']);
    expect(found('electronic medical records')).toEqual(['ehr']);
    expect(found('Experience with pivot tables and VLOOKUPs')).toEqual(['excel']);
  });
});

describe('words that only look like skills', () => {
  it.each([
    ['an everyday word', 'We had an epic launch and need someone to react quickly, who can excel in a fast team and concur with a swift decision.'],
    ['a figure of speech', 'Rest assured, you will excel at this. Go above and beyond. Be the go-to person.'],
    ['a backlog, not a records system', 'Write Epics and tickets.'],
    ['money', 'Salary: $90,000 CAD per year. Range 85k CAD - 100k CAD.'],
    ['research and development', 'Join our R&D group. Section R applies.'],
    ['a place', 'Our office is in Palo Alto. Cypress, TX is nearby.'],
    ['a benefit', 'Mental health benefits, 401(k) match, dental and vision, childcare stipend, tuition reimbursement.'],
    ['another meaning of the letters', 'Present to the ELT. NPI number required. Report on GL claims. Degree in a STEM field.'],
    ['welding and yoga', 'Able to braze copper lines. Teaches asanas.'],
    ['a version control system', 'Use version control systems and source control systems.'],
    ['an accommodation notice', 'Tell us about your accessibility needs during the interview process.'],
  ])('%s', (_what, text) => {
    expect(found(text)).toEqual([]);
  });

  it('still reads the real thing in the same breath', () => {
    expect(found('Proficient in Excel, Word and PowerPoint')).toEqual(['excel', 'powerpoint', 'word']);
    expect(found('Experience with Go, Python or R.')).toEqual(['go', 'python', 'r']);
    expect(found('Strong Go experience and statistical analysis in R')).toEqual(['go', 'r', 'statistics']);
    expect(found('Swift and SwiftUI for iOS')).toEqual(['ios', 'swift', 'swiftui']);
    expect(found('AutoCAD and CAD modeling')).toEqual(['autocad', 'cad']);
    expect(found('Chart in Epic')).toEqual(['epic']);
    expect(found('WCAG and web accessibility testing')).toEqual(['accessibility']);
    expect(found('Regression and exploratory testing')).toEqual(['exploratory testing', 'regression testing']);
    expect(found('PID control systems')).toEqual(['control systems']);
    // The statistics, not a kind of testing.
    expect(found('Fit a logistic regression and run a regression analysis; do exploratory data analysis.')).toEqual(['data analysis', 'statistics']);
  });

  it('reads a few short names from the rest of the posting', () => {
    expect(found('AWS (S3, EMR, Glue)')).toEqual(['aws', 'aws emr']);
    expect(found('Document care in the EMR')).toEqual(['ehr']);
    expect(found('GCP or Azure')).toEqual(['azure', 'gcp']);
    expect(found('GCP training for clinical trials')).toEqual(['clinical research', 'good clinical practice']);
    expect(found('Own paid media: CPA, ROAS and CAC')).toEqual(['paid media']);
    expect(found('CPA required')).toEqual(['cpa']);
    expect(found('DBT group skills')).toEqual([]);
    expect(found('DBT models on Snowflake')).toEqual(['dbt', 'snowflake']);
  });

  it('uses the whole posting for that when given one line of it', () => {
    const posting = 'Data Engineer\nSpark on AWS.\nEMR';
    expect([...findSkills('EMR', [], posting)]).toEqual(['aws emr']);
    expect([...findSkills('EMR', [], 'Clinic nurse\nEMR')]).toEqual(['ehr']);
  });

  it('a practice named as a team is colleagues, not an ask', () => {
    expect(found('Partner with our Customer Success team')).toEqual([]);
    expect(found('3 years in customer success')).toEqual(['customer success']);
  });
});

describe('the posting as a whole', () => {
  const POSTING = `Acme Health is a leading provider of home care. Our nurses use Epic every day.
Our mission is to bring machine learning to every clinic.
What you'll do
- Provide patient care and wound care in the home
Requirements
- Active RN license and BLS
- Valid driver's license
Nice to have
- Bilingual (English/Spanish)
We offer medical, dental and vision insurance, 401(k) and mental health days.
Acme Health is an equal opportunity employer and provides reasonable accommodation in the interviewing process.`;

  it('weights each skill by where it is asked, and skips the company blurb, benefits and notices', () => {
    const asked = askedSkills('Registered Nurse, Home Health', POSTING, [], 'Acme Health');
    expect(Object.fromEntries(asked)).toEqual({
      rn: 1,
      'home health': 1,
      bls: 1,
      "driver's license": 1,
      'patient care': 0.75,
      'wound care': 0.75,
      bilingual: 0.4,
      spanish: 0.4,
    });
  });

  it('without the company name, what comes before the first heading still counts only where it is about the job', () => {
    const asked = askedSkills('Registered Nurse', POSTING);
    expect(asked.has('machine learning')).toBe(false);
    expect(asked.has('epic')).toBe(false); // "Acme Health is ..." opens the posting; its duties and requirements have headings
  });

  it('the index lists the same skills the job page scores', () => {
    expect(postingSkills('Registered Nurse, Home Health', POSTING, 'Acme Health')).toEqual([...askedSkills('Registered Nurse, Home Health', POSTING, [], 'Acme Health').keys()].sort());
  });

  it("the employer's own name is not a skill it asks for", () => {
    expect([...employerSkills('Datadog')]).toEqual(['datadog']);
    expect([...employerSkills('Epic Games')]).toEqual(['epic']);
    expect([...employerSkills('Accounting Principals')]).toEqual([]); // a practice stays: they hire accountants
    expect(askedSkills('Account Executive', 'Sell Datadog to teams that use Salesforce.', [], 'Datadog').has('datadog')).toBe(false);
    expect(askedSkills('Account Executive', 'Sell Datadog to teams that use Salesforce.', [], 'Datadog').has('salesforce')).toBe(true);
  });
});

describe('a resume\'s own skills', () => {
  it('a skill the dictionary knows needs no entry of its own', () => {
    expect(resumeSkillDefs(['SQL', 'Epic EHR', 'Registered Nurse', 'Microsoft Excel'])).toEqual([]);
  });

  it('a skill it does not know is matched as the person wrote it', () => {
    const [def] = resumeSkillDefs(["Raiser's Edge"]);
    expect(def!.name).toBe("raiser's edge");
    expect(def!.pattern.test("Experience with Raiser's Edge preferred")).toBe(true);
  });

  it('a known skill typed without its capitals is credited, and matches nothing new in postings', () => {
    const defs = resumeSkillDefs(['go', 'epic', 'ml', 'R']);
    expect(defs.map((d) => d.name).sort()).toEqual(['epic', 'go', 'machine learning', 'r']);
    expect([...findSkills('python\ngo\nepic\nml\nR', defs)].sort()).toEqual(['epic', 'go', 'machine learning', 'python', 'r']);
    expect([...findSkills('Go above and beyond on an epic team', defs)]).toEqual([]);
  });

  it('implied skills are for scoring: one resume skill can stand for a broader one', () => {
    expect(withImplied(new Set(['epic'])).has('ehr')).toBe(true);
    expect(withImplied(new Set(['cdl class a'])).has('cdl')).toBe(true);
    expect(withImplied(new Set(['excel'])).has('microsoft office')).toBe(true);
    expect(withImplied(new Set(['acls'])).has('bls')).toBe(true);
  });
});

describe('a saved list of skill names, read with today\'s dictionary', () => {
  it('a skill that used to be only the person\'s own takes the dictionary\'s name', () => {
    expect([...currentSkillNames(['epic ehr', 'registered nurse', 'bls'])].sort()).toEqual(['bls', 'epic', 'rn']);
  });

  it('dictionary names and skills still only theirs are kept as they are', () => {
    expect([...currentSkillNames(['sql', 'go', 'r', 'zendesk guide pro', 'acme ledger'])].sort()).toEqual(['acme ledger', 'go', 'r', 'sql', 'zendesk guide pro']);
  });

  it('never adds a skill the list does not name', () => {
    expect(currentSkillNames([]).size).toBe(0);
    expect([...currentSkillNames(['epic'])]).toEqual(['epic']);
  });
});

describe('says how the posting wrote it', () => {
  it('gives each skill with the posting\'s own words', () => {
    expect(skillMentions('Registered Nurse with MS Excel and Basic Life Support')).toEqual([
      { name: 'excel', text: 'MS Excel' },
      { name: 'rn', text: 'Registered Nurse' },
      { name: 'bls', text: 'Basic Life Support' },
    ]);
  });
});

describe('the vocabulary is well formed', () => {
  it('every name is lower case and listed once', () => {
    const names = VOCAB.map((v) => v.name);
    expect(names.filter((n) => n !== n.toLowerCase())).toEqual([]);
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
    expect(VOCAB.length).toBeGreaterThan(800);
  });

  it('every spelling can be found (none is broken by its own punctuation)', () => {
    const broken: string[] = [];
    for (const v of VOCAB) {
      for (const spelling of v.spellings) {
        const hits = new PhraseIndex([{ name: v.name, spellings: [spelling] }]).find(spelling);
        if (hits.length !== 1 || hits[0]!.start !== 0 || hits[0]!.end !== spelling.length) broken.push(`${v.name}: ${spelling}`);
      }
    }
    expect(broken).toEqual([]);
  });

  it('a spelling names one skill, apart from the few pairs written together', () => {
    const owners = new Map<string, Set<string>>();
    for (const v of VOCAB) for (const s of v.spellings) owners.set(s.toLowerCase(), (owners.get(s.toLowerCase()) ?? new Set()).add(v.name));
    const shared = [...owners].filter(([, names]) => names.size > 1).map(([s]) => s);
    expect(shared.sort()).toEqual(['ap/ar', 'ar/ap', 'sem/seo', 'seo/sem', 'ui/ux', 'ux/ui']);
  });

  it('every implied skill, and every skill that implies one, is a real skill', () => {
    const unknown: string[] = [];
    for (const [from, to] of Object.entries(IMPLIED_SKILLS)) for (const name of [from, ...to]) if (!SKILL_KIND.has(name)) unknown.push(name);
    expect(unknown).toEqual([]);
  });

  it('the hand-written patterns and the vocabulary agree on a shared name\'s kind', () => {
    const vocab = new Map(VOCAB.map((v) => [v.name, v.kind]));
    expect(SKILLS.filter((s) => vocab.has(s.name) && vocab.get(s.name) !== s.kind).map((s) => s.name)).toEqual([]);
  });
});

describe('loose spellings that read the wrong sense', () => {
  // Made-up lines modelled on real postings where a practice was found that the posting does not ask for.
  it.each([
    ['You will help shape our roadmap with the founders.', 'product roadmap'],
    ['Translating customer needs into clear plans.', 'translation'],
    ['Presenting findings to leaders each quarter.', 'presentations'],
    ['We value operational excellence in everything.', 'process improvement'],
    ['Partner with our team on every escalation.', 'escalation management'],
    ['Every customer journey matters to us; we map user journeys together.', 'wireframing'],
    ['We stock office supplies and snacks.', 'office management'],
  ])('%s does not count %s', (line, skill) => {
    expect(findSkills(line).has(skill)).toBe(false);
  });
});
