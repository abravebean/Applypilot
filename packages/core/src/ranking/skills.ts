/**
 * Skill dictionary for rules-based matching. Each entry is one canonical skill and the spellings postings use
 * for it. "tool" skills and "credential" skills (a license or certification) count fully toward the skills
 * score; "practice" skills (regression, agile, customer service, ...) are near-universal in their field, so
 * they count half.
 *
 * Two parts: the patterns below, for names that need a hand-written rule ("C#", "Go", "Excel" the program and
 * not the verb), and the vocabulary in `vocab.ts` for every line of work, matched as whole phrases.
 */
import { mayMatch } from '../discovery/quick.ts';
import { PhraseIndex, type PhraseDef } from './phrases.ts';
import { VOCAB, type SkillKind } from './vocab.ts';

export type { SkillKind } from './vocab.ts';

export interface SkillDef {
  name: string;
  pattern: RegExp;
  kind: SkillKind;
}

/** Bump when the dictionary learns new skills: a saved resume profile is then read again (see the site's profile refresh). */
export const SKILLS_VERSION = 4;

const tool = (name: string, pattern: RegExp): SkillDef => ({ name, pattern, kind: 'tool' });
const practice = (name: string, pattern: RegExp): SkillDef => ({ name, pattern, kind: 'practice' });

/**
 * A kind of testing named in a list that says "testing" once, at its end: "functional, regression, API, and end-to-end
 * testing". Each step needs a comma, a slash, "and" or "or", so "functional teams who test" is not one. The rest of the
 * list is only looked at, so the words marked in a posting are the kind itself.
 */
const inTestList = (kinds: string) =>
  String.raw`(?<![\w-]|\bnon )(?:${kinds})(?=(?:(?:\s*[,/&]\s*|\s+(?:and|or)\s+)(?:(?:and|or|&)\s+)?(?!(?:drug|blood|muscle|background|alcohol|physical|medical|skin|tb)\b)[\w-]+(?:[ -](?!and\b|or\b)[\w-]+)?){1,6}?\s+test(?:s|ing)\b(?! rigou?r))`;
const either = (known: RegExp, ...more: string[]) => new RegExp([known.source, ...more].join('|'), 'i');

