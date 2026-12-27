/**
 * Splits a job description into lines and labels each one by the section it
 * sits in, so "Kubernetes" under "Nice to have" weighs less than under
 * "Requirements", and company boilerplate is ignored entirely.
 */
export type LineContext = 'required' | 'preferred' | 'other' | 'ignore';

export interface DescriptionLine {
  text: string;
  context: LineContext;
  /** The line says itself that it, or some of it, is only a plus, in a part that isn't a list of pluses. */
  ownPlus?: true;
}

const HEADER_PREFERRED =
  /\b(preferred|nice[- ]to[- ]haves?|bonus|desired|desirable|good to have|additional (?:qualifications|preferences)|skills\/preferences|pluses|great skills to have|even better|(would|(’|')d) be (great|nice|awesome|a plus|useful|helpful|advantageous)|ideally|extra (credit|awesome|mile)|great to have|(helpful|advantageous),? (but )?not required|not required,? but)\b|^valued experience$|^((a )?(strong |big |huge )?plus|preferences|helpful(,? but not required| experience)?|(what (will |would |could |can )?|how to |how you )(make |makes |set |sets )?you (stand out|apart|even better)|(strong )?candidates may also have|strong candidates may.*|(an |the |our )?ideal candidates? (will )?also (has|have)|what (we(’|')d|we would) also (like|love) (you to have|to see)|.*\bwe prefer\b.*|you (might|may) also.*)$/i;
/** "Requirements and Preferred Background", "Required/Preferred Skills": what is asked and what is wished in one list, so a line is asked unless it says otherwise. */
const HEADER_BOTH =
  /(?<!\bnot )\b(?:required|requirements?|minimum|basic|mandatory)\b[^.:]{0,25}(?:\band\b|[&/,+])\s*(?:strongly |highly )?(?:preferred|desired|desirable|preferences|nice[- ]to[- ]haves?)\b|\b(?:preferred|desired|desirable)\b(?: \w+)?\s*(?:\band\b|[&/])\s*(?:required|minimum|mandatory)\b/i;
const PREFERRED_FACT = /^(.+?)[\s,(-]+(?:is |are |strongly |highly |but not required )*(?:preferred|desired|desirable|a plus|a bonus)\)?$/i;
const HEADING_WORDS = /^(?:(?:strongly|highly|certifications?|licenses?|job|additional|other|education(?:al)?|qualifications?|skills?|experiences?|requirements?|knowledge|abilities|attributes|background|and|or|&|\/|,)\s*)+$/i;
/** Work that has the words of a perks heading: a payroll or HR job's own duties. */
const RUNS_PERKS = /\b(administration|management|enrollment|analysis|operations|design|planning|accounting|processing|reporting|strategy|oversight|partnerships?)\b/i;
const HEADER_IGNORE = new RegExp(
  [
    String.raw`^(about (?!(the |this |your )?(role|job|team|position|you|opportunity|work)\b)|company (overview|description|profile|information|background|summary|values)|who we are(?! (looking|seeking))|(more )?about us|our (company|mission|culture|values|story|commitment|promise|guarantee)|(our )?core values|culture\b|benefits|perks|what we offer|compensation|pay (range|transparency|rate|scale)|salary|(weekly |competitive )?pay$|base (hourly )?pay|.*\bterms of service\b|privacy|create a job alert|equal (opportunity|employment)|eeoc?\b|life (at|benefits)|diversity|accommodations?|disclaimers?\b)`,
    // What the job gives.
    String.raw`^((and )?(we|here(’|')s what we|what (else )?(do )?we( can| have to|(’|')ll| will)?|.{2,30}) (offers?|provides?)( \(.*| (you|the following|benefits|for (full|part)).*)?|what (you(’|')ll|you will|you can|you)( also)? (get(?! to)|gain|earn|receive|enjoy|love)\b.*|what you can expect from us|what(’|')?s in it for (you|me).*|how we support you|total rewards.*|(career|growth|advancement|promotional) (advantages|opportunities|benefits|growth).*|.*\b(benefits|perks)( (package|include|includes|of working.*|offered|available|– .*|- .*))?)$`,
    String.raw`^(the )?(our )?.{0,30}\b(benefits (and|&) perks|perks (and|&) benefits|pay (and|&) (benefits|perks)|compensation (and|&) benefits)$`,
    // Why they think you'd like it, and how hiring goes.
    String.raw`^(so )?why (?!(this|the) (role|job|position)\b)|^why (this|the) (role|job|position) is (great|for you)|^what (makes|sets) (us|this|.{2,20}) (different|apart|special|unique)$`,
    String.raw`^(what )?this role is not\b|^what this (role|job) is not|^what you(’|')ll learn|^the perks\b|^our .{2,20} love$|^our (purpose|vision)|^working (here|at )`,
    String.raw`^(wir bieten|was wir bieten|das bieten wir|warum wir|deine benefits|(nuestros )?beneficios|(te |que )?ofrecemos|lo que ofrecemos|nous offrons|avantages)\b`,
  ].join('|'),
  'i',
);

