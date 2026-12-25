/**
 * Titles that say too little to file a job by: a "Staff Engineer" builds software at one company and bridges at the
 * next, a "Case Manager" works in a hospital or a law firm. For these alone, the words of the posting decide, and only
 * when they are clear. Every other job keeps the field its title gives.
 */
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
const CARE = words('patients?|nursing|clinical|behavioral health|mental health|medicaid|homeless(?:ness)?|treatment plans?|social work(?:er)?|care plans?|discharge');
const GUESTS = words('restaurants?|guests?|hotels?|menu|kitchen|food safety|dining|hospitality|retail|store|gym|fitness|members|beverages?|culinary|servers?|cooks?|franchise|bartenders?');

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

export function fieldByText(raw: Pick<IndexedJob, 'title' | 'description'>, field: Field): Field {
  const { title, description: text } = raw;
  if (text.length < 400) return field;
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
  if (field === 'healthcare' && /\bcase manager\b/i.test(title)) return uses(text, LAW) >= 3 && uses(text, CARE) <= 2 ? 'legal' : field;
  if (field === 'operations' && /\b(?:general manager|operations leader|(?:assistant|associate) general manager)\b/i.test(title)) return uses(text, GUESTS) >= 4 ? 'hospitality' : field;
  return field;
}
