import { STATE_NAMES } from '../config/states.ts';
import { findDates, hasRange, type FoundDates } from './dates.ts';
import { BULLET, isSubheading } from './headings.ts';
import type { ResumeLine } from './parse-resume.ts';
import { DID_SPANISH, englishTitle } from './spanish.ts';

/**
 * Splits an experience or projects section into entries, and an entry's header into title, employer and place, however
 * the resume lays them out. Every line ends up somewhere: in a header, a point under it, or a subheading over points.
 */

// ------------------------------------------------------------------ places

export const REGION_NAMES =
  'Alberta|British Columbia|Manitoba|New Brunswick|Newfoundland and Labrador|Nova Scotia|Ontario|Prince Edward Island|Qu[eé]bec|Saskatchewan|Yukon|Northwest Territories|Nunavut|' +
  'Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|District of Columbia|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming';
export const COUNTRIES =
  'Argentina|Australia|Austria|Bangladesh|Belgium|Brazil|Canada|Chile|China|Colombia|Costa Rica|Czech Republic|Denmark|Egypt|England|Ethiopia|Finland|France|Germany|Ghana|Greece|Hungary|India|Indonesia|Ireland|Israel|Italy|Jamaica|Japan|Kenya|Malaysia|Mexico|Morocco|Nepal|Netherlands|The Netherlands|New Zealand|Nigeria|Norway|Pakistan|Peru|Philippines|Poland|Portugal|Puerto Rico|Romania|Saudi Arabia|Scotland|Singapore|South Africa|South Korea|Spain|Sri Lanka|Sweden|Switzerland|Taiwan|Thailand|Turkey|UAE|UK|Ukraine|United Arab Emirates|United Kingdom|USA|United States|Venezuela|Vietnam|Wales';
export const REGION_CODES = new Set([...Object.keys(STATE_NAMES), 'AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT']);

// ------------------------------------------------------------------ titles and employers

// Words that name a job. Used only to tell which of two header parts is the title and which the employer.
const TITLE_WORD =
  /\b(engineer|developer|programmer|analyst|manager|director|lead|head|chief|officer|president|vp|ceo|cto|cfo|coo|cio|cmo|nurse|rn|lpn|cna|physician|surgeon|dentist|therapist|pharmacist|psychologist|dietitian|nutritionist|sonographer|midwife|technician|technologist|tech|assistant|associate|aide|specialist|coordinator|consultant|administrator|architect|scientist|researcher|chemist|biologist|statistician|economist|postdoc|fellow|lecturer|designer|animator|illustrator|artist|photographer|videographer|producer|writer|copywriter|editor|proofreader|journalist|reporter|teacher|tutor|instructor|trainer|coach|professor|student|intern|trainee|apprentice|representative|rep|agent|broker|realtor|appraiser|adjuster|advisor|adviser|counselor|supervisor|superintendent|foreman|operator|driver|pilot|mechanic|electrician|plumber|carpenter|painter|landscaper|welder|cashier|clerk|barista|server|waiter|waitress|busser|runner|usher|cook|chef|bartender|host|hostess|receptionist|accountant|bookkeeper|controller|comptroller|treasurer|actuary|auditor|examiner|investigator|inspector|recruiter|strategist|planner|buyer|owner|founder|volunteer|tester|sdet|qa|attendant|caregiver|babysitter|paralegal|attorney|lawyer|secretary|dispatcher|scheduler|processor|worker|laborer|helper|handler|picker|packer|loader|stocker|assembler|fabricator|teller|janitor|custodian|housekeeper|cleaner|nanny|hygienist|phlebotomist|scribe|transcriptionist|paramedic|emt|firefighter|guard|merchandiser|marketer|stylist|dishwasher|installer|machinist|roofer|courier|librarian|archivist|curator|translator|interpreter|underwriter|facilitator|organizer|ambassador|freelancer|contractor|sergeant|lieutenant|lifeguard|referee|umpire|groomer|estimator|mason|porter|concierge|valet|steward|deckhand|greeter|bagger|groundskeeper|detailer|(?:technology|technical|tech|it|desktop|help ?desk) support|soldier|crew member|team member|scrum master|keyholder|generalist|practitioner|baker|butcher|barber|cosmetologist|esthetician|optician|optometrist|chiropractor|veterinarian|millwright|ironworker|pipefitter|surveyor|drafter|executive|salesperson|caretaker|chaplain|croupier|counsel|sorter|sourcer|(?:securities|equit(?:y|ies)|options|energy|power|commodity|commodities|fx|currency|stock|quantitative|senior|junior|execution) trader|proctor|canvasser|pastor|houseperson|adjunct|photojournalist|retoucher|dietician|[a-z]*statistician|[a-z]+ologist|[a-z]*physicist|paraeducator|intern(?:ship)?|technical staff|(?:meat|deli) cutter|(?!the )[a-z]+ (?:captain|leader|expert|guide|professional|advocate|monitor|creator))s?\b/i;
