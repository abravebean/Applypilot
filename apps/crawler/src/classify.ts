import type { Field, Level, Workplace } from './types.ts';

export { countryOf, statesIn } from '@applypilot/core/config/places.ts';

/**
 * Job function from the title, first match wins. Order matters: "QA Engineer" is QA before it is software,
 * "Nurse Manager" is healthcare before it is a manager, "Sales Engineer" is sales before engineering.
 */
const FIELD_RULES: Array<[Field, RegExp]> = [
  // Titles whose words would otherwise be claimed by a rule further down.
  ['software', /\b(site reliability|(solutions?|software|cloud|enterprise|technical|application|platform) architect|react( native)? (engineer|developer))\b/i],
  ['security', /\bpen(etration)? test/i],
  ['admin', /\bdata entry\b/i],
  ['trades', /\bbus driver\b/i],
  ['education', /\btest prep\w*\b/i],
  ['healthcare', /^(?!.*\bsales\b).*\b(speech(-| )language|(speech|occupational|physical) therap\w*|dentist|psychotherap\w*|mental health|audiolog\w*|dermatolog\w*|gynecolog\w*|obstetric\w*|pediatric\w*|endocrinolog\w*|cardiolog\w*|neurolog\w*|direct support professional|community health worker|endodont\w*|fnp|auxiliaire de vie|aide aux personnes|personal care (aide|specialist|assistant)|home care aide|advanced practice provider|hearing instrument)\b/i],
  ['trades', /^(?!.*\bsales\b).*\b((automotive|auto|service|diesel|tire) technician|material handler|mover|groundskeeper|handyman|roof(ers?|ing)|concrete|superintendent|foreman|estimator|production (supervisor|manager)|site manager|porter)\b/i],
  ['software', /\b(founding engineer|forward deployed engineer|ai engineer|ml engineer|mts|member of technical staff|full[- ]?stack)\b/i],
  ['engineering', /\b(mechanical|electrical|civil|structural|aerospace|manufacturing|hardware|optical|avionics|propulsion|fluids?|thermal|rf|controls?|mechanisms|turbomachinery|flight dynamics|materials|process|chemical|industrial|reliability|systems) (design )?engineer/i],
  ['operations', /\b(ehs|environmental,? health|health and safety|safety manager)\b/i],
  ['science', /\b(post-?doc\w*|post doctoral)\b/i],
  ['support', /\b(product support|technical care|technical support|customer care)\b/i],
  ['software', /\b(member of technical staff|applications? development|ai coder|ai builder)\b/i],
  ['qa', /\b(qa|quality assurance|test(er|ing)?|sdet|quality engineer(ing)?|automation engineer|verification engineer)\b/i],
  ['data', /\b(business intelligence|analytics|data (analyst|scientist|engineer|science))\b/i],
  ['security', /\b(security|cyber|infosec|soc analyst|penetration|appsec|threat|vulnerability|grc)\b/i],
  // The product is medical, financial or legal; the job is software (or selling it).
  ['software', /^(?!.*\b(machine learning|ml|ai)\b).*\bsoftware (engineer|developer)\b/i],
  ['sales', /\b(medical|pharma\w*|dental|surgical|clinical|health ?care)( \w+)? sales\b/i],
  ['healthcare', /\bsocial worker\b/i],
  ['healthcare', /\b(nurse|nursing|rn|lpn|lvn|cna|physician|doctor|md|np|pa-c|clinical|clinician|therap(y|ist)|pharmac(y|ist)|medical|patient|dental|hygienist|radiolog\w*|sonograph\w*|phlebotom\w*|surg(ical|eon|ery)|caregiver|health ?care|behavioral health|counselor|psychiatr\w*|psycholog\w*|dietitian|paramedic|emt|veterinar\w*|vet tech|optometr\w*|respiratory|anesthes\w*|midwi\w*|lab tech|medical assistant)\b/i],
  ['data', /\b(ai trainer|rater|annotat\w*|evaluation specialist|data|analytics|analyst|business intelligence|bi developer|machine learning|ml|ai engineer|ai researcher|scientist, (ml|ai)|statistic\w*|quant|actuar\w*)\b/i],
  ['healthcare', /\bhome health\b/i],
  ['engineering', /(?<!\b(ux|ui|web|product|software|visual|graphic) )\bdesign engineer\b/i],
  ['design', /\b(design(er)?|ux|ui|user research|researcher, ux|illustrat\w*|art director|creative director|animator|motion)\b/i],
  ['product', /\b(product manag\w*|product owner|program manag\w*|technical program|tpm|product lead|product operations|project manag\w*|scrum master)\b/i],
  ['sales', /\b(sales|account executive|account manag\w*|business development|bdr|sdr|partnerships?|solutions? (engineer|consultant)|pre-?sales|channel|territory|inside sales|real estate agent|leasing|renewals|client partner|account (director|supervisor)|relationship manager)\b/i],
  ['marketing', /\b(marketing|brand|content|copywrit\w*|seo|growth|communications|public relations|pr manager|social media|demand gen(eration)?|events? manager|lifecycle|community manager|editor|writer|journalist)\b/i],
  ['finance', /\b(trad(er|ing)|securities|finance|financial|accountant|accounting|account(s)? (payable|receivable)|controller|tax|audit(or)?|fp&a|treasury|payroll|bookkeep\w*|underwrit\w*|credit|loan|banker|investment|wealth|insurance|claims|billing|revenue)\b/i],
  ['legal', /\b(legal|counsel|attorney|lawyer|paralegal|compliance|privacy|regulatory|contracts?)\b/i],
  ['people', /\b(people business partner|staffing|recruit(er|ing)?|talent|human resources|hr|people (partner|operations|ops)|benefits|compensation|learning and development|l&d)\b/i],
  ['education', /\b(teacher|teaching|tutor|instructor|professor|lecturer|curriculum|education|school|(assistant |vice |school )principal|faculty|coach|librarian|para ?educator)\b/i],
  ['support', /\b(customer (support|success|service|experience)|support (specialist|engineer|agent|representative)|help ?desk|call center|client (relations|retention|services?|success|experience|onboarding)|members? (services?|experience)|implementation (specialist|manager)|technical support|service desk)\b/i],
  ['it', /\b(database administrator|dba|salesforce admin(istrator)?|erp|it (specialist|support|manager|administrator|analyst)|systems? administrator|sysadmin|network (engineer|administrator)|desktop support|information technology|it operations)\b/i],
  ['software', /\b(software|developer|engineer(ing)? manager|frontend|front-end|backend|back-end|full[- ]?stack|devops|sre|site reliability|platform engineer|infrastructure engineer|cloud engineer|mobile engineer|ios|android|web developer|programmer|firmware|embedded)\b/i],
  ['science', /\b(scientist|research associate|chemist|biolog\w*|laborator\w*|lab |research(er)?|r&d|postdoc|physicist|geolog\w*)\b/i],
  ['engineering', /\b(engineer|engineering|mechanical|electrical|civil|hardware|manufacturing engineer|process engineer|chemical engineer|aerospace|structural|(?<!(hvac|maintenance|automotive|auto|diesel|service|field service|lube|tire|appliance|cable|pest control|pool) )technician|technologist|tech \d|inspector|drafter|architect)\b/i],
  ['trades', /\b(electrician|plumber|hvac|mechanic|welder|machinist|carpenter|maintenance|installer|driver|cdl|warehouse|forklift|assembler|production (worker|associate)|operator|construction|field service|lineman|laborer|janitor|custodian|landscap\w*)\b/i],
  ['hospitality', /\b(dishwasher|(team|crew) member|stylist|budtender|restaurant|chef|cook|barista|server|bartender|host(ess)?|hotel|housekeep\w*|front desk|food|kitchen|catering|retail|store (manager|associate)|cashier|sales associate|merchandis\w*|guest)\b/i],
  ['operations', /\b(operations|property manager|sourcing|supply manager|dispatcher|supply chain|logistics|procurement|purchasing|buyer|inventory|fulfillment|planner|planning|dispatch|fleet|facilities|strategy|business operations|chief of staff|consultant)\b/i],
  ['admin', /\b(administrative|admin|assistant|receptionist|office manager|coordinator|clerk|secretary|data entry|executive assistant|scheduler)\b/i],
];

