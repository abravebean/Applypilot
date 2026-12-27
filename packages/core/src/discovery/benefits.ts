/**
 * What a posting says it offers: health insurance, a retirement plan, and that it considers people with a record.
 * Only what it says of the job itself. A box shows only postings that say so, so anything unclear counts as not said.
 */
const HEALTH = new RegExp(
  [
    String.raw`\b(?:health|medical|healthcare|health[- ]care)(?: ?(?:,|/|&|\band\b|\+|\|)? ?(?:dental|vision|rx|prescription|life|disability|dependent|std|ltd|hospital|group|pharmacy|optical|welfare|wellness|wellbeing|well-being|financial))*[\s,/&+|-]*(?:and |& )?(?:insurance|coverage|benefits?|plans?)\b`,
    String.raw`\b(?:health|medical|healthcare|health care)\s*(?:\([^)\n]{1,50}\)\s*)?(?:,|/|&|\band\b|\+|\||[-–—•·*])\s*(?:rx|prescription|dental|vision)\b`,
    String.raw`\b(?:dental|vision)\s*(?:,|/|&|\band\b|\+|\|)\s*(?:(?:dental|vision|and|&)[\s,/]*)*(?:health|medical)\b`,
    String.raw`\b(?:paid|sponsored|premium|comprehensive|full) (?:employee )?(?:healthcare|health care)\b`,
    String.raw`\b(?:full|comprehensive|great|excellent|competitive|group|paid|company[- ]paid) (?:health|medical)(?:care)? (?:insurance|benefits|coverage|plan)`,
    // One item of a list of perks: "401(k) matching, medical, paid time off".
    String.raw`\b(?:health|medical)(?: care)?\s*(?:,|/|&|\band\b|\|)\s*(?:paid time off|time off|pto\b|paid vacation|vacation|paid leave|retirement\b|401|403|life\b(?! sciences?)|disability\b|pharmacy\b|prescriptions?\b|hsa\b|fsa\b)`,
    String.raw`\b(?:medical|health) (?:hmo|ppo|hsa)\b|\bmedical with [\w ]{3,30}, dental\b`,
    String.raw`\b(?:pto|paid time off|vacation|paid leave|401\s?\(?k\)?|retirement)\s*(?:,|/|&|\band\b|\|)\s*(?:health|medical)\s*(?:,|/|&|\band\b|\|)(?!\s*flex)`,
  ].join('|'),
  'gi',
);
const PERK = String.raw`(?:medical|dental|vision|health(?: ?care)?|insurance|pto|(?:paid |flexible )?time off|vacation|paid holidays|holidays|sick leave|paid leave|parental leave|tuition(?: \w+)?|disability|wellness|equity|life|family (?:support|forming|planning))`;
const RETIREMENT = new RegExp(
  [
    String.raw`\b40[13]\s?-?\s?\(?[kb]\)?s?(?!\w)`,
    String.raw`\b(?:retirement|pension) (?:savings )?(?:plans?|benefits?|programs?|packages?|savings?|match\w*|contributions?|options|systems?|funds?|accounts? (?:support|with|and))\b`,
    String.raw`\b(?:PERA|PERF|FRS|PERS|IMRF|teachers?) retirement\b|\bfrom retirement to health|\bretirement (?:planning )?with (?:an? )?(?:company|employer|\d)|\bretirement and employee stock`,
    String.raw`\bpension\b`,
    // One item of a list of perks: "Medical, dental, vacation, retirement, employee discounts". A line of its own: "- Retirement: we match 5%".
    String.raw`\b${PERK}\s*(?:,|/|&|\band\b|\|)\s*(?:and )?retirement\b(?=\s*(?:planning\b|[;.|&]|,(?! (?:and )?(?:investment|wealth|asset|financial))|/|and (?!(?:investment|wealth|asset|financial|insurance)\b)|$))`,
    String.raw`\bretirement\s*(?:,|/|&|\band\b|\|)\s*(?:and )?${PERK}\b`,
    String.raw`(?<=^[^\p{L}\n]{0,4})retirement(?: (?:&|and) (?:savings|financial \w+))?\s*(?::|$)`,
  ].join('|'),
  'gimu',
);
/** The people are considered, not their history: "criminal history will be considered" is a warning. */
const PEOPLE = String.raw`(?:applicants?|candidates?|individuals?|people|persons?|those|anyone|everyone|job ?seekers?|applications(?= with\b))`;
const HISTORY = String.raw`(?:arrests?|convictions?|convicted|criminal|felon(?:y|ies)|felons?)`;
const RECORD = new RegExp(
  [
    String.raw`\b${PEOPLE}\b[^.;\n]{0,40}\b${HISTORY}\b[^.;\n]{0,80}\b(?:will|shall|are|is) (?:also )?(?:be )?(?:given )?(?:consider|encouraged|welcome)`,
    String.raw`\b(?:consider|considers|considering|welcome|welcomes|encourage|encourages|hire|hires)\b[^.;\n]{0,60}\b${PEOPLE}\b[^.;\n]{0,60}\b${HISTORY}\b`,
    // "considers applicants without regard to race, … including those with a criminal history"
    String.raw`\bincluding (?:those|applicants|individuals|people) with (?:an? )?(?:criminal|arrest|conviction)\b[^.;\n]{0,40}\b(?:histor(?:y|ies)|records?)\b`,
    String.raw`\bconsiders? (?:for employment )?(?:all )?(?:qualified )?${PEOPLE}\b[^.;\n]{0,60}\bfair chance\b`,
    String.raw`\b(?:fair|second)[- ]chance (?:employers?|employment|hiring|hirer|jobs?|workplace|company|opportunit)`,
    String.raw`\b(?:felon|background)[- ]friendly\b|\bjustice[- ]involved ${PEOPLE}[^.;\n]{0,40}\b(?:encouraged|welcome|considered)`,
  ].join('|'),
  'gi',
);