const QUALITY = String.raw`(?:qualifications?|requirements?|requisites|prerequisites|skills?|skillsets?|competenc(?:y|ies)|abilities|knowledge|attributes|characteristics|traits|experiences?|education|background|certifi(?:cations?|cates?)|licen[sc]es?|licensure|registrations?|credentials|expertise|training|proficienc(?:y|ies)|must[- ]haves?|qualities)`;
/** Words that say which skills or requirements a heading means ("Key", "Technical"), never a kind of work ("Customer experience"). */
const WHICH = String.raw`(?:key|core|minimum|basic|required?|essential|necessary|needed|technical|professional|personal|soft|hard|functional|leadership|job|position|role|work|working|previous|prior|relevant|specific|general|other|special|computer|language|mathematical|math|reasoning|communication|physical|formal|desired|total|candidate|applicant|employment|educational?|academic|mandatory|critical|primary|knowledge|skills?|experience|education|lead|the|your|our|and|or|&|of|for|this|these|with)`;
const HEADER_REQUIRED = new RegExp(
  [
    String.raw`^(requirements?|required|(basic|minimum|required|key|job) qualifications|qualifications|must[- ]haves?|what you(’|')ll need|you(’|')ll need|you need|you must (have|be)|what you bring|what we(’|')re looking for|who you are|you have|you bring|essential|minimum$)`,
    String.raw`^(?:${WHICH}\s+)*${QUALITY}(?:[\s,/&+-]+(?:${WHICH}|${QUALITY}|requirements?|required|needed|necessary))*$`,
    String.raw`^what (you(’|')ll|you will|you|you should|you can|will you|do you|you(’|')ll need to)\s*(need|bring|have|require|must have|possess)\b`,
    String.raw`^what (are )?we(’|'| a)?(re)? ?(are )?(look|looking|need|require|expect|ask|value|want|will ask|seek|hope)\b`,
    String.raw`^(who|what) (we(’|')re|we are|are we|we) (looking for|seeking|need|want)|^who (thrives|will thrive|should apply|you(’|')ll be|succeeds)|^(we(’|')re|we are) (looking for|seeking)`,
    String.raw`^(about you|a bit about you|more about you|your (profile|background|experience|skills|qualifications|expertise|toolkit)|mindset)$|^(the |our |your )?(ideal|successful|right|perfect|strong) (candidate|applicant|person|fit)|^candidate (profile|requirements|qualifications)`,
    String.raw`^you (are|have|bring|possess|need|must|should|might be|may be|could be|will need|will have|will bring)\b(?!.*\b(responsible|opportunity)\b)|^you(’|')(re|ve) |^you(’|')ll (thrive|bring|need|be a (great|good)|succeed|fit)|^what makes you\b|^(this|the) (role|job) (is|might be|may be) (for you|a (good|great) fit)|^(to (be successful|succeed)|what (it|does it) takes?|what should you|are you (a|the) (good|right|great)|is this you|how you(’|')ll succeed)`,
    String.raw`^((the|your) )?(skills|experience|qualifications)( and \w+)? (you(’|')ll|you will|you) (bring|need|have)$|^you (might|may|could) be a (good |great )?fit\b|^you will thrive\b|^(an |the )?ideal candidate (has|is|will)\b|^to (excel|thrive|be considered),? ?(in|you)\b|^who (tends to|will|would) thrive`,
    String.raw`^(?:${WHICH}\s+)*(?:minimum|required?|key|core|basic) (?:${QUALITY}|capabilities)(?:[\s,/&+-]+(?:and\s+)?(?:${QUALITY}|capabilities|behaviors))+$|^(?:your |soft |technical |required |key )skills and (?:abilities|capabilities)( include)?$|^(?!physical|travel|mental|environmental|background)[\w. -]{0,30}\b(?:clearance|citizenship|person|eligibility|degree|license|experience|skill)s? requirements?$`,
    String.raw`^((dein|ihr|unser) (profil|anforderungsprofil)|das bringst du mit|was du mitbringst|das bringen sie mit|qualifikation(en)?|anforderungen|requisitos|perfil|tu perfil|profil recherch[ée]|votre profil|vos comp[ée]tences|compétences)\b`,
  ].join('|'),
  'i',
);
const DUTY = String.raw`(?:responsibilit(?:y|ies)|responsibilites|duties|accountabilities|functions|tasks|deliverables|objectives|priorities)`;
/** "Essential" and "Required" name duties as often as skills. */
const ESSENTIAL_DUTIES = new RegExp(String.raw`^(essential|required|minimum|key|core|primary)\b.{0,20}\b${DUTY}\b`, 'i');
const HEADER_DUTIES = new RegExp(
  [
    String.raw`^(responsibilities|key responsibilities|duties|day[- ]to[- ]day|in this role|a (typical )?day in the life|your day[- ]to[- ]day)`,
    String.raw`^[\w’',&/() -]{0,40}\b${DUTY}(( of the (job|role|position)| may| will)? include:?| \([^)]*\)| (and|&) [\w ]{3,30})?$`,
    String.raw`^(here(’|')s )?(what|how|where) (you(’|')ll|you will|will you|you(’|')d|you would|you|you can) (actually |also |be |get to |make |have |spend |contribute|do\b|own\b|work\b|build\b|lead\b|drive\b|impact|help|tackle|focus|deliver|create|take on|accomplish|achieve)`,
    String.raw`^(here(’|')s |here is )?(what )?(a|your|the) (typical )?(day|week)\b.{0,30}(look|like|as an?|include)|^(a )?typical (day|week)|^how will you\b|^your life as\b|^(you(’|')ll|you will)( be)?( doing| responsible for)?$|^you(’|')ll (be|have the opportunity|get to|own|lead|build|work)\b|^you will be\b`,
    String.raw`^your (role|impact|mission|work|focus|job|contribution|responsibilities|tasks|(first )?.{0,12}days)\b|^the (work|impact|mission)( you.*)?$|^scope( of (work|the role|responsibilities))?$|^(your |in your |in the |the )?first .{0,12}(days|months|year)`,
    String.raw`^what (does )?success (look|means)|^(how )?success (in this role|looks like|is measured|will be measured|metrics|measures)|^how (we(’|')ll measure success|success is measured|you(’|')ll be measured)|^(key )?performance (indicators|expectations|metrics|measures)|^(key )?(kpis|outcomes|deliverables|expectations|measures of success)$`,
    String.raw`^(our |the |your )?(tech(nology|nical)?|current|core)? ?(stack|toolset|tools|technologies)( (we|you).*| includes?)?$|^(tools|technologies) `,
    String.raw`^((deine|ihre|meine) (aufgaben|rolle|verantwortung)|aufgaben|das (erwartet dich|machst du)|responsabilidades|funciones|tus (funciones|responsabilidades)|(vos|tes) missions|missions)\b`,
  ].join('|'),
  'i',
);
const HEADER_SUMMARY = new RegExp(
  [
    String.raw`^about (the|this|your) (role|job|position|opportunity|work)|^(the|this) (role|job|position|opportunity)( .{0,20})?$|^(role|position|job|overview|description|summary|purpose|opportunity)$|^overview|^why (this|the) (role|job|position)|^job (summary|description)|^position summary`,
    String.raw`^(general |brief |the )?(job|role|position|general|executive|internship|opportunity|assignment|project|program)? ?(summary|overview|description|purpose|objective|profile|mission|snapshot)( of (the )?(job|role|position|duties|responsibilities))?$`,
  ].join('|'),
  'i',
);
/** Facts about the opening that are not its work or its asks: where, when, how heavy, who else is there. */
const HEADER_ASIDE = new RegExp(
  [
    // How hiring goes, and notices: not asks, but a visa or clearance rule can sit there, so blockers read them.
    String.raw`^(our |the )?(hiring|interview|interviewing|application|recruitment|recruiting|selection) (process|steps|timeline|instructions)|^(how )?to apply\b|^next steps|^what happens next|^(candidate|recruitment|recruiting|applicant) .*(notice|safety|fraud|scams?|statement)|^(important |please )?note\b|^(legal|additional) (notices?|disclosures?)`,
    String.raw`^(primary |work |job |office |our )?(locations?|address)( (and|&) (travel|schedule|hours|compensation|pay|commute).*)?$|^where you(’|')?(ll| will) (work|be)`,
    String.raw`^(work |working |job |shift |scheduling |schedule )?(schedule|hours|shifts?|availability)( .{0,20})?$|^(available )?shifts?( available)?$`,
    String.raw`^(typical |the )?(physical(?! therap)|mental(?! health)|environmental|work(ing)?|job)\b.{0,30}\b(demands?|conditions?|environment|setting|effort|activities)\b.*$|^((mental|environmental)( (and|&|/) physical)?|physical|pre-?employment|location|application|travel) (requirements|demands).*|^physical (?!therap|educat|security|design|assets?|inventory|science).*|^(work )?environment\b.*`,
    String.raw`^travel\b.{0,25}$|^(ada|osha)\b|^reports? to|^(job|employment|position|contract) (type|status|title|id|code|number|class\w*|category|level|grade)$|^(flsa|exempt|department|division|company|employer|industry|start date|duration|positions? available|employee type|req(uisition)? (id|number)|title)\b.{0,15}$`,
    String.raw`^(additional|other|more|further) (information|details|info|considerations)$|^(position|job|role|contract|engagement|program|the) details$|^details$|^other$|^(work authorization|eligibility|visa|sponsorship|ability to (commute|relocate)).{0,20}$|^(position )?highlights$`,
    String.raw`^(about )?(the|our|your|meet the) (team|office|store|community|facility|location|department|client)$|^who you(’|')ll work with$|^(how we work|our way of working)$|^other duties( as assigned)?$`,
  ].join('|'),
  'i',
);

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
/** "Lift 50 pounds, with or without reasonable accommodation" says what the work takes. */
const EITHER_WAY = /,?\s*\bwith(?:\s?\/\s?|(?:,? or | and | ?\/ ?or )?)without (?:an? )?(?:reasonable )?accommodations?\b/gi;
/** "3 years of experience with health plans", "Knowledge of PTO systems": asked for, not offered. */
const LINE_KNOWS = /^\W*(?:\d+\+?(?:\s?(?:-|–|to)\s?\d+)?\+? years?\b|(?:(?:strong|working|direct|prior|previous|proven|solid|deep|demonstrated|hands-on|basic|good|some) )*(?:experience|knowledge|understanding|familiarity)\b|must (?:have|hold|possess|be able)\b)/i;
/** A job whose work is running those programs is asking for them, not offering them. */
const LINE_RUNS_BENEFITS = /\b(administer(s|ing)?|administration|process(es|ing)?|manag(e|es|ing)|reconcil(e|es|ing)|audit(s|ing)?|enroll(s|ing|ment)?|design(s|ing)?|oversee(s|ing)?)\b/i;

