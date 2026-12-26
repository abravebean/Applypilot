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

describe('a posting is read as a whole', () => {
  const inPosting = (line: string, rest: string) => [...findSkills(line, [], `${line}\n${rest}`)];
  it.each([
    ['trade magazines', 'Pitch national print, broadcast and vertical trade publications', 'scientific writing', ''],
    ['a tidy shop floor', 'Ensure sales floor coverage and zoning during shifts', 'permitting', 'Keep shelves stocked.'],
    ['a passenger with special needs', 'Assist clients with parcels or special needs', 'special education', 'Drive the afternoon route.'],
    ['the start of care', 'Conduct in-home Start of Care (SOC) visits', 'security operations', 'Home health nurses wanted.'],
    ['church customs', 'Familiar with our customs and practices', 'customs', ''],
    ['a tube that carries samples', 'Send samples through the pneumatic tube system', 'pneumatics', ''],
    ['calls with sales', 'Partner with sales on calls to evaluate needs', 'on-call', ''],
    ['the employer\'s own drug test', 'Pass a substance abuse testing program', 'substance abuse', ''],
    ['pipe for wires', 'Install EMT, rigid and flexible conduit', 'emt', ''],
    ['staff discipline', 'Issue corrective action, up to and including termination', 'capa', 'Quality control is everyone\'s job.'],
    ['a kind of care', 'Through a collaborative and consultative approach we help patients', 'consultative selling', ''],
    ['an institute', 'American Petroleum Institute (API) certification', 'apis', ''],
    ['a deadline', 'Finish notes within 24 hours of service delivery', 'dot regulations', ''],
    ['a hospital\'s front end', 'Oversee front-end administrative functions', 'frontend', 'Patients check in here.'],
    ['a room to clean', 'Clean room and sanitize equipment between patients', 'semiconductor', ''],
    ['a shop\'s clients', 'Brand experience and client engagement', 'consulting', 'Sell our spring line.'],
    ['a big day out', 'We connect to provide an EPIC experience', 'epic', 'Vision benefits for full-time staff.'],
    ['a way to be', 'Flexible, agile adapter who works well with little guidance', 'agile', 'Pick orders in our warehouse.'],
    ['the driver\'s phone', 'Review routes in an Android-based application', 'android', 'Drive the afternoon route.'],
    ['Canada’s psychologists', 'An internship accredited by APA or CPA', 'cpa', 'Staff psychologist.'],
    ['work that counts for an airport screener', 'One year in aviation screening or as an X-ray technician', 'radiologic technologist', 'Transportation Security Officer.'],
    ['a test of the heart', 'Run a stress test on the treadmill', 'performance testing', 'Echo technologist.'],
    ['a leak of data', 'Set up data loss prevention', 'loss prevention', ''],
    ['an X-ray certificate', 'Current ARRT (R) certification', 'r', ''],
    ['a certificate named elsewhere', 'Registered in (R), (CT) or (M)', 'r', 'ARRT required.'],
    ['cooling work', 'Two years of HVAC/R, light commercial', 'r', ''],
    ['a trade mark', 'Sell Tableau(R), our best seller', 'r', ''],
    ['the verb in capitals', 'YOU WILL EXCEL IN THIS ROLE IF', 'excel', ''],
    ['a value on the wall', 'We live by unity, grit and care', 'unity', 'Fix pipes and drains.'],
    ['a catalog of data', 'Unity Catalog and Delta Lake', 'unity', 'Run simulations.'],
    ['a car shop\'s name', 'HELM is hiring', 'helm', 'Drive to our dealers.'],
    ['a program for drivers', 'No SAP drivers', 'sap', 'CDL-A required.'],
    ['a town in Arizona', 'Visits in San Manuel, Oracle and Mammoth', 'oracle', 'San Manuel, AZ'],
    ['building codes', 'Conduct code reviews with local authorities', 'code review', 'Draw floor plans.'],
    ['a plan that allows for something', 'Plan routes, accounting for traffic', 'accounting', ''],
    ['a wall', 'Drywall, patching and painting', 'patch management', 'Replace windows and doors.'],
    ['a nurse\'s license', 'Meets license and certification renewal requirements', 'renewals', ''],
    ['what an order says', 'Verify product requirements with calipers', 'product requirements', 'Assemble parts.'],
    ['a shift\'s work', 'Meet daily production quotas', 'quota attainment', ''],
    ['a perk', 'Personalized caregiving support – access to dedicated caregivers', 'caregiving', 'Wash dishes.'],
    ['a railcar', 'Open and close railcar end doors', 'store opening and closing', 'Our shop is open all year.'],
    ['a clinic', 'Assist in opening and closing the clinic', 'store opening and closing', 'Room patients.'],
    ['what a nurse knows', 'Expand knowledge base and clinical skills', 'knowledge base', ''],
    ['a gym\'s counter', 'Fitness assessments and service desk duties', 'help desk', 'Keep it clean.'],
    ['a church', 'Respect for the Church and its teachings', 'teaching', ''],
    ['a disease', 'Disease surveillance and reporting', 'surveillance', 'Record a video for the public.'],
    ['a supermarket\'s front end', 'Work on the front end', 'frontend', 'Cashiers use our apps and UI.'],
    ['a big piece of work', 'Break work into epics, stories and tasks', 'epic', 'Software for hospitals.'],
    ['a visitor\'s rule', 'Minimal on-site supervision', 'construction management', ''],
    ['the people around', 'Contact with individuals with special needs', 'special education', 'Schools nearby.'],
  ])('%s', (_what, line, skill, rest) => {
    expect(inPosting(line, rest)).not.toContain(skill);
  });

  it.each([
    ['Agile', 'agile', 'Run sprints with the team.'],
    ['Epic experience preferred', 'epic', 'Care for patients.'],
    ['Publications in peer-reviewed journals', 'scientific writing', ''],
    ['Lead corrective actions', 'capa', 'Find the root cause of defects.'],
    ['Know zoning rules', 'permitting', 'Pull permits for each site.'],
    ['Take on-call shifts', 'on-call', ''],
    ['Track hours of service', 'dot regulations', 'Drive a truck.'],
    ['Android', 'android', 'Write Kotlin every day.'],
    ['Front-end development', 'frontend', 'Work with React.'],
    ['Valid EMT license', 'emt', ''],
    ['Python, R, or SQL', 'r', 'Study health data.'],
    ['Unity or Unreal', 'unity', ''],
    ['Helm', 'helm', 'Run Kubernetes.'],
    ['Know SAP', 'sap', 'Pack boxes.'],
    ['Oracle databases', 'oracle', ''],
    ['Peer code review', 'code review', 'Write Python.'],
    ['Patching and backups', 'patch management', 'Look after Linux servers.'],
    ['Contract renewals', 'renewals', ''],
    ['Own software license renewals', 'renewals', 'Call customers.'],
    ['Gather business requirements', 'product requirements', 'Work with product managers.'],
    ['Meet a sales quota', 'quota attainment', ''],
    ['Provide caregiving', 'caregiving', 'Visit clients at home.'],
    ['Opening and closing duties', 'store opening and closing', 'Run the store.'],
    ['Write knowledge base articles', 'knowledge base', 'Solve tickets.'],
    ['Work the service desk', 'help desk', 'Solve tickets in ServiceNow.'],
    ['Surveillance of the floor', 'surveillance', 'Watch cameras.'],
    ['Accounting for leases', 'accounting', ''],
    ['Send bills to accounting for timely payment', 'accounting', ''],
    ['SAP developer', 'sap', 'CDL is not needed.'],
    ['Perform opening and closing duties', 'store opening and closing', 'Serve our guests.'],
    ['Translate business requirements into designs', 'product requirements', ''],
    ['Take part in code reviews', 'code review', ''],
    ['Provide daily on-site supervision', 'construction management', ''],
    ['Contribute to knowledge base maintenance', 'knowledge base', ''],
    ['EXCEL and Word', 'excel', ''],
  ])('keeps the real thing: %s', (line, skill, rest) => {
    expect(inPosting(line, rest)).toContain(skill);
  });

  it('leaves a skill a person lists alone', () => {
    expect(found('Agile, Android, Epic')).toEqual(['agile', 'android', 'epic']);
  });
});

