/**
 * Full-time, part-time, or contract / temporary: only as the company says it, in its job board's own field or in the
 * posting's words. A posting that says nothing gives nothing.
 */
export interface WorkType {
  full: boolean;
  part: boolean;
  contract: boolean;
}

const FULL = /\bfull[-_ ]?time|\bfull-or-part|\bfull-?,? (?:and|or|&|to) part[- ]?time|\bfull ?\/ ?part[- ]?time/i;
const PART = /\bpart[-_ ]?time|\bfull-or-part|\bper[-_ ]?diem\b|\bprn\b|\bminijob\b/i;
const CONTRACT = /\b(contract(or|ed)?|temporary|temp|freelancer?|1099|seasonal)\b|\bfixed[-_ ]?term/i;

/** "Full-time, Direct W2 - [Not open to C2C or 1099]", "Permanent, not temporary": what the job isn't. */
const NO_CONTRACT = /\b(?:no|not|non)\b[ -]*(?:(?:open|available|accepting|eligible|an?|to|for|any|c2c|corp[- ]to[- ]corp|or|and)\b[ ,/]*){0,6}(?:contract(?:ors?|ing)?|temporary|temp|1099|freelance|seasonal)\b/gi;

/** "Full-time (contingent upon contract award)", "Prime Contractor Employee", "260-day contract": the employer's contract, or a year's work days. */
const NOT_THE_TERM = /\bcontingent (?:up)?on (?:\w+ ){0,2}contract\b|\b(?:prime|federal|government|defense) contractor\b|\bemployment contract\b|\b\d{3}[- ]day contract\b/gi;
/** "☒ Full-Time ☐ Part-Time ☐ Contractor": only the ticked one is said. */
const UNTICKED = /[☐□][^☐□☒☑]*/g;

const wordsIn = (line: string): WorkType | null => {
  const value = /[☒☑]/.test(line) ? line.replace(UNTICKED, ' ') : line;
  const t = { full: FULL.test(value), part: PART.test(value), contract: CONTRACT.test(value.replace(/_/g, ' ').replace(NO_CONTRACT, ' ').replace(NOT_THE_TERM, ' ')) };
  return t.full || t.part || t.contract ? t : null;
};

/** What a job board's own "employment type" field says: "PartTime", "fulltime_fixed_term", "Regular Full-Time". */
export const typeFromField = (value: string | null | undefined): WorkType | null => (value ? wordsIn(value) : null);

/** "Full-time MBA Program": the program, not the hours. */
const PROGRAM = /\b(?:full|part)[-_ ]?time (?:mba|program|students?(?!\s+[-–—])|faculty (?:recruit|develop))/gi;
const SHIFT = '(?:[Dd]ays?|DAYS?|[Nn]ights?|NIGHTS?|[Ee]venings?|EVENINGS?|[Ww]eekends?|WEEKENDS?)';
/** "Security Officer - Evenings - FT", "RN NICU PT Days", "Cashier (FT/PT)". Not "FT Worth". */
const FT = new RegExp(String.raw`^\W*FT\b(?! (?:W|Worth)\b)|\bFT\s*(?:[/\\&]|or|and)\s*PT\b|\bPT\s*(?:[/\\&]|or|and)\s*FT\b|[-–—,(/|]\s*FT\b(?!\.)(?=\s*(?:$|[-–—,()/|]|${SHIFT}\b))|\bFT ${SHIFT}\b|(?<!\d\s?)\bFT\W*$`);
const PT = new RegExp(String.raw`\bFT\s*(?:[/\\&]|or|and)\s*PT\b|\bPT\s*(?:[/\\&]|or|and)\s*FT\b|\bPT ${SHIFT}\b`);
/** "Product Demonstrator PT", "CNA - PT": part time at the end of a title that names other work than a physical therapist's. */
const PT_AT_END = /\bPT\W*$/;
const NOT_A_THERAPIST =
  /\b(?:associate|demonstrator|cleaner|cashier|driver|assistant|custodian|nurse|rn|lpn|lvn|cna|hygienist|instructor|server|cook|clerk|officer|guard|attendant|tech(?:nician)?|worker|coordinator|aide|stocker|teller|barista|merchandiser|operator|framing|framer|switcher|handler|porter|janitor\w*|housekeep\w+|dietitian|pharmacist|advisor|receptionist|secretary|host(?:ess)?|crew|team member|ambassador|teacher|caregiver|courier|representative|bartender|busser|dishwasher|sales|store|warehouse|operations|monitor|bookkeeper|concierge|specialist|phlebotomist|paramedic|emt|budtender|crewmember|key ?holder|shopper|agent|educator|dealer|monitors|organizer)\b/i;