/** How to apply, what it pays, where to follow the employer, or one perk alone on a bullet. */
const LINE_NOT_THE_JOB = new RegExp(
  [
    String.raw`^\W*(flexible spending|health savings|dependent care|(short|long)[- &/a-z]*disability|(company[- ]paid |basic |voluntary )?life insurance|(generous |unlimited |flexible )?(paid (time off|holidays|vacation|sick|parental)|vacation\b)|tuition (reimb|assist)|(employee|team member|staff) discounts?|commuter|(parental|maternity) leave|employee assistance program|retirement (plan|savings)|free (lunch|parking|snacks|meals)|referral bonus|sign[- ]on bonus|relocation (assistance|package))`,
    String.raw`^\W*(follow (us|@)|visit (us|our (web|site|career|page))|connect with us|check (us )?out|(to )?learn more|for more information|apply (now|today|here|online|directly)|submit your|ready to (apply|join)|join (us|our team)\b(?!.*\b(as an?|where|you(’|')ll|you will)\b)|come (join|grow)|please note|click here)`,
    String.raw`\bcommunity\b.*https?://`,
    String.raw`\b(women|females?|minorit\w+|bipoc|lgbt\w*|veterans?|divers\w+|disabilit\w+|backgrounds?|underrepresented)\b.*\bencouraged to apply\b|\b(EOE|EEO|AA)/|/(females?|vets?|veterans?|disability)/|\b(to )?complete your application\b|\b(upload|attach|include|submit|send)( us)? (a|an|your|the) ((updated|current) )?(resume|cv|cover letter)`,
    String.raw`^\W*(the |our )?((anticipated|expected|estimated|target|current|annual|hourly|base|full|starting|total) )*(salary|pay|compensation|wages?)( ranges?| rates?| bands?)?\b.{0,60}(\$|\branges?\b|\bis\b|\bdepend|\bbased\b)`,
    String.raw`\b(reasonable|special|any) (accommodations?|assistance)\b.*\b(contact|email|request|reach|notify)|\b(contact|email)\b.*\b(reasonable|special) (accommodations?|assistance)`,
    String.raw`^\W*(eligible for (?!.*licen)|this (role|position) is eligible|we offer\b|in addition to (your|a|base) )`,
  ].join('|'),
  'i',
);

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
  if (LINE_NOTICE.test(text.replace(EITHER_WAY, '')) || LINE_NOT_THE_JOB.test(text)) return true;
  return LINE_BENEFIT.test(text) && !LINE_RUNS_BENEFITS.test(text) && !LINE_KNOWS.test(text);
}

