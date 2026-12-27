/**
 * Titles that say too little to file a job by: a "Staff Engineer" builds software at one company and bridges at the
 * next, a "Case Manager" works in a hospital or a law firm. For these alone, the words of the posting decide, and only
 * when they are clear. Every other job keeps the field its title gives.
 */
import { fieldOf } from '@applypilot/crawler/src/classify.ts';
import type { Field, IndexedJob } from '@applypilot/crawler/src/types.ts';

const words = (list: string): RegExp => new RegExp(`(?<![\\w])(?:${list})(?![\\w])`, 'gi');
const SOFTWARE = words(
  'typescript|javascript|python|java|golang|rust|kotlin|react|node\\.?js|next\\.?js|kubernetes|docker|terraform|postgres(?:ql)?|redis|graphql|microservices?|backend|back-end|front-?end|front-end|full-?stack|full stack|apis?|codebase|saas|distributed systems|software engineers?|software engineering|pull requests?|ci/cd|aws|gcp|llms?|sdks?|web applications?|developer experience',
);
const MACHINES = words(
  'mechanical|electrical engineering|solidworks|autocad|catia|creo|cad|pcbs?|hvac|piping|structural|civil|manufacturing|machining|tooling|fabrication|plc|wastewater|geotechnical|construction|hydraulics?|propulsion|thermal|gd&t|power electronics|circuits?|schematics?|turbines?|chemical|fea|tolerance',
);
const IT = words(
  'active directory|windows server|vmware|hyper-v|microsoft 365|office 365|m365|intune|entra|azure ad|okta|exchange|sharepoint|firewalls?|switches|vpn|endpoints?|help ?desk|ticketing|itil|patching|backups?|dns|dhcp|servers?|cisco|sccm|end[- ]users?',
);
const LAW = words('law firm|attorneys?|litigation|paralegals?|plaintiffs?|personal injury|settlements?|legal assistant|depositions?|demand letters?|insurance adjusters?');
const LAW_SCHOOL = words('law students?|law school|law review|moot court|legal research|legal writing|juris doctor|2L|1L');
const CARE = words('patients?|nursing|clinical|behavioral health|mental health|medicaid|homeless(?:ness)?|treatment plans?|social work(?:er)?|care plans?|discharge');
/** Homes, shelters and treatment: a "Program Manager" there runs care, not projects. */
const HOMES_OF_CARE = words('residents?|developmental disabilities|group homes?|residential|direct care|caregivers?|clinical|behavioral health|mental health|treatment|assisted living|shelters?|homeless(?:ness)?|case management|medicaid|substance use|recovery|foster care');
const RUNS_PROGRAM = /\bprograms? (?:director|manager|supervisor|coordinator|lead|specialist)\b/i;
const GUESTS = words('restaurants?|guests?|hotels?|menu|kitchen|food safety|dining|hospitality|retail|store|gym|fitness|members|beverages?|culinary|servers?|cooks?|franchise|bartenders?');

/** Keeping a building running: hotels, hospitals and landlords call whoever does it an engineer. */
const BUILDING = words("hotels?|guest ?rooms?|guests?|boilers?|plumbing|painting|carpentry|drywall|light bulbs?|preventi?ve maintenance|preventative maintenance|hand tools|work orders?|building systems|tenants?|swimming pools?|pools?|locks|life safety|chillers?|high school|on-call|hvac");
const KEEPS_BUILDING = /\b(?:chief|maintenance|property|facilit(?:y|ies)|hotel|operating|stationary|shift|night|evening|weekend) engineer\b|^\W*engineer(?: (?:i{1,3}|\d))?\W*$|\bengineer\b.*\b(?:hotel|resort|inn|marriott|hilton|hyatt|suites)\b/i;
const RUNS_ENGINEERS = /\bengineering (?:manager|supervisor|director)\b|\b(?:director|manager) of engineering\b/i;
const ENGINEER_DEGREE = /\bbachelor[^.\n]{0,60}engineering\b|\bengineering degree\b|\bdegree in [^.\n]{0,30}engineering\b|\bB\.?S\.? in [^.\n]{0,30}engineering\b/i;
/** Who gets into a hospital, a hospice or treatment, not into a school. */
const TAKEN_IN = words('patients?|nursing|clinical|behavioral health|medicaid|medicare|treatment|hospice|assisted living|discharge|detox|residents|skilled nursing|recovery');

