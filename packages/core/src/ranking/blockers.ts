import type { DescriptionLine } from './sections.ts';

export type BlockerKind = 'degree' | 'clearance' | 'citizenship' | 'sponsorship' | 'suspicious';

/** Wording typical of job-spam / data-harvesting postings for "QA tester" roles. */
export const SUSPICIOUS =
  /\bno (prior |previous )?(testing |qa |work )?experience (is )?(needed|required|necessary)\b|\bfull (paid )?training (is )?provided\b|\bbeginner[- ]friendly\b|\bno degree,? no experience\b/i;

export interface Blocker {
  kind: BlockerKind;
  /** The posting line that triggered it, verbatim. */
  evidence: string;
}

// "MS"/"BS"/"BA" count only next to "in", "or" or "degree" ("MS Office" is software);
// "master" only as "master's"/"masters degree"/"master of" ("master new tools" is a verb).
const DEGREE =
  /\bbachelor|\bmaster(['’]s|s degree| of (science|arts|engineering))\b|\b(bs|ms|ba|b\.\s?s\.|b\.\s?a\.|m\.\s?s\.)(?=\s+(in|or|degree)\b)|\b(college|university) degree\b|\bdegree\b/i;
const DEGREE_EQUIVALENT =
  /\bequivalent\b|\bin lieu of\b|\bor (an )?associate['’]?s\b|\bor high school\b|\bor (relevant|related|comparable|practical|professional|commensurate) (work |industry )?experience\b|\bor (at least |a minimum of )?(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\+?( or more)? years\b|\bdegree or experience\b|\bor (a )?combination of education and experience\b|\bexperience,? or (a |an )?(bachelor|master|degree|college)/i;
/** "No experience or degree required", "degree not required". */
const DEGREE_NEGATED =
  /\bno ([\w-]+ )?(or )?degree\b|\bdegree (is )?not (required|necessary)\b|\bwithout a degree\b|\b(helpful|not essential|not mandatory|optional)\b/i;
/** What the employer offers, or another kind of master: not something it asks for. */
const NOT_A_DEGREE = /\btuition\b|\bscrum master|\bbachelor(ette)? part(y|ies)\b/i;
/** "a high degree of value", "degrees of freedom": not about education. */
const DEGREE_IDIOM = /\bdegrees? of\b/i;
const PREFERRED = /\b(preferred|nice to have|a plus|desired|desirable|bonus)\b/i;

const CLEARANCE =
  /\bts\/sci\b|\b(top secret|ts\/sci|secret|security|public trust)\s+(security\s+)?clearance\b|\bclearance (is )?required\b|\bobtain (and maintain )?(an? )?[\w/ ]{0,20}clearance\b|\bactive clearance\b/i;
const NO_CLEARANCE = /\bno (security )?clearance\b|\bclearance (is |are )?not (required|needed|necessary)\b|\b(customs|credit|medical|import|export) clearance\b/i;
const CITIZENSHIP =
  /\b(must be (a )?u\.?\s?s\.? person|u\.?\s?s\.? persons? (only|status)|must be (a )?u\.?\s?s\.? citizen|u\.?\s?s\.? citizen(ship)? (is |are )?(required|only)|only u\.?\s?s\.? citizens|citizenship is required|green card holders only|(requires?|requiring) (active )?u\.?\s?s\.? citizenship)\b/i;
/** "Employer-sponsored health insurance" is a benefit, so only sponsor, sponsoring and sponsorship count. */
export const NO_SPONSORSHIP =
  /\b(unable|not able|cannot|can['’]t|will not|won['’]t|does not|doesn['’]t|do not|don['’]t|not)\b(?! limited to)[^.]{0,60}\bsponsor(ing|ship)?\b|\b(without|no)\b[^.]{0,40}\bsponsorship\b|\bsponsorship (is |are |will )?not\b/i;

export interface BlockerOptions {
  requiresSponsorship: boolean;
}

/**
 * Aggregator descriptions often arrive as one run-on paragraph, sometimes with
 * missing spaces ("neededNo experience"). Blockers are judged per sentence so
 * an alternative in one sentence cannot hide, or invent, a requirement in another.
 */
export function sentences(text: string): string[] {
  return text
    .replace(/\b([A-Za-z])\.\s?([A-Za-z])\.(?=\s|,|$)/g, '$1$2') // "U.S." / "B.S." / "e.g." are not sentence ends
    .replace(/([a-z]{3,})([A-Z][a-z]{2,})/g, '$1. $2') // "neededNo" → "needed. No"
    .split(/(?<=[.!?;])\s+|\s+[•·]\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Hard blockers send a job to the review queue regardless of score. Errs toward
 * flagging: a false positive costs one manual review, a false negative could
 * submit an application the candidate does not qualify for.
 */
export function findBlockers(lines: DescriptionLine[], opts: BlockerOptions): Blocker[] {
  const found = new Map<BlockerKind, Blocker>();
  const add = (kind: BlockerKind, evidence: string) => {
    if (!found.has(kind)) found.set(kind, { kind, evidence });
  };
  for (const { text: line, context } of lines) {
    // Who may be hired is often said under the pay or the benefits, so those rules are read everywhere.
    const aside = context === 'ignore';
    const parts = sentences(line);
    // A short line is its own evidence; a run-on paragraph is quoted by sentence.
    const quote = (s: string) => (parts.length === 1 ? line : s);
    for (const text of parts) {
      if (
        !aside &&
        DEGREE.test(text) &&
        !NOT_A_DEGREE.test(text) &&
        context !== 'preferred' &&
        !PREFERRED.test(text) &&
        !DEGREE_EQUIVALENT.test(text) &&
        !DEGREE_NEGATED.test(text) &&
        !(DEGREE_IDIOM.test(text) && !/\b(bachelor|master|b\.?s\.?|b\.?a\.?)\b/i.test(text))
      ) {
        add('degree', quote(text));
      }
      if (CLEARANCE.test(text) && !NO_CLEARANCE.test(text) && context !== 'preferred' && !PREFERRED.test(text)) add('clearance', quote(text));
      if (CITIZENSHIP.test(text)) add('citizenship', quote(text));
      if (opts.requiresSponsorship && NO_SPONSORSHIP.test(text)) add('sponsorship', quote(text));
      if (!aside && SUSPICIOUS.test(text)) add('suspicious', quote(text));
    }
  }
  return [...found.values()];
}

/** Degree levels a posting can ask for: 1 associate, 2 bachelor's, 3 master's, 4 doctorate. */
export type DegreeLevel = 1 | 2 | 3 | 4;
const DEGREE_LEVELS: Array<[DegreeLevel, RegExp]> = [
  [1, /\bassociate(['’]?s)?( degree| of (science|arts|applied science))|\bassociate['’]s\b|\b(a\.?\s?a\.?s?|a\.?\s?s\.?)\s+degree\b/i],
  [2, /\bbachelor|\b(4|four)[- ]year (college |university )?degree\b|\bundergraduate degree\b|\b(bs|ba)\/(ba|bs)\b|\bbsn (is )?required\b|\b(bs|ba|bsn|b\.\s?s\.|b\.\s?a\.)(?=\s+(in|or|degree)\b)|\b(bs|ba|bsn)\/(ms|ma|msn)\b/i],
  [3, /\bmaster(['’]s|s (is )?required(?! \w)|s degree| of (science|arts|engineering|business))\b|\bmba\b|\bmsn\b|\b(ms|ma|m\.\s?s\.|m\.\s?a\.)(?=\s+(in|or|degree)\b)/i],
  [4, /\bph\.?\s?d\b|\bdoctorate\b|\bdoctoral degree\b|\bdoctor of (philosophy|science)\b/i],
];

/**
 * The lowest degree a posting firmly requires, or null when it can't be read: no degree named, only a bare
 * "degree" with no level, a preferred or "or equivalent experience" wording, or a posting that names none.
 * Sentences are judged one at a time like `findBlockers`; "Bachelor's or Master's" asks for the bachelor's, and
 * across sentences the lowest level wins, so a job is never counted as asking for more than it says.
 */
export function requiredDegree(lines: DescriptionLine[]): DegreeLevel | null {
  let best: DegreeLevel | null = null;
  for (const { text: line, context } of lines) {
    if (context === 'ignore' || context === 'preferred') continue;
    for (const text of sentences(line)) {
      if (NOT_A_DEGREE.test(text) || PREFERRED.test(text) || DEGREE_EQUIVALENT.test(text) || DEGREE_NEGATED.test(text)) continue;
      const named = DEGREE_LEVELS.filter(([, re]) => re.test(text)).map(([lv]) => lv);
      if (named.length && (best === null || named[0]! < best)) best = named[0]!;
    }
  }
  return best;
}