export type AskLine = { text: string; context: Exclude<LineContext, 'ignore'> };

/** After a sentence about the employer or what it offers, the sentence that turns back to the job. */
const BACK_TO_THE_JOB = new RegExp(`${BLURB_HIRING.source}|\\b(requirements?|qualifications?|required|(successful|ideal|strong) candidates? (will|must|should)|must (have|be|hold)|experience (with|in|using))\\b`, 'i');

/**
 * What a line still requires when part of it is only a plus: "CPA preferred, 2+ years GAAP, Excel" requires GAAP and
 * Excel; "SQL required; Python a plus" requires SQL. A list that ends in "preferred" is all preferred.
 */
function requiredOf(text: string): string {
  return text
    .split(/;\s*/)
    .map((part) => {
      let rest = part;
      for (let m; (m = LINE_PREFERRED.exec(rest)); ) rest = /^[^,]*,\s*(.*)$/s.exec(rest.slice(m.index + m[0].length))?.[1] ?? '';
      return rest;
    })
    .filter((part) => /[A-Za-z]{2}/.test(part))
    .join('; ');
}

/** The parts keywords are read from: the job's summary, its duties and what it requires. */
const KEYWORD_PARTS: ReadonlySet<PostingPart> = new Set(['opening', 'summary', 'duties', 'required']);
/** An opening sentence that is about the job, in a posting whose duties or requirements have headings of their own. */
const OF_THE_JOB = /\b(this (role|position|job|person)|the (role|position|ideal)|as (an?|the|our)|responsible for|you(’|')?(ll| will)|looking for|seeking|hiring|to join|will (be|lead|own|support|manage|work|help|serve|provide|perform))\b/i;

/**
 * The lines of a posting that say what the job is or asks for, a sentence at a time: its summary, its duties, what
 * it requires and, unless `keep.preferred` is false, what would be nice to have. Skills and keywords are read from
 * these only. Left out: the company's story, benefits, pay, legal notices, how hiring goes, and facts such as the
 * place, the schedule and the physical demands.
 *
 * What comes before the first heading is often the company's story. When the posting marks its duties or
 * requirements, only the opening sentences about the job are kept; when it has no such headings, the whole text is
 * read, less what is plainly not about the job.
 *
 * A paragraph is read in order. A notice, a benefits sentence or a sentence about the employer is dropped, and
 * so is what follows it in that paragraph, until a sentence turns back to the job ("We are looking for ...",
 * "Requirements: ..."): a paragraph about the company stays out whole, while a one-paragraph posting keeps the
 * requirement written before its pay and benefits.
 */
export function askLines(description: string, company = '', keep: { preferred?: boolean } = {}): readonly AskLine[] {
  const key = `${company}\n${keep.preferred !== false}`;
  if (lastAsked?.description !== description || lastAsked.key !== key) lastAsked = { description, key, lines: readAsks(description, company, keep) };
  return lastAsked.lines;
}
let lastAsked: { description: string; key: string; lines: readonly AskLine[] } | null = null;

function readAsks(description: string, company: string, keep: { preferred?: boolean }): AskLine[] {
  const lines = partLines(description);
  const has = (p: PostingPart) => lines.some((l) => l.part === p);
  const headed = has('duties') || has('required');
  // Its duties or its requirements are under a heading we don't know: read the lines that may be them.
  const thin = !(has('duties') && has('required'));
  const out: AskLine[] = [];
  // A posting that lists what it prefers and nothing it requires asks for those.
  const preferredIn = keep.preferred !== false || !has('required');
  for (const { text: said, context: known, part: under, unsure, plus } of lines) {
    // A line that is a plus only in part is read for the rest of it.
    const line = plus && keep.preferred === false ? requiredOf(said) : said;
    if (!line) continue;
    const at = plus && keep.preferred === false ? plus : under;
    const maybe = thin && unsure && (at === 'ignore' || at === 'aside') && !LINE_PAY.test(line);
    const part = maybe ? 'opening' : at;
    const context = maybe && known === 'ignore' ? 'other' : known;
    if (context === 'ignore' || !(KEYWORD_PARTS.has(part) || (part === 'preferred' && preferredIn))) continue;
    const bullet = BULLET.test(line);
    let aside = false;
    for (const text of sentences(line)) {
      if (isBoilerplateLine(text) || (!bullet && isCompanyBlurb(text, company))) {
        aside = true;
        continue;
      }
      if (aside && !BACK_TO_THE_JOB.test(text)) continue;
      if (part === 'opening' && (headed || maybe) && !bullet && !OF_THE_JOB.test(text) && !BACK_TO_THE_JOB.test(text)) continue;
      aside = false;
      out.push({ text, context });
    }
  }
  return out;
}

/** What a heading line says after its label ("Required: CDL" → "CDL"); '' when the line is only a heading. */
function afterLabel(line: string, header: PostingPart): string {
  const colon = line.search(/[:：]/);
  if (colon < 0 || colon === line.length - 1) return '';
  // The words before the colon must be the heading by themselves ("Bonus points for: Go"), not part of a sentence.
  return headingPart(`${line.slice(0, colon)}:`) === header ? line.slice(colon + 1).trim() : '';
}

/**
 * The part of a posting a line sits in. Keywords come from the job's summary, its duties and what it requires
 * (`KEYWORD_PARTS`); "opening" is what comes before the first heading, where the company's story and the job's own
 * summary are often mixed.
 */
export type PostingPart = 'opening' | 'summary' | 'duties' | 'required' | 'preferred' | 'aside' | 'ignore';

const PART_CONTEXT: Record<PostingPart, LineContext> = {
  opening: 'other',
  summary: 'other',
  duties: 'other',
  aside: 'other',
  required: 'required',
  preferred: 'preferred',
  ignore: 'ignore',
};
/** What an employer asks of a person: under a heading of its own making ("You might thrive in this role if"), a list of these is the requirements. */
const ASKS = /\byears?\b|\byrs\b|\bdegree\b|\bdiploma\b|\bGED\b|\blicen[sc]ed?\b|\bcertifi(?:ed|cat\w+)\b|\bexperienced? (?:in|with|as|using|working|building|leading|managing)\b|\bexperience\b|\babilit(?:y|ies) to\b|\bable to\b|\bknowledge\b|\bproficien(?:t|cy)\b|\bfamiliar(?:ity)?\b|\bunderstanding of\b|\bskills?\b|\bcomfortable\b|^\W*(?:you |must|strong |excellent |solid |proven |passion|willing)/i;
/** Under a heading about what the body does, "ability to stand" is a fact about the place, not a skill. */
const BODILY = /\b(?:lift|carry|stand|sit|walk|bend|stoop|kneel|climb|reach|crouch|push|pull|see|hear|vision|hearing|lbs|pounds)\w*\b/i;
/** Its words say the list is only a plus. */
const ONLY_A_PLUS = /\b(?:even better|a plus|plus(?:es)? if|bonus|not required|not necessary|nice|advantageous|useful|(?:would|(?:’|')d) (?:love it|be (?:great|helpful))|helps? if|extra (?:mile|awesome)|stands? out|sets? you apart|may also|might also|valued|perfect world)\b/i;
/** What the job gives or how it is applied for, whatever the list under it looks like. */
const NOT_ASKS = /\b(?:benefits?|perks?|pay|compensation|we offer|offers?|you(?:’|')?(?:ll| will) (?:get|receive|learn|gain)|(?:how )?to apply|apply (?:now|today|here|online)|interview|growth|training|time off|holidays|safety-sensitive|not be (?:right|a (?:good )?fit)|sign(?:ing)?[- ]?on|(?:signing|referral|retention) bonus(?:es)?)\b|\$\d/i;
/** "Spanish strongly preferred, but not required": one plus among the asks, not what the list under it is. */
const ONE_PLUS = /^[^(:]+ (?:preferred|desired|helpful),? but not (?:required|necessary)[.\s]*$/i;
const LEAST_ASKS = 0.6;
/**
 * Whether the list under a heading we don't know is what the job asks for: 'required' or 'preferred' when most of its
 * lines are ("5+ years of ...", "Ability to ..."), else null.
 */
export function listAsks(heading: string, list: readonly string[]): 'required' | 'preferred' | null {
  if (list.length < 2 || heading.length > 170 || NOT_ASKS.test(heading)) return null;
  const least = list.length * LEAST_ASKS;
  if (list.filter((l) => ASKS.test(l) && (!LINE_BENEFIT.test(l) || LINE_KNOWS.test(l))).length < least || list.filter((l) => BODILY.test(l)).length >= least) return null;
  // "Hotel experience is always a plus! Applicants should have:" speaks of the list in its last sentence.
  return ONLY_A_PLUS.test(sentences(heading).at(-1) ?? '') && !ONE_PLUS.test(heading) && !/\bmust[- ]haves?\b/i.test(heading) ? 'preferred' : 'required';
}
/** A line that brings in the list under it, and the list. */
function listUnder(line: string, lines: readonly string[], from: number): string[] {
  if (BULLET.test(line) || /[.!;,]$/.test(line)) return [];
  let to = from;
  while (to < lines.length && BULLET.test(lines[to]!)) to++;
  return lines.slice(from, to);
}

/** A longer line that can only be a heading: "What success looks like in your first year". */
const HEADING_OPENING = /^(what|who|why|how|where|about|in your|your first|here(’|')s what|you (might|may|could) be a|great to have)\b/i;

const NAMES_DUTIES = new RegExp(String.raw`\b${DUTY}\b|\bjob (summary|description)\b|\bin this role,? you\b`, 'i');
const NAMES_ASKS = /\b(qualifications|requirements|required skills)\b/i;
/** A heading and its first sentence that lost the line between them: "Position SummaryAcme is seeking". */
const GLUED = /^((?:[A-Z][\w/&’'-]*,? |and |of |the |& ){0,6}(?:Summary|Overview|Description|Responsibilities|Duties|Functions|Qualifications|Requirements|Skills|Experience))(?=[A-Z][a-z’']+ )/;
const BULLET = /^[-•*·▪●○◦]/;

/**
 * A line that starts a part of the job in words of its own: "Responsibilities of the Contract Analyst", "Candidate
 * Qualifications (Knowledge, Skills and Other Abilities)". Read only as a whole line above a list or a paragraph.
 */
function looseHeading(line: string, next: string | undefined): PostingPart | null {
  if (!next || line.length > 120 || BULLET.test(line) || /[.!;,]$/.test(line) || line.split(/\s+/).length > 14) return null;
  if (!/^[^\p{L}]*\p{Lu}/u.test(line) || HEADER_PREFERRED.test(line) || HEADER_IGNORE.test(line) || HEADER_ASIDE.test(line) || /[:：]\s*\S/.test(line)) return null;
  if (!BULLET.test(next) && !/[:：]$/.test(line) && next.length < line.length) return null;
  return NAMES_DUTIES.test(line) ? 'duties' : NAMES_ASKS.test(line) ? 'required' : null;
}

/** A line that could be a heading we don't know: short, no full stop, over a list or a longer line. */
const headingShaped = (line: string, next: string | undefined) =>
  !!next && line.length <= 90 && !BULLET.test(line) && !/[.!;,]$/.test(line) && /^[^\p{L}]*\p{Lu}/u.test(line) && (/[:：?]$/.test(line) || BULLET.test(next) || next.length > 2 * line.length);

/** "$2,500 sign-on bonus", "Pay/Benefits Information". */
const A_BONUS = /\b(?:sign(?:ing)?[- ]?on|signing|referral|retention|annual|quarterly|performance) bonus(?:es)?\b|^pay ?(?:\/|&|and) ?benefits?\b/i;

/** A longer heading of wishes: "Desired Experience / Nice to Have", "Special knowledge (nice to have, but not required)". */
const WISHES_HEADING = /^[^.;]{0,40}[\s(/–-]nice[- ]to[- ]haves?(?:,? but not required)?\)?(?: \/ [\w ]{1,25})?$|^nice[- ]to[- ]haves? \/ [\w ]{1,25}$|\(preferred\)$/i;

/** "Must have 2 years experience", "You must have a car", "Required 3 years in sales": short like a heading, but an ask of its own, and the list goes on under it. */
const YEARS_NAMED = /\d\)?\s*\+?\s*(?:years?|yrs?)\b/i;
const ASK_OPENING = /^(?:you )?must (?:have|be|possess) (?:an? |the |own |your |at least )?(?=\S)/i;
const HEADING_ENDS = /\b(?:skills?|qualifications?|requirements?|qualities|attributes|abilities|traits|criteria|competenc\w+|credentials|following|these|items|list|to|have|be|work|the (?:role|job|position))$/i;
const JUST_EXPERIENCE = /^(?:(?:work|relevant|prior|previous|professional|required|key|job|technical|skills?|and|&|knowledge|\/)\s*)*experiences?$/i;
function asksItself(line: string): boolean {
  if (/[:：…]\s*$|\.{3}\s*$/.test(line)) return false;
  if (YEARS_NAMED.test(line)) return true;
  const rest = ASK_OPENING.test(line) ? line.replace(ASK_OPENING, '').trim() : '';
  return rest !== '' && !HEADING_ENDS.test(rest) && !JUST_EXPERIENCE.test(rest);
}

/** What part of a posting a heading line starts; null when it is no heading we know. */
export function headingPart(line: string): PostingPart | null {
  if (/^[-•*·]/.test(line)) return null; // bullets are never headers
  const ending = /(\.{3}|…|[:：])\s*$/; // "You’ll need to have:" / "What you’ll be doing..."
  // An emoji or a number before a heading ("🚀 What you'll do", "2. Requirements") is not part of its words.
  const bare = line.replace(ending, '').replace(/^(?:[^\p{L}\p{N}("“¿¡]+|\d{1,2}[.)]\s+)/u, '').trim();
  const words = bare.split(/\s+/).length;
  if (!bare || bare.length > 60) return null;
  const looksLikeHeader = ending.test(line) || (words <= 5 && !/[.!]$/.test(bare)) || (words <= 9 && (HEADING_OPENING.test(bare) || WISHES_HEADING.test(bare)) && !/[.!;]/.test(bare.replace(/, but/i, '')) && (WISHES_HEADING.test(bare) || !bare.includes(',')));
  if (!looksLikeHeader) return null;
  const said = bare.replace(/[\s?!]+$/, '');
  if (A_BONUS.test(said)) return 'ignore';
  if (HEADER_BOTH.test(said)) return 'required';
  if (HEADER_PREFERRED.test(said) && !/\bmust[- ]haves?\b/i.test(said)) {
    // "Preferred 2 years experience": a wish of its own; what follows may well be asked for.
    if (YEARS_NAMED.test(said) && !ending.test(line)) return null;
    // "MBA preferred" and "Spanish is a plus" are lines of a plain list, not the start of a preferred section.
    const fact = !/[:：]\s*$/.test(line) && PREFERRED_FACT.exec(said);
    return fact && !HEADING_WORDS.test(fact[1]!) ? null : 'preferred';
  }
  if (HEADER_IGNORE.test(said) && !RUNS_PERKS.test(said)) return 'ignore';
  if (HEADER_ASIDE.test(said)) return 'aside';
  if (ESSENTIAL_DUTIES.test(said)) return 'duties';
  if (HEADER_REQUIRED.test(said)) return 'required';
  if (HEADER_DUTIES.test(said)) return 'duties';
  if (HEADER_SUMMARY.test(said)) return 'summary';
  if (/\b(qualifications|requirements)$/i.test(said)) return 'required'; // "Lead teacher qualifications"
  return null;
}

/** The part a long line opens with a label for ("JOB SUMMARY: Assist students with ..."); only parts of the job. */
function labelPart(line: string): PostingPart | null {
  const colon = line.search(/[:：]/);
  if (colon < 4 || colon > 60 || colon === line.length - 1 || /[.!?]\s/.test(line.slice(0, colon))) return null;
  const part = headingPart(line.slice(0, colon + 1));
  return part === 'aside' || part === 'ignore' ? null : part;
}

/** What kind of section a heading line starts; null when it is no heading we know, or only a fact about the opening. */
export function headerContext(line: string): LineContext | null {
  const part = headingPart(line);
  return part === null || part === 'aside' ? null : PART_CONTEXT[part];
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

interface PartLine extends DescriptionLine {
  part: PostingPart;
  /** Under a heading we don't know, after a part that isn't about the job: it may be about the job again. */
  unsure?: boolean;
  /** A line that says itself that it (or some of it) is only a plus: the part it sits in. */
  plus?: PostingPart;
}

export function classifyLines(description: string): DescriptionLine[] {
  return partLines(description).map(({ text, context, plus }) => (plus ? { text, context, ownPlus: true } : { text, context }));
}

/** The last posting read: its skills, its years and its flags each start from the same lines. */
let lastRead: { description: string; lines: readonly PartLine[] } | null = null;

function partLines(description: string): readonly PartLine[] {
  if (lastRead?.description !== description) lastRead = { description, lines: readParts(description) };
  return lastRead.lines;
}

function readParts(description: string): PartLine[] {
  const out: PartLine[] = [];
  let part: PostingPart = 'opening';
  // The context a line has for the other readers (blockers, years): a fact about the opening keeps the one before it.
  let current: LineContext = 'other';
  // After "What we offer: great pay", the bullets right under it are more perks; the first plain line ends them.
  let perks = false;
  const ignore = (text: string) => out.push({ text, context: 'ignore', part: 'ignore' });
  const mark = () => (unsure ? { unsure } : {});
  const push = (text: string) => {
    if (LINE_PAY.test(text)) ignore(text);
    else if (LINE_NOT_ASK.test(text)) out.push({ text, context: current === 'ignore' ? 'ignore' : 'other', part: 'aside' });
    else {
      const preferred = current !== 'ignore' && LINE_PREFERRED.test(text);
      out.push({ text, context: preferred ? 'preferred' : current, part: preferred && part !== 'aside' ? 'preferred' : part, ...(preferred && part !== 'preferred' ? { plus: part } : {}), ...mark() });
    }
  };
  // The pay sentence of a paragraph is ignored; a requirement written in the same paragraph is not.
  const read = (text: string) => {
    if (LINE_PAY.test(text)) for (const sentence of sentences(text)) push(sentence);
    else push(text);
  };
  let unsure = false;
  // Under a heading we took for asks by its list: the parts to go back to where that list ends.
  let before: { part: PostingPart; current: LineContext } | null = null;
  const all = description
    .split('\n')
    .flatMap((l) => l.trim().replace(GLUED, '$1\n').split('\n'))
    .filter(Boolean);
  // Right under a heading of wishes, "Education: High school diploma" and "Experience: at least 1 year" are the wishes.
  let wishes = false;
  for (const [i, text] of all.entries()) {
    if (END_OF_POSTING.test(text)) break;
    if (perks && /^[-•*·▪●○◦]\s/.test(text)) { ignore(text); continue; }
    perks = false;
    const header = headingPart(text) ?? labelPart(text) ?? looseHeading(text, all[i + 1]);
    if (header) {
      const said = afterLabel(text, header);
      if (wishes && header === 'required' && said && !/\b(?:required|minimum|must|basic)\b/i.test(text)) {
        out.push({ text, context: 'preferred', part: 'preferred' });
        continue;
      }
      wishes = header === 'preferred' && !said;
      // "Salary: $50,000" is one fact, not the start of a section: only that line is ignored.
      if (header === 'ignore' && said) {
        ignore(text);
        perks = true;
        continue;
      }
      // So is "Location: Austin, TX".
      if (header === 'aside' && said) {
        out.push({ text, context: current, part: current === 'ignore' ? 'ignore' : 'aside' });
        continue;
      }
      part = header;
      before = null;
      unsure = false;
      current = header !== 'aside' ? PART_CONTEXT[header] : current === 'ignore' ? 'other' : current;
      // A short "Nice to have: AWS" is a heading and its first line in one: what follows the colon is kept.
      // "Required Clearance: Top Secret" says nothing without its label.
      if (header === 'required' && !said && asksItself(text)) read(text);
      if (said) read(/\bclearance\b[^:：]*[:：]/i.test(text) ? text : said);
      continue;
    }
    wishes &&= /^[^:\n]{3,50}:\s*\S/.test(text);
    if (before && !BULLET.test(text)) {
      ({ part, current } = before);
      before = null;
    }
    const asks = part === 'preferred' ? null : listAsks(text, listUnder(text, all, i + 1));
    if (asks && (asks === 'preferred' || part !== 'required')) {
      before = { part, current };
      part = current = asks;
      unsure = false;
      if (text.length > 70) read(text);
      continue;
    }
    if ((part === 'ignore' || part === 'aside') && headingShaped(text, all[i + 1])) unsure = true;
    // A heading in capitals we don't know ("CORE ACCOUNTING EXPERIENCE") still ends the preferred part.
    if (current === 'preferred' && /^[^a-z]{8,60}$/.test(text) && /[A-Z]{3,}\W+[A-Z]{2,}/.test(text) && !/^[-•*·]/.test(text) && !/[\d,.;]/.test(text)) {
      current = 'other';
      part = 'duties';
    }
    read(text);
  }
  return out;
}