/** How many different words of a list the text uses. */
const uses = (text: string, list: RegExp): number => new Set((text.match(list) ?? []).map((w) => w.toLowerCase())).size;

const RANK = '(?:senior|sr\\.?|staff|principal|lead|founding|associate|junior|jr\\.?|distinguished|chief|head|director|vp|vice president|manager|group)';
/** "Staff Engineer", "Senior Product Engineer II", "Director of Engineering", "Engineer, Platform". */
const PLAIN_ENGINEER = new RegExp(
  `^\\W*(?:${RANK}[ ,/&-]+(?:of |and )?)*(?:(?:product|platform|systems?|solutions?|research|design|growth|forward[- ]deployed|integration|infrastructure|applications?|customer|ai|technical|performance|reliability|deployment)[ /&-]+){0,2}engineer(?:ing)?(?: (?:manager|lead|director))?(?: (?:i{1,3}|iv|v|[1-5]))?(?=\\W|$)`,
  'i',
);
/** The rest of a title that names machines, buildings or plants settles it. */
const NAMES_MACHINES = /\b(?:mechanical|electrical|civil|structural|hardware|manufacturing|process|chemical|hvac|mep|plant|construction|industrial|avionics|propulsion|thermal|power|facilit\w+|field|sales|test|quality|robotics?|embedded|firmware|rf|radar|water|geotechnical|environmental|aerospace|vehicle|battery|optical|packaging)\b/i;

/** What a title says of code stays software, whatever machine the code runs on. */
const NAMES_SOFTWARE = /\b(?:software|firmware|embedded|perception|simulation|ai|ml|data(?! cent)|web|cloud|dev(?:sec)?ops|linux|full[- ]?stack|back-?end|front-?end|developer(?! *-)|mergers)\b/i;

/** The first line of a school district's posting (AppliTrack), from the list the district files its jobs under. */
const SCHOOL_KIND = /^Kind of job: ([^\n]+)/;
const TEACHES = /\b(?:teach\w*|instruct\w*|para(?:pro\w*|-?educators?)|classroom|tutor\w*|educat\w+|coach\w*|athletic\w*|extra[- ]?curricular|guidance|school counselors?|librar\w+)\b/i;
/** "Secondary English" says no field and "SLC Aide" sounds like care: filed under teaching, both are school jobs. A nurse or a therapist at a school stays in healthcare. */
function bySchoolKind(title: string, kind: string, field: Field): Field {
  if (field === 'healthcare') return /\b(?:counsel\w+|aides?|assistants?)\b/i.test(title) && TEACHES.test(kind) && !/\b(?:nurs\w+|health|medical|therap\w+)\b/i.test(`${title} ${kind}`) ? 'education' : field;
  if (TEACHES.test(kind)) return 'education';
  return kind.split(', ').reverse().map((k) => fieldOf(k)).find((f) => f !== 'other') ?? field;
}