/** Not offered, or offered to somebody else: "no health insurance", "this role is not eligible for benefits". */
const DENIED = /\b(?:no|not(?! (?:be )?limited)|without|isn['’]t|aren['’]t|don['’]t|doesn['’]t|cannot|can['’]t|excluding|except|in lieu of|instead of|ineligible|waive\w*|unable)\b[^.!?;•\n]{0,60}$/i;
/** The words are the work, not the offer: a biller of medical insurance, a sales agent for health plans, an employer's customers. */
const IS_THE_WORK =
  /\b(?:experience|knowledge|understanding|familiar\w*|sell\w*|sales|verif\w+|bill\w*|process\w*|claims?|customers?|clients?|patients?|members?['’]?|residents?|submit\w*|administ\w*|manag\w*|explain\w*|assist\w*|coordinat\w*|provider of|leader in|products?|test\w*|develop\w*|design\w*|audit\w*|review\w*|obtain\w*|collect\w*|maintain\w*|payroll|reconcil\w*|report\w*|partner(?:ships?|ed|ing)? with(?: \w+){0,2}(?=\s*$)|student(?=\s*$)|mission is to|years in|for (?:a|our|the) (?:\w+ )?(?:health|medical)\w*)\b[^.!?;:•\n]{0,35}$/i;
const NOT_AFTER = /^[^.!?;•\n]{0,30}\b(?:claims?|billing|verification|industr\w*|companies|payers?|pbms?|professionals|audits?|carriers?|providers?|clients?|customers?|sales|agents?|administrat\w*|experience|accounts?|products?|not (?:provided|offered|included|available))\b/i;
/** Names of perks and of the people who get them, with words in them that would otherwise say the insurance is the work: "loan assistance and 401(k)", "401(k) match, flexible spending accounts". */
const OTHER_PERKS = /\b(?:team|crew|staff) members?\b|\bassistance(?! (?:with|to|for|in|from)\b)|\b(?:spending|savings?|reimbursement|retirement|flex|[hf]sa)(?: \([^)\n]{1,8}\))? accounts?\b|\b(?:employee|product|merchandise|associate|store) (?:product )?discounts?\b|\b(?:professional|career|personal|leadership|learning and|training and|learning &|training &) development\b|\bin the industry\b|\bstudent loans?\b|\bpaid student\b/gi;
const plain = (words: string): string => words.replace(OTHER_PERKS, (w) => '_'.repeat(w.length));
/** "- Administers team member benefit programs, including medical, dental, vision": a task, however long its line. */
const A_TASK = /^\W*(?:administers?|process(?:es)?|oversees?|coordinates?|reconciles?|prepares?|audits?|manages?)\b(?! (?:your|for)\b)[^.!?;•]*$/i;
/** A record that keeps the person out: "a criminal record may disqualify", "must have no convictions". */
const KEEPS_OUT = /\b(?:must (?:not )?|no |clean|free of|free from|without|disqualif\w*|unable to|cannot|won['’]t|(?:do|does|will|may|can|are|is) not|never|bar(?:s|red)?|prohibit\w*|ineligible|unless|except)\b[^.;\n]{0,80}$/i;

const beforeOf = (text: string, at: number): string => /[^.!?;•\n]*$/.exec(text.slice(Math.max(0, at - 90), at))![0];
const FULL_TIME = /\bfull[\s-]?time\b|\bFT\b/i;
/** "Full-time and part-time", "all employees": those who work part-time are in it too. */
const PART_TOO = /\bpart[\s-]?time\b|\bfull[\s-]*(?:and|or|&|\/)[\s-]*part\b|\bpart[\s-]*(?:and|or|&|\/)[\s-]*full\b|\bPT\b|\ball (?:of our )?(?:employees|associates|staff|team ?m(?:embers|ates)|crew)\b/i;
/** "Benefits for all team members include a discount, with additional benefits for full time employees like medical". */
const MORE_FOR_FULL_TIME = /\badditional (?:benefits|perks)\b[^.\n]{0,30}\bfull[\s-]?time\b(?![^.\n]{0,12}\bpart\b)/i;
const forFullTime = (line: string): boolean => (FULL_TIME.test(line) && !PART_TOO.test(line)) || MORE_FOR_FULL_TIME.test(line);
const LISTED = /^\s*[-–•·*●▪◦]/;

/** What stands at `at` is only for those who work full-time: its own sentence says so, or the line that opens its list. */
function onlyFullTime(text: string, at: number): boolean {
  const from = text.lastIndexOf('\n', at - 1) + 1;
  const to = text.indexOf('\n', at);
  const line = text.slice(from, to < 0 ? undefined : to);
  const start = Math.max(0, ...['. ', '! ', '? '].map((end) => line.lastIndexOf(end, at - from) + 1));
  const stop = /[.!?]\s/.exec(line.slice(at - from));
  if (forFullTime(line.slice(start, stop ? at - from + stop.index : undefined))) return true;
  const above = text.slice(Math.max(0, from - 1500), from).split('\n').filter((l) => l.trim());
  for (const l of above.reverse()) {
    const opens = /:\s*\**\s*$/.test(l);
    if (opens || !LISTED.test(l)) return (opens || l.length < 80) && forFullTime(l);
  }
  return false;
}

const offers = (text: string, re: RegExp, partTime: boolean): boolean =>
  [...text.matchAll(re)].some((m) => {
    const before = beforeOf(text, m.index);
    if (A_TASK.test(text.slice(text.lastIndexOf('\n', m.index - 1) + 1, m.index)) || DENIED.test(before) || IS_THE_WORK.test(plain(before)) || NOT_AFTER.test(plain(text.slice(m.index + m[0].length, m.index + m[0].length + 60)).slice(0, 45))) return false;
    return !partTime || !onlyFullTime(text, m.index);
  });

/** `partTime`: the job is part-time only, so what the posting keeps for full-time staff is not offered. */
export const offersHealth = (text: string, partTime = false): boolean => offers(text, HEALTH, partTime);
export const offersRetirement = (text: string, partTime = false): boolean => offers(text, RETIREMENT, partTime);

/** Places whose law makes employers say it, and the state each is in. */
const FAIR_CHANCE_AT: ReadonlyArray<readonly [RegExp, string]> = [
  [/\b(?:los angeles|san francisco|san diego|california|LA county|SF)\b/i, 'CA'],
  [/\bnew york\b/i, 'NY'],
  [/\bphiladelphia\b/i, 'PA'],
  [/\bwashington(?: state)?\b(?!,? d\.?c)/i, 'WA'],
  [/\b(?:illinois|chicago)\b/i, 'IL'],
];
const FOR_THOSE_THERE = /\b(?:applicants?|candidates?|residents?|employees|jobs|roles|positions|locations?|county|city|california|only)\b[^:.\n]{0,60}(?::|\bonly\b)\W*$|^\W*(?:for|if you|applicants?|candidates?|in)\b[^.\n]{0,90}[,:]\W*$/i;
/** "Los Angeles County candidates only: applicants with arrest records will be considered" says nothing about a job in Texas. */
function onlyElsewhere(text: string, start: number, said: string, states: readonly string[]): boolean {
  if (!states.length) return false;
  // "Candidates" may be the first word found: "… County Candidates Only: Qualified applicants with".
  const at = start + said.lastIndexOf(':') + 1;
  const before = text.slice(Math.max(0, at - 200), at);
  // The words before it on its line, or a heading above ("San Francisco Residents Only").
  const [above, line] = [/([^\n]{1,120})\n+[^\n]*$/.exec(before)?.[1] ?? '', /[^.!?;•\n]*$/.exec(before)![0]];
  const lead = [line, above].find((l) => FOR_THOSE_THERE.test(l));
  const named = lead ? FAIR_CHANCE_AT.filter(([re]) => re.test(lead)).map(([, state]) => state) : [];
  return named.length > 0 && !named.some((s) => states.includes(s));
}
/** `states`: where the job is, to leave out a promise made only to applicants somewhere else. */
export const considersRecord = (text: string, states: readonly string[] = []): boolean =>
  [...text.matchAll(RECORD)].some((m) => !onlyElsewhere(text, m.index, m[0], states) && !KEEPS_OUT.test(beforeOf(text, m.index)) && !/\b(?:not|never|disqualif\w*)\b/i.test(m[0].replace(/\bnot (?:automatically|necessarily) (?:disqualif\w*|bar)\b/gi, '')));