export const looksLikeTitle = (s: string) => TITLE_WORD.test(s) || englishTitle(s) !== undefined;
/** "Assistant Store Manager", "Bank Manager, Retail": what the words before any comma end in is a job, whatever is named on the way. */
const ENDS_IN_TITLE = new RegExp(`${TITLE_WORD.source}(?:\\s+(?:I{1,3}|IV|V|\\d))?\\W*$`, 'i');
const endsInTitle = (s: string) => ENDS_IN_TITLE.test(s.split(',')[0]!.replace(/\s*\([^()]*\)$/, '')) || englishTitle(s.split(',')[0]!) !== undefined;
// Words that end employer names, never city names.
export const EMPLOYER_WORD =
  /\b(inc|llc|llp|ltd|corp|corporation|company|co|gmbh|plc|group|hospital|clinic|health|healthcare|medical|center|centre|bank|labs?|university|college|school|academy|institute|store|stores|mart|cafe|restaurant|diner|grill|bakery|hotel|pharmacy|systems|solutions|technologies|services|partners|agency|bureau|foundation|studios?|army|navy|air force|restaurante|tienda|supermercado|f[aá]brica|escuela|cl[ií]nica|panader[ií]a|constructora)\b\.?/i;
const LEGAL = /\b(?:inc|co|llc|llp|ltd|corp|corporation|gmbh|ag|plc|pty|s\.?a|b\.?v)\.?$/i;
// "Registered Nurse, Granite Hospital": after a comma, only a name that ends in one of these is plainly an employer. "Manager,
// Customer Service" and "Registered Nurse, ER" name a department, so the person sorts those out.
const PLAIN_EMPLOYER = /^(?:freelance|self[- ]employed|cent(?:er|re) for .+|.+ cent(?:er|re) for .+|university of\b.*|(?:ymca|ywca|boys (?:and|&) girls clubs?|goodwill|the salvation army|salvation army|habitat for humanity|various (?:companies|employers|clients))\b.*|(?!(?:lower|upper|early) )\S.*\s(?:elementary|schools|school district|isd)|.+\s(?:university|college|hospital|clinic|school|academy|institute|restaurant|bank|agency|foundation|group|company|army|navy|(?:care|medical|health|community|cancer|dental|surgery) cent(?:er|re)|nursing home|(?<!^)(?:mart|pantry|bakery|pharmacy|supermarket|credit union|post office)))$/i;
const plainEmployer = (s: string) => LEGAL.test(s) || (/^The [A-Z]/.test(s) && !endsInTitle(s)) || (PLAIN_EMPLOYER.test(s) && !endsInTitle(s));
export const namesJobOrEmployer = (s: string) => looksLikeTitle(s) || EMPLOYER_WORD.test(s);

// A department, a subject, a shift or a grade: "Registered Nurse, Telemetry", "Manager, Customer Service", "Cashier, Part-time".
const DEPARTMENT =
  /\b(?:accounts?|accounting|building|dining|family|food|guest|health|legal|member|public|student|acute|algebra|art|arts|athletics|audio|audit|backend|back[- ]?end|bar|brand|breakfast|admissions|advertising|analytics|apparel|applications?|assembly|automotive|behavioral|benefits|billing|biology|branding|business|cardiac|cardiology|case|chemistry|class|clinical|cloud|collections|commercial|communications?|compensation|compliance|construction|consumer|content|contract|corporate|cosmetics|creative|critical|customer|client|dairy|data|day|days|deli|dermatology|dialysis|dinner|eastern|economics|endoscopy|delivery|department|dept|design|development|devops|digital|distribution|division|e-?commerce|editorial|education|electronics|emergency|energy|engineering|english|enterprise|environmental|evenings?|events|facilities|field|finance|financial|fitting|floor|freight|front|front[- ]?end|frontend|full[- ]?stack|fulfillment|full[- ]?time|fundraising|geography|geriatrics?|global|government|grade|grocery|grounds|growth|history|hospice|icu|nicu|human|imaging|infant|informatics|information|infrastructure|innovation|inpatient|intensive|international|inventory|investments?|kindergarten|kitchen|labor|language|learning|level|lending|lunch|literacy|logistics|machine|maintenance|manufacturing|marketing|maternity|math|mathematics|mechanical|med[- ]?surg|media|mobile|mortgage|music|national|neonatal|neuro|neurology|nights?|north|northeast|northwest|nursing|obstetrics|oncology|operating|operations|orthopedics?|outpatient|overnight|partnerships|part[- ]?time|patient|payments|payroll|pediatrics?|people|per diem|performance|perioperative|philosophy|physics|political|psychology|planning|platform|policy|pre-?k|preschool|procurement|produce|products?|production|programs?|projects?|prn|psychiatric|psychiatry|purchasing|quality|radiology|reading|receiving|recruiting|region|regional|regulatory|rehab|rehabilitation|reliability|relations|remote|research|resources|retail|risk|safety|sales|science|seasonal|security|services?|shift|shipping|social|sports|software|spanish|special|step[- ]?down|strategy|success|supply|support|surgery|surgical|systems|talent|tax|team|technical|technology|telemetry|temp|temporary|territory|toddler|tooling|training|trauma|treasury|unit|urgent|volunteer|warehouse|weekends?|web|western|wellness|wholesale|women['’]?s|men['’]?s|writing)\b/i;
