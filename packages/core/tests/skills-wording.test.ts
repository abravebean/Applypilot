import { describe, expect, it } from 'vitest';
import { extractTerms } from '../src/ranking/recruiter-scan.ts';
import { findSkills } from '../src/ranking/skills.ts';

/** Wordings taken from the shape of real postings (the Skills coverage report), with made-up details. */
const found = (text: string) => [...findSkills(text)].sort();

describe('a word used in another sense is not the skill', () => {
  it.each([
    ['cost per acquisition', 'Track record of lowering CPA and maximising ROI', 'cpa'],
    ['cost per acquisition as a target', 'Hit target CPA across every channel', 'cpa'],
    ['a sales qualified lead', 'Live dashboards from source → lead → SQL → revenue', 'sql'],
    ['a sales qualified lead beside an MQL', 'Own the MQL to SQL conversion rate', 'sql'],
    ['a sales qualified lead spelled out', 'Generate sales qualified leads (SQL) for the team', 'sql'],
    ['agile as a compliment', 'Clear communicator and agile collaborator', 'agile'],
    ['agile as a compliment for thinking', 'An agile thinker who learns fast', 'agile'],
    ["a platform's algorithm", 'Stay current on platform, algorithm and ad product changes', 'data structures'],
    ['a mobile app that is the product', 'Has scaled a mobile app profitably', 'mobile testing'],
    ['an ad format', 'Usage rights, Spark Ad codes and Spark Ads access', 'spark'],
    ['insurance for injured workers', "Builders risk and workers' compensation programs", 'compensation analysis'],
    ['a scam warning', 'Should you receive email correspondence that claims to be from us, report it', 'correspondence'],
    ['subcontractors as a group of people', 'From hiring to selecting our subcontractors, we value diversity', 'construction management'],
    ['an office perk', 'In-office culinary options to suit your diet', 'cooking'],
    ['company paperwork', 'Own entity management and corporate housekeeping', 'housekeeping'],
    ['an investor', 'Backed by Spark Capital and others', 'spark'],
    ['how social platforms rank posts', 'You know how platforms and their algorithms work', 'data structures'],
    ['staying agile', 'Stay agile and responsive as priorities change', 'agile'],
    ['a benefits list', 'Base salary is one part of our Total Rewards package', 'total rewards'],
    ['how the employer pays', 'We have a transparent compensation structure', 'compensation analysis'],
    ['a team event', 'Happy hours and virtual cooking nights', 'cooking'],
    ['a department to work with', 'Partner with Legal and Data Engineering', 'data engineering'],
    ['a role with no reports', 'The role has no direct reports at launch', 'people management'],
  ])('%s', (_what, text, skill) => {
    expect(found(text)).not.toContain(skill);
  });

  it.each([
    ['CPA or CMA preferred; experience measuring ROI on capital projects', 'cpa'],
    ['Active CPA license', 'cpa'],
    ['Python and SQL for reporting', 'sql'],
    ['Translate leads data to insight with SQL', 'sql'],
    ['Experience on an agile team', 'agile'],
    ['Agile and Scrum ceremonies', 'agile'],
    ['Strong grasp of algorithms and data structures', 'data structures'],
    ['Mobile app testing on real devices', 'mobile testing'],
    ['Experience testing mobile apps', 'mobile testing'],
    ['Spark and Kafka pipelines', 'spark'],
    ['Design compensation programs for all levels', 'compensation analysis'],
    ['Draft and proofread business correspondence', 'correspondence'],
    ['Coordinate subcontractors on site', 'construction management'],
    ['Culinary experience in a busy kitchen', 'cooking'],
    ['Housekeeping and laundry duties', 'housekeeping'],
    ['Manage 5 direct reports', 'people management'],
  ])('still reads: %s', (text, skill) => {
    expect(found(text)).toContain(skill);
  });
});

describe('skills postings ask for often that the dictionary did not know', () => {
  it.each([
    ['Write individualized treatment plans', ['treatment planning']],
    ['Keep medical records up to date', ['medical records']],
    ['Tune EDR and run SAST and DAST scans', ['application security testing', 'edr']],
    ['Run GRC programs', ['grc']],
    ['Design cloud infrastructure', ['cloud infrastructure']],
    ['GitOps deployments', ['gitops']],
    ['Daily use of Claude Code', ['claude code']],
    ['Lead talent acquisition strategy and build talent pipelines', ['candidate sourcing', 'recruiting']],
    ['Manage outside counsel', ['legal operations']],
    ['Contract lifecycle management for vendor agreements', ['contract management']],
    ['Experience in total rewards', ['total rewards']],
    ['Strategic finance and corporate finance background', ['corporate finance', 'fp&a']],
    ['Financial planning & analysis', ['fp&a']],
    ['Build landing pages', ['landing pages']],
    ['Post to social media platforms', ['social media']],
    ['Sales development experience', ['sales development']],
    ['Define SLOs and error budgets', ['site reliability']],
    ['Write technical documentation', ['technical writing']],
    ['Electronic medical records', ['ehr']],
  ])('%s', (text, expected) => {
    expect(found(text)).toEqual(expected);
  });
});

describe('keywords worth adding to a resume', () => {
  it('never lists a visa type, a state code or a founding year', () => {
    const posting = 'Requirements\n- Python and SQL\n- Work status: F-1 OPT, F1 CPT, H-1B, TN\n- Tools: HL7, Epic, Python';
    const terms = extractTerms('Data Analyst', posting).map((t) => t.term);
    expect(terms).toEqual(expect.arrayContaining(['sql', 'python', 'epic']));
    expect(terms.filter((t) => /^(?:f ?1|h 1b|h1b|tn|hi|since)/.test(t))).toEqual([]);
  });
});
