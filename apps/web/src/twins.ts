/**
 * Titles that share their words and not their work. Reading 20 made-up resumes against the real jobs (Dec 24 2026), a
 * building architect was shown cloud architects, a cyber security analyst a resort's guards, and a TV production assistant
 * a factory's line. Each pair is told apart by the title, then by the skills.
 */
import type { MatchProfile } from './match.ts';
import { otherQuality, qualityGap } from './quality.ts';
import type { Job } from './shared.ts';

type Listed = Pick<Job, 'title' | 'skills'> & Partial<Pick<Job, 'field'>>;
/** `field`: the line of work a job's title doesn't say ("Front Office Manager - Conrad New York" is a hotel's). */
interface Side { title: RegExp; skills: ReadonlySet<string>; field?: Job['field'] }
/** `near`: the other side is work the person could still take, so it only comes later. */
interface Twins { shared: RegExp; a: Side; b: Side; near?: true }

const TWINS: readonly Twins[] = [
  {
    shared: /\barchitect(s|ure|ural)?\b/i, // buildings, and software
    a: { title: /\b(project architect|architectural|landscape|interiors?|facades?|buildings?|licensed architect|registered architect|life safety|design architect|architectural designer|healthcare architect|civic|retail|residential|hospitality)\b/i, skills: new Set(['revit', 'autocad', 'sketchup', 'rhino', 'bim', 'enscape', 'bluebeam']) },
    b: { title: /\b(solutions?|software|cloud|data|enterprise|security|networks?|systems?|infrastructure|platform|applications?|technical|technology|salesforce|servicenow|aws|azure|gcp|ai|ml|devops|integrations?|etl|it|api|crm|erp|sap|oracle|java|\.net|cyber|identity|genai|learning)\b/i, skills: new Set(['aws', 'azure', 'gcp', 'google cloud', 'kubernetes', 'terraform', 'python', 'java', 'docker', 'microservices', 'salesforce', 'sql', 'apis', 'ci/cd', 'linux']) },
  },
  {
    shared: /\bsecurity\b/i, // guards, and computers
    a: { title: /^security( ?[-–|(,].*)?$|\b(guards?|officers?|patrol|unarmed|armed|gate|overnights?|nights?|weekends?|shift|hotel|resort|event|loss prevention|surveillance|bouncer|security associate|full time|part time)\b/i, skills: new Set(['cpr', 'first aid', 'guard card', 'patrol', 'loss prevention', 'customer service', 'surveillance']) },
    b: { title: /\b(cyber\s?security|cyber|information security|network|cloud|application|appsec|product security|analyst|engineer|engineering|architect|soc|threat|vulnerability|penetration|red team|devsecops|grc|iam|data|it|ai)\b/i, skills: new Set(['siem', 'splunk', 'python', 'incident response', 'firewalls', 'nist', 'vulnerability management', 'penetration testing', 'linux', 'aws', 'azure', 'edr']) },
  },
  {
    shared: /\bproduction\b/i, // film and TV, and factories
    a: { title: /\b(production assistant|video|film|tv|television|broadcast|media|studio|creative|content|news|podcast|theat(er|re)|post[- ]production|on[- ]air|photo)\b/i, skills: new Set(['premiere pro', 'after effects', 'final cut pro', 'davinci resolve', 'video editing', 'photography', 'pro tools', 'avid']) },
    b: { title: /\b(shift|line|machine|operator|assembly|assembler|manufacturing|warehouse|plant|sand|repair|welding|packaging|cleaning|goods|supervisor|technician|associate|worker|food|bakery|1st|2nd|3rd)\b/i, skills: new Set(['forklift', 'lean manufacturing', 'gmp', 'assembly', '5s', 'six sigma', 'welding', 'packaging', 'machine operation']) },
  },
  {
    shared: /\bproducer\b/i, // shows, and insurance
    a: { title: /\b(video|film|tv|news(cast)?|content|creative|post|podcast|broadcast|digital|line producer|media|livestream|radio|show|event|game)\b/i, skills: new Set(['premiere pro', 'after effects', 'video editing', 'final cut pro']) },
    b: { title: /\b(insurance|benefits|commercial lines|personal lines|agency|underwrit\w+|p&c|surety)\b/i, skills: new Set(['insurance', 'property and casualty', 'underwriting', 'insurance license']) },
  },
  {
    shared: /\bproject (manager|management)\b/i, // building sites, and offices
    a: { title: /\b(construction|contractor|substations?|pipelines?|electrical|mechanical|civil|infrastructure|roofing|hvac|plumbing|buildings?|landscap\w+|multifamily|utilit(y|ies)|concrete|structural|site work|estimator)\b/i, skills: new Set(['procore', 'bluebeam', 'autocad', 'blueprint reading', 'osha', 'osha 10']) },
    b: { title: /\b(it|software|implementations?|digital|clinical|insurance|human resources|hr|marketing|creative|agile|scrum|oncology|data|client|translation|localization|learning|video)\b/i, skills: new Set(['jira', 'agile', 'scrum', 'salesforce', 'confluence', 'asana']) },
  },
  {
    // Screens, and things. Graphic, game, instructional and motion designers are neither.
    shared: /(?<!\b(?:graphic|game|instructional|motion|learning|curriculum|level) )\bdesigner\b/i,
    a: { title: /\b(ux|ui|user experience|user interface|product designer|web|interaction|digital|mobile|service designer)\b/i, skills: new Set(['figma', 'user research', 'wireframing', 'prototyping']) },
    b: { title: /\b(mechanical|interiors?|upholstery|nursery|wovens?|knits?|apparel|fashion|textiles?|jewel\w+|furniture|kitchen|bath|floral|cabinets?|piping|electrical|civil|structural|roadway|cad|landscape|lighting|footwear|hvac|plumbing|pcb|costume|exhibits?|bedding|home)\b/i, skills: new Set(['autocad', 'revit', 'solidworks']) },
  },
  {
    shared: /\bcounsell?ors?\b/i, // minding children, and counseling
    a: { title: /\b(camp|after[- ]?school|before[- ]?(and|&)[- ]?after|school age|child ?care|extended day|day camp|recreation)\b/i, skills: new Set() },
    b: { title: /((?<!\b(?:after|before)[- ])\bschool counsell?or|\b(guidance|mental health|licensed|clinical|therap\w+|substance|addictions?|drug|alcohol|rehabilitation|lpcc?|lmhc|professional|career|academic|college|crisis|behavioral)\b)/i, skills: new Set(['case management']) },
  },
  {
    shared: /\b(front (office|desk)|receptionist)\b/i, // clinics, and hotels
    a: { title: /\b(medical|dental|clinic|patients?|health|healthcare|hospital|physicians?|orthopedics?|pediatrics?|veterinary|optometry|surgery)\b/i, skills: new Set(['epic', 'hipaa', 'medical terminology', 'insurance verification']), field: 'healthcare' },
    b: { title: /\b(hotels?|resorts?|inn|suites?|hilton|marriott|hyatt|waldorf|guests?|night audit\w*|lodge|spa)\b/i, skills: new Set(), field: 'hospitality' },
  },
  {
    shared: /\bdriver\b/i, // with a commercial license, and without
    a: { title: /\b(non|no|not)[- ]cdl\b|\bno cdl\b/i, skills: new Set() },
    b: { title: /(?<!\b(?:non|no|not)[- ])\b(cdl|class a|class b|tractor|otr|semi|commercial truck)\b/i, skills: new Set(['cdl', 'cdl class a', 'cdl class b']) },
    near: true,
  },
  {
    // A store's floor, and selling to businesses. "Sales Associate" is the store's.
    shared: /\bsales\b/i,
    a: { title: /\b(retail|store|shop|showroom|floor|cashier|sales associates?|sales ?clerk|keyholder|merchandis\w+|boutique|furniture|cosmetics|jewelry|apparel|footwear|mattress)\b/i, skills: new Set(['cash handling', 'merchandising', 'pos systems', 'point of sale', 'visual merchandising']) },
    b: { title: /\b(sales development|account (executive|manager|director)|enterprise|b2b|business development|inside sales|outside sales|territory|national|strategic|saas|sales engineer|sales operations|director|vice president|vp|mid[- ]market|solutions|sdr|bdr|pharmaceutical|medical device)\b/i, skills: new Set(['hubspot', 'salesforce', 'quota attainment', 'cold calling', 'crm', 'lead generation', 'saas']) },
  },
  {
    // Hair, and dressing customers in a shop. "Stylist" alone may be either and is left as it is.
    shared: /(?=.*\bstylists?\b).*\b(hair\w*|salon|cosmetolog\w+|barber\w*|colorist|beauty|retail|fashion|bridal|wardrobe|store|apparel|clothing|personal|(wo)?men['’]?s|seasonal)\b/i,
    a: { title: /\b(hair\w*|salon|cosmetolog\w+|barber\w*|colorist|braid\w*|blow ?dry|beauty)\b/i, skills: new Set(['hair coloring', 'haircutting', 'cosmetology']) },
    b: { title: /\b(retail|fashion|bridal|wardrobe|store|apparel|clothing|personal stylist|(wo)?men['’]?s|seasonal)\b/i, skills: new Set(['visual merchandising', 'merchandising', 'clienteling']) },
  },
  {
    shared: /\bfellow(ship)?\b/i, // a lab's, and a policy group's
    a: { title: /\b(post[- ]?doc\w*|research|laboratory|biolog\w+|chemistry|physics|genomics|neuroscience|immunology|oncology|biomedical)\b/i, skills: new Set(['cell culture', 'pcr', 'flow cytometry', 'crispr', 'assay development']) },
    b: { title: /\b(policy|legal|law|journalism|writing|teaching|leadership|community|advocacy|campaigns?|organizing|government|communications|fundraising)\b/i, skills: new Set(['public policy', 'advocacy', 'fundraising', 'grant writing']) },
  },
];

type Kind = 'a' | 'b' | null;
/** The title says which; when it names both or neither, the skills do. */
function kindOf(t: Twins, titles: readonly string[], skills: readonly string[], field?: Job['field']): Kind {
  const [a, b] = [t.a, t.b].map((s) => titles.some((x) => s.title.test(x)));
  if (a !== b) return a ? 'a' : 'b';
  if (!a && field && (t.a.field === field || t.b.field === field)) return t.a.field === field ? 'a' : 'b';
  const [n, m] = [t.a, t.b].map((s) => skills.filter((x) => s.skills.has(x)).length) as [number, number];
  return n === m ? null : n > m ? 'a' : 'b';
}

/** `said`: their titles say which, not only their skills. */
interface Does { kind: Kind; said: boolean }
/** What a person does in each pair, once per profile and list of titles; null when they do neither or don't say. */
const DOES = new WeakMap<MatchProfile, { titles: readonly string[]; kinds: Does[] }>();
function personsKinds(p: MatchProfile, titles: readonly string[]): Does[] {
  let known = DOES.get(p);
  if (known?.titles !== titles) {
    const kinds = TWINS.map((t): Does => {
      const mine = titles.filter((x) => t.shared.test(x));
      if (!mine.length) return { kind: null, said: false };
      // Someone who has done both kinds is shown both.
      const each = new Set(mine.map((x) => kindOf(t, [x], p.skills)));
      return { kind: each.size === 1 ? [...each][0]! : null, said: mine.some((x) => kindOf(t, [x], []) !== null) };
    });
    DOES.set(p, (known = { titles, kinds }));
  }
  return known.kinds;
}

/** How far a job is from the person's own work when the two share a title's words: 'other' is the other line of work, 'unsaid' may be either. */
export function workGap(job: Listed, p: MatchProfile, titles: readonly string[]): 'other' | 'unsaid' | null {
  const quality = qualityGap(job, p, titles);
  if (quality) return quality;
  const kinds = personsKinds(p, titles);
  for (const [i, t] of TWINS.entries()) {
    const { kind: mine, said } = kinds[i]!;
    if (!mine || !t.shared.test(job.title)) continue;
    const its = kindOf(t, [job.title], job.skills, job.field);
    // "Project Manager" for a project manager: neither title says which, so nothing sets them apart.
    if (!its && !said) continue;
    if (its !== mine) return its && !t.near ? 'other' : 'unsaid';
  }
  return null;
}

const MINDING = /\b(after[- ]?school|before[- ]?(and|&)[- ]?after|school[- ]age|camp|child ?care|extended day)\b/i;
/** Jobs a search shares words with and doesn't mean: "software quality" (quality.ts), and a school counselor isn't who minds children after school. */
export function otherMeaning(q: string): ((job: Pick<Job, 'title' | 'skills'>) => boolean) | null {
  if (/\b(school|guidance) counsell?ors?\b/i.test(q) && !MINDING.test(q)) return (j) => MINDING.test(j.title) && /\bcounsell?ors?\b/i.test(j.title);
  return otherQuality(q);
}
