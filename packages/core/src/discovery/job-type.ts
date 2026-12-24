/**
 * Full-time, part-time, or contract / temporary: only as the company says it, in its job board's own field or in the
 * posting's words. A posting that says nothing gives nothing.
 */
export interface WorkType {
  full: boolean;
  part: boolean;
  contract: boolean;
}

const FULL = /\bfull[-_ ]?time|\bfull-or-part/i;
const PART = /\bpart[-_ ]?time|\bfull-or-part|\bper[-_ ]?diem\b|\bprn\b|\bminijob\b/i;
const CONTRACT = /\b(contract(or|ed)?|temporary|temp|freelancer?|1099|seasonal)\b|\bfixed[-_ ]?term/i;

const wordsIn = (value: string): WorkType | null => {
  const t = { full: FULL.test(value), part: PART.test(value), contract: CONTRACT.test(value.replace(/_/g, ' ')) };
  return t.full || t.part || t.contract ? t : null;
};

/** What a job board's own "employment type" field says: "PartTime", "fulltime_fixed_term", "Regular Full-Time". */
export const typeFromField = (value: string | null | undefined): WorkType | null => (value ? wordsIn(value) : null);

/** "Full-time MBA Program": the program, not the hours. */
const PROGRAM = /\b(?:full|part)[-_ ]?time (?:mba|program|students?|faculty (?:recruit|develop))/gi;
const SHIFT = '(?:[Dd]ays?|DAYS?|[Nn]ights?|NIGHTS?|[Ee]venings?|EVENINGS?|[Ww]eekends?|WEEKENDS?)';
/** "Security Officer - Evenings - FT", "RN NICU PT Days", "Cashier (FT/PT)". Not "FT Worth". */
const FT = new RegExp(String.raw`\bFT\s*/\s*PT\b|\bPT\s*/\s*FT\b|[-–—,(/|]\s*FT\b(?!\.)(?=\s*(?:$|[-–—,)/|]|${SHIFT}\b))|\bFT ${SHIFT}\b`);
const PT = new RegExp(String.raw`\bFT\s*/\s*PT\b|\bPT\s*/\s*FT\b|\bPT ${SHIFT}\b`);
/** Full or part time as the title says it: "Ophthalmic Technician, Part-Time", "RN - PRN Nights". */
export function typeFromTitle(title: string): WorkType | null {
  const t = title.replace(PROGRAM, ' ');
  const full = FULL.test(t) || FT.test(t);
  // "PT" is also a physical therapist.
  const part = PART.test(t) || (PT.test(t) && !/therap|rehab|\bPTA\b/i.test(t));
  return full || part ? { full, part, contract: false } : null;
}

/** Someone who hires for, or works on, such jobs: "Recruiter, Seasonal Hiring", "Temporary Staffing Manager", "Temporary Structures Engineer". */
const NOT_TEMPORARY = /\b(?:temporary|seasonal|temp) (?:(?:&|and) early|(?:staffing|labor|help|hiring|products?|merchand\w*|inventory|planner|buyer|decor|structures?|power|works|traffic|housing|exhibit\w*|protection|assistance|heat\w*|cooling|fenc\w*|controls?|services|employment|store manager|disability)\b)|\bpermanent contract\b/i;
/** Work on contracts, not work by contract: "Contract Specialist", "Grant and Contract Administrator", "Contract Manufacturing Engineer". */
const ABOUT_CONTRACTS =
  /\bcontract (?:&|(?:and|or|specialist|manager|management|administrat\w+|admin|analyst|negotiat\w+|coordinator|officer|compliance|operations|associate|director|lead|supervisor|clerk|support|review\w*|pricing|billing|close-?out|logistics|law|manufactur\w+|sales|furniture|packag\w+|research|security|cleaning|drilling|services?|processor|development|lifecycle|performance|data|surety|glazing|flooring|interiors?|carpet|renewals?|execution|strategy|drafter|auditor|representative|advisor|liaison|planner|governance|oversight|monitor\w*|labor|staffing|vehicles?|food|dining|logistics|pharma\w*|assembly|rate|award|types?|change|formation|terms|language|database|systems?|intake|desk|team|department|model\w*|portfolio|exp\w*|instructors?)\b)|\b(?:government|govt|federal|grants?|sub|procurement|purchasing|commercial|vendor|supplier|customer|client|payer|payor|provider|managed care|union|labor|sales|legal|construction|defense|dod|gsa|it|service) (?:and |& )?contract\b/i;
