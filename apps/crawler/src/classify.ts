import { STATE_NAMES } from '@applypilot/core/config/states.ts';
import type { Field, Level, Workplace } from './types.ts';

/**
 * Job function from the title, first match wins. Order matters: "QA Engineer" is QA before it is software,
 * "Nurse Manager" is healthcare before it is a manager, "Sales Engineer" is sales before engineering.
 */
const FIELD_RULES: Array<[Field, RegExp]> = [
  ['software', /\b(founding engineer|forward deployed engineer|ai engineer|ml engineer|mts|member of technical staff|full[- ]?stack)\b/i],
  ['engineering', /\b(mechanical|electrical|civil|structural|aerospace|manufacturing|hardware|optical|avionics|propulsion|fluids?|thermal|rf|controls?|mechanisms|turbomachinery|flight dynamics|materials|process|chemical|industrial|reliability|systems) (design )?engineer/i],
  ['operations', /\b(ehs|environmental,? health|health and safety|safety manager)\b/i],
  ['science', /\b(post-?doc\w*|post doctoral)\b/i],
  ['support', /\b(product support|technical care|technical support|customer care)\b/i],
  ['software', /\b(member of technical staff|applications? development|ai coder|ai builder)\b/i],
  ['qa', /\b(qa|quality assurance|test(er|ing)?|sdet|quality engineer(ing)?|automation engineer|verification engineer)\b/i],
  ['data', /\b(business intelligence|analytics|data (analyst|scientist|engineer|science))\b/i],
  ['security', /\b(security|cyber|infosec|soc analyst|penetration|appsec|threat|vulnerability|grc)\b/i],
  ['healthcare', /\b(nurse|nursing|rn|lpn|lvn|cna|physician|doctor|md|np|pa-c|clinical|clinician|therap(y|ist)|pharmac(y|ist)|medical|patient|dental|hygienist|radiolog\w*|sonograph\w*|phlebotom\w*|surg(ical|eon|ery)|caregiver|health ?care|behavioral health|counselor|psychiatr\w*|psycholog\w*|dietitian|paramedic|emt|veterinar\w*|vet tech|optometr\w*|respiratory|anesthes\w*|midwi\w*|lab tech|medical assistant)\b/i],
  ['data', /\b(ai trainer|rater|annotat\w*|evaluation specialist|data|analytics|analyst|business intelligence|bi developer|machine learning|ml|ai engineer|ai researcher|scientist, (ml|ai)|statistic\w*|quant|actuar\w*)\b/i],
  ['healthcare', /\b(home health|caregiver|cna)\b/i],
  ['engineering', /(?<!\b(ux|ui|web|product|software|visual|graphic) )\bdesign engineer\b/i],
  ['design', /\b(design(er)?|ux|ui|user research|researcher, ux|illustrat\w*|art director|creative director|animator|motion)\b/i],
  ['product', /\b(product manag\w*|product owner|program manag\w*|technical program|tpm|product lead|product operations|project manag\w*|scrum master)\b/i],
  ['sales', /\b(sales|account executive|account manag\w*|business development|bdr|sdr|partnerships?|solutions? (engineer|consultant)|pre-?sales|channel|territory|inside sales|relationship manager)\b/i],
  ['marketing', /\b(marketing|brand|content|copywrit\w*|seo|growth|communications|public relations|pr manager|social media|demand gen|lifecycle|community manager|editor|writer|journalist)\b/i],
  ['finance', /\b(trad(er|ing)|securities|finance|financial|accountant|accounting|account(s)? (payable|receivable)|controller|tax|audit(or)?|fp&a|treasury|payroll|bookkeep\w*|underwrit\w*|credit|loan|banker|investment|wealth|insurance|claims|billing|revenue)\b/i],
  ['legal', /\b(legal|counsel|attorney|lawyer|paralegal|compliance|privacy|regulatory|contracts?)\b/i],
  ['people', /\b(recruit(er|ing)?|talent|human resources|hr|people (partner|operations|ops)|benefits|compensation|learning and development|l&d)\b/i],
  ['education', /\b(teacher|teaching|tutor|instructor|professor|lecturer|curriculum|education|school|(assistant |vice |school )principal|faculty|coach|librarian|para ?educator)\b/i],
  ['support', /\b(customer (support|success|service|experience)|support (specialist|engineer|agent|representative)|help ?desk|call center|client services|technical support|service desk)\b/i],
  ['it', /\b(database administrator|dba|erp|it (specialist|support|manager|administrator|analyst)|systems? administrator|sysadmin|network (engineer|administrator)|desktop support|information technology|it operations)\b/i],
  ['software', /\b(software|developer|engineer(ing)? manager|frontend|front-end|backend|back-end|full[- ]?stack|devops|sre|site reliability|platform engineer|infrastructure engineer|cloud engineer|mobile engineer|ios|android|web developer|programmer|firmware|embedded)\b/i],
  ['science', /\b(scientist|research associate|chemist|biolog\w*|laborator\w*|lab |research(er)?|r&d|postdoc|physicist|geolog\w*)\b/i],
  ['engineering', /\b(engineer|engineering|mechanical|electrical|civil|hardware|manufacturing engineer|process engineer|chemical engineer|aerospace|structural|(?<!(hvac|maintenance|automotive|auto|diesel|service|field service|lube|tire|appliance|cable|pest control|pool) )technician|technologist|tech \d|inspector|drafter|architect)\b/i],
  ['trades', /\b(electrician|plumber|hvac|mechanic|welder|machinist|carpenter|maintenance|installer|driver|cdl|warehouse|forklift|assembler|production (worker|associate)|operator|construction|field service|lineman|laborer|janitor|custodian|landscap\w*)\b/i],
  ['hospitality', /\b(restaurant|chef|cook|barista|server|bartender|host(ess)?|hotel|housekeep\w*|front desk|food|kitchen|catering|retail|store (manager|associate)|cashier|sales associate|merchandis\w*|guest)\b/i],
  ['operations', /\b(operations|supply chain|logistics|procurement|purchasing|buyer|inventory|fulfillment|planner|planning|dispatch|fleet|facilities|strategy|business operations|chief of staff|consultant)\b/i],
  ['admin', /\b(administrative|admin|assistant|receptionist|office manager|coordinator|clerk|secretary|data entry|executive assistant|scheduler)\b/i],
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

export function levelOf(title: string): Level {
  if (/\b(intern(ship)?|co-?op|apprentice|summer analyst|summer associate)\b/i.test(title)) return 'intern';
  // "Manager" in titles that manage an account, a product or a case, not people, is not a leadership role.
  const icManager = /\b(account|product|program|project|case|client|customer success|success|relationship|territory|partner|community|content|campaign|category|channel|marketing|sales|brand|social media|office|property|care|benefits|payroll|release|delivery|implementation|engagement|portfolio|title|claims)\s+manager\b/i.test(title);
  if (/\b(chief|vp|vice president|head of|director|lead|manager|supervisor|superintendent|foreman)\b/i.test(title) && !icManager && !/\b(assistant|associate)\b(\s+\w+)?\s+manager\b/i.test(title)) return 'lead';
  // Staff, principal and architect are senior individual roles.
  if (/\b(senior|sr\.?|iii|iv|level 3|l3|expert|staff(?! (nurse|accountant|pharmacist|physician|therapist|attorney|auditor|assistant|writer|rn|lpn|accountant))|principal|architect|distinguished|fellow)\b|\b[345]$/i.test(title)) return 'senior';
  if (/\b(new grad(uate)?|graduate|junior|jr\.?|entry[- ]level|early career|associate|assistant( \w+)? manager|trainee|i|level 1|l1|apprentice)\b|\b1$/i.test(title)) return 'entry';
  return 'mid';
}

const ABBRS = Object.keys(STATE_NAMES);
const US_WORDS = /\b(united states|usa|u\.s\.a?\.?|remote,? united states|americas? remote)(?![\w])/i;
const US_CODE = /\bUS\b/;
const NOT_US = /\b(?:non|outside(?: the)?|ex)[-\s]?(?:u\.?s\.?a?\.?|united states)(?![\w])/gi;
const INTL_WORDS = /\b(canada|mexico|brazil|argentina|colombia|chile|peru|uk|united kingdom|england|london|scotland|ireland|dublin|germany|berlin|munich|france|paris|spain|madrid|barcelona|portugal|lisbon|netherlands|amsterdam|belgium|switzerland|zurich|austria|vienna|italy|milan|poland|warsaw|krakow|romania|czech|prague|sweden|stockholm|norway|denmark|copenhagen|finland|estonia|ukraine|israel|tel aviv|turkey|istanbul|uae|dubai|saudi|egypt|nigeria|kenya|south africa|india|bangalore|bengaluru|hyderabad|mumbai|pune|delhi|gurgaon|chennai|pakistan|bangladesh|singapore|malaysia|indonesia|philippines|manila|vietnam|thailand|china|beijing|shanghai|shenzhen|hong kong|taiwan|taipei|japan|tokyo|korea|seoul|australia|sydney|melbourne|new zealand|toronto|vancouver|montreal|ontario|quebec|british columbia|emea|apac|latam|europe)\b/i;

/** US states a location string names: "Austin, TX", "Texas", "Remote - US" (none). */
export function statesIn(location: string): string[] {
  const out = new Set<string>();
  for (const code of ABBRS) {
    const name = STATE_NAMES[code]!;
    // "Washington" alone is usually the state; "Washington, DC" is DC.
    if (new RegExp(`\\b${name}\\b`, 'i').test(location) && !(code === 'WA' && /washington,?\s*d\.?c/i.test(location))) out.add(code);
    // Codes count after a comma, dash or bracket ("Austin, TX", "Remote - CA", "(NY)"): alone, "IN" and "OR" are words.
    if (new RegExp(`(?:,|-|\\(|\\|)\\s*${code}\\b(?![-.]\\w)`).test(location)) out.add(code);
  }
  return [...out].sort();
}

export function countryOf(locations: string[]): 'us' | 'intl' | 'mixed' | 'unknown' {
  if (locations.length === 0) return 'unknown';
  let us = 0;
  let intl = 0;
  for (const raw of locations) {
    // "NOAM (Non USA)", "Non-US" say the opposite of US: drop them before looking for US words.
    const l = raw.replace(NOT_US, ' ');
    const isUs = statesIn(l).length > 0 || US_WORDS.test(l) || US_CODE.test(l);
    const isIntl = INTL_WORDS.test(l) && !isUs;
    if (isUs) us++;
    else if (isIntl) intl++;
  }
  if (us && intl) return 'mixed';
  if (us) return 'us';
  if (intl) return 'intl';
  return 'unknown';
}

export function workplaceFrom(locations: string[], description: string, boardSaysRemote: boolean | undefined): Workplace {
  const loc = locations.join(' | ');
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