/** From 1,182 real testing postings (2026-12-26): half of them name their kinds of testing in a list that says "testing" once. */
describe('kinds of testing in a list', () => {
  it.each([
    ['one "testing" for all of them', 'Perform functional, regression, performance, security, and API testing.', ['api testing', 'functional testing', 'performance testing', 'regression testing', 'security testing']],
    ['two kinds', 'Manual and functional testing of web pages', ['functional testing', 'manual testing']],
    ['slashes', 'Experience with load/performance testing tools', ['performance testing']],
    ['manual and automated', 'Write manual and automated tests', ['manual testing', 'test automation']],
    ['what is automated', 'Build automated UI tests and automate regression tests', ['regression testing', 'test automation']],
    ['the job itself', 'QA automation for a payments product', ['test automation']],
    ['bugs written down', 'Document and report bugs clearly', ['defect tracking']],
    ['bug tracking', 'Familiar with bug-tracking tools', ['defect tracking']],
    ['defects in software', 'Identify and track software defects', ['defect tracking']],
    ['CI pipelines', 'Keep our CI pipelines green', ['ci/cd']],
    ['APIs under test', 'Test backend APIs every week', ['api testing']],
    ['sprint work', 'Join sprint planning', ['agile']],
  ])('%s', (_what, text, expected) => {
    expect(found(text)).toEqual(expect.arrayContaining(expected));
  });

  it.each([
    ['colleagues who test', 'Work with functional teams who enjoy testing', 'functional testing'],
    ['the opposite', 'Non-functional testing', 'functional testing'],
    ['a new hire’s drug test', 'Pass a security background and drug test. Security, drug testing', 'security testing'],
    ['muscles', 'Manual muscle testing and gait training', 'manual testing'],
    ['rigor, not tests', 'Without compromising code quality, security, compliance, or testing rigor', 'security testing'],
  ])('not %s', (_what, text, skill) => {
    expect(found(text)).not.toContain(skill);
  });

  it('a truck’s defects are not software bugs, and a medicine’s ingredient is no web service', () => {
    const truck = 'Inspect the truck before each trip and report defects.\nClean driving record. CDL class A.';
    expect([...findSkills('Inspect the truck before each trip and report defects.', [], truck)]).not.toContain('defect tracking');
    const lab = 'Testing of APIs and finished tablets.\nGMP pharmaceutical laboratory.';
    expect([...findSkills('Testing of APIs and finished tablets.', [], lab)]).not.toContain('api testing');
    const qa = 'Report defects.\nWork with developers and write test cases.';
    expect([...findSkills('Report defects.', [], qa)]).toContain('defect tracking');
  });
});