/**
 * Asked only when no rule above knows the title, so a line here can never move a job out of a field it was in.
 * Common titles from the Reading report's list of jobs filed under Other.
 */
const LAST_RULES: Array<[Field, RegExp]> = [
  ['legal', /\b(personal injury|litigation) case manager\b|\b\dl summer associate\b/i],
  ['healthcare', /\b(case manager|intervention(al)? specialist|behaviou?ral interventionist|child welfare|child autism|community support worker|bcba|direct care|athletic trainer|optician|peer (navigator|specialist|support)|health information specialist|aide [àa] domicile|ergotherapeut\w*|clinic manager|practice manager|intake specialist)\b/i],
  ['education', /\b(instructional aide|paraprofessional|child development specialist|admissions representative)\b/i],
  ['hospitality', /\b(shift (lead|leader|supervisor)|brewista|floor (leader|lead|supervisor)|store (supervisor|team leader|leader)|visual lead|lifeguard|makeup artist|assistente de loja|personal train(er|ing))\b/i],
  ['trades', /\b(service advisor|painter|detailer|lube|fabricator|general labor|plant manager|preconstruction|chauffeur|manufacturing (associate|specialist))\b/i],
  ['product', /\b((director|head|vp|vice president) of product|product specialist)\b/i],
  ['people', /\b((director|head|vp|vice president|chief) (of )?people|chief people officer)\b/i],
  ['finance', /\b(asset manager|portfolio manager|(property|claims?|field) adjuster|mortgage)\b/i],
  ['marketing', /\b(paid media|paid social|reporter)\b/i],
  ['sales', /\b(partner (development )?manager|canvass(er|ing)|event demonstrator|client executive|showing agent)\b/i],
  ['security', /\b(asset protection|protection (services )?(associate|officer)|police officer)\b/i],
  ['operations', /\b(safety specialist|chief operating officer|coo)\b/i],
  ['admin', /\b(office administrator|front office)\b/i],
];

