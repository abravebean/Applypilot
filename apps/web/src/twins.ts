/**
 * Titles that share their words and not their work. Reading 20 made-up resumes against the real jobs (Dec 24 2026), a
 * building architect was shown cloud architects, a cyber security analyst a resort's guards, and a TV production assistant
 * a factory's line. Each pair is told apart by the title, then by the skills.
 */
import type { MatchProfile } from './match.ts';
import { qualityGap } from './quality.ts';
import type { Job } from './shared.ts';

type Listed = Pick<Job, 'title' | 'skills'>;
interface Side { title: RegExp; skills: ReadonlySet<string> }
interface Twins { shared: RegExp; a: Side; b: Side }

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
];

type Kind = 'a' | 'b' | null;
/** The title says which; when it names both or neither, the skills do. */
function kindOf(t: Twins, titles: readonly string[], skills: readonly string[]): Kind {
  const [a, b] = [t.a, t.b].map((s) => titles.some((x) => s.title.test(x)));
  if (a !== b) return a ? 'a' : 'b';
  const [n, m] = [t.a, t.b].map((s) => skills.filter((x) => s.skills.has(x)).length) as [number, number];
  return n === m ? null : n > m ? 'a' : 'b';
}

/** What a person does in each pair, once per profile and list of titles; null when they do neither or don't say. */
const DOES = new WeakMap<MatchProfile, { titles: readonly string[]; kinds: Kind[] }>();
function personsKinds(p: MatchProfile, titles: readonly string[]): Kind[] {
  let known = DOES.get(p);
  if (known?.titles !== titles) {
    const kinds = TWINS.map((t) => {
      const mine = titles.filter((x) => t.shared.test(x));
      if (!mine.length) return null;
      // Someone who has done both kinds is shown both.
      const each = new Set(mine.map((x) => kindOf(t, [x], p.skills)));
      return each.size === 1 ? [...each][0]! : null;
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
    const mine = kinds[i];
    if (!mine || !t.shared.test(job.title)) continue;
    const its = kindOf(t, [job.title], job.skills);
    if (its !== mine) return its ? 'other' : 'unsaid';
  }
  return null;
}