const ONE_WORD_KIND = /^(?:elementary|middle|secondary|high|home|medical|health|adult|infants?|east|west|south|central|senior|junior|level|grade)$/i;
/** What a business name ends in after a name of its own: "Cool Air Services", "Peach Mechanical". */
const TRADE_NAME =
  /(?<=\w) (?:services|mechanical|construction|logistics|security|designs?|software|technology|electronics|transportation|systems|freight|financial|media|automotive|international|distribution|wholesale|cosmetics|apparel|(?<!\b(?:big|master|core|real-?time|open|reference|health|market) )data|(?<!\b(?:web|people|predictive|advanced|growth) )analytics|(?<!\b(?:email|influencer|lifecycle|affiliate|search|direct|in-?bound|outbound|paid|local|partner|channel) )marketing|(?<!\b(?:user|ux|market|basic|applied|undergraduate|graduate|cancer|lab) )research|(?<!\b(?:lean|additive|semiconductor|general) )manufacturing|(?<!\b(?:special|live|private|virtual) )events|(?<!\b(?:office|central|sterile) )supply|(?<!\b(?:early|deep|online|adult|distance|service|corporate) )learning|(?<!\b(?:residential|reverse) )mortgage|(?<!\b(?:alternative|private) )investments|(?<!\b(?:campus|executive|college|full-cycle) )recruiting|(?<!\b(?:paid|chief) )digital|(?<!\b(?:north\w*|south\w*|east\w*|west\w*|mid\w*) )regional|(?<!\b(?:home|mental|occupational|population|community|school|rural|animal|environmental|oral|maternal|allied) )health|(?<!\b(?:salad|raw|juice|coffee|sushi|hot|pool|lobby|snack|wine) )bar|(?<!\b(?:renewable|clean|solar|wind) )energy|(?<!\b(?:civil|software|electrical|mechanical|chemical|industrial|structural|process|quality|data|sales|field|product|platform|systems|design|manufacturing|hardware|network|security|test|site|reliability|value|environmental|project) )engineering)$/i;
/**
 * A public employer: "Denver Police Department", "Department of Revenue", "City of Mesa". The departments are named, because
 * "Registered Nurse, Emergency Department" and "Department of Surgery" are parts of a hospital.
 */
