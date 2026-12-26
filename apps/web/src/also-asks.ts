/**
 * What a posting asks for besides work and school, in a line people often reach only after filling in the form: a car
 * or tools of one's own, no tobacco, or the employer's own faith. Said only where the posting makes it a condition.
 */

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

export type Ask = 'car' | 'tools' | 'nicotine' | 'faith';
export const ASK_LABELS: Record<Ask, string> = {
  car: 'Your own car',
  tools: 'Your own tools',
  nicotine: 'No tobacco or nicotine',
  faith: 'Sharing the employer’s faith',
};

export function alsoAsks(text: string): Ask[] {
  const out = new Set<Ask>();
  for (const line of linesOf(text)) {
    if (line.length > 600) continue;
    if (/\b(?:vehicle|car|truck|van|suv|automobile)s?\b/i.test(line) && !NO_MUST.test(line) && !THEIR_CAR.test(line) && OWN_CAR.test(line)) out.add('car');
    if (/\btools?\b/i.test(line) && !NO_MUST.test(line) && OWN_TOOLS.test(line)) out.add('tools');
    if (/\b(?:non-?)?(?:tobacco|nicotine|cotinine|smok)/i.test(line) && !/\bnot (?:included|required|part)\b/i.test(line) && NO_NICOTINE.test(line)) out.add('nicotine');
    if (/\b(?:faith|beliefs?|temple|church|christ|christians?|jesus|catholics?|god|jews?|muslims?)\b/i.test(line) && !/\b(?:preferred|preference|not required|not be required|not necessary|need not|needn['’]t|embody|role model|character traits|intellectual tradition|(?:or|and) (?:one who|someone|be )|a plus|regardless)\b/i.test(line) && !FOR_OTHERS.test(line) && SAME_FAITH.test(line)) out.add('faith');
  }
  return (Object.keys(ASK_LABELS) as Ask[]).filter((a) => out.has(a));
}
