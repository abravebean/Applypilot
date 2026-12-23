/**
 * Splits a job description into lines and labels each one by the section it
 * sits in, so "Kubernetes" under "Nice to have" weighs less than under
 * "Requirements", and company boilerplate is ignored entirely.
 */
export type LineContext = 'required' | 'preferred' | 'other' | 'ignore';

export interface DescriptionLine {
  text: string;
  context: LineContext;
}

const HEADER_PREFERRED =
  /\b(preferred|nice[- ]to[- ]haves?|bonus|desired|desirable|good to have|additional qualifications|pluses|even better if|would be (great|nice)|ideally|extra credit)\b/i;
const PREFERRED_FACT = /^(.+?)[\s,(-]+(?:is |are |strongly |highly |but not required )*(?:preferred|desired|desirable|a plus|a bonus)\)?$/i;
const HEADING_WORDS = /^(?:(?:job|additional|other|education(?:al)?|qualifications?|skills?|experiences?|requirements?|knowledge|abilities|attributes|background|and|or|&|\/|,)\s*)+$/i;
const HEADER_IGNORE =
  /^(about (?!(the |this )?(role|job|team|position|you|opportunity)\b)|company (overview|description|profile|information)|who we are|our (company|mission|culture|values|story)|benefits|perks|what we offer|compensation|pay (range|transparency)|salary|base (hourly )?pay|.*\bterms of service\b|privacy|create a job alert|equal (opportunity|employment)|eeo\b|why (join|work)|life at|diversity|accommodations?)/i;
const HEADER_REQUIRED =
  /^(requirements?|required|(basic|minimum|required|key|job) qualifications|qualifications|must[- ]haves?|(what )?you('|’)ll need|you need|you must have|what you bring|what we('|’)re looking for|who you are|you have|you bring|(skills|experience|education)( (and|&) (skills|experience|education|qualifications))?(\s+requirements?)?$|essential)/i;
const HEADER_OTHER =
  /^(responsibilities|key responsibilities|what you('|’)ll (do|be doing)|you('|’)ll be|about the (role|job|team|position)|the role|duties|day[- ]to[- ]day|overview|job (summary|description)|position summary|in this role)/i;

/** Where the job ad ends and the apply form, alerts or legal footer begin: nothing after it is a requirement. */
const END_OF_POSTING =
  /^(apply for this (job|position|role)|submit (your )?application|create a job alert|voluntary self[- ]identification|\*?\s*indicates a required field|autofill (with|imports))/i;