const PUBLIC_EMPLOYER =
  /^(?:.+ )?(?:police|fire|highway|parks(?: (?:and|&) recreation)?|sheriff['’]?s?|public works|public health|probation|corrections|water|transportation|recreation) (?:department|dept\.?|office|district|authority)$|\bdepartment of (?:the )?(?:agriculture|commerce|conservation|corrections?|defense|education|energy|health|homeland security|human services|insurance|interior|justice|labor|motor vehicles|natural resources|public (?:health|safety|works)|revenue|social services|state|transportation|veterans affairs)\b|^(?:city|county|town|village|state) of [A-Z]/i;
/** What only a business is called, whatever comes before it: "Music Inn", "North Mills", "Family Pizza". */
const BUSINESS_NAME = /\w (?:inn|motel|resorts?|lodge|casino|mills?|farms?|foods|motors|trucking|airlines|airways|industries|enterprises|brothers|bros\.?|& sons|pizza|pizzeria|diner|bistro|tavern|steakhouse|supermarkets?|hardware|electric|plumbing|roofing|(?<=\w \w+ )(?:kitchen|partners)|law offices|realty|apartments|(?:freight|truck|cruise|bus|air|van|shipping) lines|legal aid|(?:family|community|youth|human) services|(?<!^(?:design|creative|content|brand|media|innovation|in-?house|art|photo|video|yoga|dance) )studios?)$/i;
/** Whether the words could be an employer's name: not a department, not a job, not a short set of capitals ("ER", "FP&A"), not a number. */
const mayBeEmployer = (s: string) =>
  /^[A-Z0-9\u00C0-\u00DE]/.test(s) && /[a-z]{2}/.test(s) && s.length <= 60 && !/^(?:[A-Z&]{1,5}|I{1,3}|IV|V)\b[^a-z]*$/.test(s) && (BUSINESS_NAME.test(s) || PUBLIC_EMPLOYER.test(s) || !DEPARTMENT.test(s.replace(TRADE_NAME, '').replace(TRADE_NAME, ''))) && !ONE_WORD_KIND.test(s) && !endsInTitle(s);

/**
 * "Cashier, Fresh Mart, Phoenix, AZ": the most common way to write a job on one line. With the city read off the end, what
 * follows the title is the employer, unless it could be a department ("Registered Nurse, Telemetry, Dallas, TX"), which is
 * left for the person. Only for a job whose employer isn't named anywhere else.
 */
export function splitAtComma(title: string): { title: string; company: string } | null {
  const c = title.lastIndexOf(',');
  if (c < 1) return null;
  const [before, after] = [title.slice(0, c).trim(), title.slice(c + 1).trim()];
  // "Military Police, Sergeant (E-5), U.S. Army"
  if (plainEmployer(after) && endsInTitle(before.slice(before.lastIndexOf(',') + 1).trim())) return { title: before, company: after };
  if (endsInTitle(before) && mayBeEmployer(after)) return { title: before, company: after };
  if (endsInTitle(after) && !before.includes(',') && !/^military police$/i.test(before) && mayBeEmployer(before)) return { title: after, company: before };
  return null;
}

/** The same where the resume sets the title in another type: what follows is the employer, unless it reads as a part of one ("Emergency Department"). */
export function splitWhereSet(title: string): { title: string; company: string } | null {
  const c = title.lastIndexOf(',');
  const [before, after] = [title.slice(0, c).trim(), title.slice(c + 1).trim()];
  const part = /\b(?:unit|department|dept\.?|team|division|shift|floor|wing|section)$/i.test(after) || (after.split(' ').length < 3 && DEPARTMENT.test(after)) || !/^[A-Z0-9\u00C0-\u00DE].*[a-z]{2}/.test(after) || inLowercase(after);
  return c > 0 && endsInTitle(before) && !endsInTitle(after) && !part ? { title: before, company: after } : null;
}

/** "Operations Manager, Bright Harbor Foods": a name so plainly a business that no city is needed to tell it from a place or department. */
export const plainlyBusiness = (title: string) =>
  /,\s*[A-Z][\w'’&.-]*(?: [\w'’&.-]+)* (?:Inn|Motel|Resorts?|Lodge|Casino|Mills?|Farms?|Foods|Motors|Trucking|Airlines|Airways|Industries|Enterprises|Brothers|Bros\.?|& Sons|Pizza|Pizzeria|Diner|Bistro|Tavern|Steakhouse|Supermarkets?|Roofing|Realty|Apartments|Holdings|Outfitters|Salon|Cafe|Grill|Bakery|Builders)$/.test(title);

// "New York, Barista": two words that start like a place are one.
const PLACE_LEAD = /^(?:new|north|south|east|west|san|santa|los|las|el|la|saint|st\.?|fort|ft\.?|salt|kansas|oklahoma|jersey) /i;
/** "Example Cooling, HVAC Technician": the job last, and before it a name of two words or more that is no place or department. */
export function employerThenTitle(title: string): { title: string; company: string } | null {
  const split = splitAtComma(title);
  return split && title.startsWith(split.company) && !looksLikeTitle(split.company) && split.company.includes(' ') && !PLACE_LEAD.test(split.company) ? split : null;
}

/** "Cashier Example Mart": nothing between the job and the employer, which ends in a word only employers end in. */
export function splitRunOn(title: string): { title: string; company: string } | null {
  if (/[,|]/.test(title)) return null;
  const words = title.split(' ');
  for (let n = words.length - 2; n > 0; n--) {
    const [job, employer] = [words.slice(0, n).join(' '), words.slice(n).join(' ')];
    if (endsInTitle(job)) return !looksLikeTitle(employer) && !ONE_WORD_KIND.test(words[n]!) && plainEmployer(employer) && (mayBeEmployer(employer) || (words.length - n > 2 && mayBeEmployer(words[n]!))) ? { title: job, company: employer } : null;
  }
  return null;
}

const REMOTE = /^(remote|hybrid|on-?site)$/i;
/** "Memphis TN" with no comma, at the end of an employer's name or alone. */
const CITY_NO_COMMA = /^(?:(.+),\s+)?([A-Z][a-zA-Z.'’-]+(?: [A-Z][a-zA-Z.'’-]+){0,2}) ([A-Z]{2})$/;
const CITY_ST = `[A-Z\\u00C0-\\u00DE][\\w\\u00C0-\\u024F.'’-]+(?: [A-Z\\u00C0-\\u00DE][\\w\\u00C0-\\u024F.'’-]+)*,\\s*(?:[A-Z]{2}|D\\.C\\.|${REGION_NAMES}|${COUNTRIES})(?:,\\s*(?:${COUNTRIES}|U\\.S\\.A?\\.?))?`;
const IS_CITY = new RegExp(`^${CITY_ST}(?:\\s*\\((?:[Rr]emote|[Hh]ybrid|[Oo]n-?site)\\))?$`);
const ENDS_WITH_CITY = new RegExp(`^(.+?),\\s*(${CITY_ST}|[Rr]emote|REMOTE|[Hh]ybrid|HYBRID)$`);
const ENDS_WITH_REMOTE = /^(.+?)\s*\((remote|hybrid)\)$/i;
const ENDS_WITH_BRACKET = /^(.+?)\s*\(([^()]+)\)$/;
const RUNS_INTO_CITY = /\s([A-Z][a-zA-Z.]+(?: [A-Z][a-zA-Z.]+)*,\s*[A-Z]{2})$/;
// "Registered Nurse, ER" and "Acme Corp Austin, TX" have the shape of "San Francisco, CA" but are not cities.
export const isCity = (s: string) => IS_CITY.test(s) && !looksLikeTitle(s) && !EMPLOYER_WORD.test(s.split(',')[0]!);