export const SKILLS: readonly SkillDef[] = [
  // languages
  tool('java', /\bjava\b/i),
  tool('javascript', /\bjavascript\b|\bes6\b/i),
  tool('typescript', /\btypescript\b/i),
  tool('python', /\bpython\b/i),
  tool('c#', /(?<![\w#])c#/i),
  tool('.net', /(?<![\w.])\.net\b/i),
  tool('ruby', /\bruby\b/i),
  // "Go" the language sits in a list or after "in", "with", "using"; "go above and beyond" is not it.
  tool('go', /\b[Gg]o[Ll]ang\b|\bGOLANG\b|(?<=\b(?:in|with|using|of|like|and|or|as|know|write|writing)\s|[,/(:]\s?|^[\s•*-]*(?=Go\s?[,/]))Go(?![\w-])(?!\s+(?:to|for|live|above|beyond|back|forward|ahead|through|into|out|on|off|deep|further|global|public|green|the|a|an|your|our|and\s+(?:see|get|do|make))\b)|\bGo(?=\s(?:experience|developers?|engineers?|programming|code|codebase|services|microservices|backend|integration tests?|unit tests?|tests|applications?|modules|concurrency)\b)/m),
  // "R" the language: named among other languages or tools, never the R of "R&D".
  tool('r', /(?<=\b(?:in|with|using|and|or|like|as)\s|[,/(]\s?|^[\s•*-]*(?=R\s?[,/]))R(?![\w&'’+#-])(?=\s?[,/).;:]|\s+(?:or|and|programming|language|packages?|scripts?|shiny|code)\b|\s*$)|\bRStudio\b|\bR programming\b|\btidyverse\b|\bggplot2?\b/m),
  tool('kotlin', /\bkotlin\b/i),
  // Capitalised only: "a swift response" and the SWIFT bank network are not the language.
  tool('swift', /\bSwift\b/),
  tool('node.js', /\bnode\.?js\b/i),
  tool('html/css', /\bhtml5?\b|\bcss3?\b/i),
  tool('bash', /\bbash\b|\bshell script/i),
  // data
  // \b keeps PostgreSQL, MySQL, NoSQL out. Not the sales qualified lead ("MQL to SQL", "lead → SQL → revenue").
  tool(
    'sql',
    /(?<!\b(?:mql|sal)s?\s*(?:,|\/|&|-|–|→|->|>|to|and|or|-to-)\s*|(?:→|->)\s*|\bqualified leads?\s*\()\bsql\b(?!\s*(?:→|->)|[\s-]*(?:to|\/)[\s-]*(?:opportunit|opps?\b|sal\b|mql|close)|\s+(?:conversions?|targets?|generation|volume)\b)/i,
  ),
  tool('postgresql', /\bpostgres(ql)?\b/i),
  tool('mysql', /\bmysql\b/i),
  tool('mongodb', /\bmongo(db)?\b/i),
  tool('nosql', /\bnosql\b/i),
  // Lower case is the data tool; "DBT" in capitals is as often a kind of therapy (see AMBIGUOUS).
  tool('dbt', /\bdbt\b(?! therapy)|\bDBT (?:models?|Cloud|Core|Labs)\b/),
  // test frameworks
  tool('playwright', /\bplaywright\b/i),
  tool('selenium', /\bselenium\b/i),
  tool('cypress', /\bcypress\b(?!,? (?:tx|texas|ca|california)\b)/i),
  tool('webdriverio', /\bwebdriver\.?io\b|\bwdio\b/i),
  tool('appium', /\bappium\b/i),
  tool('puppeteer', /\bpuppeteer\b/i),
  tool('cucumber', /\bcucumber\b|\bgherkin\b/i),
  tool('testng', /\btestng\b/i),
  tool('junit', /\bjunit\b/i),
  tool('pytest', /\bpytest\b/i),
  tool('jest', /\bjest\b/i),
  tool('mocha', /\bmocha\b/i),
  // The library is written with capitals or a hyphen; "Rest assured, we ..." is a figure of speech.
  tool('rest assured', /\bREST[- ]?Assured\b|\bREST-assured\b|\bRest[- ]?Assured\b|\brest-assured\b|\bRestAssured\b/),
  tool('postman', /\bpostman\b/i),
  tool('jmeter', /\bjmeter\b/i),
  tool('k6', /\bk6\b/i),
  tool('gatling', /\bgatling\b/i),
  // APIs and architecture
  tool(
    'api testing',
    either(
      /\brest(ful)?\s*(apis?|services|web services)\b|\bapi[- ](?:(?:functional|regression|integration|automated|automation) )?test(?:s|ing)\b|(?<!\bamazon )\bweb services\b|\brest api\b|\btest(?:s|ed|ing)? (?:(?!and\b|or\b)[\w-]+,? ){0,2}apis?\b/,
      inTestList('api'),
    ),
  ),
  tool('graphql', /\bgraphql\b/i),
  tool('microservices', /\bmicro-?services?\b/i),
  // delivery and infra
  tool('ci/cd', /\bci\s*(?:\/|&|-|\band\b)\s*cd\b|\bCI pipelines?\b|\bcontinuous (integration|delivery|deployment)\b/i),
  tool('jenkins', /\bjenkins\b/i),
  tool('github actions', /\bgithub actions\b/i),
  tool('gitlab ci', /\bgitlab\b/i),
  tool('azure devops', /\bazure devops\b/i),
  tool('git', /\bgit\b(?!hub|lab)/i),
  tool('docker', /\bdocker\b/i),
  tool('kubernetes', /\bkubernetes\b|\bk8s\b/i),
  tool('aws', /\baws\b|\bamazon web services\b/i),
  tool('gcp', /\bgoogle cloud\b/i), // the letters "GCP" alone: see AMBIGUOUS
  tool('azure', /\bazure\b(?!\s+devops)/i),
  tool('linux', /\blinux\b|\bunix\b/i),
  tool('tomcat', /\btomcat\b/i),
  // tools
  tool('jira', /\bjira\b/i),
  tool('testrail', /\btestrail\b/i),
  tool('zephyr', /\bzephyr\b/i),
  // The spreadsheet, not the verb: "excel in a fast-paced team" and "help you excel" are left out.
  tool(
    'excel',
    /\b[Mm][Ss][- ]?[Ee]xcel\b|\bEXCEL\b|\bExcel\b(?!\s+(?:in|at|as|within|through|when|here)\b)|(?<!\b(?:to|will|can|could|you|who|they|we|that|you’ll|you'll|help|helps)\s)\bexcel\b(?!\s+(?:in|at|as|within|through|when|on|under|here)\b)/,
  ),
  // platforms
  tool('ios', /\bios\b/i),
  tool('android', /\bandroid\b/i),
  // Accessible software, not "accessibility needs" in an accommodation notice.
  tool(
    'accessibility',
    /\bwcag\b|\ba11y\b|\bsection 508\b|\bscreen readers?\b|\b(?:web|digital|software|product|website|ui|ux|app|mobile|content|design|front[- ]?end) accessibility\b|\baccessibility (?:testing|standards|guidelines|audits?|compliance|requirements|best practices|principles|features|tools|issues|bugs|defects)\b|\baccessible (?:design|ui|web|interfaces?|components?)\b/i,
  ),
  // practices
  practice('page object model', /\bpage objects?( model)?\b|\bpom\b/i),
  practice(
    'test automation',
    /\btest[- ]automation\b|\bautomated[- ](?:(?!and\b|or\b)[\w/-]+ ){0,2}(?:tests|testing|test (?:suites?|cases?|scripts?|frameworks?)|qa)\b|\bautomated test\b|\bautomated regression\b|\bautomated\s*(?:and|or|&|\/)\s*manual (?:tests?|testing)\b|\bautomation (?:tests?|testing|test suites?|frameworks?)\b|\b(?:qa|ui) automation\b|\bautomat(?:e|ing) (?:(?!and\b|or\b)[\w/-]+ ){0,2}tests?\b/i,
  ),
  // Regression testing, not the statistics ("linear regression", "regression analysis").
  practice('regression testing', /(?<!\b(?:linear|logistic|multiple|multivariate|poisson|ridge|lasso|nonlinear)\s)\bregression\b(?!\s+(?:analys[ei]s|models?|modell?ing|techniques|methods))/i),
  practice('exploratory testing', /\bexploratory\b(?!\s+(?:data|analys[ei]s|research|study|studies))/i),
  practice('manual testing', either(/\bmanual(?:\s*(?:and|or|&|\/)\s*automat(?:ed|ion))? (?:(?:software|functional|regression|exploratory|end-to-end) )?(?:tests?|testing|qa)\b|\bmanually test/, inTestList('manual'))),
  practice('functional testing', either(/(?<!\bnon[- ])\bfunctional test(?:s|ing)\b|\bblack[- ]box\b/, inTestList('functional'))),
  practice('test planning', /\btest (plans?|strateg(y|ies)|planning)\b/i),
  practice('test cases', /\btest[- ]cases?\b/i),
  practice(
    'defect tracking',
    either(
      /\b(?:bug|defect)[- ](?:report(?:s|ing)?|tracking|management)\b/,
      String.raw`\b(?:log|report|document|record|raise|submit|triage?|track)(?:g?ing|e?d|s)? (?:(?!no\b|any\b)[\w-]+,? ){0,3}(?:bugs|defects)\b`,
    ),
  ),
  // The way of working, not the compliment ("an agile thinker").
  practice('agile', /(?<!\b(?:stay|staying|remain|remaining|be|being)\s)\bagile\b(?!\s+(?:thinkers?|thinking|minds?|mindset|collaborators?|communicators?|learners?|problem[- ]solvers?|decision|content|and (?:adaptable|flexible|resilient|curious|resourceful)))|\bscrum\b|\bsprint (?:planning|reviews?|retro\w*|ceremon\w+|cycles?|demos?|backlogs?)\b/i),
  practice('bdd', /\bbdd\b|\bbehavior[- ]driven\b/i),
  practice('tdd', /\btdd\b|\btest[- ]driven\b/i),
  practice('performance testing', either(/\b(performance|load|stress)[- ]test(s|ing)?\b/, inTestList('performance|load|stress|scalability'))),
  practice('security testing', either(/\bsecurity test(s|ing)?\b|\bpenetration test/, inTestList('security'))),
  practice('mobile testing', /\bmobile (?:app(?:lication)?s? |device |web )?(?:testing|qa|test automation)\b|\btest(?:ing|ed)? (?:\w+ ){0,3}mobile (?:apps?|applications?)\b/i),
  practice('istqb', /\bistqb\b/i),
  // engineering (mechanical, aerospace, electrical)
  // Computer-aided design, not Canadian dollars ("$90,000 CAD", "CAD 85k").
  tool('cad', /(?<![$\d,.]\s?|\d\s?k\s|usd\s?[/|]\s?)\bcad\b(?!\s?[$\d]|\s?[/|]\s?usd|\s(?:per|a|an)\s(?:year|hour|annum))|\bcomputer[- ]aided design\b/i),
  tool('solidworks', /\bsolid ?works\b/i),
  tool('fusion 360', /\bfusion ?360\b/i),
  tool('autocad', /\bautocad\b/i),
  tool('catia', /\bcatia\b/i),
  tool('creo', /\bcreo\b|\bpro\/?engineer\b/i),
  tool('nx', /\bsiemens nx\b|\bunigraphics\b/i),
  tool('ansys', /\bansys\b/i),
  tool('abaqus', /\babaqus\b/i),
  tool('matlab', /\bmatlab\b/i),
  tool('simulink', /\bsimulink\b/i),
  tool('labview', /\blabview\b/i),
  tool('arduino', /\barduino\b/i),
  tool('3d printing', /\b3d[- ]print(ing|ed|er)?\b|\badditive manufacturing\b/i),
  tool('cnc', /\bcnc\b|\bmachining\b/i),
  practice('fea', /\bfea\b|\bfinite element\b|\bstress (or [a-z]+ )?analysis\b|\bstructural analysis\b/i),
  practice('thermal analysis', /\bthermal (analysis|modell?ing|design)\b|\bheat transfer\b/i),
  practice('cfd', /\bcfd\b|\bcomputational fluid\b/i),
  practice('gd&t', /\bgd&t\b|\bgeometric dimensioning\b|\btolerance analysis\b/i),
  // Feedback control, not "version control systems" or "access control systems".
  practice(
    'control systems',
    /(?<!\b(?:version|access|source|revision|quality|inventory|document|change|cost|pest|climate|traffic|internal|financial|budget|export|infection|production|stock)\s)\bcontrols? (system|engineering|theory)s?\b|\bpid control/i,
  ),
  practice('electromechanical design', /\belectro-?mechanical\b|\bmechatronics?\b/i),
  practice('prototyping', /\bprototyp(e|es|ing)\b/i),
  practice('hardware testing', /\b(design|build|built),? (and )?test(ed|ing)? hardware\b|\bhardware (testing|test|validation)\b|\btest (fixtures?|rigs?)\b/i),
  practice('composites', /\bcomposites?\b/i),
  practice('data validation', /\bdata (validation|integrity)\b|\bvalidat(e|ing) data\b/i),
];

/**
 * Letters that name two different things. Which one a text means is read from the rest of it; the name with the
 * question mark never leaves this file.
 */
const AMBIGUOUS: Record<string, { spellings: string[]; when: RegExp; then: string | null; otherwise: string | null }> = {
  // Amazon EMR beside other AWS or big-data tools; otherwise a medical records system.
  '?emr': { spellings: ['EMR'], when: /\b(aws|amazon web services|pyspark|spark|hadoop|hive|kinesis|athena|redshift|s3|ec2|databricks|airflow|data (?:engineer|pipelines?|lake))\b/i, then: 'aws emr', otherwise: 'ehr' },
  // Good Clinical Practice in clinical research; otherwise Google Cloud.
  '?gcp': { spellings: ['gcp'], when: /\b(clinical (?:research|trials?|stud(?:y|ies)|operations|sites?|monitoring)|ich\b|irb\b|fda\b|glp\b|investigators?|protocol deviations?|pharmacovigilance|21 cfr)/i, then: 'good clinical practice', otherwise: 'gcp' },
  // The data tool beside data work; otherwise "DBT" is dialectical behavior therapy, which is not listed.
  '?dbt': { spellings: ['DBT'], when: /\b(sql|snowflake|bigquery|redshift|airflow|databricks|fivetran|looker|etl|elt|data (?:warehouse|pipelines?|modell?ing|engineer(?:ing|s)?|transformations?)|analytics engineer(?:ing|s)?)\b/i, then: 'dbt', otherwise: null },
  // Cost per acquisition beside other ad metrics; otherwise the accountant's license.
  '?cpa': { spellings: ['CPA'], when: /\b(roas|cpc|cpm|cac|ctr|cost[- ]per|ad spend|performance marketing|(?:target|lower(?:ing)?|reduc(?:e|ing)|improv(?:e|ing)) cpas?|paid (?:media|social|search))\b/i, then: null, otherwise: 'cpa' },
};

/**
 * Words right before or right after a spelling that show it means something else there. Kept apart from the
 * vocabulary so a line there stays a plain list of spellings.
 */
interface NotWhen {
  /** Only for these spellings of the skill. With nothing else, they never name it. */
  words?: RegExp;
  before?: RegExp;
  after?: RegExp;
  /** Asked of a posting as a whole, never of a resume or a line alone: words it must use, or must not. */
  needs?: RegExp;
  unless?: RegExp;
}

const NOT_WHEN: Record<string, NotWhen | readonly NotWhen[]> = {
  // "Entry-level design", "high-level design" and "downstream effects" are plain words.
  'game design': { before: /\b(?:high|low|entry|senior|mid|executive|system|top|next|detailed?)[\s-]+$/i },
  // TikTok's ads and codes, an investor, and a hospital's program for new mothers.
  spark: { after: /^\s+(?:ads?|codes?|capital|postpartum)\b/i },
  // How a social platform ranks posts.
  'data structures': { before: /\b(?:their|platform|social|feed|search|short-form video)\s+$/i },
  // Insurance for injured workers, not pay.
  'compensation analysis': { before: /\bworkers?['’]?s?['’]?\s+$/i },
  // A warning about scam mail.
  correspondence: { before: /\breceive\s+(?:\w+\s+){0,2}$/i, after: /^\s+(?:that\s+)?claim(?:s|ing)\b/i },
  // The people an employer hires from, in a statement about its values.
  'construction management': [
    { before: /\bselecting\s+(?:our\s+)?$/i },
    // "Work with minimal on-site supervision".
    { words: /^site supervision$/i, before: /\b(?:minimal|without|no|limited) on[-–‑ ]$/i },
  ],
  // An office perk.
  cooking: { after: /^\s+(?:options|offerings|perks|delights|nights?|classes)\b/i },
  // Company paperwork.
  housekeeping: { before: /\b(?:corporate|legal|entity|data|code|general)\s+$/i },
  'people management': { before: /\b(?:no|without|zero)\s+$/i },
  // "Trade publications" and an aircraft's "maintenance publications" are for reading.
  'scientific writing': {
    words: /^publications?$/i,
    before: /\b(?:trade|maintenance|technical|press|media|digital|print|broadcast|vertical|industry|military|engineering|company|news|safety|government)\s+$/i,
    needs: /\b(?:scientific|scientists?|peer[- ]review\w*|journals?|manuscripts?|ph\.?d|principal investigator)\b/i,
  },
  // A shop floor's "zoning" keeps the shelves tidy.
  permitting: { words: /^zoning$/i, needs: /\b(?:permits?|permitting|land use|municipal\w*|building codes?|planning (?:commission|board|department)|construction|site plans?|real estate|ordinances?|entitlements?)\b/i },
  'loss prevention': { before: /\bdata\s+$/i },
  // "Assist clients with parcels or special needs" on a driver's job.
  'special education': [{ words: /^special needs$/i, before: /\b(?:people|individuals|persons) with\s+$/i }, { words: /^special needs$/i, needs: /\b(?:students?|classrooms?|schools?|pupils?|teach\w*|developmental)\b/i }],
  // Home health's "Start of Care (SOC)".
  'security operations': { words: /^socs?$/i, unless: /\b(?:start of care|home health|hospice)\b/i },
  customs: { before: /\b(?:local|religious|cultural|social|traditions?|culture|beliefs|values)(?:\s*,|\s+and|\s*&)?\s+$/i, after: /^,?\s*(?:and|&)?\s*(?:practices|traditions?|cultures?|beliefs|courtes\w+)\b/i },
  // The hospital's tubes that carry samples, and tires.
  pneumatics: { after: /^\s+(?:tubes?|tires?)\b/i },
  // "Food safety program and polices", "a police background check".
  'law enforcement': [{ words: /^polices$/i }, { words: /^police$/i, after: /^\s+(?:clearance|checks?|background|records?|reports?)\b/i }],
  // "Partner with sales on calls".
  'on-call': { words: /^on[ -]calls$/i },
  // The employer's own drug tests and rules.
  'substance abuse': { after: /^\s+(?:test|screen|polic)/i },
  // Pipe for wires, and electromagnetic transients.
  emt: { before: /\b(?:install(?:ing)?|bend(?:ing)?|transients?\s*\()\s*$/i, after: /^(?:\)?\s+(?:conduit|pipe|bend\w*|models?|simulat\w*)|,?\s*(?:and\s+)?(?:rigid|pvc|imc|flex\w*)\b)/i },
  // Addiction treatment services, automatic transfer switches.
  ats: { words: /^ats$/i, needs: /\b(?:applicant tracking|recruiting|recruitment|talent acquisition|sourcing|staffing|hris|hrms|lever ats)\b/i },
  // "Corrective action up to and including termination" is about staff; on a machine or a product it is quality work.
  capa: {
    words: /^corrective actions?$/i,
    before: /\b(?:disciplin\w+|coaching|counseling)(?:\s*,|\s+(?:and|or)|\s*\/)*\s+$/i,
    after: /^,?\s+(?:up to|including (?:term|disc)|with (?:staff|team|employees))/i,
    needs: /\b(?:root[- ]causes?|non-?conform\w*|capa|iso[ -]?\d+|as9100|quality (?:systems?|management|control|assurance|engineer\w*)|gmp|deviations?)\b/i,
  },
  'consultative selling': { words: /^consultative approach$/i, before: /\bcollaborative and\s+$/i, needs: /\b(?:sales|selling|sell|quota|prospect\w*)\b/i },
  // The petroleum institute's standards, and a medicine's active ingredient.
  apis: { words: /^apis?$/i, before: /\b(?:petroleum institute|pharmaceutical ingredients?)\s*\(?$/i, after: /^\)?\s+(?:5\d\d|65\d|6[AD]|1104|Q[12]|certif|standards)\b/i },
  // "Within 24 hours of service delivery" and a shop's opening hours.
  'dot regulations': { words: /^hours of service$/i, before: /\b(?:\d+|few|flexible|posted|extended|store|regular)\s+$/i, after: /^\s+(?:delivery|initiation)\b/i },
  // The front end of a store, a hospital or a car.
  frontend: { words: /^front[- ]?ends?$/i, needs: /\b(?:software|javascript|typescript|react|css|html|web ?(?:sites?|apps?|applications?|develop\w*)|ui|developers?|back-?end|component librar\w+|front[- ]?end (?:engineer\w*|develop\w*))\b/i, after: /^\s+(?:administrative|staff|desk|office|clerks?|cashiers?|loaders?|revenue|registration|alignment|entry|lab|supervisors?|managers?|associates?)\b/i, unless: /\bcashiers?\b/i },
  // "Clean room and sanitize equipment between patients", and a pharmacy's clean room.
  semiconductor: { words: /^clean ?rooms?$/i, needs: /\b(?:semiconductors?|wafers?|fabs?|lithograph\w*|chips?|photonics?|etch\w*|microelectronics?|microfabrication|nanofab\w*|mems)\b/i },
  // A shop's "client engagement".
  consulting: [{ words: /^client engagements?$/i, needs: /\b(?:consulting|consultanc\w+|advisory|deliverables)\b/i }, { words: /^consulting$/i, after: /^\s+(?:with (?:the|our|nurs\w+|admin\w+|interdisciplinary|physicians?|providers?)|internal|the|our|your|their|manuals?|procedures?|physicians?)\b/i }],
  // "We provide an EPIC experience" in a shop.
  epic: [
    // A big piece of work, beside its stories and tasks.
    { words: /^epics?$/i, after: /^,?\s*(?:(?:and|or|&)\s+)?(?:user\s+)?(?:stor(?:y|ies)|features?)\b/i },
    // Applied Epic runs insurance agencies.
    { words: /^epic$/i, before: /\bapplied\s+$/i },
    { words: /^epic$/i, before: /\b(?:provid\w*|deliver\w*|creat\w*|have|having|offer\w*)\s+(?:an?\s+)?(?:truly\s+)?$/i },
    { words: /^EPIC$/, needs: /\b(?:patients?|medical|nurs\w+|clinical|clinics?|hospitals?|EHR|EMR|electronic health|physicians?|healthcare|health system)\b/i },
  ],
  // A driver who reports a truck's defects and an inspector who records a weld's are not tracking software bugs.
  'defect tracking': { words: /^(?!defect|bug)/i, needs: /\b(?:software|developers?|test[- ]cases?|jira|qa (?:engineers?|testers?|analysts?|team)|bugs)\b/i },
  // A medicine's active ingredient, tested in a laboratory.
  'api testing': { words: /^test/i, unless: /\b(?:pharmaceutical\w*|drug substances?|gmp|petroleum institute)\b/i },
  // Software that keeps a machine safe.
  'workplace safety': { before: /\bfunctional\s+$/i },
  'food service': { before: /\b(?:free (?:of|from)|no|without|outside)\s+$/i },
  optics: { words: /^lasers?$/i, unless: /\b(?:dermatolog\w+|aesthetics?|med ?spa|laser hair|urolog\w+)\b/i },
  barista: { before: /\blike an?\s+$/i },
  // The three below have patterns of their own above.
  agile: { words: /^agile$/i, needs: /\b(?:scrum|sprints?|software|kanban|jira|backlogs?|product owners?|developers?|methodolog\w+|sdlc|waterfall|devops|agile (?:teams?(?! player)|delivery|frameworks?|practices|ceremon\w+)|iterative|user stories|engineering|(?:project|product) manage\w*)\b/i },
  // The phone an app for drivers runs on.
  android: { needs: /\b(?:kotlin|sdks?|java|swift|react native|flutter|react|software|developers?|qa|apps? development|release cycles|mobile (?:apps? )?(?:develop\w*|engineer\w*|test\w*))\b/i },
  // Canada's psychologists, and a pharmacist's agreement with doctors.
  '?cpa': { unless: /\bcanadian psychological\b|\bAPA (?:or|and|\/) ?CPA\b|\bpractice agreements?\b/i },
  // One of three kinds of work that count for an airport screener.
  'radiologic technologist': { words: /^x-?ray tech/i, needs: /\b(?:arrt|radiolog\w+|radiograph\w*|imaging|patients?|clinic)\b/i },
  // X-ray certificates "ARRT (R)(M)", cooling work "HVAC/R" and a trade mark's "(R)".
  r: [{ words: /^R$/, before: /\b(?:HVAC|ARRT|RRT|R\.?T\.?)\s?[/(]\s?$|\w\($/i }, { words: /^R$/, unless: /\bARRT\b|\bregistry of radiolog/i }],
  // "You will EXCEL in this role".
  excel: { words: /^EXCEL$/, before: /\b(?:to|will|can|who|you)\s+$/i },
  // A value on the wall, and Databricks' Unity Catalog.
  unity: [{ after: /^\s+catalog\b/i }, { needs: /\b(?:games?|gaming|unreal|c#|3d|vr|ar|xr|simulat\w*|game engines?)\b/i }],
  helm: { needs: /\b(?:kubernetes|k8s|docker|containers?|terraform|devops|charts?|clusters?|argo ?cd|gitops)\b/i },
  // A drug and alcohol counselor's program that some truck drivers are in.
  sap: { before: /\b(?:no|clean mvr,?)\s+$/i, after: /^\s+(?:programs?|drivers?|friendly|accepted|history|clearance|return[- ]to[- ]duty)\b/i },
  // A town in Arizona.
  oracle: [{ before: /\bneed in\s+$/i }, { unless: /\b(?:San Manuel|Oro Valley)\b/ }],
  // Building codes and drawings are reviewed too.
  'code review': { unless: /\b(?:building codes?|fire (?:protection|codes?)|code officials?|local authorit(?:y|ies))\b/i },
  // "Plan routes, accounting for traffic".
  accounting: { words: /^accounting$/i, after: /^\s+for\s+(?!leases?\b|income\b|revenue\b|stock\b|equity\b|business\b|derivat|invest|fixed\b|non|government|contract|construct|partner|manufact|real\b|costs?\b|tax|timely|financial|process|payments?\b|approval|review|month)/i },
  // Drywall is patched as well.
  'patch management': { words: /^patching$/i, needs: /\b(?:servers?|vulnerabilit\w+|operating systems?|linux|cyber\w*|wsus|sccm|intune|endpoints?|firmware|devops|sre|rollbacks?|cloud|iac)\b/i },
  // A nurse renews a license, a salesperson a contract.
  renewals: {
    before: /\b(?:licensure|(?:nursing|driver['’]?s?|professional|active|current|for|and)\s+licen[sc]es?(?:\s+and(?:\s+\w+)?)?|licen[sc]es? and \w+|certifications?|credential\w*|cpr|bls|acls|irb|review board)\s+$/i,
    after: /^\s+(?:requirements|every \d+)\b/i,
  },
  'product requirements': [
    { words: /^business requirements$/i, before: /\b(?:based on|due to|per|meets?|(?:customer|client|skill|qualifications),? and|changing)\s+$/i },
    { words: /^(?:acceptance criteria|product (?:requirements|specs))$/i, unless: /\b(?:calipers?|micrometers?|tolerances|weld(?:ers?|ing)|forklifts?)\b/i },
  ],
  // What a line must make in a shift, and a reinsurer's share.
  'quota attainment': [{ words: /^quotas?$/i, before: /\bproduction\s+$/i }, { words: /^quotas?$/i, after: /^\s+share\b/i }],
  // A perk for staff who look after family, and a shop's discount at a spa.
  caregiving: [{ unless: /\bpersonalized caregiving support\b/i }, { words: /^personal care services$/i, needs: /\b(?:patients?|residents?|home health|caregiv\w+|aides?|elderly|seniors?)\b/i }],
  // The doors of a railcar, and a clinic in the morning.
  'store opening and closing': [
    { words: /^(?:open|clos)/i, after: /^\s+(?:\w+\s+){0,2}(?:doors?|gates?|valves?|hatch\w*|windows?|wounds?|meetings?|rooms?)\b/i },
    { words: /^(?:open|clos)/i, unless: /\b(?:clinics?|clinical|exam rooms?|phlebotom\w+)\b/i },
  ],
  // What a person knows.
  'knowledge base': { words: /^knowledge base$/i, before: /\b(?:expand\w*|demonstrates|strong|broad|level and|practice and|your|their|his\/her)\s+$/i, after: /^\s+(?:in|and (?:clinical|experience|skills?))\b/i, unless: /\b(?:nurses?|nursing)\b/i },
  // The counter of a shop or a gym.
  'help desk': [{ words: /^service desk$/i, before: /\bcustomer\s+$/i }, { words: /^service desk$/i, needs: /\b(?:IT|information technology|tickets?|ticketing|itil|itsm|servicenow|software|technical support|sla)\b/ }],
  // What a church teaches.
  teaching: { words: /^teachings$/i },
  // Of a disease, a tumor, a medicine or a market.
  surveillance: { words: /^surveillance$/i, needs: /\b(?:cctv|cameras?|video|security (?:officers?|guards?|systems?|operations?)|loss prevention|asset protection|patrols?|casinos?|reconnaissance|investigations?)\b/i, before: /\b(?:diseases?|health|medical|infection|post[- ]?market(?:ing)?|public health|clinical|market|trade|cancer|safety)\s+$/i },
  'performance testing': { words: /^stress/i, unless: /\b(?:cardiolog\w+|cardiac|cardiovascular|echocardio\w+|treadmill)\b/i },
};

/** Whether a spelling found in a text means something else there. `whole` is the posting it stands in, when that is known. */
function meansElse(name: string, text: string, start: number, end: number, whole: string | null): boolean {
  const rules = NOT_WHEN[name];
  if (!rules) return false;
  return (Array.isArray(rules) ? (rules as readonly NotWhen[]) : [rules as NotWhen]).some((r) => {
    if (r.words && !r.words.test(text.slice(start, end))) return false;
    if (!r.before && !r.after && !r.needs && !r.unless) return true;
    if (r.before?.test(text.slice(Math.max(0, start - 40), start)) || r.after?.test(text.slice(end, end + 24))) return true;
    return whole !== null && ((r.needs !== undefined && !r.needs.test(whole)) || r.unless?.test(whole) === true);
  });
}

const PHRASES = new PhraseIndex([
  ...VOCAB,
  ...Object.entries(AMBIGUOUS).map(([name, a]): PhraseDef => ({ name, spellings: a.spellings })),
]);

const VOCAB_KIND = new Map(VOCAB.map((v) => [v.name, v.kind]));
const A_TEAM = /^,?\s+(teams?|orgs?|organizations?|departments?|leaders|leadership|counterparts)\b/i;

/** Every canonical skill and how much it counts. A name in both lists keeps the kind of its pattern. */
export const SKILL_KIND: ReadonlyMap<string, SkillKind> = new Map<string, SkillKind>([...VOCAB.map((v) => [v.name, v.kind] as const), ...SKILLS.map((s) => [s.name, s.kind] as const)]);

/**
 * Skills that a candidate who has the key skill demonstrably has. Used only for scoring (GitHub Actions is
 * CI/CD, Epic is an EHR, a Class A CDL is a CDL); never printed on a resume. One step only, so a chain is
 * written out in full.
 */
const IMPLIES: Record<string, string[]> = {
  'github actions': ['ci/cd'],
  jenkins: ['ci/cd'],
  'gitlab ci': ['ci/cd'],
  circleci: ['ci/cd'],
  postgresql: ['sql'],
  mysql: ['sql'],
  'sql server': ['sql'],
  playwright: ['test automation'],
  selenium: ['test automation'],
  cypress: ['test automation'],
  // software and data
  react: ['javascript', 'frontend'],
  angular: ['javascript', 'frontend'],
  vue: ['javascript', 'frontend'],
  'next.js': ['react', 'javascript', 'frontend'],
  'react native': ['react', 'javascript'],
  typescript: ['javascript'],
  'node.js': ['javascript', 'backend'],
  django: ['python', 'backend'],
  flask: ['python', 'backend'],
  fastapi: ['python', 'backend'],
  pandas: ['python'],
  numpy: ['python'],
  'spring boot': ['java', 'backend'],
  rails: ['ruby', 'backend'],
  laravel: ['php', 'backend'],
  'asp.net': ['.net', 'backend'],
  swiftui: ['swift', 'ios'],
  terraform: ['infrastructure as code'],
  cloudformation: ['infrastructure as code', 'aws'],
  pulumi: ['infrastructure as code'],
  ansible: ['infrastructure as code'],
  'aws emr': ['aws'],
  datadog: ['observability'],
  grafana: ['observability'],
  prometheus: ['observability'],
  splunk: ['observability'],
  'new relic': ['observability'],
  pytorch: ['machine learning', 'deep learning'],
  tensorflow: ['machine learning', 'deep learning'],
  'scikit-learn': ['machine learning'],
  'deep learning': ['machine learning'],
  tableau: ['data visualization'],
  'power bi': ['data visualization'],
  looker: ['data visualization'],
  'argo cd': ['gitops'],
  crowdstrike: ['edr'],
  snowflake: ['data warehouse', 'sql'],
  bigquery: ['data warehouse', 'sql'],
  redshift: ['data warehouse', 'sql'],
  databricks: ['data warehouse'],
  dbt: ['sql', 'data modeling'],
  airflow: ['data pipelines'],
  // office
  excel: ['spreadsheets', 'microsoft office'],
  'google sheets': ['spreadsheets', 'google workspace'],
  'google docs': ['google workspace'],
  word: ['microsoft office'],
  powerpoint: ['microsoft office'],
  outlook: ['microsoft office'],
  'microsoft 365': ['microsoft office'],
  // business systems
  salesforce: ['crm'],
  hubspot: ['crm'],
  netsuite: ['erp', 'accounting software'],
  sap: ['erp'],
  oracle: ['erp'],
  quickbooks: ['accounting software', 'bookkeeping'],
  xero: ['accounting software'],
  'sage intacct': ['accounting software'],
  workday: ['hris'],
  bamboohr: ['hris'],
  ukg: ['hris'],
  adp: ['hris', 'payroll'],
  paychex: ['payroll'],
  gusto: ['payroll'],
  paycom: ['hris', 'payroll'],
  paylocity: ['hris', 'payroll'],
  rippling: ['hris'],
  icims: ['ats'],
  taleo: ['ats'],
  zendesk: ['ticketing'],
  freshdesk: ['ticketing'],
  servicenow: ['ticketing'],
  'jira service management': ['ticketing'],
  'google ads': ['paid media', 'sem'],
  'meta ads': ['paid media', 'paid social'],
  photoshop: ['adobe creative suite'],
  illustrator: ['adobe creative suite'],
  indesign: ['adobe creative suite'],
  'premiere pro': ['adobe creative suite', 'video editing'],
  'after effects': ['adobe creative suite', 'motion design'],
  // healthcare
  epic: ['ehr'],
  cerner: ['ehr'],
  meditech: ['ehr'],
  athenahealth: ['ehr'],
  eclinicalworks: ['ehr'],
  allscripts: ['ehr'],
  'nextgen healthcare': ['ehr'],
  pointclickcare: ['ehr'],
  rn: ['nursing license', 'patient care'],
  lpn: ['nursing license', 'patient care'],
  'nurse practitioner': ['nursing license', 'patient care'],
  cna: ['patient care'],
  acls: ['bls', 'cpr'],
  pals: ['bls', 'cpr'],
  bls: ['cpr'],
  emt: ['cpr', 'first aid'],
  paramedic: ['cpr', 'first aid', 'emt'],
  // driving, trades and safety
  'cdl class a': ['cdl', "driver's license"],
  'cdl class b': ['cdl', "driver's license"],
  cdl: ["driver's license"],
  'hazmat endorsement': ['hazardous materials'],
  'forklift certification': ['forklift'],
  'osha 10': ['osha', 'workplace safety'],
  osha: ['workplace safety'],
  'welding certification': ['welding'],
  'epa 608': ['hvac', 'refrigeration'],
  // finance
  cpa: ['accounting', 'gaap'],
  gaap: ['accounting'],
  bookkeeping: ['accounting'],
  'month-end close': ['accounting'],
  'general ledger': ['accounting'],
  // projects and people
  pmp: ['project management'],
  capm: ['project management'],
  'certified scrum master': ['agile'],
  safe: ['agile'],
  kanban: ['agile'],
  // food and retail
  servsafe: ['food safety'],
  'food handler card': ['food safety'],
  // teaching
  'teaching license': ['teaching'],
  // languages
  spanish: ['bilingual'],
  french: ['bilingual'],
  german: ['bilingual'],
  italian: ['bilingual'],
  portuguese: ['bilingual'],
  mandarin: ['bilingual', 'chinese'],
  cantonese: ['bilingual', 'chinese'],
  chinese: ['bilingual'],
  japanese: ['bilingual'],
  korean: ['bilingual'],
  vietnamese: ['bilingual'],
  arabic: ['bilingual'],
  hindi: ['bilingual'],
  tagalog: ['bilingual'],
  russian: ['bilingual'],
  polish: ['bilingual'],
  'haitian creole': ['bilingual'],
  asl: ['bilingual'],
};

/** The implication table, for tests that check every name in it is a real skill. */
export const IMPLIED_SKILLS: Readonly<Record<string, readonly string[]>> = IMPLIES;

export interface SkillMention {
  name: string;
  /** The skill as this text wrote it ("Registered Nurse", "MS Excel"). */
  text: string;
}

/**
 * Every skill a text names, with the words it used. `context` is the whole document when `text` is one line of
 * it: a few short names ("EMR", "GCP", "CPA") mean different things in different postings. With `only`, the built-in
 * patterns for any other skill are not tried.
 */
export function skillMentions(text: string, extra: readonly SkillDef[] = [], context: string = text, only?: ReadonlySet<string>): SkillMention[] {
  const out: SkillMention[] = [];
  const seen = new Set<string>();
  // A resume, or a line asked about alone, is read as it stands.
  const whole = context === text ? null : context;
  const add = (name: string, words: string) => {
    if (seen.has(name)) return;
    seen.add(name);
    out.push({ name, text: words });
  };
  for (const s of SKILLS) {
    if (only && !only.has(s.name)) continue;
    const m = mayMatch(text, s.pattern) ? s.pattern.exec(text) : null;
    if (m && !meansElse(s.name, text, m.index, m.index + m[0].length, whole)) add(s.name, m[0]);
  }
  for (const hit of PHRASES.find(text)) {
    const words = text.slice(hit.start, hit.end);
    const choice = AMBIGUOUS[hit.name];
    // "Work with our Customer Success team" names colleagues, not a skill the job asks for.
    if (!choice && VOCAB_KIND.get(hit.name) === 'practice' && A_TEAM.test(text.slice(hit.end, hit.end + 24))) continue;
    if (meansElse(hit.name, text, hit.start, hit.end, whole)) continue;
    if (!choice) add(hit.name, words);
    else {
      const name = choice.when.test(context) ? choice.then : choice.otherwise;
      if (name) add(name, words);
    }
  }
  for (const s of extra) {
    const m = s.pattern.exec(text);
    if (m) add(s.name, m[0].trim());
  }
  return out;
}

export function findSkills(text: string, extra: readonly SkillDef[] = [], context: string = text, only?: ReadonlySet<string>): Set<string> {
  return new Set(skillMentions(text, extra, context, only).map((m) => m.name));
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const FILLER = /\b(and|with|or|the|of|in|for|using|via)\b/gi;

/** True when built-in skills account for the whole item ("SQL", "Selenium WebDriver", "Epic EHR"), not just one word of it. */
function coveredByBuiltIns(item: string): boolean {
  let rest = item;
  // Blank out what the phrase list knows first (the positions are the item's own), then what the patterns know.
  for (const hit of PHRASES.find(item)) rest = rest.slice(0, hit.start) + ' '.repeat(hit.end - hit.start) + rest.slice(hit.end);
  for (const s of SKILLS) rest = rest.replace(new RegExp(s.pattern.source, s.pattern.flags.includes('g') ? s.pattern.flags : `${s.pattern.flags}g`), ' ');
  return !/[a-z0-9]{2,}/i.test(rest.replace(FILLER, ' '));
}

const titleCase = (s: string) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase());

/**
 * A saved list of skill names, read with today's dictionary. A skill that used to be only the person's own
 * ("epic ehr", "registered nurse") and that the dictionary has since learned takes the dictionary's name, so a
 * profile saved before the list grew still matches. A dictionary name, and a skill that is still only theirs,
 * stay as they are.
 */
export function currentSkillNames(names: Iterable<string>): Set<string> {
  const out = new Set<string>();
  for (const name of names) {
    if (SKILL_KIND.has(name)) {
      out.add(name);
      continue;
    }
    const defs = resumeSkillDefs([name]);
    if (defs.some((d) => d.name === name)) out.add(name);
    else for (const known of [...findSkills(name), ...defs.map((d) => d.name)]) out.add(known);
  }
  return out;
}

/**
 * A resume's own skills as dictionary entries, so a posting asking for one is matched.
 *
 * A skill the dictionary doesn't know ("Procore estimating", "Raiser's Edge") becomes an entry under its own
 * name. A skill the dictionary knows, but only with capitals the person didn't type ("epic", "go", "ml"), is
 * credited under the dictionary's name for the line the person wrote, and adds nothing to what postings match:
 * "go" in someone's skills list must not turn every "go above and beyond" into a match.
 *
 * Only resume skills are added, so a match still means the person listed it.
 */
export function resumeSkillDefs(skillItems: string[]): SkillDef[] {
  const out: SkillDef[] = [];
  const seen = new Set<string>();
  for (const item of skillItems) {
    const name = item.trim().toLowerCase();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const asWritten = new RegExp(`^[\\s•*-]*${esc(item.trim()).replace(/\s+/g, '\\s+')}\\s*$`, 'im');
    // The dictionary's own name for a skill, typed in a way its pattern doesn't read ("go", a lone "R").
    const ownName = SKILL_KIND.has(name) && !findSkills(item).has(name);
    if (!ownName && coveredByBuiltIns(item)) continue;
    const known = ownName ? [name] : [item.toUpperCase(), titleCase(name)].filter(coveredByBuiltIns).flatMap((variant) => [...findSkills(variant)]);
    if (known.length) {
      for (const k of new Set(known)) out.push({ name: k, pattern: asWritten, kind: SKILL_KIND.get(k) ?? 'tool' });
      continue;
    }
    if (name.length < 2) continue;
    out.push(tool(name, new RegExp(`(?<![\\w])${esc(name).replace(/\s+/g, '\\s+')}(?![\\w])`, 'i')));
  }
  return out;
}

export function withImplied(skills: Set<string>): Set<string> {
  const out = new Set(skills);
  for (const s of skills) for (const implied of IMPLIES[s] ?? []) out.add(implied);
  return out;
}

/**
 * Tools that are simply the employer's own name: every Datadog posting says "Datadog", and that is not a skill
 * it asks for. Only tools: "Accounting Principals" hiring an accountant still asks for accounting.
 */
export function employerSkills(company: string): Set<string> {
  const out = new Set<string>();
  if (!company.trim()) return out;
  for (const name of findSkills(company)) if (SKILL_KIND.get(name) === 'tool') out.add(name);
  return out;
}