export function fieldByText(raw: Pick<IndexedJob, 'title' | 'description'>, field: Field): Field {
  const { title, description: text } = raw;
  if (field === 'other' || field === 'healthcare') {
    const kind = SCHOOL_KIND.exec(text)?.[1];
    if (kind) return bySchoolKind(title, kind, field);
  }
  if (text.length < 400) return field;
  if (field === 'engineering' && !/\b(?:aircraft|aviation|critical|data cent\w+|process|radar|environmental)\b/i.test(title)) {
    if (KEEPS_BUILDING.test(title) && !ENGINEER_DEGREE.test(text) && uses(text, BUILDING) >= 3) return 'trades';
    if (RUNS_ENGINEERS.test(title) && /\bhotels?\b/i.test(text) && uses(text, BUILDING) >= 5) return 'trades';
  }
  if (field === 'education' && /\badmissions?\b/i.test(title)) return uses(text, TAKEN_IN) >= 3 && !/\b(?:(?:prospective|enrolled|incoming|future|our|new) students|tuition|campus(?:es)?|student body)\b/i.test(text) ? 'healthcare' : field;
  if ((field === 'engineering' || field === 'science') && PLAIN_ENGINEER.test(title) && !NAMES_MACHINES.test(title)) {
    const [software, machines, it] = [uses(text, SOFTWARE), uses(text, MACHINES), uses(text, IT)];
    if (field === 'engineering' && /\bsystems? engineer/i.test(title) && it >= 4 && it > software && machines <= 1) return 'it';
    if (software >= 4 && software >= machines * 3) return 'software';
    return field;
  }
  // "Web SDK Engineer", "Staff Payments Engineer", "Distinguished Architect": any other engineer whose text is plainly about software.
  if (field === 'engineering' && /\b(?:engineer(?:ing|s)?|architect)\b/i.test(title) && !NAMES_MACHINES.test(title)) {
    const [software, machines, it] = [uses(text, SOFTWARE), uses(text, MACHINES), uses(text, IT)];
    return software >= 6 && software >= machines * 4 && software > it ? 'software' : field;
  }
  // "Engineering Manager" at a factory, "Substation Technical Lead", "Member of Technical Staff" at a chip maker.
  if (field === 'software' && !NAMES_SOFTWARE.test(title) && uses(text, SOFTWARE) <= 1 && uses(text, MACHINES) >= 4) return 'engineering';
  // The house is a treatment center's, not one with a garage door to mend.
  if (field === 'trades' && /\bresidential technician\b/i.test(title)) return uses(text, HOMES_OF_CARE) >= 3 ? 'healthcare' : field;
  if (field === 'healthcare' && /\bcase manager\b/i.test(title)) return uses(text, LAW) >= 3 && uses(text, CARE) <= 2 ? 'legal' : field;
  // A law firm's "2027 Summer Associate"; a bank and a consultancy have them too.
  if (field === 'other' && /\bsummer associate\b/i.test(title)) return uses(text, LAW) + uses(text, LAW_SCHOOL) >= 2 ? 'legal' : field;
  if (field === 'product' && RUNS_PROGRAM.test(title)) return uses(text, HOMES_OF_CARE) >= 4 ? 'healthcare' : field;
  if (field === 'operations' && /\b(?:general manager|operations leader|(?:assistant|associate) general manager)\b/i.test(title)) return uses(text, GUESTS) >= 4 ? 'hospitality' : field;
  // Clears the tables at a restaurant, but washes the cars at a car dealer.
  if (field === 'admin' && /^\W*service assistant\b/i.test(title)) return uses(text, GUESTS) >= 4 ? 'hospitality' : field;
  return field;
}

const VAGUE_LEFT = 5;
const MOSTLY = 0.8;
/** The front desk of a doctor's office, unless it is the one of its gym or of a home for older people. */
const DESK = /\bfront desk\b(?!.*\b(?:fitness|concierge|hotel|gym|spa)\b)/i;
const CLINIC_DESK = 0.7;
/** A rank any employer has. Filed under restaurants and shops, where most of them are, until its employer turns out to guard buildings or run group homes. */
const ANY_RANK = /\b(?:shift (?:supervisor|lead(?:er)?|manager)|house manager|manager trainee|manager in training|assistant (?:general )?manager|crew member|team member)\b/i;
/** Such a rank beside a word for the place it is held in. */
const AT_A_SHOP = /\b(?:restaurants?|food|kitchen|culinary|dietary|nutrition|hotel|housekeep\w*|store|retail|bar|caf[eé]|dining|guest|beverage|banquets?|catering|cook|club|spa|golf|casino|merchandis\w*|cashier|deli|bakery|grocery|events?|concessions?|laundry|fitness|gym|pool|recreation|shop|parking|valet|tim hortons|studio|front office)\b/i;
/** Who runs a branch or a district: of a gym or a restaurant chain, or of a bank. */
const RUNS_PLACES = /^\W*(?:assistant )?(?:general|district|area|regional|branch) manager\b/i;
/** A technician of no named trade ("Pathology Technician", "Intervention Technician") is taken for an engineer's, until the employer turns out to care for people. */
const TECHNICIAN = /\b(?:technicians?|tech)\b/i;
const OF_A_TRADE = /\b(?:engineer\w*|electr\w*|mechanic\w*|controls?|survey\w*|automation|instrument\w*|calibration|bio ?med\w*|aviation|aircraft|information (?:services|systems|technology)|equipment|hvac|network|software|cad|drafting|environmental|buildings?|facilit\w*|field service|materials testing|telecom\w*|audio|video|av|av\/it|low voltage|water)\b/i;
/** Who signs patients in or files births at a hospital; at a school or college a registrar is a teacher's colleague. */
const REGISTRAR = /\bregistrars?\b/i;
/**
 * "Team Leader" at a drive-in, "Supervisor" at a home for people with disabilities: a title that names no kind of work
 * takes the one its employer nearly always hires for (four in five of at least five other jobs). "Front Desk" is a hotel's
 * until its employer turns out to be a clinic, and so is a "Shift Supervisor" until it turns out to be a guard company.
 */