export function splitParts(s: string): string[] {
  // "Blue Bottle Coffee / Oakland, CA / Mar 2021": a slash is a separator only when a city stands between slashes ("Server / Bartender" is one title).
  const slashed = s.split(/\s+\/(?:\s+|$)/);
  if (slashed.length > 1 && slashed.some((p) => isCity(p.trim()))) return slashed.flatMap((p) => (p.trim() ? splitParts(p) : []));
  return s
    // "Senior Analyst— Example Energy": a long dash with its space on one side only.
    .replace(/(?<=[\p{L})])[–—](?=\s+\p{L})|(?<=[\p{L})]\s+)[–—](?=\p{Lu})/gu, ' $& ')
    .split(/\s*[|•·]\s*|\s+[–—-]\s+|\s{2,}/)
    .map((p) => p.trim().replace(/[,;]$/, ''))
    .filter(Boolean);
}

export interface RoleHeader {
  title: string;
  company: string;
  location: string | null;
  /** Anything else the header says ("Full-time", "Payments team"), word for word. */
  detail?: string;
  runTogether?: string;
  /** Whether the words themselves tell the title from the employer, and which came first. */
  sure: boolean;
  swapped: boolean;
}

/**
 * Splits an experience header (dates already removed) into title, employer and location. Only separators
 * the resume itself uses count: "|", " – ", a wide gap, ", " before a city, "(Remote)", " at ", " @ ".
 * When an employer runs straight into a city ("Acme Corp Austin, TX") the split is unknowable, so the
 * employer is left empty and `runTogether` names the text for the person to fix.
 */
/** "40 hrs/week", "Full-time, 40 hours per week": how much the job was, neither its title nor its employer. */
const HOURS = /^\(?(?:(?:full|part)[- ]time,? )?\d{1,2}\+? ?(?:hrs?|hours)\.?(?: per | a | ?\/ ?)(?:week|wk)\.?\)?$/i;
export function roleHeader(header: string): RoleHeader {
  const parts = splitParts(header).map((p) => p.replace(/^[,;]\s*/, '')).filter((p) => !/^(\d{4}|present)$/i.test(p) && !HOURS.test(p));
  let location: string | null = null;
  let runTogether: string | undefined;
  // The location is usually the last thing named, so look from the end.
  for (let i = parts.length - 1; i >= 0 && location === null; i--) {
    const p = parts[i]!;
    if (REMOTE.test(p) || isCity(p)) {
      location = p;
      parts.splice(i, 1);
      // "San Jose, California · On-site": the city beside how the work is done.
      if (REMOTE.test(p) && i > 0 && isCity(parts[i - 1]!)) location = `${parts.splice(i - 1, 1)[0]} (${p})`;
      continue;
    }
    const bare = p.match(CITY_NO_COMMA);
    if (bare && REGION_CODES.has(bare[3]!) && (bare[1] || parts.length > 1) && isCity(`${bare[2]}, ${bare[3]}`)) {
      location = `${bare[2]}, ${bare[3]}`;
      if (bare[1]) parts[i] = bare[1].trim();
      else parts.splice(i, 1);
      continue;
    }
    const m = p.match(ENDS_WITH_REMOTE) ?? p.match(ENDS_WITH_CITY) ?? p.match(ENDS_WITH_BRACKET);
    if (m && (REMOTE.test(m[2]!) || isCity(m[2]!))) {
      location = m[2]!;
      parts[i] = m[1]!.trim();
    }
  }
  // "Hope Hospital, Dallas, TX" over "Registered Nurse, Dallas, TX": the same city is named twice, and it is part of neither name.
  if (location) parts.forEach((p, i) => p.endsWith(`, ${location}`) && (parts[i] = p.slice(0, -location!.length - 2).trim()));
  if (location === null) {
    const i = parts.findLastIndex((p) => RUNS_INTO_CITY.test(p) && !looksLikeTitle(p));
    if (i >= 0) {
      location = runTogether = parts[i]!;
      parts.splice(i, 1);
    }
  }
  if (parts.length === 1) {
    const p = parts[0]!;
    const at = p.match(/^(.+?)\s+(?:@|at)\s+(.+)$/);
    const comma = p.lastIndexOf(',');
    const [before, after] = comma > 0 ? [p.slice(0, comma).trim(), p.slice(comma + 1).trim()] : ['', ''];
    // "Third Grade Teacher, Linden Park Elementary, Columbus City Schools": the employer starts at the first name that is plainly one.
    const names = p.split(/,\s+/);
    const from = names.findIndex((n, i) => i > 0 && plainEmployer(n));
    // "Truck Driver, Example Freight LLC" or "Example Freight LLC, Truck Driver": a comma is enough only when one side is plainly an employer.
    if (at && looksLikeTitle(at[1]!)) parts.splice(0, 1, at[1]!, at[2]!);
    else if (before && LEGAL.test(p) && /^(?:inc|llc|llp|ltd|corp)\.?$/i.test(after)) {
      // "Truck Driver, Example Freight, LLC"
      const c = before.lastIndexOf(',');
      if (c > 0 && endsInTitle(before.slice(0, c))) parts.splice(0, 1, before.slice(0, c).trim(), `${before.slice(c + 1).trim()}, ${after}`);
    } else if (from > 0 && from < names.length - 1 && endsInTitle(p) && names.slice(from).every(plainEmployer)) parts.splice(0, 1, names.slice(0, from).join(', '), names.slice(from).join(', '));
    else if (before && plainEmployer(after) && endsInTitle(before)) parts.splice(0, 1, before, after);
    else if (before && plainEmployer(before) && endsInTitle(after)) parts.splice(0, 1, before, after);
  }
  // "Acme Corp" then "QA Analyst": the part that names a job is the title.
  const isTitle = (s: string) => looksLikeTitle(s) && (!EMPLOYER_WORD.test(s) || endsInTitle(s));
  const isEmployer = (s: string) => EMPLOYER_WORD.test(s) && !isTitle(s);
  const [a = '', b = ''] = parts;
  const swapped = parts.length >= 2 && ((!looksLikeTitle(a) && isTitle(b)) || (isEmployer(a) && !looksLikeTitle(a) && !isEmployer(b)));
  const sure = parts.length < 2 || swapped || looksLikeTitle(a) || isEmployer(b);
  // Employer, then the title further on ("Acme Corp | Payments Team | QA Analyst"): the title is the part that names a job.
  const far = parts.length > 2 && !looksLikeTitle(a) && !isTitle(b) ? parts.findIndex((p) => isTitle(p)) : -1;
  if (far > 0) parts.splice(0, 0, ...parts.splice(far, 1));
  else if (swapped) parts.splice(0, 2, b, a);
  const [title = '', company = '', ...others] = parts;
  return { title, company, location, sure: sure || far > 0, swapped: swapped || far > 0, ...(others.length ? { detail: others.join(' | ') } : {}), ...(runTogether ? { runTogether } : {}) };
}

