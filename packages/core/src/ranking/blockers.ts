import { asksCitizenship, takesResidents } from './citizenship.ts';
import type { DescriptionLine } from './sections.ts';

export type BlockerKind = 'degree' | 'clearance' | 'citizenship' | 'sponsorship' | 'suspicious';

/** Wording typical of job-spam / data-harvesting postings for "QA tester" roles. */
export const SUSPICIOUS =
  /\bno (prior |previous )?(testing |qa |work )?experience (is )?(needed|required|necessary)\b|\bfull (paid )?training (is )?provided\b|\bbeginner[- ]friendly\b|\bno degree,? no experience\b/i;

export interface Blocker {
  kind: BlockerKind;
  /** The posting line that triggered it, verbatim. */
  evidence: string;
  /** Citizenship only: a green card will do as well, as for every "US person" under export law. */
  residentsToo?: boolean;
}

// "MS"/"BS"/"BA" count only next to "in", "or" or "degree" ("MS Office" is software);
// "master" only as "master's"/"masters degree"/"master of" ("master new tools" is a verb).
const DEGREE =
  /\bbachelor|\bmaster(['’]s|s degree| of (science|arts|engineering))\b|\b(bs|ms|ba|b\.\s?s\.|b\.\s?a\.|m\.\s?s\.)(?=\s+(in|or|degree)\b)|\b(college|university) degree\b|\bdegree\b/i;
/** "General education degree (GED)", "high school degree": no degree from a college. */
const SCHOOL_DEGREE = /\b(?:general|graduate) (?:educations?|educational|equivalency)(?: (?:development|equivalency))? (?:degree|diploma)s?\b|\bhigh[- ]?school(?: (?:or )?(?:ged|equivalen\w+))? degrees?\b|\b(?:ged|g\.e\.d\.) degrees?\b|\bh\.?s\.? degree\b|\b(?:high school(?: diploma)?|diploma),? or (?:receipt of )?(?:an? )?equivalent degree\b/gi;
/** "360-degree solutions", "a considerable degree", "speak English to the degree that residents understand", "depends on the degree to which",  "sub-20 degree (F)", "degree on penetration": no degree at all. */
const NO_SUCH_DEGREE = /(?<![\d.,-])\d{2,3}[- ]degrees?\b|\bdegrees? (?:on|utilization|fahrenheit|celsius|\([fc]\)|[fc]\b)|\b(?:considera\w+|significant|large|great|high|lesser|varying|certain) degree\b|\b(?:ba|bs|ms) in (?:the|our|your)\b|\bto (?:some|an?|the|any|such an?|what|whatever) (?:(?!(?:bachelor|master|associate|college|university)\b)[a-z]+ )?degree\b(?! (?:in|from|program|level|required)\b)|\bdegree to which\b|\bto the degree\b|\bhighest degree (?:practicable|possible)\b|\bdemanding degree\b|\b(?:finished|completed) your degree\b[^.;]*\?|\bdegree you are pursuing\b/gi;
/** What the job offers, what the pay goes by, or a sentence for some applicants only. */
const DEGREE_BY_THE_WAY =
  /\b(?:pursue|pursuing|gain|earn|complete)\b[^.;]{0,40}\bdegree\b[^.;]{0,30}\b(?:at no cost|for free|or college credits)\b|\bdiscounted (?:college )?degree\b|\bopportunit(?:y|ies) to (?:pursue|earn|gain|complete)\b[^.;]{0,40}\bdegree\b|\bhigh school completion to bachelor|\bwith or without an? (?:\w+ )?degree\b|\b(?:salary|pay|compensation|rates?)\b[^;]*\b(?:based (?:up)?on|depend\w*|var(?:y|ies)|factors?|determined by|per day|tier)\b[^;]*\bdegree|\bmilestones such as obtaining\b|^\W*if (?:the |this )?position\b|\bmay be required for (?:select|some|certain)\b|\bpreviously agreed\b|\b(?:salary|pay|wage) (?:incentive|differential|increase)\b|\badditional \$|\bup to \$[\d,.]+ (?:per|a|each) year\b|\d ?% of (?:them|our)\b|^\W*if you have (?:multiple|several|more than one)\b|\bplan (?:leading )?to (?:complete |obtain )?(?:an? )?(?:associate|bachelor)|\bplacement for an? (?:\w+ )?degree\b|\bdegree within (?:\w+ )?(?:\(?\d+\)? )?(?:years|months) (?:of|from)\b/i;
/** "A degree in kinesiology, or a national personal training certification": the certificate alone will do. */
const CERTIFICATE_WILL_DO = /\bdegree\b(?:(?!\b(?:and|with|plus)\b)[^.;]){0,90}\bor (?:an? )?(?:(?!(?:and|with|plus)\b)[\w-]+ ){0,4}certificat(?:e|ion)s?\b/i;
const DEGREE_EQUIVALENT =
  /(?<!\b(?:international|foreign|u\.?s\.?) )\bequivalent\b(?! (?:degree|foreign|international))|\bin lieu of\b|\bor (an )?associate['’]?s\b|\bor (?:an? )?high school\b|\bcda,? or (?:an? )?(?:associate|bachelor|degree)|\bexperience\b(?:(?!\b(?:and|with|plus) (?:an? )?(?:\w+ )?(?:bachelor|master|degree|b\.?[as]\b))[^.;]){0,90}\bor (?:an? )?(?:b\.?s\.? ?\/ ?b\.?a\b|bachelor|master['’]?s\b|degree\b)|\b(?:high school|ged|g\.e\.d\.)[^.;]{0,40}\bor (?:an? )?(?:some college\b|college\b|associate|bachelor|degree\b)|\bor (relevant|related|comparable|practical|professional|commensurate) (\w+ (or \w+ )?)?experience\b|\bor (?:have |has )?(at least |a minimum of )?(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\+?(?: ?(?:-|–|to) ?\w+\+?)?( or more| additional| more)? (?:years|months)\b(?![^.;]{0,40}\bwith (?:an? )?(?:[\w-]+ )?(?:master|ph\.?\s?d|doctor|advanced|graduate|mba|ms\b|m\.s))|\bdegree or (?:additional years of )?experience\b|\bexperience equivalen(?:cy|ce)\b|\bor (a )?combination of (?:relevant )?education and (?:(?:relevant|related|work|professional) )?experience\b|\bor (?:four|five|six|seven|eight|nine|ten|\w+) \(\d+\)\+? years\b|\bdegree\b(?:(?!\b(?:with|and|plus)\b)[^.;]){0,80}\bor (?:(?:similar|sufficient|applicable|work|military|direct|industry) ){1,3}experience\b|\bexperience,? or (a |an )?(bachelor|master|degree|college)/i;
/** "No experience or degree required", "degree not required". */
const DEGREE_NEGATED =
  /\bno ([\w-]+ )?(or )?degree\b|\bno (?:[\w-]+(?: ?[,/])? ){1,7}degree (?:is |are )?(?:required|needed|necessary)\b|\bdegree (is )?not (required|necessary)\b|\bwithout an? (?:\w+ ){0,2}degree\b(?![^.;]*\bnot be\b)|\b(?:do(?:es)? not|do(?:es)?n['’]t) (?:typically |usually |generally )?(?:require|need)\b[^.;]{0,50}\bdegree\b|\bin (?:the )?absence of an? degree\b|\b(helpful|not essential|not mandatory|optional)\b|\b(is|are|but) not (required|necessary|needed)\b|\bdegree\b ?[(:,] ?not (?:required|necessary)\b|\bdegree(?: in [\w ]{2,40})? (?:(?:may|can|will) (?:be )?substitut\w*|(?:may|can) be used|accounts? for|counts? (?:as|for|toward))\b|\bpoints for\b|\bif applicable\b|\bdegrees?\b(?:(?!\badditional education\b)[^.;]){0,140}\b(?:(?:may|can|will|could) (?:be )?)?substitut(?:e|es|ed) for (?!an? (?:formal )?(?:degree|bachelor)|(?:the )?(?:degree|education))|\bsubstitut(?:e|ing) an? (?:\w+['’]?s? )?degree\b|\bif substituting (?:an? )?degree\b|\bdegree\b[^.;]{0,30}\bexperience (?:can|may) (?:be )?substituted?\b|\bobtain an? (?:short[- ]call )?substitute (?:teaching |teacher )?licen[sc]e\b/i;
/** What the employer offers, or another kind of master: not something it asks for. */
const NOT_A_DEGREE = /\btuition\b|\bscrum master|\bbachelor(ette)? part(y|ies)\b|\bscholarships?\b|\bdegree levels?\b|\bfollowed by\b|\bdeans?\b|\badvanced degree programs\b|\bdegree (?:plans?|progress|completion)\b|\b(?:misdemeanor|felony|falsification)\b|\b(?:offers?|awards?|confers?)\b[^.]{0,80}\b(?:degrees|programs)\b/i;
/** An intern still in school: "currently pursuing a BS, MS or PhD" asks for no finished degree. */
const APPLICANT_STUDIES = /\b(?:currently|actively|presently) (?:enrolled|pursuing|working (?:on|toward))|\bcurrent(?:ly)? (?:enrollment|a student)\b|\b(?:must be|you are|you['’]re) (?:enrolled in|pursuing|working towards?)\b/i;
const STILL_STUDYING = /\b(?:currently|actively|presently) (?:enrolled|pursuing|working (?:on|toward))|\bcurrent(?:ly)? (?:enrollment|a student)\b|^\W*(?:must be |be )?(?:enrolled in|pursuing|(?:in )?pursuit of|working towards?)\b|\b(?:be|is|are|student|students|candidates?) (?:enrolled in|pursuing|working towards?)\b|\brising (?:sophomore|junior|senior)s?\b|\bexpected (?:graduation|to graduate)\b|\bgraduat(?:ing|ion date) (?:in|by|between)\b/i;
/** Only a further degree or a licence is preferred: "Bachelor's degree in Accounting; CPA preferred". */
const EXTRA_PREFERRED = /[,;(–—]\s*(?:and |but |with |an? )*(?:mba|cpa|cfa|pmp|pe|ph\.?\s?d|jd|ms|msn|bsn|advanced|graduate|post-?graduate|master|doctora|licen[sc]|certif|higher)[^,;()–—]*?\b(?:preferred|a plus|desired|desirable)\b(?! but| or)\)?/gi;
/** "a high degree of value", "degrees of freedom": not about education. */
const DEGREE_IDIOM = /\bdegrees? of\b/i;
/** "…or a related field is ideal", "years of experience may be substituted for a degree", "so they can get their degree". */
const DEGREE_ONLY_WISHED = /\b(?:is|are|would be) (?:ideal|a (?:huge|big|strong|definite) plus)\b|^\W*prefer\b|\bdegree\b[^.;]{0,40}\b(?:is|are) (?:highly |also |always )?(?:valued|welcome|appreciated)\b|\bdegree may (?:also )?be considered\b|\bpreferably (?:have |has |with |holds? |possess(?:es)? )?(?:an? )?(?:\w+ )?(?:degree|bachelor|master)\b|\bsubstituted? for (?:an? |the )?degree\b|\b(?:get|earn|finish) their degree\b|\bassumed you needed\b|^(?!.*\b(?:required|must|minimum)\b).*\b(?:degree|diploma)\b(?:(?!\bbachelor)[^.;()]){0,90}\b(?:is|are|would be|highly) (?:considered )?(?:an? (?:strong |definite |added )?(?:asset|advantage)|beneficial|helpful|advantageous|favou?red|valued)\b/i;
const PREFERRED = /\b(preferred|nice to have|a plus|desired|desirable|bonus)\b/i;

const CLEARANCE = new RegExp(
  [
    /\bts\/sci\b|\b(top secret|ts\/sci|ts|secret|security|public trust|dod|doe|government)([\s-]level)?\s+(security\s+)?clearances?\b|\bclearance (is )?required\b|\bobtain (and maintain )?(an? )?[\w/ ]{0,20}clearance\b|\bactive clearance\b/,
    // Named without the word: "Active Secret or higher", "ability to obtain and maintain a Public Trust", "Interim Secret".
    /\b(active|current) (top )?secret\b|\binterim (dod )?(top )?secret\b|\b(active|current) public trust\b|\bpublic trust (is )?required\b/,
    /\b(obtain|hold|maintain|pass)(,? (and\/or|and|or) (obtain|hold|maintain))? an? (\w+ )?public trust\b/,
    // "Required Clearance: Top Secret", "Clearance: DoD Secret or higher"
    /\bclearance( level| type| requirements?| required| needed)?\s*[:–-]\s*(an? )?(active |current |interim |minimum )*(dod )?(top secret|secret|ts|public trust)\b/,
  ]
    .map((r) => r.source)
    .join('|'),
  'i',
);
/** Its own heading, or a firm word, under a list of nice-to-haves: still asked for. */
const CLEARANCE_HEADING = /^\W*(?:required )?(?:security )?clearance(?: level| requirements?| required)?(?: ?\(required\))?\W*$/i;
const FIRMLY = /\b(?:must|required|requires?|mandatory)\b(?! but\b)|^\W*eligib(?:le|ility) (?:to|for)\b/i;
/** What a clearance would bring (more pay, other work), what may not be lied about, or the company's other jobs: this job doesn't ask for one. */
const CLEARANCE_MENTIONED =
  /\bfactors\b[^.]*\bclearances\b|\bmany of our (?:roles|positions|jobs)\b|\bclearance may (?:provide|give|open|offer)\b|\bclearances? may only be granted\b|\b(?:those|candidates|applicants|employees|anyone) with an? (?:active )?(?:security )?clearances? (?:will|may|can) (?:receive|earn|get|be paid)\b|\brepresentations?\b[^.]*\bclearance status\b|\b(?:some|certain) (?:of our )?(?:other )?(?:roles|positions|jobs|project assignments)\b(?!.*\bthis (?:role|position|job)\b)|^\W*for (?:any |all |those )?(?:positions|roles|jobs) (?:requiring|that require|with)\b|^\W*for (?:u\.?k\.?|canad\w+|australia\w*) (?:roles|positions|applicants|candidates)\b|\bany current or prior\b/i;
const NO_CLEARANCE = /\bno (active |current |security |government )*clearance\b|\bclearance\b[^.;?]{0,30}[?:]+ ?(?:no|none|n\/a|not (?:required|applicable|needed))\b|\bclearance\b[^.;,]{0,40}? (is |are )?not (required|needed|necessary)\b|\b(customs|credit|medical|import|export) clearance\b/i;
const ANSWERED_NO = /^\W*(?:no|none|n\/?a|not (?:required|applicable|needed))\b(?!,)/i;
/** "Employer-sponsored health insurance" is a benefit, so only sponsor, sponsoring and sponsorship count. */
const VISA_SPONSOR = String.raw`(?<!\b(?:the|trial|study|clinical|event|executive|project|title|corporate|bank) )\bsponsor(?:ing|ships?)?\b(?! (?:banks?|deals?|sales|revenue|partner\w*|packages?|activations?|brands?|events?|stud(?:y|ies))\b)`;
export const NO_SPONSORSHIP = new RegExp(
  [
    String.raw`(?<!\bwhether or )\b(?:unable|not able|cannot|\w+n['’]t|will not|does not|do not|not)\b(?! limited to)[^.]{0,60}${VISA_SPONSOR}`,
    String.raw`\b(?:without|no)\b[^.]{0,40}\bsponsorships?\b`,
    // "without the need for current or future employment-based visa sponsorship", "without requiring employer-sponsored visa support"
    String.raw`\bwithout (?:the |any )?(?:need|requir)[^.]{0,90}\b(?:sponsorship|visa support)\b`,
    // "not currently hiring people who now or in the future will require sponsorship"
    String.raw`(?<!\bwhether or )\bnot\b(?! limited to)[^.]{0,110}\b(?:requir|need)\w*[^.]{0,40}\bsponsorships?\b`,
    String.raw`\bprohibited from\b[^.]{0,30}\bsponsor`,
    String.raw`\bsponsorships? (?:for (?:this|the) (?:role|position|job) )?(?:is |are |will )?(?:currently )?(?:not|unavailable)\b`,
    // "Employment-based visa sponsorship, including H-1B, is not offered"
    String.raw`\bsponsorships?\b[^.]{0,80}\b(?:is|are|will|can)(?:not| not) (?:be )?(?:offered|available|provided|supported|considered)\b`,
    // "Visa Sponsorship Available: No"
    String.raw`\bsponsorships?\b(?: \w+){0,3}\s*[:?]\s*(?:no|none|n\/a|unavailable|not (?:available|offered|provided|eligible|supported))\b`,
    String.raw`\b(?:not|unable|cannot|can['’]t|won['’]t|doesn['’]t|don['’]t)\b[^.]{0,40}\b(?:visa|immigration) (?:support|assistance)\b`,
    // "unable to provide company sponsored visas", "employer-sponsored visa support is not available"
    String.raw`\b(?:not|unable|cannot|can['’]t)\b[^.]{0,40}\bsponsored visas?\b`,
    String.raw`\bsponsored visa support (?:is |are )?not\b`,
    // "unable to offer employment to those who require sponsorship", "cannot consider applicants on temporary work visas"
    String.raw`(?<!\bwhether or )\b(?:unable|cannot|can['’]t|won['’]t|don['’]t|doesn['’]t)\b[^.]{0,130}\b(?:who |that )(?:requir|need)\w*[^.]{0,30}\bsponsorships?\b`,
    String.raw`\b(?:unable to|cannot|can['’]t|(?:do|does|will|are|is) not|don['’]t|doesn['’]t|won['’]t) (?:currently )?(?:consider(?:ing)?|hir(?:e|ing)|accept(?:ing)?|support(?:ing)?|employ)\b[^.]{0,50}\b(?:work visas?|visa (?:holders?|candidates?|transfers?)|(?:need|require)s? (?:an? )?(?:work )?visas?)\b`,
    String.raw`(?:\bnot|n['’]t) be sponsored for (?:an? |any )?(?:work|employment|visas?|immigration)\b`,
    // "sponsorship of new applicants for employment authorization, or any other support, is not available"
    String.raw`\bsponsorships?\b[^.]{0,60}\b(?:work|employment|visa|immigration)\b[^.]{0,80}\b(?:is|are) not (?:offered|available|provided)\b`,
    String.raw`\bvisa sponsorship is(?: not|n['’]t) (?:something|a thing)\b`,
    String.raw`\b(?:who|that) (?:requir|need)\w*[^.]{0,30}\b(?:sponsorships?|visas?)\b[^.]{0,40}\bneed not apply\b`,
    String.raw`\bvisa (?:candidates|holders) (?:cannot|can['’]t|will not|won['’]t|are not)\b`,
    String.raw`\b(?:no|not eligible for)(?: an?)? h-?1bs?\b(?!-?\w)`,
  ].join('|'),
  'i',
);
/** The employer sponsors visas, in its own words. A "maybe" or a question to the applicant is not a yes. */
const SPONSORS = new RegExp(
  [
    String.raw`\b(?:visas?|h-?1b|tn|green card|immigration) sponsorship(?: and relocation(?: \w+)?)? (?:is |are )?(?:available|provided|offered|where (?:applicable|needed|required))\b`,
    String.raw`(?<!\b(?:cdl|cdl-?[ab]|class [ab]|licen[sc](?:e|ing)|permit|training|certification|apprenticeship|tuition|cdl [ab]) )\bsponsorship available\b`,
    String.raw`\bsponsorships?\b(?: \w+){0,3}\s*[:?]\s*(?:yes|available)\b`,
    String.raw`\b(?:will|we|can|do|does|to) sponsor (?:an? |your |the |work |employment |new )*(?:visas?|h-?1b|green cards?|immigration|(?:qualified |right |eligible |exceptional )?(?:candidates?|applicants?|person))\b`,
    String.raw`\bsponsors (?:(?:qualified|eligible|exceptional) )?(?:(?:candidates?|applicants?|employees) for )?(?:an? |the |work )*(?:visas?|h-?1b|o-?1|green cards?)\b`,
    String.raw`\b(?:offers?|provides?|offering|providing)\b[^.]{0,25}\b(?:visas?|h-?1b|tn|green card|immigration) sponsorships?\b`,
    String.raw`\beligible for (?:an? )?(?:visas?|h-?1b|tn|green card|immigration) sponsorships?\b`,
    String.raw`\b(?:requir|need)\w* (?:visa |h-?1b |immigration )?sponsorship (?:are|is) (?:welcome|encouraged)\b`,
    String.raw`\bopen to (?:visa )?sponsor`,
    String.raw`\b(?:we|do) (?:support visa sponsorship|sponsor (?:and take over|international candidates))\b`,
    String.raw`\bfull visa sponsorship\b`,
    String.raw`\bh-?1b transfers? (?:are |is )?(?:welcome|accepted|ok|supported)\b`,
    String.raw`\b(?:we|will|can) support (?:h-?1b |work )?visa transfers?\b`,
  ].join('|'),
  'i',
);
const NOT_ALWAYS = /\bevery\b|\balways\b|\bguarantee/i;
const MAYBE_SPONSORS = /\bcase[- ]by[- ]case\b|\bmay\b|\bmight\b|\bdepend(?:s|ing)\b|\bwhether\b|\b(?:do|will|would|are) you\b|\b(?:not|cannot|unable|limited)\b/i;

/** A benefit on a line of its own: "- Visa sponsorship", "Visa sponsorship and relocation support". */
const AS_BENEFIT = /^[^\p{L}\n]*(?:(?:full |generous )?(?:visas?|h-?1b)(?:(?: ?\/ ?| (?:and|&) )(?:green card|permanent residence))? sponsorships?)(?:,? (?:and|&) (?:relocation|immigration|green card)(?: (?:support|assistance|help))?)?(?: (?:opportunities|for qualified (?:employees?|candidates?)))?[^\p{L}\n]*$/imu;
/** What a posting says about sponsoring a visa: 'no', 'yes', or null when it doesn't say. */
export function visaSponsorship(text: string): 'yes' | 'no' | null {
  if (!/sponsor|\b(?:visa|immigration) (?:support|assistance)|\bh-?1b|\b(?:work|no|need an?) visas?\b|\bvisa (?:holders?|candidates?|transfers?)\b/i.test(text)) return null;
  // "U.S. work authorization" is one sentence.
  const t = text.replace(/\bU\.\s?S\.(?:\s?A\.)?/g, 'US').replace(/\s+/g, ' ');
  // "We aren't able to sponsor visas for every role" is no refusal.
  for (const m of t.matchAll(new RegExp(NO_SPONSORSHIP.source, 'gi'))) {
    if (!NOT_ALWAYS.test(m[0] + /^[^.!?;•]{0,60}/.exec(t.slice(m.index + m[0].length))![0])) return 'no';
  }
  for (const m of t.matchAll(new RegExp(SPONSORS.source, 'gi'))) {
    // Its own clause: flattened lists have no full stops, so a "may" far away says nothing about this.
    const before = /[^.!?;•]*$/.exec(t.slice(Math.max(0, m.index - 80), m.index).replace(/^.* - /, ''))![0];
    const after = /^(?:(?! - )[^.!?;•])*/.exec(t.slice(m.index + m[0].length, m.index + m[0].length + 90))![0];
    if (!MAYBE_SPONSORS.test(before + m[0] + after)) return 'yes';
  }
  // A heading reads the same: "Visa sponsorship" with "may be considered" under it is no yes.
  const line = AS_BENEFIT.exec(text);
  if (line && /^\s*[-•*·✓✅]/.test(line[0]) && !MAYBE_SPONSORS.test(text.slice(line.index + line[0].length).split('\n').slice(0, 2).join(' '))) return 'yes';
  return null;
}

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
    .replace(/\b(Ph|Pharm|Psy|Ed|M\.?Eng|D\.?Sc)\.\s?(D\.)?(?=\s|,|\)|$)/g, (_, a: string, d?: string) => a.replace('.', '') + (d ? 'D' : '')) // "Ph.D. preferred" is one sentence
    .replace(/([a-z]{3,})([A-Z][a-z]{2,})/g, '$1. $2') // "neededNo" → "needed. No"
    .split(/(?<=[.!?;])\s+|\s+[•·]\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Experience in place of the degree, said on any line: "In lieu of degree: candidates with 9+ years will be considered",
 * "4 years of additional experience may be substituted for a bachelor's degree", "Equivalent combinations of education
 * and experience may be considered". The private bot has the same rule (its ranking/blockers.ts): change both.
 */
const STANDS_IN = new RegExp(
  [
    String.raw`\b(?:years?|yrs|experience|background)\b[^.;]{0,240}\b(?:(?:may|can|will|could) (?:also )?(?:be )?(?:substitut\w+|accepted|considered|used) (?:(?:as a substitute|for substitution) )?(?:for|instead of)|in lieu of|in place of) (?:an? |the |any )?(?:(?:formal|completed|above|stated|required|minimum|educational|college|university|four-year|4-year|associate['’]?s?) ){0,3}(?:degree|education|bachelor|ba ?\/ ?bs|bs ?\/ ?ba|b\.?s\.?\b|b\.?a\.?\b)`,
    String.raw`(?:^|[.;])\W*(?:or\W+)?in lieu of (?:an? |the )?(?:(?:formal|required|college|university|associate['’]?s?|bachelor['’]?s?) )?(?:degree|education)\b[^.;]*\b(?:years?|yrs|experience)\b`,
    String.raw`\b(?:equivalent|suitable|acceptable) combinations? of (?:(?:relevant|related|formal) )?(?:education|training|experience)\b[^.;]*\bexperience\b`,
    // "OR a combination of education and experience", "Any equivalent combination of knowledge, skills, education, and experience", "Other combinations of education and/or experience may be considered"
    String.raw`(?:^\W*(?:or\W+)?(?:an? )?|\bor (?:an? )?|\b(?:any|other|unique|equivalent) (?:[a-z]+ )?)combinations? of (?=[^.;]*\beducation\b)(?=[^.;]*\bexperience\b)`,
    // "Equivalent work experience may be considered"
    String.raw`\bequivalent (?:[\w/-]+,? ){0,4}?experience\b[^.;]{0,60}\b(?:considered|accepted|acceptable|substitut\w+)\b`,
    // "An equivalency of four (4) additional years’ experience with a high school diploma/GED"
    String.raw`\bequivalency of\b[^.;]*\byears?['’]? (?:of )?(?:[\w-]+ ){0,3}?experience\b`,
    // "May substitute two years experience for a degree", "Substitution of a Bachelor's degree is allowable", "Degree Equivalency Clause"
    String.raw`\bsubstitute (?:[\w()+-]+ ){1,3}years?['’]? (?:of )?(?:[\w-]+ ){0,3}?experience for\b[^.;]{0,30}\b(?:degree|education)\b|\bsubstitution of an? (?:bachelor|associate)['’]?s? degree is allow|\bdegree equivalency clause\b`,
    // Comcast, under "Associate's Degree": "While possessing the stated degree is preferred, Comcast also may consider applicants who hold some combination of coursework and experience"
    String.raw`\b(?:consider|accept|welcome)\w* (?:applicants|candidates|those|individuals|people|applications from \w+) [^.;]*\b(?:combination of|extensive|equivalent|comparable)\b[^.;]*\bexperience\b`,
    // "4 additional years of relevant experience may substitute", "may substitute the education requirement with 10 years of relevant experience"
    String.raw`\b(?:relevant|related|work|additional) experience (?:may|can|will) (?:be )?substituted?\W*$|\bsubstitute the education\w* requirements? with\b[^.;]*\byears\b`,
    // "Applicants who do not meet the education requirement may be considered if they have more relevant work experience", "relevant military or technical experience may substitute for a formal engineering degree"
    String.raw`\b(?:applicants|candidates|those) who (?:do not|don['’]t) meet (?:the|these|this|our) (?:minimum )?education\w* (?:requirements?|qualifications?),? (?:may|will|can) (?:still )?be considered\b|\bexperience (?:may|can|will) (?:be )?substituted? for an? (?:[a-z]+ ){0,2}degree\b`,
    // "Associate's degree with seven years of related experience may be considered", "Equivalent technical training may be considered"
    String.raw`\bassociate['’]?s?(?: degree)? (?:with|and|plus) [^.;]{0,20}\byears?\b[^.;]{0,60}\bmay be considered\b|^\W*equivalent (?:[\w/-]+,? ){0,3}(?:training|education)\b[^.;]*\bmay be considered\b`,
  ].join('|'),
  'i',
);
/** Not a way in: what the pay goes by, or experience in place of a further degree only. */
const NOT_A_WAY_IN = /\b(?:salary|pay|compensation|wages?|offer(?:ed)?|bonus)\b|\b(?:for|in lieu of|in place of|instead of) (?:an? |the )?(?:required )?(?:master|m\.?s\b|ph\.?\s?d|doctora|advanced|graduate)|\bnot\b(?! meet (?:the|these|this|our) (?:minimum )?education)/i;
const experienceStandsIn = (lines: DescriptionLine[]): boolean =>
  lines.some(({ text }) => STANDS_IN.test(text) && sentences(text).some((s) => STANDS_IN.test(s) && !NOT_A_WAY_IN.test(s)));

/** "Or 9 years of experience", "or equivalent work experience", "or a high school diploma with four additional years of relevant experience". */
const OR_YEARS = new RegExp(
  [
    String.raw`^\W*(?:(?:or|alternatively)\b\W*)?(?:(?:an?|at least|minimum(?: of)?|with|have|possess)\s+)*(?:`,
    String.raw`\(?(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen)\)?(?: ?\(\d+\))?\+?(?: ?(?:-|–|to) ?\d+\+?)?\s*(?:or more |additional |total |full )*(?:years?|yrs)\b(?!-)(?=.*\bexperience\b)`,
    String.raw`|(?:equivalent|relevant|related|comparable) (?:[\w/-]+,? ){0,4}?experience\b`,
    String.raw`|(?:high[- ]?school|hs) (?:diploma|degree|education)\b.*\b(?:years?|yrs)\b`,
    ')',
  ].join(''),
  'i',
);
/** Asks for schooling or a license after all: "or 9 years with a PhD", "or 10 years post license experience". */
const SCHOOLING = /\bdegree|\bbachelor|\bmaster['’]?s\b|\bassociate['’]?s\b|\bph\.?\s?d|\bdoctora|\bpost[- ]licen|\bpreferred\b/i;
/**
 * The lowest degree of a list that goes on "or 9 years of experience" on the next line, or 5: "Bachelor's degree and 4 years
 * of experience; or, graduate degree and 2 years; or, in lieu of a degree, 10 years", each often a bullet of its own.
 */
const orYearsFor = (lines: DescriptionLine[]): number => {
  // "Juris Doctor degree. Bachelor's degree or 5 years of legal experience": nothing stands in for the first.
  if (lines.some(({ text, context }) => context !== 'preferred' && /\bjuris doctor|\bj\.?d\.? degree\b/i.test(text) && !PREFERRED.test(text))) return 5;
  let ways = 5;
  let chain = 0; // the lowest degree of the list so far, 0 outside one
  let open = false; // the sentence before ended in "or"
  for (const { text: line, context } of lines) {
    if (context === 'ignore' || context === 'preferred') {
      chain = 0;
      continue;
    }
    for (const s of sentences(line)) {
      const isOr = open || /^\W*(?:or|alternatively)\b/i.test(s);
      const degree = DEGREE.test(s) && !NOT_A_DEGREE.test(s) && !PREFERRED.test(s) ? (DEGREE_LEVELS.find(([, re]) => re.test(s))?.[0] ?? 2) : 0;
      if (isOr && chain) {
        if (OR_YEARS.test(s) && !SCHOOLING.test(s)) ways = Math.min(ways, chain);
        else if (degree) chain = Math.min(chain, degree);
      } else chain = degree;
      // "BS degree in Computer Science or…" is a text cut short, not a list.
      open = /\bor[^\w….]*$/i.test(s);
    }
  }
  return ways;
};

/** The line goes on in the next one: "Practical Nursing Diploma Required or", "an AA degree, or;". Not a text cut short ("or…"). */
const GOES_ON = /\bor[\s,;:]*$/i;
const GOES_ON_FIRMLY = /[,;]\s*or[\s,;:]*$|\bOR[\s,;:]*$/;
/** Something other than a degree that a posting takes: a diploma, college credits, a test, years of work. */
const NO_DEGREE_WAY = /\bdiploma|\bcertificat|\b(?:high school|ged)\b|\bcoursework\b|\b(?:credits?|semester hours)\b|\bpassing score\b|\bassessment\b|\blicen[sc]e\b|\b(?:years?|yrs)\b[^.;]*\bexperience\b/i;
/** Lines whose degree is one way in among others, each on its own line: "Nursing Diploma Required or", "Associate's Degree Required". */
const oneWayAmongOthers = (lines: DescriptionLine[]): Set<number> => {
  const ways = new Set<number>();
  for (let at = 0; at < lines.length - 1; at++) {
    if (!GOES_ON.test(lines[at]!.text)) continue;
    let end = at + 1;
    while (end < lines.length - 1 && GOES_ON.test(lines[end]!.text)) end++;
    const list = lines.slice(at, end + 1);
    const other = (text: string) => !DEGREE.test(text.replace(SCHOOL_DEGREE, ' ')) && !/\b(?:ph\.?\s?d|psy\.?d|m\.?d\.?|j\.?d|pharm\.?d|doctor\w*|masters?)\b/i.test(text) && !PREFERRED.test(text) && NO_DEGREE_WAY.test(text);
    // What stands before a degree is a way in by itself; what follows one may only go on about it, unless a comma parts them.
    if (list.some(({ text }, i) => other(text) && (i < list.length - 1 || GOES_ON_FIRMLY.test(list[i - 1]!.text)))) for (let i = at; i <= end; i++) ways.add(i);
    at = end;
  }
  return ways;
};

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
  let askedAt = 5; // the lowest degree firmly asked for
  const oneWay = oneWayAmongOthers(lines);
  for (const [at, { text: line, context }] of lines.entries()) {
    // Who may be hired is often said under the pay or the benefits, so those rules are read everywhere.
    const aside = context === 'ignore';
    // "Bachelor's degree in Biology — OR — 3+ years of experience" is a plain "or".
    const parts = sentences(line.replace(/\s*[—–-]+\s*\bor\b\s*[—–-]+\s*/gi, ' or '));
    // A short line is its own evidence; a run-on paragraph is quoted by sentence.
    const quote = (s: string) => (parts.length === 1 ? line : s);
    for (const text of parts) {
      if (
        !aside &&
        DEGREE.test(text.replace(SCHOOL_DEGREE, ' ').replace(NO_SUCH_DEGREE, ' ')) &&
        !NOT_A_DEGREE.test(text) &&
        !DEGREE_BY_THE_WAY.test(text) &&
        !CERTIFICATE_WILL_DO.test(text) &&
        context !== 'preferred' &&
        !PREFERRED.test(text) &&
        !DEGREE_EQUIVALENT.test(text) &&
        !DEGREE_NEGATED.test(text) &&
        !DEGREE_ONLY_WISHED.test(text) &&
        !(DEGREE_IDIOM.test(text) && !/\b(bachelor|master|b\.?s\.?|b\.?a\.?)\b/i.test(text))
      ) {
        if (!oneWay.has(at)) add('degree', quote(text));
        askedAt = Math.min(askedAt, DEGREE_LEVELS.find(([, re]) => re.test(text))?.[0] ?? 2);
      }
      // "Security clearance:" with "None" after it, or on the next line, asks for nothing.
      const none = /\bclearance(?: (?:level|required|requirements?|needed))?\W*$/i.test(text) && ANSWERED_NO.test(line.slice(line.lastIndexOf(text) + text.length).trim() || (lines[at + 1]?.text ?? ''));
      const firm = context !== 'preferred' || FIRMLY.test(text) || CLEARANCE_HEADING.test(lines[at - 1]?.text ?? '');
      if (CLEARANCE.test(text) && !none && !NO_CLEARANCE.test(text) && !CLEARANCE_MENTIONED.test(text) && firm && !PREFERRED.test(text)) add('clearance', quote(text));
      if (asksCitizenship(text, context !== 'preferred' || /\beligib|\brequire/i.test(lines[at - 1]?.text ?? ''))) {
        const residentsToo = takesResidents(text, line, lines.slice(at + 1, at + 6).map((l) => l.text).join(' '));
        // One sentence that takes citizens only settles it, whatever the export-law paragraph says.
        if (!residentsToo && found.get('citizenship')?.residentsToo) found.delete('citizenship');
        if (!found.has('citizenship')) found.set('citizenship', { kind: 'citizenship', evidence: quote(text), ...(residentsToo ? { residentsToo } : {}) });
      }
      if (opts.requiresSponsorship && NO_SPONSORSHIP.test(text)) add('sponsorship', quote(text));
      if (!aside && SUSPICIOUS.test(text)) add('suspicious', quote(text));
    }
  }
  // Asked last, and only of a posting that names a degree.
  if (found.has('degree') && (experienceStandsIn(lines) || workWillDoFor(lines) <= askedAt || orYearsFor(lines) <= askedAt || (askedAt === 1 && otherWaysIn(lines)))) found.delete('degree');
  return [...found.values()];
}

/** "Led by Dana Smith, MD, PhD, the lab studies…": who runs the place, not who is wanted. */
const PERSONS_DEGREE = /\b\p{Lu}\p{Ll}+ (?:\p{Lu}\.? )?\p{Lu}[\p{L}'’-]+, (?:M\.?D\.?,? )?Ph\.?\s?D\b\.?/gu;

/** "Baker College grants associate and bachelor's degrees", "home to 2,000 undergraduate and master's students". */
const SCHOOLS_OWN = /\bgrants?\b|\b(?:undergraduate|graduate|doctoral|master['’]s),? [^.]*\bstudents\b/i;

/** Degree levels a posting can ask for: 1 associate, 2 bachelor's, 3 master's, 4 doctorate. */
export type DegreeLevel = 1 | 2 | 3 | 4;
const DEGREE_LEVELS: Array<[DegreeLevel, RegExp]> = [
  [1, /\bassociate(['’]?s)?( degree| of (science|arts|applied science))|\bassociate(?=,? (or |and )?(an? )?(bachelor|baccalaureate|master))|\bassociate['’]s\b|\b(a\.?\s?a\.?s?|a\.?\s?s\.?)\s+degree\b/i],
  [2, /\bbachelor|\bbaccalaureate\b|\b(4|four)[- ]year (college |university )?degree\b|\bundergraduate degree\b|\b(bs|ba)\/(ba|bs)\b|\bbsn (is )?required\b|\b(bs|ba|bsn|b\.\s?s\.|b\.\s?a\.)(?=\s+(in|or|and\/or|degree)\b)|\b(bs|ba|bsn)\/(ms|ma|msn)\b|\b(bs|ba|bsc|b\.\s?s\.|b\.\s?a\.)(?=\s*[,/]\s*(and |or )?(bs|ba|ms|ma|msc|m\.|ph\.?\s?d|master|advanced|higher))/i],
  [3, /\bmaster(['’]s|s (is )?required(?! \w)|s degree|s? of (science|arts|engineering|business|social work|public|education|library|divinity))\b|(?<!\b(top|leading|pre) )\bmba\b(?! (program|student|candidate|intern|recruit|level|class|cohort|hire))|\bmsn\b|\b(ms|ma|m\.\s?s\.|m\.\s?a\.)(?=\s+(in|or|degree)\b)/i],
  [4, /\bph\.?\s?d\b(?! programs?\b)|(?<!\bjuris )\bdoctorate\b|\bdoctoral degree\b|\bdoctor of (philosophy|science)\b/i],
];

/** By federal law a classroom aide needs an associate degree, or 48 to 60 college credits, or a passed test: often three lines of a list. */
const COLLEGE_CREDITS = /\b(?:48|60|forty[- ]eight|sixty)\b[^.\n]{0,30}\b(?:credits?|semester|college)\b|\b(?:two|2) years of (?:study|college|higher education|post-?secondary)/i;
const AIDES_TEST = /\bpass(?:ed|es|ing|age)?\b[^.\n]{0,60}\b(?:para[- ]?(?:pro\w*|educat\w*|pathways)|instructional|workkeys|praxis)\b|\b(?:para[- ]?(?:pro\w*|educat\w*|pathways)|praxis|workkeys)\b[^.\n]{0,20}\b(?:test|exam\w*|assessment)|\bacademic assessment\b|\bexam\w* for para-?(?:pro|educat)/i;
const otherWaysIn = (lines: DescriptionLine[]) => lines.some(({ text }) => COLLEGE_CREDITS.test(text) || AIDES_TEST.test(text));
/** "An associate degree or 60 credits", and no test that would do instead: years of college, though no degree. */
export const asksCollegeCredits = (lines: DescriptionLine[]): boolean => lines.some(({ text }) => COLLEGE_CREDITS.test(text)) && !lines.some(({ text }) => AIDES_TEST.test(text)) && lines.some(({ text }) => DEGREE_LEVELS[0]![1].test(text));

/**
 * The lowest degree a posting firmly requires, or null when it can't be read: no degree named, only a bare
 * "degree" with no level, a preferred or "or equivalent experience" wording, or a posting that names none.
 * Sentences are judged one at a time like `findBlockers`; "Bachelor's or Master's" asks for the bachelor's, and
 * across sentences the lowest level wins, so a job is never counted as asking for more than it says. "Bachelor's or
 * equivalent experience" on one line and a master's on another: the master's can't be a must, so nothing is said. Nor is
 * it when any line says that experience may stand in for the degree.
 */
export function requiredDegree(lines: DescriptionLine[]): DegreeLevel | null {
  let best: DegreeLevel | null = null;
  let least = 5; // the lowest degree named anywhere, also where it is only one way in
  const oneWay = oneWayAmongOthers(lines);
  for (const [at, { text: line, context, ownPlus }] of lines.entries()) {
    for (const text of DEGREE.test(line) ? sentences(line) : []) {
      if (!NOT_A_DEGREE.test(text) && !SCHOOLS_OWN.test(text)) least = Math.min(least, DEGREE_LEVELS.find(([, re]) => re.test(text))?.[0] ?? 5);
    }
    // Under "Preferred" nothing is asked for. A line of the requirements that says "preferred" may mean only its extra.
    if (context === 'ignore' || (context === 'preferred' && !ownPlus) || oneWay.has(at)) continue;
    if (ownPlus && DEGREE_EQUIVALENT.test(line)) continue;
    let wished = false; // a sentence after "X is preferred" goes on about the wish
    let asks: DegreeLevel | null = null; // what this line asks for
    let read = 0;
    for (const text of sentences(line)) {
      const first = read++ === 0;
      if (NOT_A_DEGREE.test(text)) continue;
      const asked = text.replace(EXTRA_PREFERRED, ' ').replace(PERSONS_DEGREE, ' ');
      const named = DEGREE_LEVELS.filter(([, re]) => re.test(asked)).map(([lv]) => lv);
      // A student is asked for no finished degree, whatever else the posting names.
      if (named.length && APPLICANT_STUDIES.test(text)) return null;
      if (!first && /^\W*or\b/i.test(text)) {
        // "Bachelor's and 2 years; or 4 years in lieu of a degree": experience will do, so the line asks for no degree.
        if (!named.length && /\byears?\b|\bexperience\b|\bin lieu\b/i.test(text)) asks = null;
        // "Two years of college; or an associate degree": another way to meet something that is no degree.
        if (!named.length || asks === null) continue;
      }
      if (PREFERRED.test(asked)) wished = true;
      if (wished || STILL_STUDYING.test(text) || DEGREE_EQUIVALENT.test(asked) || DEGREE_NEGATED.test(asked)) continue;
      if (named.length && (asks === null || named[0]! < asks)) asks = named[0]!;
    }
    if (asks !== null && (best === null || asks < best)) best = asks;
  }
  if (best === 1 && otherWaysIn(lines)) return null;
  return best !== null && (least < best || workWillDoFor(lines) <= best || orYearsFor(lines) <= best || experienceStandsIn(lines)) ? null : best;
}

/** "Bachelor's degree in Finance or equivalent work experience": the choice in the degree's own sentence. "Or equivalent" alone may mean another degree. */
const DEGREE_OR_WORK =
  /\b(?:bachelor(?:['’]?s)?|degree|bs|ba|b\.s\.|b\.a\.|associate(?:['’]?s)?)(?![a-z])[^.;]*?(?:(?<!\d ?\+? ?)\bor|\/|\band ?\/ ?or)\)? ?\(?(?:an? |the |at least |a minimum of )?(?:\d+\+?(?: ?(?:-|–|to) ?\d+\+?)? years?['’]? (?:of )?)?(?:(?:equivalent|equal|comparable|relevant|related|similar|commensurate|practical|professional|work|industry|job|hands-on|real-world|technical|development|full-time|on-the-job|years? of|(?:combination|mix) of|education|training|and|or|\/|,|amount of|level of|in)\)? ?)*(?:equivalent|comparable|relevant|related|work|practical|professional|industry|hands-on|real-world|job|technical|development|years of|education and) experience\b/i;
/** Read last in such a sentence: "or related experience preferred", "plus related experience" ask for more, not less. */
const MORE_THAN_A_CHOICE = /\bexperience (?:is )?(?:preferred|a plus|desired)\b/i;
/** "Degree and 4 years of experience in energy trading or relevant experience", "12 years of military/professional experience": the choice is about the years. */
const KIND_OF_YEARS = /\b(?:and|with|plus)\b[^.;]{0,30}\byears?\b[^.;]*(?:\bor\b|\w\/\w)(?![^.;]*(?:\d|equivalent|combination))|\bif \w+ or more years\b/i;
const experienceWillDo = (sentence: string): boolean => DEGREE_OR_WORK.test(sentence) && !PREFERRED.test(sentence) && !MORE_THAN_A_CHOICE.test(sentence) && !KIND_OF_YEARS.test(sentence) && !NOT_A_WAY_IN.test(sentence);
/** The lowest degree that a line lets work experience stand in for ("Bachelor's degree or equivalent work experience"), or 5: another line may name the same degree alone. */
const workWillDoFor = (lines: DescriptionLine[]): number =>
  Math.min(
    5,
    ...lines
      .filter((l) => l.context !== 'ignore' && l.context !== 'preferred' && DEGREE.test(l.text))
      .flatMap((l) => sentences(l.text))
      .filter((s) => !NOT_A_DEGREE.test(s) && experienceWillDo(s))
      .flatMap((s) => DEGREE_LEVELS.find(([, re]) => re.test(s))?.[0] ?? []),
  );

/**
 * The posting names a degree and says in its own words that work experience will do instead. False when it firmly
 * asks for a degree all the same, and when it only wishes for one.
 */
export function takesExperience(lines: DescriptionLine[]): boolean {
  const said = lines.filter((l) => l.context !== 'ignore' && !(l.context === 'preferred' && !l.ownPlus) && DEGREE.test(l.text));
  if (!said.length || requiredDegree(lines) !== null) return false;
  const inOneSentence = said.some((l) => sentences(l.text.replace(/;(?=\s*\(?or\b)/gi, ',')).some((s) => experienceWillDo(s) && !NOT_A_DEGREE.test(s) && !APPLICANT_STUDIES.test(s)));
  return inOneSentence || orYearsFor(lines) < 5 || (said.some((l) => !PREFERRED.test(l.text)) && experienceStandsIn(lines));
}