/** Full or part time as the title says it: "Ophthalmic Technician, Part-Time", "RN - PRN Nights". */
export function typeFromTitle(title: string): WorkType | null {
  const t = title.replace(PROGRAM, ' ');
  const full = FULL.test(t) || FT.test(t);
  // "PT" is also a physical therapist.
  const part = PART.test(t) || ((PT.test(t) || (PT_AT_END.test(t) && NOT_A_THERAPIST.test(t) && !/\b(?:clinic|home health|outpatient|inpatient|ortho\w*|OT|SLP)\b/i.test(t))) && !/therap|rehab|\bPTA\b/i.test(t));
  return full || part ? { full, part, contract: false } : null;
}

/** Someone who hires for, or works on, such jobs: "Recruiter, Seasonal Hiring", "Temporary Staffing Manager", "Temporary Structures Engineer". */
const NOT_TEMPORARY = /\b(?:temporary|seasonal|temp) (?:(?:&|and) early|(?:staffing|labor|help(?! pool)|hiring|products?|merchand\w*(?! associate)|inventory(?! (?:runner|associate|specialist|clerk))|planner|buyer|decor|structures?|power|works|traffic|housing|exhibit\w*(?! assistant)|protection|assistance|heat\w*|cooling|fenc\w*|controls?|services|employment|store manager|disability)\b)|\bpermanent contract\b/i;
/** Work on contracts, not work by contract: "Contract Specialist", "Grant and Contract Administrator", "Contract Manufacturing Engineer". */
const ABOUT_CONTRACTS =
  /\bcontract (?:&|(?:and|or|specialist|manager|management|administrat\w+|admin|analyst|negotiat\w+|coordinator|officer|compliance|operations|associate|director|lead|supervisor|clerk|support|review\w*|pricing|billing|close-?out|logistics|law|manufactur\w+|sales|furniture|packag\w+|research|security|cleaning|drilling|services?|processor|development|lifecycle|performance|data|surety|glazing|flooring|interiors?|carpet|renewals?|execution|strategy|drafter|auditor|representative|advisor|liaison|planner|governance|oversight|monitor\w*|labor|staffing|vehicles?|food|dining|logistics|pharma\w*|assembly|rate|award|types?|change|formation|terms|language|database|systems?|intake|desk|team|department|model\w*|portfolio|exp\w*|instructors?)\b)|\b(?:government|govt|federal|grants?|sub|procurement|purchasing|commercial|vendor|supplier|customer|client|payer|payor|provider|managed care|union|labor|sales|legal|construction|defense|dod|gsa|it|service) (?:and |& )?contract\b/i;