/** The role itself, without the team or product after a comma, dash or bracket: "Optical Engineer, Communications" → "Optical Engineer". */
export function coreRole(title: string): string {
  return (title.split(/\s*,\s*|\s+[-–—|]\s+|\s*\(/)[0] ?? title).trim();
}

/** Job function: the core role decides first ("Product Designer, Analytics" is design), then the whole title. */
export function fieldOf(title: string): Field {
  const core = coreRole(title);
  for (const candidate of core && core !== title ? [core, title] : [title]) {
    for (const [field, re] of FIELD_RULES) if (re.test(candidate)) return field;
  }
  for (const [field, re] of LAST_RULES) if (re.test(title)) return field;
  return 'other';
}

export const FIELD_LABELS: Record<Field, string> = {
  software: 'Software engineering',
  data: 'Data & AI',
  qa: 'QA & testing',
  security: 'Security',
  it: 'IT',
  product: 'Product & projects',
  design: 'Design',
  healthcare: 'Healthcare',
  finance: 'Finance & accounting',
  sales: 'Sales',
  marketing: 'Marketing & content',
  support: 'Customer support',
  operations: 'Operations',
  people: 'HR & recruiting',
  legal: 'Legal & compliance',
  education: 'Education',
  engineering: 'Engineering (non-software)',
  trades: 'Skilled trades & warehouse',
  hospitality: 'Retail, food & hospitality',
  admin: 'Admin & office',
  science: 'Science & research',
  other: 'Other',
};

export function levelOf(full: string): Level {
  // A sales "lead" is a person to call, not a rank.
  const title = full.replace(/\blead (gen(eration)?|capture|qualification|management|development)\b/gi, ' ');
  if (/\b(interns?(hips?)?|co-?ops?|apprentice|summer analyst|summer associate)\b/i.test(title)) return 'intern';
  // "Manager" in titles that manage an account, a product or a case, not people, is not a leadership role.
  const icManager = /\b(account|product|program|project|case|client|customer success|success|relationship|territory|partner|community|content|campaign|category|channel|marketing|sales|brand|social media|office|property|care|benefits|payroll|release|delivery|implementation|engagement|portfolio|title|claims)\s+manager\b/i.test(title);
  if (/\b(chief|vp|vice president|head of|director|lead|manager|supervisor|superintendent|foreman)\b/i.test(title) && !icManager && !/\b(assistant|associate)\b(\s+\w+)?\s+manager\b/i.test(title)) return 'lead';
  if (/\b(associate|assistant|deputy) general counsel\b/i.test(title)) return 'senior';
  // Staff, principal and architect are senior individual roles.
  if (/\b(senior|sr\.?|iii|iv|level 3|l3|expert|staff(?! (nurse|accountant|pharmacist|physician|therapist|attorney|auditor|assistant|writer|rn|lpn|accountant))|principal|architect|distinguished|fellow)\b|\b[345]$/i.test(title)) return 'senior';
  if (/\b(new grad(uate)?|graduate|junior|jr\.?|entry[- ]level|early career|associate|assistant( \w+)? manager|trainee|i|level 1|l1|apprentice)\b|\b1$/i.test(title)) return 'entry';
  return 'mid';
}

/** "This is not a remote role", "non-remote", "remote work is not available" say the opposite of the words they use. */
const NOT_THAT = /\b(?:not|isn['’]t|never|no|non)[ -](?:(?:currently|considered|eligible|available|open|suitable|for|to|as|a|an|fully|offered?|offering) ){0,4}(?:remote|hybrid)\b(?:(?: or |\/)(?:remote|hybrid)\b)?(?: (?:role|position|schedule|work))?|\b(?:remote|hybrid) (?:role|position|schedule|work)s? (?:is|are) (?:not|un)\s?\w+/gi;

export function workplaceFrom(locations: string[], text: string, boardSaysRemote: boolean | undefined): Workplace {
  const loc = locations.join(' | ');
  const description = text.replace(NOT_THAT, ' ');
  if (/\bhybrid\b/i.test(loc)) return 'hybrid';
  if (boardSaysRemote || /\bremote\b/i.test(loc)) return 'remote';
  if (/\b(this is a|is a|role is|position is|in a)\s+hybrid\b|\bhybrid (role|position|schedule|work)\b|\b\d\s*days?\s*(a week\s*)?in[- ](the\s*)?office\b/i.test(description)) return 'hybrid';
  if (/\b(this is a|is a|role is|position is|fully|100%)\s+remote\b|\bremote (role|position|first|-first)\b/i.test(description)) return 'remote';
  return 'onsite';
}

/** Short, stable, URL-safe id from a posting's identity (FNV-1a, 2×32 bits, base36). */
export function jobId(boardKey: string, sourceJobId: string): string {
  const s = `${boardKey}#${sourceJobId}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ c, 2246822519) >>> 0;
  }
  return h1.toString(36).padStart(7, '0') + h2.toString(36).padStart(7, '0');
}

/** "acme-corp" → "Acme Corp" when a board reports no name. */
export function nameFromSlug(slug: string): string {
  return slug
    .replace(/[_-]+/g, ' ')
    .replace(/\b(inc|llc|careers|jobs|external)\b/gi, '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