export function fieldByEmployer<T extends { company: string; title: string; field: Field; flags?: number | undefined }>(jobs: readonly T[], unnamed: number): Map<T, Field> {
  const hires = new Map<string, Map<Field, number>>();
  for (const j of jobs) {
    if (j.field === 'other' || ((j.flags ?? 0) & unnamed) !== 0) continue;
    const kinds = hires.get(j.company) ?? new Map<Field, number>();
    kinds.set(j.field, (kinds.get(j.field) ?? 0) + 1);
    hires.set(j.company, kinds);
  }
  const found = new Map<T, Field>();
  for (const j of jobs) {
    const desk = j.field === 'hospitality' && DESK.test(j.title);
    const rank = j.field === 'hospitality' && !desk && ANY_RANK.test(j.title) && !AT_A_SHOP.test(j.title);
    const runs = j.field === 'operations' && RUNS_PLACES.test(j.title);
    const tech = j.field === 'engineering' && TECHNICIAN.test(j.title) && !OF_A_TRADE.test(j.title);
    const signsIn = j.field === 'education' && REGISTRAR.test(j.title);
    const kinds = j.field === 'other' || desk || rank || runs || tech || signsIn ? hires.get(j.company) : undefined;
    if (!kinds) continue;
    const all = [...kinds.values()].reduce((sum, n) => sum + n, 0);
    const [field, most] = [...kinds].reduce((a, b) => (b[1] > a[1] ? b : a));
    if (all < VAGUE_LEFT) continue;
    const share = most / all;
    if (tech || signsIn) {
      if (field === 'healthcare' && share >= CLINIC_DESK) found.set(j, signsIn ? 'admin' : field);
      continue;
    }
    const taken = desk
      ? field === 'healthcare' && share >= CLINIC_DESK
      : rank
        ? field !== 'sales' && field !== 'support' && share >= CLINIC_DESK
        : runs
          ? (field === 'hospitality' && share >= MOSTLY) || (field === 'finance' && share >= CLINIC_DESK)
          : share >= MOSTLY;
    if (taken && field !== j.field) found.set(j, field);
  }
  return found;
}

const ENOUGH_SKILLS = 4;
const CLEARLY = 6;
/**
 * "Associate, Client Advisory" that asks for accounting, a CFA and a CRM: a title still without a kind of work takes the
 * one whose jobs ask for the same skills. How often each kind asks for a skill is counted from all the other jobs of
 * the same build, and the first kind must stand out from the second (by `CLEARLY`, in natural logarithms).
 */
export function fieldBySkills<T extends { field: Field; skills: readonly string[] }>(jobs: readonly T[]): Map<T, Field> {
  const kinds = new Map<Field, number>();
  const asked = new Map<string, Map<Field, number>>();
  for (const j of jobs) {
    if (j.field === 'other' || !j.skills.length) continue;
    kinds.set(j.field, (kinds.get(j.field) ?? 0) + 1);
    for (const skill of j.skills) {
      const by = asked.get(skill) ?? new Map<Field, number>();
      by.set(j.field, (by.get(j.field) ?? 0) + 1);
      asked.set(skill, by);
    }
  }
  const all = [...kinds.values()].reduce((sum, n) => sum + n, 0);
  const found = new Map<T, Field>();
  for (const j of jobs) {
    if (j.field !== 'other' || j.skills.length < ENOUGH_SKILLS) continue;
    const [first, second] = [...kinds].map(([field, n]) => {
      let score = Math.log(n / all) / 2;
      for (const skill of j.skills) if (asked.has(skill)) score += Math.log(((asked.get(skill)!.get(field) ?? 0) + 0.3) / (n + 3));
      return { field, score };
    }).sort((a, b) => b.score - a.score);
    if (first && second && first.score - second.score >= CLEARLY) found.set(j, first.field);
  }
  return found;
}