/** The job itself ends: "Avionics Technician (Contract)", "Seasonal Driver", "Temp Bellperson", "Contract Software Engineer". Not "High-Temp Composites". */
const TEMPORARY =
  /\btemporary\b|\bseasonal\b|\bfreelance\b|\b1099\b|\bcontract\b|\bindependent[- ]contractors?\b|\((?:[^)]*\W)?contractor(?:\W[^)]*)?\)|[-–—|,:/]\s*contractor\s*(?:$|[-–—|,(/])|(?<!\bgeneral )\bcontractor\W*$|\btemp[- ]to[- ](?:hire|perm\w*)\b|^\W*temp\b(?!erature| control| sensor)|(?<!\b(?:high|low|hi|room)[- ])\btemp\b(?=\.?\s*(?:$|[-–—|,(/)]|(?:hourly|pool|worker|position|role|assignment|staff|employee|help|co-?ops?|ft|pt|full|part)\b))|\bfixed[- ]term\b/i;
export const isTemporary = (title: string): boolean => TEMPORARY.test(title) && !NOT_TEMPORARY.test(title) && !(ABOUT_CONTRACTS.test(title) && !/\b(?:temporary|seasonal|freelance|1099|fixed[- ]term|temp)\b|\(contract\)|\bcontract\W*$/i.test(title.replace(ABOUT_CONTRACTS, ' ')));

/** "Job Type: Part-time", "Employment Status - PRN": a line that names the type. */
const TYPE_LINE = /^[^\p{L}\n]{0,6}(?:job|employment|position|work|role|engagement|FLSA)[ /]*(?:types?|status|classification|category)\s*(?::|-|–|\n)\s*([^\n]{2,70})/gimu;
/** "Schedule: Part-time (weekends)": hours, so only full and part are read from it ("Schedule: contract hours vary"). */
const HOURS_LINE = /^[^\p{L}\n]{0,6}(?:work )?(?:schedule|hours|shift|status|type)(?:\/shift)?\s*(?::|-|–)\s*([^\n]{2,70})/gimu;
/** "This is a flexible, part-time position", "This role is part time". */
const SAYS = /(?<!\bif )\bthis(?: position| role| job| opportunity)? is (?:an? |for an? )?(?!not\b)((?:(?!not\b)[\w-]+,? ){0,4}?(?:full|part)[- ]time\b(?:(?: or |\/|, )(?:full|part)[- ]time\b)?)/i;
/** "seeking a Part-Time Dental Assistant": read only when the posting never says full-time. */
const HIRING_PART = /\b(?:hiring|seeking|looking for|searching for|join us as|to fill|filling)(?: (?:an?|our|this|multiple|several))?(?: [\w-]+,?){0,2} part[- ]time\b/i;

/** The work type a posting's own words give, or null when it doesn't say. */
export function typeFromText(text: string): WorkType | null {
  for (const m of text.matchAll(TYPE_LINE)) {
    const t = wordsIn(m[1]!);
    if (t) return t;
  }
  for (const m of text.matchAll(HOURS_LINE)) {
    const t = wordsIn(m[1]!);
    if (t?.full || t?.part) return { ...t, contract: false };
  }
  const said = SAYS.exec(text);
  if (said) return { ...wordsIn(said[1]!)!, contract: false };
  if (HIRING_PART.test(text) && !FULL.test(text)) return { full: false, part: true, contract: false };
  return null;
}