// ------------------------------------------------------------------ entries

export interface Point {
  text: string;
  /** The subheading this point sits under, as the resume words it. */
  under?: string;
}
export interface Entry {
  header: string[];
  dates: FoundDates | null;
  points: Point[];
  /** Where its first line starts. */
  x: number;
}

interface Item {
  bullet: boolean;
  text: string;
  /** The words with columns kept apart ("Acme Corp | San Francisco, CA"), for headers. */
  header: string;
  dates: FoundDates | null;
  x: number;
}

/** A wrapped line put back on the one above. A word split at its hyphen closes up ("cross-" + "functional"); "pre- and" keeps its space. */
export const rejoin = (before: string, text: string) => (/[a-z]-$/i.test(before) && !/^(?:and|or|to)\b/i.test(text) ? `${before}${text}` : `${before} ${text}`.trim());

/** A line that carries on the one above it: it starts in lowercase, or the one above stops mid-phrase. */
export const carriesOn = (before: string, text: string) => /^(?:[a-z][a-z,;.)'’-]*(?:\s|$)|[(&,;])/.test(text) || /(?:,|&|-|(?<![\p{L}\d])(?:and|or|the|of|to|for|with|a|an|in|by|on|from|across|at|during|before|after|through|per|via|into|its|their|our|de|del|y|en|el|la|los|las|con|para|por))$/u.test(before);

/**
 * Lines as bullets and plain text, with wrapped lines joined back. A line is a bullet when it starts with a bullet
 * glyph or, on a resume that draws none, sits further right than the section's left edge.
 */
export function itemsOf(lines: ResumeLine[]): Item[] {
  const left = Math.min(...lines.map((l) => l.x));
  const usesGlyphs = lines.some((l) => BULLET.test(l.text));
  const out: Item[] = [];
  let pointAt = left;
  for (const line of lines) {
    const glyph = BULLET.test(line.text);
    const text = line.text.replace(BULLET, '').trim();
    if (!text) continue;
    const prev = out.at(-1);
    const indented = line.x > left + 6;
    const dates = !glyph && text.length <= 130 ? findDates(line.cells?.join(' | ') ?? text) : null;
    const header = line.cells && !glyph ? line.cells.join(' | ') : text;
    const starts = glyph || (dates && (line.cells || !line.continues)) || isSubheading(text);
    // "... before the deadline in" + "March 2020": a point cut off mid-phrase goes on, even with a date.
    const cutOff = !!prev?.bullet && !glyph && !line.cells && text.split(' ').length <= 6 && carriesOn(prev.text, 'X');
    const joins = cutOff || !!prev && !starts && !line.cells && !(prev!.dates && !prev!.bullet) && (line.continues || (prev!.bullet && (usesGlyphs ? (indented && line.x < pointAt + 45) || carriesOn(prev.text, text) : (prev.text.length > 30 && /^[A-Z][a-z]+\.?$/.test(text) && !looksLikeTitle(text) && !/[.!]$/.test(prev.text)) || /^[a-z0-9(,&]/.test(text))));
    // The rest of a point stands just right of its bullet; a line far to the right of it is a centered title.
    if (glyph) pointAt = line.x;
    if (joins && prev) {
      prev.text = rejoin(prev.text, text);
      prev.header = rejoin(prev.header, text);
      // A job's line that wrapped before its dates.
      if (!prev.bullet && !prev.dates && dates && hasRange(text)) prev.dates = findDates(prev.header);
    } else out.push({ bullet: glyph || (!usesGlyphs && indented && out.length > 0 && !dates && !line.cells), text, header, dates, x: line.x });
  }
  return out;
}

/** A sentence or paragraph under a job, with no bullet mark. */
const isProse = (i: Item) => !i.bullet && !(i.dates && (/[|•]/.test(i.header) || !/[.!]$/.test(i.text))) && !isSubheading(i.text) && (i.text.length > 100 || (i.text.split(' ').length >= 7 && /[.!]$/.test(i.text)));
/** "Hours per week: 40", "Environment: Java, Oracle": a fact about the job, not its title or employer. */
const isFact = (i: Item) => !i.bullet && !isSubheading(i.text) && /^[A-Z][\w/&' -]{2,34}:\s+\S/.test(i.text);
const isHeaderLine = (i: Item) => !i.bullet && !isProse(i) && !isFact(i) && !isSubheading(i.text);
const isDated = (i: Item) => i.dates !== null && !isProse(i) && !isFact(i);

/** What someone did, not where: "Led 25 staff", "Drove 2,500 miles a week". "United Airlines" and "Assisted living aide" are not. */
export const DID = /^(?!(?:assisted|licensed|certified|registered|united) )(?:[A-Z][a-z]+ed|Led|Ran|Drove|Built|Made|Sold|Took|Kept|Gave|Taught|Wrote|Grew|Won|Held|Met|Set|Cut|Did|Oversaw|Spent|Began|Brought|Fed|Swept|Got|Put|Dealt|Rang|Caught|Found|Paid|Spoke|Read|Responsible)(?: up)? (?:[a-z]|\$?\d)/i;
/** Written like a sentence: a word after the first in lowercase, other than the small words names have ("Bank of the West"). */
const inLowercase = (s: string) => s.split(' ').slice(1).some((w) => /^[a-z]/.test(w) && !/^(?:of|the|and|for|at|in|on|de|del|la|las|los|by|to|y|a|an)$/.test(w));

/**
 * Jobs pasted with no bullet marks and no indent, where nothing says which lines are bullets. Each job's date line is
 * the anchor: the first job shows how many lines come before its dates (title, employer), and the others are read the
 * same way, except that a line saying what was done stays with the job before. Null when the lines don't fit that, so they are reported rather than guessed at.
 */
function unmarkedEntries(items: Item[]): Entry[] | null {
  const dated = items.flatMap((l, i) => (isDated(l) ? [i] : []));
  const before = dated[0];
  if (before === undefined || before > 3) return null;
  const out: Entry[] = [];
  const plainWriter = items.slice(0, before).some((i) => inLowercase(i.header));
  const isPoint = (i: Item) => DID.test(i.header) || DID_SPANISH.test(i.header) || (!plainWriter && inLowercase(i.header) && !namesJobOrEmployer(i.header) && roleHeader(i.header).location === null);
  const starts = dated.map((at, n) => (n ? at - before + (items.slice(Math.max(0, at - before), at).findLastIndex(isPoint) + 1) : 0));
  for (const [n, at] of dated.entries()) {
    const start = starts[n]!;
    const end = starts[n + 1] ?? items.length;
    let body = at + 1;
    if (body > end) return null;
    // Lines right after the dates still name the job while its title, employer or city is missing.
    const headerText = () => items.slice(start, body).map((i) => i.dates?.rest ?? i.header).join(' | ');
    while (body < end && body <= at + 2 && isHeaderLine(items[body]!) && items[body]!.text.length <= 70) {
      const h = roleHeader(headerText());
      const next = items[body]!.header;
      // "GreenLeaf" under "Cashier, 2020 – 2022": a short name in capitals where the employer is still missing.
      const name = looksLikeTitle(h.title) && !h.company && next.split(' ').length <= 4 && !inLowercase(next) && !/[.!:,;]$/.test(next) && body + 1 < end;
      const names = name || looksLikeTitle(next) || EMPLOYER_WORD.test(next) || roleHeader(next).location !== null;
      if (!names || DID.test(next) || DID_SPANISH.test(next) || (h.title && h.company && (h.location || !splitParts(next).every((x) => isCity(x) || REMOTE.test(x))))) break;
      body++;
    }
    out.push({ ...headerOf(items.slice(start, body)), points: points(items.slice(body, end)) });
  }
  return out;
}

const headerOf = (items: Item[]) => {
  // The job's own dates come last; an employer's whole span may stand above them.
  const dated = items.findLast((i) => i.dates);
  return { header: items.map((i) => i.dates?.rest ?? i.header).filter(Boolean), dates: dated?.dates ?? null, x: items[0]?.x ?? 0 };
};

function points(items: Item[], from?: string): Point[] {
  const out: Point[] = [];
  let under = from;
  for (const i of items) {
    if (!i.bullet && isSubheading(i.text)) under = i.text;
    else if (!i.bullet && out.length && !i.dates && carriesOn(out.at(-1)!.text, i.text)) out.at(-1)!.text = rejoin(out.at(-1)!.text, i.text);
    else out.push({ text: i.text, ...(under ? { under } : {}) });
  }
  return out;
}

/** The section's entries, in order. `unmarked` is true when nothing marked the points, so the person should check them. */
export function entriesOf(lines: ResumeLine[], of: 'jobs' | 'projects' = 'jobs'): { entries: Entry[]; unmarked: boolean } {
  const items = itemsOf(lines);
  if (!items.length) return { entries: [], unmarked: false };
  if (!items.some((i) => i.bullet)) {
    const entries = unmarkedEntries(items);
    if (entries) return { entries, unmarked: entries.some((e) => e.points.length > 0 && !items.some((i) => isProse(i))) };
    if (items.some(isDated) && !items.some(isProse)) return { entries: [], unmarked: false };
  }
  const out: Entry[] = [];
  let cur: Entry | null = null;
  let under: string | undefined;
  const open = (header: Item[]) => {
    cur = { ...headerOf(header), points: [] };
    under = undefined;
    out.push(cur);
  };
  const add = (list: Item[]) => {
    if (!cur) open([]);
    for (const i of list) {
      if (!i.bullet && isSubheading(i.text)) under = i.text;
      else cur!.points.push(...points([i], under));
    }
  };
  // How many lines this resume puts above a job's dates, read from the first job.
  const firstDated = items.findIndex(isDated);
  const above = firstDated >= 0 && firstDated <= 3 && items.slice(0, firstDated).every((i) => !i.bullet) ? firstDated : 1;
  const allDated = firstDated >= 0 && items.slice(0, firstDated).every((i) => !i.bullet);

  for (let i = 0; i < items.length; ) {
    if (items[i]!.bullet) {
      add([items[i++]!]);
      continue;
    }
    let end = i;
    while (end < items.length && !items[end]!.bullet) end++;
    const group = items.slice(i, end);
    i = end;
    let at = 0;
    while (at < group.length) {
      const d = group.findIndex((x, n) => n >= at && isDated(x));
      if (d < 0) {
        const rest = group.slice(at);
        at = group.length;
        const first = rest.findIndex(isHeaderLine);
        // One short line between points, on a resume that dates its jobs, that names no job or employer: a subheading.
        // Projects are often undated, so there it is the next project.
        const lone = of === 'jobs' && rest.length === 1 && cur && allDated && !namesJobOrEmployer(rest[0]!.text) && end < items.length;
        if (first < 0) add(rest);
        else if (lone) under = rest[0]!.text;
        else if (cur && !(cur as Entry).points.length && !(cur as Entry).header.length) add(rest);
        else {
          add(rest.slice(0, first));
          let h = first;
          while (h < rest.length && isHeaderLine(rest[h]!)) h++;
          open(rest.slice(first, h));
          add(rest.slice(h));
        }
        continue;
      }
      // The header starts above the dates, after anything that belongs to the job before.
      let start = d;
      const reach = at === 0 ? 3 : above;
      while (start > at && d - start < reach && isHeaderLine(group[start - 1]!)) start--;
      if (start > at) {
        if (out.length || group.slice(at, start).some((x) => !isHeaderLine(x))) add(group.slice(at, start));
        else start = at;
      }
      // ...and runs below them until the first sentence, fact or subheading, or the next job's own header.
      const next = group.findIndex((x, n) => n > d && isDated(x));
      const limit = next < 0 ? Math.min(group.length, d + 5) : Math.max(d + 1, next - above);
      let stop = d + 1;
      while (stop < limit && isHeaderLine(group[stop]!)) stop++;
      open(group.slice(start, stop));
      const until = next < 0 ? group.length : Math.max(stop, next - above);
      add(group.slice(stop, until));
      at = until;
    }
  }
  return { entries: out.filter((e) => e.header.length || e.points.length), unmarked: false };
}