/** Encouragement, not a requirement ("Don't meet them all? Apply anyway"). */
const LINE_NOT_ASK = /\b(apply even if|don('|’)t meet (them )?all|not a problem, please apply|we encourage you to apply)\b/i;
/** A pay line ("The base pay for this position is $29.00 per hour") is never a skill, wherever it sits. */
const LINE_PAY = /^\$[\d,.]+|\b(pay|salary|compensation|wage)\b[^.]*\$\s?\d/i;

const LINE_PREFERRED = /\b(preferred|nice to have|a plus|is a bonus|bonus points|desired|desirable)\b/i;

/** An equal-opportunity, accommodation, privacy or screening notice. */
const LINE_NOTICE =
  /\bequal[- ](opportunity|employment)\b|\baffirmative action\b|\bwithout regard to\b|\bprotected (class|classes|characteristics?|veterans?|status|by law)\b|\b(race|color|religion|creed),? .{0,60}\b(national origin|sexual orientation|gender identity|veteran status|disabilit(y|ies))\b|\breasonable accommodations?\b|\baccommodations? (for|to) .{0,40}\b(disabilit(y|ies)|applicants?|candidates?|interview)|\be-?verify\b|\bbackground (check|screening|investigation)s?\b|\bdrug (test|screen)(s|ing)?\b|\bfair chance\b|\b(arrest|conviction|criminal) (and conviction )?(records?|histor(y|ies))\b|\bprivacy (notice|policy|statement)\b|\bcandidate privacy\b|\bpay transparency\b|\bunsolicited (resumes?|applications?|cvs?)\b|\b(recruiting|staffing|search|employment) (agencies|firms)\b|\b(recruit(ing|ment)|hiring|interview(ing)?|application) (process|scams?|fraud)\b|\bfollow us on\b|\b(connect|find) (with )?us on\b/i;
/** What the job gives, not what it asks: a benefits or perks line. */
const LINE_BENEFIT =
  /\b401\s?\(?k\)?|\bpto\b|\bpaid time off\b|\b(paid|unpaid|parental|maternity|paternity|family|sick|bereavement|caregiver|medical) leave\b|\b(health|medical|dental|vision|life|disability|pet) (insurance|coverage|plans?|benefits|care benefits)\b|\bmedical,? (and )?dental\b|\bdental,? (and |& )?vision\b|\b(hsa|fsa)\b|\bstock options?\b|\bequity (grants?|package|compensation|awards?)\b|\b(wellness|fitness|gym|commuter|learning|education|home office|remote work|childcare|child care|daycare|meal|lunch|phone|internet|cell phone|professional development|learning and development|mental health) (stipends?|reimbursements?|allowances?|benefits?|budgets?|memberships?|subsid(y|ies)|days|support|resources|coverage|program)\b|\btuition (reimbursement|assistance)\b|\bemployee (discounts?|assistance program|stock purchase|resource groups?)\b|\beap\b|\bunlimited (pto|vacation)\b|\bpaid (holidays|vacation|sick|volunteer)\b|\bretirement (plans?|savings)\b|\bfree (lunch|lunches|snacks|meals|parking|coffee)\b|\bcompany[- ](paid|sponsored|match)\b|\b(annual|performance|sign[- ]on|signing|discretionary) bonus(es)?\b|\bbonus (plan|program|eligib\w+)\b|\bcompetitive (salary|pay|compensation|wages?|benefits)\b|\bbenefits (package|include|eligib\w+)\b|\bbackup (child|elder) ?care\b|\bfinancial (planning|wellness) (services|benefits?|program|resources)\b/i;
/** A job whose work is running those programs is asking for them, not offering them. */
const LINE_RUNS_BENEFITS = /\b(administer(s|ing)?|administration|process(es|ing)?|manag(e|es|ing)|reconcil(e|es|ing)|audit(s|ing)?|enroll(s|ing|ment)?|design(s|ing)?|oversee(s|ing)?)\b/i;

const BLURB_START = /^(our (mission|vision|values|culture|story|purpose)\b|at the heart of\b|founded in\b|headquartered in\b|we(’|')re (a|an|the|on a mission|backed|proud)\b|we are (a|an|the|on a mission|backed|proud)\b)/i;
/** The line is about the opening, even if it starts with the company's name ("Acme is seeking a ..."). */
const BLURB_HIRING = /\b(looking for|seeking|is hiring|are hiring|we(’|')re hiring|to join|you(’|')ll|you will|this role|the role|responsible for)\b/i;
const BLURB_VERB = String.raw`(?:,| (?:is|are|was|has|builds?|makes?|helps?|provides?|offers?|delivers?|powers?|exists|believes|operates|serves)\b|(?:’|')s\b)`;
const COMPANY_SUFFIX = /[\s,]+(inc|llc|ltd|corp|corporation|co|company|usa|plc|gmbh)\.?$/i;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * True for a sentence about the employer rather than the job ("Acme is a leading ...", "Our mission is ...",
 * "At Acme, we ..."). Postings open with these under no heading, and their words (the industry, the product,
 * the company's values) are not asks. A bullet is never one.
 */
export function isCompanyBlurb(text: string, company = ''): boolean {
  if (/^[-•*·]/.test(text) || BLURB_HIRING.test(text)) return false;
  if (BLURB_START.test(text)) return true;
  return aboutCompany(company).some((re) => re.test(text));
}

/** How a sentence about this employer starts. Kept for the last company asked about: a posting asks once per sentence. */
let lastCompany: { company: string; starts: RegExp[] } | null = null;
function aboutCompany(company: string): RegExp[] {
  if (lastCompany?.company !== company) lastCompany = { company, starts: companyStarts(company) };
  return lastCompany.starts;
}
function companyStarts(company: string): RegExp[] {
  let name = company.trim();
  while (COMPANY_SUFFIX.test(name)) name = name.replace(COMPANY_SUFFIX, '');
  if (name.length < 3) return [];
  const first = name.split(/\s+/)[0]!;
  const lead = String.raw`^(?:at |about |we(?:’|')re |we are )?`;
  // The whole name, with up to two more capitalised words ("Anduril Industries is ..."), or its first word alone.
  const starts = [new RegExp(`${lead}${escapeRe(name)}(?: [A-Z][\\w&.-]*){0,2}${BLURB_VERB}`, 'i')];
  if (first.length >= 4) starts.push(new RegExp(`${lead}${escapeRe(first)}${BLURB_VERB}`, 'i'));
  return starts;
}

/**
 * True for a line that is about the employer, not the job's asks: a legal notice, or a list of benefits.
 * Such lines sit in the middle of many postings with no heading to mark them, and their words ("mental health",
 * "accommodation", "dental") are not skills. Blocker checks still read every line: a notice can carry one.
 */
export function isBoilerplateLine(text: string): boolean {
  if (LINE_NOTICE.test(text)) return true;
  return LINE_BENEFIT.test(text) && !LINE_RUNS_BENEFITS.test(text);
}

export type AskLine = { text: string; context: Exclude<LineContext, 'ignore'> };

/** After a sentence about the employer or what it offers, the sentence that turns back to the job. */
const BACK_TO_THE_JOB = new RegExp(`${BLURB_HIRING.source}|\\b(requirements?|qualifications?|required|must (have|be|hold)|experience (with|in|using))\\b`, 'i');

/**
 * The lines of a posting that can ask for something: what `classifyLines` keeps, a sentence at a time, without
 * the notices, the benefits and the sentences about the employer. Skills and keywords are read from these only.
 *
 * A paragraph is read in order. A notice, a benefits sentence or a sentence about the employer is dropped, and
 * so is what follows it in that paragraph, until a sentence turns back to the job ("We are looking for ...",
 * "Requirements: ..."): a paragraph about the company stays out whole, while a one-paragraph posting keeps the
 * requirement written before its pay and benefits.
 *
 * `keep.aboutEmployer` leaves the sentences about the employer in: the keyword scan wants them, since the
 * industry a company names ("We are a fintech") is a word recruiters search resumes for. A skill is not asked
 * for by being named there, so skills are read without them.
 */
export function askLines(description: string, company = '', keep: { aboutEmployer?: boolean } = {}): AskLine[] {
  const out: AskLine[] = [];
  for (const line of classifyLines(description)) {
    if (line.context === 'ignore') continue;
    const blurbs = !keep.aboutEmployer && !/^[-•*·]/.test(line.text);
    let aside = false;
    for (const text of sentences(line.text)) {
      if (isBoilerplateLine(text) || (blurbs && isCompanyBlurb(text, company))) {
        aside = true;
        continue;
      }
      if (aside && !BACK_TO_THE_JOB.test(text)) continue;
      aside = false;
      out.push({ text, context: line.context });
    }
  }
  return out;
}

/** What a heading line says after its label ("Required: CDL" → "CDL"); '' when the line is only a heading. */
function afterLabel(line: string, header: LineContext): string {
  const colon = line.search(/[:：]/);
  if (colon < 0 || colon === line.length - 1) return '';
  // The words before the colon must be the heading by themselves ("Bonus points for: Go"), not part of a sentence.
  return headerContext(`${line.slice(0, colon)}:`) === header ? line.slice(colon + 1).trim() : '';
}

/** What kind of section a heading line starts; null when it is no heading we know. */
export function headerContext(line: string): LineContext | null {
  if (/^[-•*·]/.test(line)) return null; // bullets are never headers
  const ending = /(\.{3}|…|[:：])\s*$/; // "You’ll need to have:" / "What you’ll be doing..."
  const bare = line.replace(ending, '').trim();
  const words = bare.split(/\s+/).length;
  const looksLikeHeader = ending.test(line) || (words <= 5 && !/[.!?]$/.test(bare));
  if (!looksLikeHeader || bare.length > 60) return null;
  if (HEADER_PREFERRED.test(bare)) {
    // "MBA preferred" and "Spanish is a plus" are lines of a plain list, not the start of a preferred section.
    const fact = !/[:：]\s*$/.test(line) && PREFERRED_FACT.exec(bare);
    return fact && !HEADING_WORDS.test(fact[1]!) ? null : 'preferred';
  }
  if (HEADER_IGNORE.test(bare)) return 'ignore';
  if (HEADER_REQUIRED.test(bare)) return 'required';
  if (HEADER_OTHER.test(bare)) return 'other';
  if (/\b(qualifications|requirements)$/i.test(bare)) return 'required'; // "Lead teacher qualifications"
  return null;
}

/**
 * The sentences of a paragraph. A posting can be one long paragraph, where a pay or benefits sentence sits next
 * to a requirement: rules that drop a line are applied a sentence at a time, so they take only that sentence.
 * Cuts only after a word, a number or an acronym ("SQL.", but not "U.S.", "St." or an initial) and before a
 * capital, a quote or "$".
 */
export function sentences(text: string): string[] {
  return text
    .split(/(?<=(?:[a-z0-9)\]”"’'%]{2}|[A-Z]{2})[.!?])\s+(?=[“"(]?[A-Z$])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function classifyLines(description: string): DescriptionLine[] {
  const out: DescriptionLine[] = [];
  let current: LineContext = 'other';
  // After "What we offer: great pay", the bullets right under it are more perks; the first plain line ends them.
  let perks = false;
  const push = (text: string) => {
    if (LINE_PAY.test(text)) out.push({ text, context: 'ignore' });
    else if (LINE_NOT_ASK.test(text)) out.push({ text, context: current === 'ignore' ? 'ignore' : 'other' });
    else out.push({ text, context: current !== 'ignore' && LINE_PREFERRED.test(text) ? 'preferred' : current });
  };
  // The pay sentence of a paragraph is ignored; a requirement written in the same paragraph is not.
  const read = (text: string) => {
    if (LINE_PAY.test(text)) for (const sentence of sentences(text)) push(sentence);
    else push(text);
  };
  for (const raw of description.split('\n')) {
    const text = raw.trim();
    if (!text) continue;
    if (END_OF_POSTING.test(text)) break;
    if (perks && /^[-•*·▪●◦]\s/.test(text)) { out.push({ text, context: 'ignore' }); continue; }
    perks = false;
    const header = headerContext(text);
    if (header) {
      const said = afterLabel(text, header);
      // "Salary: $50,000" is one fact, not the start of a section: only that line is ignored.
      if (header === 'ignore' && said) {
        out.push({ text, context: 'ignore' });
        perks = true;
        continue;
      }
      current = header;
      // A short "Nice to have: AWS" is a heading and its first line in one: what follows the colon is kept.
      if (said) read(said);
      continue;
    }
    // A heading in capitals we don't know ("CORE ACCOUNTING EXPERIENCE") still ends the preferred part.
    if (current === 'preferred' && /^[^a-z]{8,60}$/.test(text) && /[A-Z]{3,}\W+[A-Z]{2,}/.test(text) && !/^[-•*·]/.test(text) && !/[\d,.;]/.test(text)) current = 'other';
    read(text);
  }
  return out;
}
