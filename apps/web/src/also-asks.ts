/**
 * What a posting asks for besides work and school, in a line people often reach only after filling in the form: a
 * driver's license, an age over 18, heavy lifting, another language, a car or tools of one's own, no tobacco, or the
 * employer's own faith. Said only where the posting makes it a condition.
 */
import { classifyLines } from '@applypilot/core/ranking/sections.ts';

const linesOf = (text: string) => text.split(/(?<=[.!?])\s+|\n+/);

/** "if required", "preferred", "may use", "not needed": no condition. */
const NO_MUST = /\b(?:if|when|whenever|where|unless|may|might|not|no|never|without|preferred|prefer|preferably|plus|either|ideally|recommended|helpful|desired|encouraged|optional|bonus|regardless|any|(?:using|operating|driv(?:e|ing)|use) (?:a|their|your)? ?(?:own|personal) (?:vehicle|car)s? must)\b/i;

const MUST = String.raw`\b(?:must|required to|needs? to|have to|expected to|you(?:['’]ll| will) need)\b`;
const CAR = String.raw`\b(?:own|personal|reliable|dependable|personally[- ]owned)[, ]+(?:(?:and|or|,|own|personal|reliable|dependable|insured|working|registered|legal|safe|vehicle|car|truck|pick-?up|van|suv)[,/ ]+){0,5}(?:vehicle|car|truck|van|suv|automobile)s?(?=\s*(?:$|[.,;:!)(&*–—-]|(?:and|to|that|which|for|with|is|are|as|in|at|on|valid|required|daily|during|while|capable|available|w\/)\b))`;
const OWN_CAR = new RegExp(String.raw`${MUST}[^.;]{0,90}${CAR}|${CAR}[^.;]{0,60}\b(?:required|a must|mandatory|necessary)\b|\b(?:required|requires)\b[^.;]{0,25}${CAR}`, 'i');
/** "a company or personal vehicle", "knowledge of the company truck": theirs will do. */
const THEIR_CAR = /\b(?:company|agency|fleet|employer|government|rental|state|city|county|district|center|clinic|school|program|work|service)(?:['’]s)?(?:[- ](?:owned|provided|issued|supplied))?(?: (?:or|and\/or|\/) (?:own|personal|private))? (?:vehicles?|cars?|trucks?|vans?)\b|-owned\b|\b(?:clients?|customers?|patients?|residents?)['’]s? (?:own |personal )?(?:vehicles?|cars?)\b|\bpublic trans/i;

const TOOLS_OF = String.raw`(?:own|personal|basic|hand|complete|full|general|mechanics?['’]?s?)`;
const OWN_TOOLS = new RegExp(
  String.raw`${MUST}[^.;]{0,25}\b(?:have|own|supply|provide|bring|furnish|possess)\b(?: (?:and|or|maintain|have|own|supply|provide|bring|your|their|his|her|his\/her|a|an|the|set|sets|of|necessary|required))*(?: ${TOOLS_OF})+(?: (?:${TOOLS_OF}|set|of|automotive|technician|industrial|power|trade|repair))* tools?\b|${MUST}[^.;]{0,25}\b(?:have|own|supply|provide|bring|use)\b[^.;,]{0,20}\b(?:own|personal)(?: [\w-]+){0,2} tools\b|\b(?:own|personal)(?: (?:hand|basic|automotive))* tools? (?:are |is )?(?:required|a must|mandatory)\b`,
  'i',
);

const NICOTINE = String.raw`(?:tobacco|nicotine|cotinine)`;
const NO_NICOTINE = new RegExp(
  [
    String.raw`\b(?:not (?:to )?hir(?:e|ing)|against hiring|(?:won['’]t|cannot|can['’]t) hire|refuse to hire|no longer hires?)\b[^.]{0,40}\b(?:(?:tobacco|nicotine)[^.]{0,20}users?|smokers|(?:who|that) (?:use|smoke))\b`,
    String.raw`\b(?:use|uses|using) (?:of )?${NICOTINE}[^.]{0,40}\b(?:will|are|is|can)(?: ?not|n['’]t) (?:be )?(?:considered|eligible|hired)\b`,
    String.raw`\bmust be (?:(?:a|an|drug|alcohol|tobacco|smoke|and|&|,)[-, ]*(?:free[-, ]*)?){0,5}(?:${NICOTINE}[- ]free|non-?smokers?|non-?${NICOTINE}(?: users?)?)\b`,
    String.raw`\bnon-?${NICOTINE} users? as a condition\b|\bnon-?smokers? only\b`,
    String.raw`\b(?:${NICOTINE})(?:[ /]+(?:and |or )?${NICOTINE})?(?: use)? (?:test|testing|screen|screening)\b[^.]{0,60}\b(?:hir\w+|pre-?employment|offers?|applicants?|candidates?|employment)\b`,
    String.raw`\b(?:applicants?|candidates?|pre-?employment|offers?|new hires?)\b[^.]{0,80}\b(?:${NICOTINE})(?:[ /]+(?:and |or )?${NICOTINE})?(?: use)? (?:test|testing|screen|screening)\b`,
  ].join('|'),
  'i',
);

const CREED = String.raw`statements? of (?:faith|belief)s?`;
const CHRIST = String.raw`(?:our lord )?(?:jesus(?: christ)?|christ|god)`;
const SAME_FAITH = new RegExp(
  [
    // "Only members of the Church who are worthy of a temple recommend qualify for employment"
    String.raw`\b(?:must|only|worthy|current|hold|be an?)\b[^.]{0,120}\btemple[- ](?:recommend|worthy|endowed)\b|^\W*(?:be an? )?(?:worthy |active |and )*member of the church of jesus christ of latter\b|\bmust be an? [^.]{0,30}\bmember of the church of jesus christ\b`,
    // "Agree with our Statement of Faith", "Signed statement of faith", "hire only candidates who agree with our Statement of Faith"
    String.raw`\b(?:agree\w*|affirm\w*|sign(?:ed|ing)?|adher\w+|subscribe\w*|align\w*|uphold\w*|abide|acknowledg\w*|conform\w*|accept\w*|believe in|embrace\w*|commit\w*)\b[^.]{0,110}\b${CREED}\b`,
    // "Must be a practicing Catholic", "All employees must be evangelical Christians"
    String.raw`\b(?:must|required to|all (?:employees|staff|applicants)|be) (?:be |are )?(?:an? )?(?:[\w-]+[, ]+(?:and )?){0,3}(?:christians?|catholics?|jews?|muslims?)\b(?! (?:school|education|organi[sz]ation|ministry|environment|values|worldview|college|university|charit\w+|faith-based|teacher|music|counsel\w+|leader|studies|church))`,
    // "Must have a personal relationship with Jesus Christ", "- Personal, growing relationship with Jesus Christ"
    String.raw`(?:^\W*|\b(?:must|have|has|having|maintains?|demonstrates?|possess(?:es)?|evidence of|essential that)\b[^.]{0,60})\b(?:an? )?(?:(?:personal|growing|vibrant|mature|thriving|active|strong|close|deep|genuine|authentic|vital|clear|and)[, ]+){1,4}relationship with ${CHRIST}\b`,
    // "Each employee must have a relationship with Jesus Christ", "applicants who profess a personal relationship with Jesus Christ"
    String.raw`\b(?:employees?|staff|applicants?|candidates?|you)\b[^.]{0,120}\b(?:must have|profess\w*) (?:an? )?(?:personal )?relationship with ${CHRIST}\b`,
    // "To be a genuine believer in the Lord Jesus Christ", "a member in good standing of a recognized Protestant, evangelical church"
    String.raw`^\W*(?:to |must |you (?:must |are ))?(?:be )?(?:an? )?(?:[\w-]+,? (?:and )?){0,3}believer in (?:the |our )?(?:lord )?(?:jesus|christ)\b|\b(?:must|required to|expected to)\b[^.]{0,60}\bbeliever in (?:the |our )?(?:lord )?(?:jesus|christ)\b`,
    String.raw`(?:^\W*(?:to |must )?(?:be )?(?:an? )?|\bbe an? )(?:active )?member in good standing (?:of|in|at|with) (?:[\w-]+,? ){0,6}church\b`,
    // "- Mature Christian, currently attending a local church", "- Ability to express an active Christian commitment"
    String.raw`^\W*(?:an? )?(?:mature|devout|committed|practicing|born[- ]again|active|professing) (?:christian|catholic)\b(?=\s*(?:$|[,.;]|who\b|with\b|in\b|and\b))|\bexpress an active christian commitment\b`,
    // "Active member of the church of Christ", "must be members of a local church"
    String.raw`^\W*(?:an? )?active (?:member|attend\w+) (?:of|in|at) (?:an? |the )?(?:[\w-]+ ){0,3}church\b`,
    String.raw`\b(?:must|required to|all applicants)\b[^.]{0,50}\b(?:active |committed )*(?:members?|attend(?:ers?|ing)?|involve\w*|participa\w+) (?:of|in|at) (?:an? |the |their )?(?:[\w-]+ ){0,3}church\b`,
  ].join('|'),
  'i',
);
/** What the place does for others, or for everyone: "help students grow in a personal relationship with Christ", "people of all faiths". */
const FOR_OTHERS = /\b(?:help\w*|lead(?:ing)? (?:others|people|students)|students?['’]? (?:to|grow|in)|every (?:person|child|student)|people (?:to|find|grow|of)|others (?:to|in)|children to|kids|guests|all faiths|any faith|faiths|disciple\w*|invit\w+|teach\w*|encourag\w+|regardless|without regard|read (?:our|the)|click|review)\b/i;

const LICENCE = String.raw`(?:(?:drivers?['’]?s?|driving|operator['’]?s?|chauffeur['’]?s?|cdl)(?: ?\((?:dl|cdl)\))? licen[sc]es?|cdl(?![- ]*(?:class )?(?:[ab]\b)?[- ]*(?:drivers?|jobs?|positions?|training|holders?|schools?|routes?|teams?|trucks?|owner|experience|local|regional|otr|students?|graduates?|recent)\b))`;
/** Words that only say which license: "a current, valid, unrestricted Class A Texas commercial". */
const KIND = String.raw`(?:(?:an?|the|your|and|or|&|current|currently|valid|active|unrestricted|unexpired|clean|good|full|state|u\.?s\.?|united|states|american|class|[a-e]|commercial|non-commercial|regular|issued|government|new|north|south|west|york|jersey|mexico|hampshire|carolina|dakota|virginia|\p{L}+)[,/ ]+)`;
const LICENSE = new RegExp(
  [
    // "- Valid driver's license", "Driver's License: required"
    String.raw`^\W*(?:requirements?:|qualifications?:|required:|licenses?:|other:|certifications?:)?\W*(?:(?:an?|current|currently|valid|active|unrestricted|unexpired|clean|full|in-state|state|class|[a-e]|commercial|and|&|,|/|\p{Lu}\p{L}+)[,/ ]+){0,7}${LICENCE}`,
    String.raw`\b(?:must|required?|requires|requirements?|need|needs|have|has|having|possess\w*|hold|holds|holding|maintain\w*)\b[^.;]{0,90}\b${LICENCE}`,
    String.raw`\b${LICENCE}\b[^.;]{0,60}\b(?:required|is a must|mandatory|necessary)\b`,
    // "Reliable transportation and a valid driver's license"
    String.raw`^\W*(?:reliable|dependable|own|clean|good|auto|proof|high school|at least|minimum|ability to)\b[^.;]{0,90}\bvalid ${KIND}{0,4}${LICENCE}`,
  ].join('|'),
  'iu',
);
/** "Valid driver's license required, CDL preferred": the wish is for the second one. */
const CDL_WISHED = /[,;(–—-]\s*(?:and |but |with |an? |valid |class [ab] )*(?:cdl|commercial (?:driver['’]?s? )?licen[sc]e)\b[^.;,()]{0,40}\b(?:preferred|a plus|desired|desirable|helpful|beneficial)\b\)?/gi;
/** Not asked of everyone who applies, or not about the applicant's own license. */
const LICENSE_MAYBE = /\b(?:(?:acquire|qualify for|interest in)(?=[^.;]{0,70}\b(?:licen|cdl|obtain))|supports employees|prefered|persons holding|w\/i|if|when|whenever|where(?! (?:employed|you live))|unless(?! otherwise)|may|might|preferred|prefer|preferably|a plus|either|ideally|recommended|helpful|desired|desirable|encouraged|optional|bonus|some|certain|depending|only|obtain|able to get|training|trainees?|protection|numbers?|copy|photo|passport or|social security|identification|identity|proof of identity|screening|checks?|verif\w+|i-9|uk|clients?|customers?|patients?|residents?|visitors?|students?|issu(?:e|es|ing)|appl(?:y|ies|ications?) for|suspended licen|expedite|upload|bring|radiation|forklift operator|(?:systems?|plant|treatment|water|crane|equipment) operators?|dependent|track(?:s|ing)?|document|expir\w+|equipment|medical eligibility|conclusion|willing to|additional comp\w+|preferable|eligible to drive|quebec)\b|\bwithin [^.;]{1,25}\b(?:days|months)\b|\blicen[sc]es?,?(?: \([^)]*\),?)? (?:(?:and\/)?or (?!cdl|commercial)|forklift)|\b(?:no|not|without|non)\b[^.;,]{0,25}\b(?:licen[sc]e|cdl\b)|\b(?:licen[sc]e|cdl)\b[^.;,]{0,20}\b(?:not|isn['’]t)\b/i;
const FOR_TRUCKS = /\b(?<!licen[sc]e or (?:a )?)(?:cdl|commercial (?:motor )?(?:vehicle )?(?:drivers?|driving(?= licen)|operator)|class (?:a|b)\b(?! (?:or|and|\/) (?:class )?c\b))/i;

const YEARS_OLD = String.raw`(?:\s?\+)?\s?(?:\(\d\d\+?\)\s?)?(?:(?:years?|yrs?)['’]?(?: \+| or more)?\s(?:of age|old)|(?:(?:years?|yrs?)['’]?\s(?:of age |old )?)?(?:or|and) (?:older|over|above)|(?:years?|yrs?)?(?=\s*(?:$|[.,;]|and\b)))`;
const AN_AGE = String.raw`\(?(19|2[0-9]|twenty[- ]one)\)?`;
const LEAST = String.raw`(?:at least |a minimum(?: age)? of |the minimum age of |minimum(?: age)?(?: of)? |a minimum |over |the age of |no younger than |not less than )*`;
const AGE = new RegExp(
  [
    String.raw`\b(?:must|shall|required to|requires (?:applicants?|you|employees) to|you(?:['’]ll| will)? need to) (?:all )?(?:be|have reached) ${LEAST}${AN_AGE}${YEARS_OLD}`,
    String.raw`^\W*(?:(?:requirements?|qualifications?|age)\b[^:]{0,20}: ?)?(?:you are |you['’]re |are |be )?(?:at least |a minimum of |minimum(?: age)?(?: of)?:? |age |over |not less than )${LEAST}${AN_AGE}${YEARS_OLD}`,
    String.raw`^\W*(?:you are |you['’]re |are |be )?${AN_AGE}\s?\+?\s?(?:years?|yrs?) (?:of age|old)(?: (?:or|and) (?:older|over|above)| minimum| required|\W*$)`,
    // "Minimum age requirement is 21."
    String.raw`\bminimum age(?: requirement)?(?: is| of|:)+ ${LEAST}${AN_AGE}\b(?!\s*(?:%|days|hours|months))`,
    String.raw`\b(?:license|licence|record|background check|diploma|ged|insurance)[, ]+(?:and )?(?:(?:must )?be )?(?:at least |a minimum of )${AN_AGE}${YEARS_OLD}`,
  ].join('|'),
  'i',
);
/** "To operate a company vehicle", "for armed roles", "for any position that serves alcohol": some of the work, not the job. */
const AGE_MAYBE = /\b(?:if|when|whenever|where|unless|may|might|preferred(?! (?:qualif|cert))|^\W*preferred|preferably|a plus|ideally|some|certain|applicable positions|staff person|any (?:position|role)|depending|(?:in order )?to (?:operate|drive|serve|sell|pour|handle|work|rent|participate|enroll|enrol)|for (?:armed|driving|overnight|bar)|interstate|federal law|401\w*|benefits?|guests?|customers?|residents?|clients (?:must|are|who)|patients|visitors|players|participants|members|contestants|passengers|drivers? must|individuals who|adults|children|commercial (?:motor )?vehicle|employees who|anyone who|in lieu|(?:years?|yrs?) (?:of )?(?:\w+ ){0,3}experience in)\b/i;

const HEAVY = 50;
const LIFTS = /\b(?:lift(?:s|ing|ed)?|carry(?:ing)?|carries)\b/i;
const WEIGHT = /(?<![\d,.$])(\d{2,3})\s?\+?\s?(?:(?:-|–|—|to|and)\s?(\d{2,3})\s?\+?\s?)?(?:lbs?|pounds?|#)(?![a-z])/gi;
const LIFT_MAYBE = /<|\b(?:if|when(?! needed| necessary)|whenever|where|unless|may|might|not|no|never|preferred|a plus|optional|some positions|certain|depending|assist(?:ed|ance|ing)|team[- ]?lift\w*|two[- ]person|less than|under|below|force|equipment to|devices?|hoists?|cranes?|forklifts?|capacity|using|utilizing (?:\w+ )?equipment)\b/i;
/** Said of everyone, and no condition: "with or without reasonable accommodation", "without assistance", "or more if required". */
const LIFT_ASIDES = /\(?\b(?:(?:with (?:or|and\/or) without|with|without)(?: (?:a|any))? (?:reasonable )?accommodations?|(?:with (?:or|and\/or) )?without assistance)\b\)?|(?:,|;|\band\b|\()[^,;()]{0,40}\d ?(?:lbs?\.?|pounds),? with (?:\w+ )?assist[^,;)]*\)?|\bor more if (?:required|needed)\b|\b(?:as|if|when) (?:needed|necessary|required)\b/gi;

const TONGUES = 'Spanish|Mandarin|Cantonese|Chinese|Vietnamese|Korean|Russian|Portuguese|French|Haitian Creole|Creole|Arabic|Tagalog|Japanese|German|Italian|Polish|Ukrainian|Hindi|Punjabi|Farsi|Somali|Hmong|Burmese|Swahili|Nepali|Armenian|Hebrew|Yiddish|Greek|Turkish|Thai|Urdu|Bengali|Gujarati|Dari|Pashto|Kinyarwanda|American Sign Language|ASL';
const TONGUE = new RegExp(String.raw`\b(?:${TONGUES})\b`, 'g');
const T = String.raw`(?:${TONGUES}|SPANISH|spanish)`;
const A_TONGUE = new RegExp(T);
const SPEAKS = String.raw`(?:[Bb]i-?\s?[Ll]ingual|BILINGUAL|[Ff]luent|[Ff]luency|FLUENT|[Pp]roficien\w+|[Nn]ative|[Cc]onversational)`;
const SPEAK = new RegExp(
  [
    // "- Bilingual (English/Spanish)", "- Fully fluent in Spanish and English", "- Spanish fluency", "- Spanish (required)"
    String.raw`^\W*(?:(?:[Mm]ust|[Aa]re you|[Yy]ou are|[Yy]ou['’]re|[Bb]e|[Ff]ully|[Hh]ave|[Bb]oth|[Rr]equired|[Ll]anguages?|[Qq]ualifications|[Rr]equirements)\b[:, ]*)*${SPEAKS}\b[^.;]{0,60}\b${T}\b`,
    String.raw`^\W*(?:English(?: ?(?:/|and|&) ?))?${T}(?: ?(?:/|and|&) ?English)?(?: language)? (?:${SPEAKS}|\(?required|speak(?:er|ing) (?:is )?required)`,
    String.raw`\b(?:[Mm]ust|MUST|[Nn]eeds? to|[Rr]equire[sd]?|[Cc]an|[Aa]ble to|[Aa]bility to)\b[^.;]{0,50}\b(?:${SPEAKS}|speak|read|write|communicate)\b[^.;]{0,50}\b${T}\b`,
    String.raw`\b(?:${SPEAKS}|[Ss]peak\w*|language)\b[^.;]{0,60}\b${T}\b[^.;]{0,50}\b(?:required|mandatory|essential|a must)\b`,
    String.raw`\b${T}\b[^.;]{0,40}\b(?:${SPEAKS}|[Ss]peak\w*|language)\b[^.;]{0,30}\b(?:required|mandatory|essential|a must)\b`,
    String.raw`\b[Dd]o you speak (?:both |fluent )?(?:English and )?${T}\b`,
  ].join('|'),
);
const SPEAK_MAYBE = /\b(?:if|when|where|unless|may|might|not|no|never|plus|preferred|prefer|preferably|preference|ideally|recommended|helpful|desired|desirable|desirably|nice|encouraged|optional|bonus|advantage\w*|asset|beneficial|valued?|welcome|either|some|certain|additional|extra|premium|incentives?|differential|stipend|compensat\w+|lessons?|classes|learn|teach\w*|poster|quebec|accommodat\w+|interpreters?|other languages?|another language|second language|one of|or more|cuisine|food|cars|vehicles|imports|pastry|cooking|agency|open to|growing)\b|\+(?!\w)/i;

export type Ask = 'license' | 'cdl' | `age ${number}` | `lift ${number}` | `speak ${string}` | 'car' | 'tools' | 'nicotine' | 'faith';
const LABELS: Record<string, string> = {
  license: 'A driver’s license',
  cdl: 'A commercial driver’s license (CDL)',
  car: 'Your own car',
  tools: 'Your own tools',
  nicotine: 'No tobacco or nicotine',
  faith: 'Sharing the employer’s faith',
};
export function askLabel(ask: Ask): string {
  const [kind, ...rest] = ask.split(' ');
  const what = rest.join(' ');
  return LABELS[kind!] ?? (kind === 'age' ? `Being ${what} or older` : kind === 'lift' ? `Lifting ${what} lbs` : `Speaking ${what}`);
}

/** The languages other than English a line names, "Spanish" or "Spanish or Portuguese"; nothing when it leaves a longer choice. */
function tongues(line: string): string {
  const all = [...new Set((line.replace(/\b(?:SPANISH|spanish)\b/g, 'Spanish').match(TONGUE) ?? []).map((t) => (t === 'ASL' ? 'American Sign Language' : t)))];
  const named = all.filter((t) => !(t === 'Chinese' && all.some((x) => x === 'Mandarin' || x === 'Cantonese')) && !(t === 'Creole' && all.includes('Haitian Creole')));
  if (named.length === 1) return named[0]!;
  return named.length === 2 && new RegExp(String.raw`${named[0]}\W*(?:or|/|and/or)\W*${named[1]}`).test(line) ? named.join(' or ') : '';
}

/** The weight to lift, and whether only now and then. */
function weight(line: string): { lbs: number; seldom: boolean } | null {
  const said = line.replace(LIFT_ASIDES, ' ');
  if (LIFT_MAYBE.test(said) || !LIFTS.test(said)) return null;
  let best: { lbs: number; seldom: boolean } | null = null;
  for (const m of said.matchAll(WEIGHT)) {
    const before = said.slice(0, m.index);
    // "Lift 25 lbs and push carts of 300 lbs": only what comes after "lift" or "carry" is lifted.
    const verb = before.match(/\b(?:lift|carr|push|pull|drag|roll|weigh(?:s|ed)? (?:between|at least|over)|ladder|body|climb)\w*/gi)?.at(-1);
    if (!verb || !(/^(?:lift|carr)/i.test(verb) || (/^(?:push|pull)/i.test(verb) && /\b(?:lift|carry)\w*(?:[,/ ]+(?:and|or|carry|move|push|pull|lift|drag|and\/or)\w*)*[,/ ]+(?:and |or )?(?:push|pull)\w*[^;\d]*$/i.test(before)))) continue;
    // "Lift up to 50 pounds and safely handle animals up to 130 pounds": held, not lifted. "Lift and handle 50 pounds" is one act.
    if (/\d[^;]*\b(?:handl|restrain)\w*(?![^;]*\b(?:lift|carr))/i.test(before)) continue;
    const lbs = Math.max(Number(m[1]), Number(m[2] ?? 0));
    if (lbs < HEAVY || lbs > 150) continue;
    // "Occasionally up to 100 lbs", "50 pounds regularly and up to 100 pounds occasionally".
    const seldom = /\boccasional(?:ly)?\b[^,;]*$/i.test(before) || /^(?:\.|or (?:less|more)|on|an|\s)*\boccasional(?:ly)?\b(?![^.;]{0,45}\d)/i.test(said.slice(m.index + m[0].length));
    if (!best || (best.seldom && !seldom) || (best.seldom === seldom && lbs > best.lbs)) best = { lbs, seldom };
  }
  return best;
}

/** "Assistant Store Manager, 21+", "Bartender (must be 21 or older)". */
const AGE_IN_TITLE = /(?:^|[\s(,–-])(19|21)(?:\s?\+(?=\s*(?:$|[),–-]))| (?:years? )?(?:and|or) (?:older|over|up)\b| years of age\b)/i;

export function alsoAsks(text: string, title = ''): Ask[] {
  const out = new Set<Ask>();
  let age = Number(AGE_IN_TITLE.exec(title)?.[1] ?? 0);
  let lift: ReturnType<typeof weight> = null;
  const speaks = new Set<string>();
  // A line under "Preferred qualifications" is a wish, even when it doesn't say so itself.
  const under = new Map(classifyLines(text).map((l) => [l.text, l.ownPlus ? 'other' : l.context]));
  for (const whole of text.split('\n')) {
    const context = under.get(whole.trim());
    const wish = context === 'preferred';
    for (const line of linesOf(whole)) {
      if (line.length > 600) continue;
      // Nobody lifts by preference, but the list of wishes often runs on into the physical side of the work.
      if (/\d ?\+? ?(?:lb|pound|#)/i.test(line)) {
        const w = weight(line);
        if (w && (!lift || (lift.seldom && !w.seldom) || (lift.seldom === w.seldom && w.lbs > lift.lbs))) lift = w;
      }
      if (wish && !/\b(?:must|required)\b/i.test(line)) continue;
      if (/\b(?:vehicle|car|truck|van|suv|automobile)s?\b/i.test(line) && !NO_MUST.test(line) && !THEIR_CAR.test(line) && OWN_CAR.test(line)) out.add('car');
      if (/\btools?\b/i.test(line) && !NO_MUST.test(line) && OWN_TOOLS.test(line)) out.add('tools');
      if (/\b(?:non-?)?(?:tobacco|nicotine|cotinine|smok)/i.test(line) && !/\bnot (?:included|required|part)\b/i.test(line) && NO_NICOTINE.test(line)) out.add('nicotine');
      if (/\b(?:faith|beliefs?|temple|church|christ|christians?|jesus|catholics?|god|jews?|muslims?)\b/i.test(line) && !/\b(?:preferred|preference|not required|not be required|not necessary|need not|needn['’]t|embody|role model|character traits|intellectual tradition|(?:or|and) (?:one who|someone|be (?!an? (?:active )?member))|a plus|regardless)\b/i.test(line) && !FOR_OTHERS.test(line) && SAME_FAITH.test(line)) out.add('faith');
      if (/licen[sc]e|\bcdl\b/i.test(line)) {
        const first = line.replace(CDL_WISHED, ' ');
        if (!LICENSE_MAYBE.test(first) && LICENSE.test(first)) out.add(FOR_TRUCKS.test(first) ? 'cdl' : 'license');
      }
      if (context !== 'ignore' && /\b(?:19|2\d|twenty)/i.test(line) && !AGE_MAYBE.test(line)) {
        const said = AGE.exec(line)?.slice(1).find(Boolean);
        if (said) age = Math.max(age, Number(said) || 21);
      }
      if (A_TONGUE.test(line) && !SPEAK_MAYBE.test(line) && SPEAK.test(line)) {
        const said = tongues(line);
        if (said) speaks.add(said);
      }
    }
  }
  const has = (a: Ask) => (out.has(a) ? [a] : []);
  return [
    ...(out.has('cdl') ? has('cdl') : has('license')),
    ...has('car'),
    ...has('tools'),
    ...(age ? [`age ${age}` as const] : []),
    ...(lift ? [`lift ${lift.lbs}` as const] : []),
    // Two lines that name different languages leave it open which one is meant.
    ...(speaks.size === 1 ? [`speak ${[...speaks][0]!}` as const] : []),
    ...has('nicotine'),
    ...has('faith'),
  ];
}