/** The job itself ends: "Avionics Technician (Contract)", "Seasonal Driver", "Temp Bellperson", "Contract Software Engineer". Not "High-Temp Composites". */
const TEMPORARY =
  /\btemporary\b|\bseasonal\b|\bfreelance\b|\b1099\b|\bcontract\b|\bindependent[- ]contractors?\b|\((?:[^)]*\W)?contractor(?:\W[^)]*)?\)|[-–—|,:/]\s*contractor\s*(?:$|[-–—|,(/])|(?<!\bgeneral )\bcontractor\W*$|\btemp[- ]to[- ](?:hire|perm\w*)\b|^\W*temp\b(?!erature| control| sensor)|(?<!\b(?:high|low|hi|room)[- ])\btemp\b(?=\.?\s*(?:$|[-–—|,(/)]|(?:hourly|pool|worker|position|role|assignment|staff|employee|help|co-?ops?|ft|pt|full|part)\b))|\bfixed[- ]term\b|\blong[- ]?term (?:(?!care\b)[\w/&]+ ){0,3}?sub(?:s|stitut\w+)?\b|\b(?:leave|maternity|parental) (?:leave )?(?:replacement|cover(?:age)?)\b/i;
export const isTemporary = (title: string): boolean => TEMPORARY.test(title) && !NOT_TEMPORARY.test(title) && !(ABOUT_CONTRACTS.test(title) && !/\b(?:temporary|seasonal|freelance|1099|fixed[- ]term|temp)\b|\(contract\)|\bcontract\W*$/i.test(title.replace(ABOUT_CONTRACTS, ' ')));

/** "Job Type: Part-time", "Employment Status - PRN": a line that names the type. */
const TYPE_LINE = /^[^\p{L}\n]{0,6}(?:job|employment|position|work|role|engagement|assignment|FLSA)[ /]*(?:types?|status|classification|category)\s*(?::|-|–|\n)\s*([^\n]{2,70})/gimu;
/** "Schedule: Part-time (weekends)": hours, so only full and part are read from it ("Schedule: contract hours vary"). */
const HOURS_LINE = /^[^\p{L}\n]{0,6}(?:work )?(?:schedule|hours|shift|status|type)(?:\/shift)?\s*(?::|-|–)\s*([^\n]{2,70})/gimu;
/** "This is a flexible, part-time position", "This role is part time". */
const SAYS = /(?<!\bif )\bthis(?: position| role| job| opportunity)? is (?:an? |for an? )?(?!not\b)((?:(?!not\b)[\w-]+,? ){0,4}?(?:full|part)[- ]time\b(?:(?: or |\/|, )(?:full|part)[- ]time\b)?)/i;
/** "seeking a Part-Time Dental Assistant": read only when the posting never says full-time. */
const HIRING_PART = /\b(?:hiring|seeking|looking for|searching for|join us as|to fill|filling)(?: (?:an?|our|this|multiple|several))?(?: [\w-]+,?){0,2} part[- ]time\b/i;

/** "The base salary range for this full-time position is", "As a part-time Brand Ambassador, you": read only where nothing says it outright. */
const IN_PASSING = /\bthis (?:(?!is\b|not\b)[\w-]+,? ){0,2}?((?:full|part)[- ]time) (?:(?!and\b|or\b|employ|team)[\w-]+,? ){0,2}?(?:position|role|job|opportunity)\b|\bas (?:an?|the|our) ((?:full|part)[- ]time) (?!employee|team member|associate,? you (?:may|will) be eligible|and\b|or\b|equivalent)(?=[^.\n]{3,60}\b(?:you|will)\b)/gi;
/** "This is a full-time seasonal position", "This W2 contract role": the job itself ends. */
const ENDS =
  /\bthis (?:(?:position|role|job|opportunity|assignment) )?(?:is )?(?:an? |for an? )?(?:(?!not\b|no\b)[\w-]+,? ){0,4}?(?:(?:temporary|seasonal|fixed[- ]term|freelance)(?:,? (?!workers?|staff|employees?|help|agenc|associates?|assistance|labor|contractors|relocation)[\w-]+){0,2}?|contract(?:[- ]to[- ](?:hire|perm))?) (?:position|role|job|assignment|opportunity|engagement)\b|\bthis (?:position|role|job|opportunity) is (?:temporary|seasonal|contract[- ]to[- ]hire)\b|\b(?:seeking|hiring|looking for)(?: an?)? (?:[\w-]+,? ){0,2}?(?:temporary|seasonal) (?!workers?\b|staff|labor|help|hiring|housing|structures?|work\b|employment)(?=[a-z]+[^.\n]{0,60}\b(?:for|to|who)\b)/i;
/** "a permanent role, not temporary", "if this were a contract role", "seasonal hours vary". */
const NOT_ENDS = /\b(?:not|n['’]t|never|if|non|permanent|year[- ]round|regular|previous|former|may become|in[- ]training)\b/i;
const endsByText = (text: string): boolean => {
  const m = ENDS.exec(text);
  return !!m && !NOT_ENDS.test(m[0]) && !NOT_ENDS.test(/[^.\n]*$/.exec(text.slice(Math.max(0, m.index - 40), m.index))![0]);
};

/** The line our reader puts first from a job page's own data on JazzHR, Breezy and iSolved: "Job type: full-time". */
const BOARD_LINE = /^Job type: [a-z-]+(?:, [a-z-]+)*$\n?/m;
const boardLine = (text: string) => BOARD_LINE.exec(text.slice(0, 200));
const withoutBoardLine = (text: string): string => {
  const line = boardLine(text);
  return line ? text.slice(0, line.index) + text.slice(line.index + line[0].length) : text;
};

/**
 * Full or part time, and contract, for one job. The title is about this one job, so it decides; then the hours the
 * posting's own text states; then the board's field, which employers often leave at its default.
 */
export function workTypeOf(title: string, field: string | null | undefined, text: string): WorkType | null {
  const own = withoutBoardLine(text);
  const said = typeStated(own);
  const board = typeFromField(field) ?? typeFromField(boardLine(text)?.[0]);
  // A board that names both was filled in on purpose.
  const stated = said && (said.full || said.part) && !(board?.full && board.part) ? { ...said, contract: said.contract || (board?.contract ?? false) } : ((partOnly(own) && board?.full && !board.part ? { ...board, full: false, part: true } : board) ?? said ?? typeFromText(own));
  const titled = typeFromTitle(title);
  const both = !titled && !(stated?.full && stated.part) && takesBoth(own);
  const type = both ? { full: true, part: true, contract: stated?.contract ?? false } : titled ? { ...titled, contract: stated?.contract ?? false } : stated;
  return !type?.contract && endsByText(own) ? { full: type?.full ?? false, part: type?.part ?? false, contract: true } : type;
}

/** A text that says "part-time" of the job and "full-time" nowhere: the board's "full-time" is what its form starts with. */
function partOnly(text: string): boolean {
  if (!/\bpart[- ]time\b/i.test(text) || FULL.test(text) || /\b(?:FT|forty|40 hours)\b/.test(text)) return false;
  const t = typeFromText(text);
  return !!t?.part && !t.full;
}

/** A posting's text without a first line "Job type: full-time" that its title or its own words contradict. */
export function withoutWrongType(title: string, field: string | null | undefined, text: string): string {
  const line = boardLine(text);
  if (!line) return text;
  const [says, is] = [typeFromField(line[0]), workTypeOf(title, field, text)];
  return says && is && (is.full || is.part) && ((says.full && !is.full) || (says.part && !is.part)) ? withoutBoardLine(text) : text;
}

const OR = String.raw`(?: ?\/ ?|,? (?:and\/or|and|or|&) |, )`;
const PRN_FIRST = String.raw`(?:(?:PRN|per[- ]diem|on[- ]call)${OR})?`;
const FULL_AND_PART = String.raw`${PRN_FIRST}(?:full(?:[- ]?time)?${OR}(?:in |PRN${OR}|per[- ]diem${OR})?part|part(?:[- ]?time)?${OR}(?:PRN${OR}|per[- ]diem${OR})?full)[- ]?time\b`;
const AND_MORE = String.raw`(?:,? ?(?:and|or|&|\/)? ?(?:PRN|per[- ]diem|on[- ]call|(?:day|evening|night|overnight|weekend)s?(?: only)?)\b)*`;
const TO_CHOOSE = String.raw`(?:flexible|positions?|roles?|jobs?|opportunit(?:y|ies)|openings?|options?|schedules?|shifts?|hours|availability|work)`;
/** Whose hours are meant when it isn't the job's: "for full-time and part-time employees". */
const PEOPLE = String.raw`(?!${AND_MORE} (?:employ|associates|staff|team|benefit|faculty|students?|experience))`;
/**
 * Both offered, for the reader to choose: "We welcome full-time and part-time availability", "Whether you want part-time or full-time hours",
 * "a registered nurse for night shift, part time or full time", or a line that says only "Full-time / Part-time opportunities available!".
 * Some boards take one answer, so this stands beside it.
 */
const TAKES_BOTH = new RegExp(
  [
    // A line of its own.
    String.raw`^\W{0,8}(?:(?:we (?:have|offer)|offering|now hiring|currently hiring|hiring|both|flexible|positions? available|schedules?|shifts?|availability)\b[ :–—-]*){0,3}${FULL_AND_PART}${AND_MORE}(?: ${TO_CHOOSE})*(?: (?:is |are |now )*(?:available|offered|open|welcome|considered|possible)(?: (?:now|immediately))?)?(?:[^\w:\n]{0,4}$|\W{0,4}\((?![^)\n]*(?:benefit|eligib))|\W{0,2}[|,;] ?(?:flexible|days?|evenings?|nights?|week|all shifts|make your)\b)`,
    String.raw`\b(?:welcom(?:e|ing)|choose(?: from| between)?|whether you(?:['’]re| are| want| need| prefer| would like|['’]d like)?(?: (?:looking|searching|interested|seeking|to work|want|need|prefer))?(?: for| in)?|open to|can (?:be|work)|may be(?: filled as)?|available|offer(?:ed|s|ing)?|work|considered)(?: (?:as|an?|either|both|your))* ${FULL_AND_PART}${PEOPLE}`,
    String.raw`\b(?:hiring|looking|searching|seeking)(?: immediately)?(?: for| to (?:fill|hire))?(?: an?| both)* ${FULL_AND_PART}${PEOPLE}(?!${AND_MORE} roles? (?:to|in|across)\b)`,
    String.raw`\b${FULL_AND_PART}${AND_MORE}(?: ${TO_CHOOSE})+ (?:is |are |now )*(?:available|offered|open)\b|^\W{0,8}${FULL_AND_PART}${AND_MORE} available\b`,
    String.raw`\bflexible (?:schedul\w+|hours|shifts|work schedules)[^.\n]{0,40}?${FULL_AND_PART}${PEOPLE}`,
    String.raw`\b(?:looking for|seeking|hiring)\b[^.\n]{3,70}, ${FULL_AND_PART}\.?$`,
  ].join('|'),
  'i',
);
/** What such words say of everyone: "Benefits: flexible hours for full-time and part-time staff". */
const FOR_EVERYONE = /\b(?:benefits?|eligib\w*|insurance|dental, |401\(?k|employees|team members|status|class(?:ification)?|experience|variety of|volunteer|students?|study|paid time|supervis\w+|grow into|promot\w+)\b/i;
function takesBoth(text: string): boolean {
  if (!/\bfull\b/i.test(text) || !/\bpart\b/i.test(text)) return false;
  return text
    .split(/(?<=[.!?]) |\n+/)
    .filter((line) => line.length < 260 && /\bfull\b/i.test(line) && /\bpart\b/i.test(line))
    .some((line) => line.split(/ ?[|·•] ?/).some((fact) => TAKES_BOTH.test(fact) && !FOR_EVERYONE.test(fact)));
}

/** What a line about the hours, or a sentence about this job, states outright. */
function typeStated(text: string): WorkType | null {
  // "Assignment Category: Part Time", then "Job Type: Seasonal 13 week contract": one gives the hours, the other says it ends.
  const lines = [...text.matchAll(TYPE_LINE)].map((m) => wordsIn(m[1]!)).filter((t) => t !== null);
  if (lines[0]) return { ...lines[0], contract: lines.some((t) => t.contract) };
  for (const m of text.matchAll(HOURS_LINE)) {
    const t = wordsIn(m[1]!);
    if (t?.full || t?.part) return { ...t, contract: false };
  }
  const said = SAYS.exec(text);
  return said ? { ...wordsIn(said[1]!)!, contract: false } : null;
}

/** The work type a posting's own words give, or null when it doesn't say. */
export function typeFromText(text: string): WorkType | null {
  const stated = typeStated(text);
  if (stated) return stated;
  if (HIRING_PART.test(text) && !FULL.test(text)) return { full: false, part: true, contract: false };
  const passing = new Set([...text.matchAll(IN_PASSING)].map((m) => (m[1] ?? m[2])!.slice(0, 4).toLowerCase()));
  if (passing.size === 1) return { full: passing.has('full'), part: passing.has('part'), contract: false };
  return typeInLines(text) ?? typeInSentences(text) ?? typeFromHours(text) ?? (fullWeekSaid(text) ? { full: true, part: false, contract: false } : null) ?? (/\bprn\b|\bdiem\b/i.test(text) && ON_CALL.test(text) ? { full: false, part: true, contract: false } : null);
}

const NUMBER = String.raw`(\d{1,2}(?:\.\d+)?)(?:\s?(?:-|–|to|or)\s?(\d{1,2}(?:\.\d+)?))?(\+)?`;
const EACH = String.raw`(?:\s?(?:per|an?|each|every|in a|\/)\s?)`;
/** "Hours Per Week: 40", "Schedule (Hours Per Week): 24", "Hrs / Pay Period: 72". */
const HOURS_FIELD = new RegExp(String.raw`^\W{0,8}(?:[\w-]+ ){0,2}\(?(?:hours|hrs)\.?${EACH}(?:work ?)?(week|pay ?period|two weeks)\)?(?:\/FTE)?\s*:\s*${NUMBER}(?![\d:])`, 'gim');
/** "40 hours per week", "72 Hours/Biweekly", "3.75 Hours/Day". */
const HOURS_SAID = new RegExp(String.raw`(?<![\d.:$/])${NUMBER}\s?(?:hours|hrs)\.?(?:${EACH}(?:work ?)?(week|wk|pay ?period|two weeks|2 weeks|day)\b|[ /](weekly|bi-?weekly)\b)`, 'gi');
/** Lines whose hours aren't the job's: overtime, benefits, time off, what the body must bear, a part of the work. */
const OTHER_HOURS =
  /\b(?:overtime|OT|after|over|excess|benefits?|insurance|coverage|eligib\w*|PTO|accru\w*|vacation|sick|leave|time off|paid|earn\w*|stand(?:s|ing)?|sit(?:s|ting)?|walk\w*|lift\w*|stoop\w*|push\w*|pull\w*|carry\w*|lbs|pounds|keyboard\w*|computer|screen|driv(?:e|ing)|travel\w*|commut\w*|on[- ]call|volunteer\w*|training|onboarding|orientation|qualify|education|teaching|instruction|field|direct|billable|telework|remote|office|on-?site|welfare|fringe|summers|summer(?=\W{0,3}:)|if|who|employees|feet|physical\w*|supervis\w+|clients?|patients?|save\w*|every other)\b/i;
const AT_MOST = /\b(?:up to|(?<!no )(?:less|fewer) than|under|max\w*|no more than)\W*$/i;
const AT_LEAST = /\b(?:at least|min\w*|more than|no (?:fewer|less) than|start at)\b[^,.;]{0,25}$/i;
/** "Overhead reach: up to 3 hours per day", "at your laptop (~2 hours a day)": one thing done in a day. */
const PART_OF_A_DAY = /\b(?:ability|able|capable|reach\w*|respirator|wear\w*|spend\w*|laptop|(?:tele)?phone)\b/i;

/** The hours of a week, when the posting counts them: 36 and more is full-time, under 30 is part-time. Between the two employers differ. */
function typeFromHours(text: string): WorkType | null {
  if (!/(?:\b|\d)(?:hours|hrs)\b/i.test(text)) return null;
  let [full, part] = [false, false];
  const read = (from: string, to: string | undefined, unit: string, line: string, before: string, more: boolean): void => {
    const weeks = /period|two|2|bi/i.test(unit) ? 2 : 1;
    const days = /day/i.test(unit) ? 5 : 1;
    const [low, high] = [(Number(from) * days) / weeks, (Number(to ?? from) * days) / weeks];
    // "8 hours a day" may be three days a week; three hours a day are part-time however many days.
    if (days > 1 && (high >= 30 || PART_OF_A_DAY.test(line))) return;
    if (low >= 36 && high <= 80 && !AT_MOST.test(before)) full = true;
    else if (high > 0 && high < 30 && !more && !AT_LEAST.test(before)) part = true;
    else [full, part] = [true, true];
  };
  for (const m of text.matchAll(HOURS_FIELD)) read(m[2]!, m[3], m[1]!, '', '', false);
  if (!full && !part)
    for (const line of text.split('\n')) {
      if (line.length > 160 || !/(?:\b|\d)(?:hours|hrs)\b/i.test(line) || OTHER_HOURS.test(line)) continue;
      for (const m of line.matchAll(HOURS_SAID)) read(m[1]!, m[2], m[4] ?? m[5]!, line, line.slice(0, m.index), !!m[3]);
    }
  return full === part ? null : { full, part, contract: false };
}

const FULL_WEEK = String.raw`(?:3[6-9]|[4-6]\d)(?:\.\d+)?(?:\s?(?:-|–|to|or)\s?[4-6]\d)? ?\+?[ -]?(?:hours?|hrs?)\b`;
const A_WEEK = String.raw`[^.\n]{0,12}(?:\b(?:per|a|each|every)|\/) ?(?:work ?)?(?:week|wk)\b`;
/**
 * A whole sentence about the week this job takes: "Position requires 50 hours a week minimum", "Must be able to work 40 hours per week,
 * including Saturdays", "averaging 60 + hours a week", "Tuesday-Saturday 8am-4pm (40 hours)", "45-50 hours workweek".
 */
const FULL_WEEK_SAID = new RegExp(
  [
    String.raw`\b(?:able|ability|required?|requires|expect(?:ed|ation)|available|availability|must|commitment|need(?:ed)?|scheduled) (?:to )?(?:regularly |consistently |generally |generally be scheduled )?(?:work(?:ing)? |for )?(?:(?:a |an )?(?:minimum|average)(?: of)? |at least |approximately |around |about )?${FULL_WEEK}${A_WEEK}`,
    String.raw`\b(?:position|role|job|(?:work )?schedule|work ?week|shift)s?\b[^.\n]{0,45}\b(?:is|are|requires?|runs|averages?|of)\b[^.\n]{0,25}\b${FULL_WEEK}${A_WEEK}`,
    String.raw`\b(?:averag(?:es?|ing)|approx(?:imately|\.)?|typically|guaranteed?|minimum of|at least|you(?:['’]ll| will) work) (?:of )?(?:about |around )?${FULL_WEEK}${A_WEEK}`,
    String.raw`\b(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?s?\b[^\n]{0,60}\b\d{1,2}(?::\d\d)? ?[ap]\.?m?\b[^\n]{0,12}[(,;–-] ?${FULL_WEEK}(?: (?:per|a) week)?\)?`,
    String.raw`\b(?:\d\d ?(?:-|–|to) ?)?(?:3[6-9]|[4-6]\d)[ -]hours? work ?week\b`,
  ].join('|'),
  'i',
);
/** Overtime, time off, what counts toward benefits, pay worked out for a full week, other people's hours, and "0-40" or "35 to 40 hours". */
const NOT_MY_WEEK =
  /\b(?:after|over|excess|exceed\w*|beyond|more than|(?<!no )(?:less|fewer) than|up to|benefits?|eligib\w*|PTO|accru\w*|vacation|sick|leave|based on|assum\w*|equivalent|if|or part|part[- ]time|PT|either|depending|experience|resume|training|volunteer\w*|supervis\w+ hours|employees (?:who|working)|others|billable|clients? (?:needs|receives?)|patients?|flexible schedules?|summer(?: camps?)?(?=\W*:)|(?:[0-2]?\d|3[0-5]) ?(?:-|–|to) ?[3-6]\d ?\+?[ -]?(?:hours?|hrs?))\b/i;
const fullWeekSaid = (text: string): boolean =>
  /(?:3[6-9]|[4-6]\d)[ +-]{0,3}(?:hours?|hrs?)\b/i.test(text) && !/\bpart[- ]time (?:positions?|roles?|jobs?|and|or|available|opportunit\w+|schedule)\b|\b(?:full[- ]time (?:and|or|\/)|PRN\b)/i.test(text) &&
  text.split(/(?<=[.!?;])\s+|\n+/).some((s) => s.length < 300 && FULL_WEEK_SAID.test(s) && !NOT_MY_WEEK.test(s));

const PRN = String.raw`(?:per[- ]diem|PRN)`;
const CARER = String.raw`(?:registered|licensed|certified|credentialed|emergency|physical|occupational|speech|respiratory|nurses?|RN|LPN|LVN|CNA|HHA|PTA?|OTA?|SLP|MRI|CT|phlebotom\w+|caregivers?|pharmac\w+)`;
/** "As a PRN Registered Nurse, you", "a flexible per diem role", "Hours Per Week: Per Diem". Not "$75 per diem", "PRN medication", "per diem employees get". */
const ON_CALL = new RegExp(
  String.raw`\b(?:as an?|hiring(?: for)?(?: an?)?|seeking(?: an?)?|looking for an?|join our|consider our|this is an?|this|an?) (?:[\w-]+,? ){0,2}?${PRN} (?:\w+ )?(?:${CARER}|role|position|opportunity|job|team)\b|^\W{0,8}${PRN} (?:${CARER}\b|(?:role|position|opportunity)\b)|^\W{0,8}(?:job |work )?(?:shift|schedule|status|hours(?: per week)?|position|job)s?(?: type)?\s*:\s*${PRN}\b(?! (?:rate|pay))|^\W{0,8}(?:employment |job )?status\s*:\s*on[- ]call\s*$|\(${PRN}, `,
  'im',
);

const TIME = String.raw`(?:full|part)[-‐-–\s]?time|per[- ]diem|PRN`;
const TIMES = String.raw`(?:${TIME})(?:[\s,;/|&]*(?:\b(?:and|or)\b)?[\s,;/|&]*(?:${TIME}))*`;
const KIND = String.raw`(?:regular|permanent|hourly|salar(?:y|ied)|(?:non-?)?exempt|flexible|w-?2|direct hire|on-?site|in-person|remote|day|night|evening|weekend)`;
const POSITION = String.raw`(?:positions?|roles?|jobs?|opportunit(?:y|ies)|openings?|schedules?|shifts?|hours|employment|salary)`;
/** "Full time", "Hourly Full-Time/1st Shift", "- Flexible part-time or full-time schedule": a line about nothing else. Not "Full-time employees:" or "Full-time benefits". */
const OWN_LINE = new RegExp(String.raw`^\W{0,8}(?:${KIND}[\s,/|-]+){0,3}(${TIMES})(?=\s*(?:$|[,.;|/()–—-](?!\s*(?:only|benefits?|employees)\b)|(?:${KIND}[\s,/|-]+){0,3}${POSITION}\b(?!\s+(?:only|include|benefits?|also|are (?:eligible|not)|equivalent))))[^:]{0,80}$`, 'gim');
/** "Schedule Type: Full-Time", "Classification: Full Time", "Immediate Opportunities: Full-time Home Daily CDL Drivers". */
const LABELED = new RegExp(String.raw`^\W{0,8}(?:(?:work |job |employment )?schedule(?: type| details)?(?: ?\(FT\/PT\))?|FTE|FLSA|duration|contract type|work year|kind of job|(?:job |position |shift |labor )?(?:type|category|classification)(?:\/FTE|\/shift)?|time (?:type|basis)|type of (?:work|employment|position)|terms? of employment|employment(?: terms| type \(FTE\))?|(?:employee|personnel) (?:type|status)|(?:position|work) hours|commitment|employee group|position(?: details)?|employment information|(?:full|part)[- ]time ?(?:or|\/) ?(?:full|part)[- ]time|(?:immediate )?(?:opportunities|openings)|(?:your )?shifts?)\s*:\s*([^\n]{2,70})`, 'gim');
/** "Full-Time: Monday-Friday 8:00AM-4:30 PM", "Part Time: 15-25 hours per week", "Full Time Evenings": the hours, and the clock beside them. */
const WITH_HOURS = new RegExp(String.raw`^\W{0,8}(${TIMES})\s*[:,(|–—-]?\s*(?:(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|satur|sun)(?:day)?s?\b|week(?:day|end)s?\b|(?:days?|nights?|evenings?|overnights?)\b(?=\s*(?:$|[,(|–—-]|shift))|(?:1st|2nd|3rd|first|second|third) shift\b|\d{1,2}(?::\d\d)? ?[ap]m\b|\d{1,2}\+?(?:\s?(?:-|–|to)\s?\d{1,2})? ?(?:hours|hrs)\b(?=[^\n]{0,20}\bweek))[^\n]{0,120}$`, 'gim');
/** "San Antonio, TX | Full-Time | Monday–Friday", "AWARE · Great Falls, Montana · Full-time": one of the facts on a line of them. */
const A_FACT = new RegExp(String.raw`^\W*(?:(?:status|schedule|type):\s*)?${TIMES}(?: \d\d?[- ]months?)?\W*$`, 'i');
const amongFacts = (text: string): string[] =>
  /[|·•]/.test(text) ? text.split('\n').filter((l) => l.length < 300 && /.[|·•]./.test(l)).flatMap((l) => l.split(/[|·•]/).filter((part) => A_FACT.test(part))) : [];
/** "FTE: 0.9", "FTE%: 100.00", "90% FTE". Between 0.6 and 1 employers differ on what to call it. */
const SHARE = /^\W{0,8}(?:FTE\s?%?\s*(?:\([^)\n]*\))?\s*[:=]\s*(\d{1,3}(?:\.\d+)?)\b(?! hours)|(\d{1,3})% FTE\b)/im;

const BENEFITS_BY_HOURS = /^\W{0,8}full[- ]?time\b[^\n]{0,40}\bbenefits\b/im;
/** Money for a day on the road, or what those who work so many hours get. */
const NOT_THE_JOB = /^\W*per[- ]diem\b|\b(?:also|accrue|eligible)\b/i;

function typeInLines(text: string): WorkType | null {
  if (!/time\b|\bprn\b|\bdiem\b|\bfte\b/i.test(text)) return null;
  // Under "Full-Time – All prior benefits PLUS", a line "Part-Time" opens a list of benefits too.
  const own = BENEFITS_BY_HOURS.test(text) ? [] : [...text.matchAll(OWN_LINE)].map((m) => m[0]).filter((l) => !NOT_THE_JOB.test(l));
  const facts = [...[...text.matchAll(WITH_HOURS)].filter((m) => !NOT_THE_JOB.test(m[0])).map((m) => m[1]!), ...amongFacts(text)].filter((t) => /time|prn/i.test(t));
  const said = [...own, ...(BENEFITS_BY_HOURS.test(text) ? [] : facts), ...[...text.matchAll(LABELED)].map((m) => m[1]!)].map((l) => wordsIn(l.replace(/[‐-–]/g, '-'))).filter((t) => t !== null && (t.full || t.part));
  if (said.length) return { full: said.some((t) => t!.full), part: said.some((t) => t!.part), contract: false };
  const m = SHARE.exec(text);
  if (!m) return null;
  const share = m[2] ? Number(m[2]) / 100 : Number(m[1]) > 2 ? Number(m[1]) / 100 : Number(m[1]);
  return share === 1 ? { full: true, part: false, contract: false } : share <= 0.6 ? { full: false, part: true, contract: false } : null;
}

/** "The General Service Technician role is full time or part-time", "Position is full time". */
const ROLE_IS = new RegExp(String.raw`\b(?:this|the|position|role)(?: [\w-]+){0,5}? (?:is|will be) (?:an? |either )?(?:${KIND},? ){0,2}(${TIMES})\b(?! (?:employees?|equivalent|benefits?))`, 'i');
/** "We're offering full-time, part-time and PRN roles". */
const BOTH = new RegExp(String.raw`\b(${TIME})[\s,;/&]*(?:(?:and|or)\s+)?(?:${TIME})(?:[\s,;/&]*(?:(?:and|or)\s+)?(?:${TIME}))?\s+(?:${KIND}\s+){0,2}(?:positions?|roles?|opportunit(?:y|ies)|openings?)\b(?![^.\n]{0,30}\b(?:benefit|eligible))`, 'i');
const OF_THE_COMPANY = /\b(?:benefits?|applicable|eligib\w*|variety of|lead to|includ\w+|insurance|PTO|offered to|available to|paid|supervis\w+|manag\w+|all|into|fill)\b/i;
/** "ABM has a full time opening for an Office Clerk", "Now Hiring - Full-Time and Part-Time Licensed Hair Stylists", "for the full-time position of Prison File Clerk". */
const OPENING = new RegExp(String.raw`\b(?:has|have) an? (?:[\w-]+ ){0,2}?(${TIMES}) (?:[\w-]+ ){0,2}?(?:opening|opportunity|position)\b|\b(?:now|currently) hiring(?: for)?\W{0,4}(${TIMES}) (?!employees|team members|associates|staff)|\bfor the (${TIMES}) position of\b`, 'i');
const HIRING_FULL = /\b(?:hiring|seeking|looking for|search(?:ing)? for|to fill|filling)(?: (?:an?|our|this|multiple|several))?(?: [\w-]+,?){0,2} full[- ]time\b/i;

function typeInSentences(text: string): WorkType | null {
  const role = ROLE_IS.exec(text);
  const maybe = role && /\b(?:if|whether|when)\b[^.\n]*$/i.test(text.slice(Math.max(0, role.index - 40), role.index));
  const said = role && !maybe && wordsIn(role[1]!.replace(/[‐-–]/g, '-'));
  if (said) return { ...said, contract: false };
  const both = BOTH.exec(text);
  // "Benefits for full time and part time positions" and "a wide variety of full-time and part-time roles" are about the company.
  if (both && !OF_THE_COMPANY.test(/[^.\n]*$/.exec(text.slice(Math.max(0, both.index - 60), both.index))![0])) {
    const t = wordsIn(both[0].replace(/[‐-–]/g, '-'));
    if (t) return { ...t, contract: false };
  }
  const opening = OPENING.exec(text);
  const open = opening && wordsIn((opening[1] ?? opening[2] ?? opening[3])!.replace(/[‐-–]/g, '-'));
  if (open) return { ...open, contract: false };
  return HIRING_FULL.test(text) && !PART.test(text) ? { full: true, part: false, contract: false } : null;
}
