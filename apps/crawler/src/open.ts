/**
 * Postings that are not a job someone can get now, by their own words: a talent pool, a job that was filled, a
 * deadline that has passed, last summer's internship. Boards leave them up for months, and applying to one is time lost.
 */

/** "New York – Job Pool", "Literacy Coach (Accepting Interest Only)", "Reverse Engineer – FUTURE NEED"; not a "Talent Network Manager". */
const POOL_TITLE =
  /\b(?:talent|candidate|applicant|job|resume) (?:pool|pipeline|community|network|bank)\b(?!\s*(?:\w+\s+)?(?:manager|specialist|coordinator|director|lead|partner|associate|analyst|recruiter|engineer))|\bfuture (?:opportunit\w*|openings?|considerations?|needs?|roles?|positions?|hir(?:es?|ing))\b|\bfor pooling\b|\b(?:accepting )?interest only\b|\bexpressions? of interest\b|^\W*open to (?:new )?opportunities\W*$|^keep me in mind\b|^future (?:[\w&]+ ){1,5}(?:opportunities|openings)\s*$/i;

/** "Climate Coordinator (Qualified Candidate Under Consideration)", "Office Manager [closed to new applicants]", "Principal Pool - Elementary", "Education - Adjunct Pool"; and what is no job at all: a scholarship, an "Options 201 Course", a seat on a city's "Trails Advisory Committee". */
const TAKEN_TITLE =
  /\bcandidates? (?:is |already |has been )?(?:under consideration|identified|selected|chosen)\b|\bclosed to (?:new |further )?(?:applicants?|applications?|candidates?)\b|\bposition (?:is |has been )?filled\b|[-–—:(\[]\s*(?:filled|on hold|closed|cancell?ed|offer (?:pending|extended|accepted)|pending offer)\s*[)\]]?\s*$|\bscholarship(?: application)?\s*(?:\(20\d\d\))?\s*$|\badvisory (?:committee|board|council)\s*(?:members?)?\s*$|\b\d{3} course\s*$|^start your (?:own\b|(?:\w+ )?practice\b)|\bspeculative applications?\b|\b(?:principal|teacher|substitute|administrator|coach|counselor|paraeducator|paraprofessional|nurse|driver|custodian|tutor|adjunct|faculty|lecturer|instructor|applicant)s? pool\b|\((?:open|adjunct|applicant) pool\)/i;

/** "Principal Mechanical Engineer-PIPELINE", "Vice President, (Financial Services) PIPELINE", "Pipeline Future - Senior Manager": the employer's own mark on a posting it keeps for later. A "Pipeline Technician" works on one. */
const PIPELINE_TITLE = /(?<=\p{Ll}[\p{Ll})]\s?[-–—]?\s?)PIPELINE\)?\s*$|^[Pp]ipeline [Ff]uture\b/u;

/** "Account Manager (Future Opportunities)", "Data Center Manager - Future Opportunities", "Account Manager (Talent Pool Advert)": a mark after the job's name. */
const POOL_MARK = /[-–—(|:]\s*(?:future (?:opportunit\w+|openings?|needs?|hir\w+|roles?|positions?)|talent pool(?: advert\w*)?)\W*$/i;

/** "Director, Talent Network" is a real job. */
const RUNS_ONE = /^\W*(?:\w+ ){0,2}(?:director|manager|head|vp|lead|coordinator|specialist|recruiter)\b/i;

const plainOf = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ');

const JOB = String.raw`(?:job|position|role|posting|requisition|opening|opportunity|vacancy|listing)`;
/** Said of the posting itself, in one sentence. */
const POSTING = String.raw`(?:job|position|posting|requisition|opening|listing)`;
const NOT_NOW = [
  // "This is a talent pool, not a job opening"; "This is an interest posting, not an active opening"
  new RegExp(String.raw`\bnot (?:(?:for|a|an|currently|necessarily|yet|one) ){0,3}(?:(?:active|current|immediate|actual|live) (?:or \w+ )?(?:job )?(?:opening|vacancy|role|position|job|opportunity|requisition)\b|job opening\b)`, 'i'),
  new RegExp(String.raw`\bthis (?:\w+ )?${JOB} is (?:not|n['’]t) (?:currently|presently|yet) (?:open|active|available)\b`, 'i'),
  /\b(?:there (?:is|are)|we have) (?:currently )?no (?:current |immediate |active |open )+(?:openings?|vacanc(?:y|ies)|positions?|roles?) (?:for this|at this time for)\b/i,
  new RegExp(String.raw`\bthis (?:\w+ )?${POSTING} is (?:only |solely |strictly |posted |intended )?for (?:a |potential |possible )?future (?:\w+ )?(?:openings?|roles?|opportunit\w+|positions?|needs?|consideration|hiring|vacanc\w+)\b`, 'i'),
  // "This posting is designed to build our talent pipeline", "is part of our talent pool", "is for future roles"
  new RegExp(String.raw`\bthis (?:\w+ )?${POSTING} (?:is|exists|serves) (?:solely |only |strictly |also )?(?:for|to|(?:a )?part of|designed|intended|meant|used|being used|posted|created)\b[^.\n]{0,60}\b(?:(?:talent|candidate) (?:pipeline|pool|community|network)|(?:build|create|establish) (?:an?|our) (?:\w+ )?(?:pipeline|pool))\b`, 'i'),
  new RegExp(String.raw`\bthis is an? (?:(?!and |sales )\w+[ /]){0,2}(?:pipeline|pipelining|general interest|interest|talent pool|talent pipeline|prospective)(?:/\w+)? ${POSTING}\b`, 'i'),
  /\bthis is an? (?:general |evergreen )?(?:job )?(?:posting|requisition|listing) for (?:potential )?future (?:openings?|roles?|opportunit\w+|positions?|needs?|hiring)\b/i,
  // "This posting is intended to gather interest in potential future opportunities", "not an application for a specific job"
  new RegExp(String.raw`\bthis (?:\w+ )?${POSTING} is (?:\w+ )?to gather interest\b|\bnot an application for an? (?:specific|particular|open) ${JOB}\b`, 'i'),
  // "We're building a pipeline of Account Executive talent for roles that may become available", "accepting applications to build a pool of qualified candidates for future opportunities"
  /\b(?:(?:we are|we['’]re) building|accepting applications to build) an? (?:pipeline|pool|bench) of [^.\n]{0,60}\bfor (?:future (?:opportunit\w+|openings?|roles?|positions?)|(?:roles?|positions?|openings?) (?:that|which) (?:may|might|could) (?:become|open))/i,
  // "While we do not have active job openings at this time", "This is a general application for new graduates"
  /\bwe (?:do not|don['’]t) (?:currently )?have (?:any )?(?:active|current|open) (?:job )?(?:openings?|positions?|vacanc\w+)(?: (?:at this time|right now|at the moment|today))\b/i,
  /\bthis is an? (?:general|open) application (?:for|to)\b/i,
  // "This is not a job that's being actively recruited for", "This is not a job application; it's an invitation to stay on our radar", "THIS IS NOT AN EMPLOYMENT OPPORTUNITY"
  /\bthis is not an? (?:job (?:that['’]s|that is|we are|we['’]re) (?:being )?actively|job application\b|employment opportunity\b)/i,
  // "Although this is not yet an approved position, we are accepting applications for this future and anticipated need"
  new RegExp(String.raw`\b(?:is|['’]s) not (?:yet |currently )?an? approved ${JOB}\b`, 'i'),
  // "This position has been filled", "We are no longer accepting applications"
  new RegExp(String.raw`\b(?:this|the) (?:\w+ )?${JOB} (?:has (?:now |already )?been|is now|is) (?:filled|closed|cancell?ed)\b(?! (?:by an?|with an?|to) (?!candidate)| (?:will|may) be\b)`, 'i'),
  // "We are not currently hiring for this position", "This is not currently an open position", "not a posting for a single open role"
  new RegExp(String.raw`\b(?:are|['’]re|is) not (?:currently|presently|actively) (?:hiring|recruiting) for this ${JOB}\b(?! in\b)|\bnot filling this ${JOB} (?:immediately|right now|at this time)\b|\bthis is not (?:currently |presently )?an? (?:currently )?(?:open|active|existing) ${JOB}\b|\bthis is not an? (?:posting|opening|listing) for an? (?:single |specific |existing |particular )(?:open )?${JOB}\b`, 'i'),
  new RegExp(String.raw`\b(?:we are|we['’]re|this (?:\w+ )?${JOB} is) (?:no longer|not (?:currently|presently)) accepting (?:new |any )?(?:applications|applicants|candidates|resumes)\b`, 'i'),
];
/** "(INTERNAL APPLICANTS ONLY)", "Internal Job Posting: ...", "NOC Admin - internal hire only": for people who work there already. */
const STAFF_TITLE =
  /^\W*internal (?:hires?|candidates?|posting)\s*[-–—:]|\binternal\b[^()|]{0,25}\bonly\b|\binternal (?:applicants?|candidates?|employees?|hires?|staff|transfers?)\s*[)\]*]|\binternal (?:job |interest )?(?:posting|opening|opportunity|position application)\b|\binternal (?:employee applying|referral program)\b|\bdepartment transfer request\b|\b(?:current|existing|returning) (?:employees?|staff)(?: members)? only\b|^returning (?:\w+ ){0,4}(?:staff|employees?)\b|\breturning staff application\b/i;
/** "Electrical Engineer - Former Intern", "Intern - Returning to Davenport Works": for people who were there before. */
const FORMER_INTERNS = /[-–—(,|]\s*(?:(?:former|past|previous|returning) interns?(?: only)?|returning to\b[^()]*)\)?\s*$/i;
/** "Swine Specialist - VISA TN (candidates from Mexico and Canada Only)": a visa job nobody here can take. */
const FROM_ABROAD_ONLY = /\b(?:candidates?|applicants?|citizens?) (?:from|of) (?:mexico|canada)(?: (?:and|or|&) (?:mexico|canada))? only\b/i;
const ENDS_INTERNAL = /[-–—(]\s*internal\s*\)?\s*$/i;
/** "Account Manager - Internal" works on the inside, and anyone may apply. */
const WORKS_INSIDE = /\b(?:sales|accounts?|wholesal\w*|recruit\w*|audit\w*|comm\w*|consult\w*|market\w*|support|engineer\w*|developer|design\w*|product|counsel|events?)\b/i;
const STAFF_TEXT = new RegExp(
  String.raw`\bthis (?:post(?:ing)?|job|position|vacancy|pool) is only (?:for|open to) current employees\b|\b(?:(?:this )?(?:\w+ )?${JOB}(?: is| are)?|this|(?<=^|[*.!\n]\s*)open) (?:is |are )?(?:only )?(?:(?:for|to|open to)|posted for\b[^.\n]{0,40}\b(?:internal|by)) (?:all )?(?:current|existing|returning) (?:(?!and |or |external |college |students? )[\w'’]+ ){0,5}(?:employees?|staff|team members|associates) only\b|\b${JOB} (?:is|are) (?:only )?(?:open|available|restricted|limited)(?: only)? to (?:all )?(?:current|internal|existing) (?:(?!and |or |external )\w+ ){0,3}(?:employees?|candidates?|applicants?|staff|team members|associates)(?: only)?\s*(?:[.!)*\n]|$)|\b(?:do not|don['’]?t) want this job going out\b|\bplease upload (?:walk-in )?candidates?\b|\bonly internal (?:applicants?|candidates?)\b[^.\n]{0,60}\bwill be considered\b|(?<=^|\n)\W*(?:this (?:job|position|role) is )?(?:eligible for )?internal (?:applicants?|candidates?|employees) only\b|\bopen only to (?:all )?(?:current|internal|existing) (?:(?!and |or |external |college |students? )[\w'’]+ ){0,9}(?:employees?|staff|team members)\b`,
  'i',
);

/** "WS - Library Assistant", "Dining Student Worker", "Federal Work Study": at a school, work for the students it has. */
const STUDENT_TITLE = /^\W*WS\b\s*[-–—]|\bWS ?- ?(?:N?ST|OSA)\d\b|\bFWS\b|\bwork[- ]study\b|(?<!\b(?:contract|new) )\bstudent (?:employee|employment|worker)s?(?![a-z])/i;
/** "WS - Spring Term - INTERNSHIP": work-study, also when it is called an internship. */
const WORK_STUDY = /^\W*WS\b\s*[-–—]/;
/** "Student Assistant - Ticket Office", "Student Administrative Aide 1", "Student - Library". Elsewhere, an aide for students. */
const STUDENT_HELP = /(?<!\bindividual )\bstudent (?:(?!life|affairs|success|services?|support|accounts?|records?|data|engagement|personal|apprentice|activities|financial|nurse|health)\w+ )?(?:assistant|aide|helper|clerk)\b(?! (?:professor|dean|coach|principal|director))|^\W*student(?: tutor\b|\s+[-–—]\s)/i;
const STUDENT_TEXT = /\bclassification: student employee\b|\btype of student employment\s*:\s*(?:student|federal|work|on[- ]campus)|\bis a student employee\b|\bis hiring for a student employee\b|\bstatus: work[- ]study\b/i;
const STUDENTS_STAFF = /\b(?:work[- ]study|student (?:employment|employees?|workers?)) (?:and \w+ )?(?:program )?(?:coordinator|manager|director|specialist|advisor|adviser|supervisor|analyst|officer|counselor)\b|\b(?:coordinator|manager|director|specialist|supervisor)\b[^()]{0,30}\b(?:work[- ]study|student (?:employment|employees|workers))\b/i;
const A_SCHOOL = /\b(?:colleges?|universit\w+|seminary|suny|cuny|polytechnic|institute of technology|a&m|work[- ]study)\b|student ?employ/i;
const NAMES_SCHOOL = /\p{Lu}[\p{L}.'’&-]+ (?:College|University|Seminary)\b|\bUniversity of \p{Lu}/u;
/** "Must be enrolled as a full-time student at Kilgore College", "must be a current student at Loma Linda University". */
const ENROLLED_HERE =
  /\b(?:[Mm]ust|MUST|[Rr]equired to|[Nn]eed to) be (?:an? )?(?:(?:current|currently|active|actively|full[- ]time|part[- ]time|degree[- ]seeking) )*(?:enrolled|registered|matriculated|student)\b(?: (?:as|in|an?|current|active|full[- ]time|part[- ]time|good|standing|degree[- ]seeking|undergraduate|graduate|student|the)\b)* (?:at|of) (?:the )?(?:(?:\p{Lu}[\p{L}.'’&-]* ){1,4}(?:College|University|Seminary)|University of \p{Lu})/u;

/** A school's jobs for the students it already has: nobody else is hired for them. */
export function ownStudentsOnly(title: string, description: string, company: string): boolean {
  if (/\bintern|\bco-?op\b/i.test(title) && !WORK_STUDY.test(title)) return false;
  const byTitle = STUDENT_TITLE.test(title) && !STUDENTS_STAFF.test(title);
  const help = STUDENT_HELP.test(title);
  if (!byTitle && !help && !/\benrolled|\bmatriculated|\bcurrent student|\bstudent employ|\bwork[- ]study/i.test(description)) return false;
  const text = plainOf(description);
  if (!byTitle && !help && !STUDENT_TEXT.test(text) && !ENROLLED_HERE.test(text)) return false;
  // Only at a school: "must be enrolled at NYU" to sell NYU a newspaper is open to any student there.
  if (A_SCHOOL.test(company)) return true;
  if (/^[A-Z]{2,5}$/.test(company)) return NAMES_SCHOOL.test(text);
  const called = company.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return called.length > 3 && new RegExp(`(?<!\\p{L})${called} (?:\\p{Lu}\\p{L}+ )?(?:College|University)\\b`, 'u').test(text);
}

/** Only people who already work there can apply. */
export function staffOnly(title: string, description: string): boolean {
  if (STAFF_TITLE.test(title) || FORMER_INTERNS.test(title) || FROM_ABROAD_ONLY.test(title) || PIVOTS.test(title) || (ENDS_INTERNAL.test(title) && !WORKS_INSIDE.test(title))) return true;
  if (!/\b(?:current|internal|existing|returning|going out|please upload)\b/i.test(description)) return false;
  return STAFF_TEXT.test(plainOf(description));
}

/** "until the position is filled", "may be on hold": said before it, these take it back. "This is not an immediate opening, and work will depend on clients" stands. */
const NOT_SAID_YET = /\b(?:may|might|will|should|even|after|before)\b/i;
/** "until the position is filled", "if this role has been filled", "we are not currently accepting applications from agencies". */
const NOT_SAID = /\b(?:until|till|once|if|when|whenever|unless|whether|by the time)\b/i;
const FROM_SOME = /\b(?:agenc(?:y|ies)|third[- ]party|sponsor\w*|visa|outside|residents?|from)\b/i;

/** "When a candidate is selected, their profile is activated in our talent pool", "Although you may not see a current opening": what applying gets is a place on a list. */
const ON_A_LIST = new RegExp(
  [
    String.raw`\balthough you may not see an? (?:current|open|available) (?:opening|position|job)\b|\btheir profiles? (?:is|are) (?:activated|added|placed) (?:in|to|into) our talent pool\b`,
    // "This job remains posted year-round and may not reflect current hiring needs as we seek to have a talent pool"
    String.raw`\bmay not reflect (?:our )?(?:current|actual|immediate) (?:hiring )?(?:needs?|openings?|vacanc\w+)`,
    // "While we may not have an immediate opening for this role today, we review all applications"
    String.raw`\b(?:while|although|though) we (?:may|might|do) not (?:currently )?have (?:an? )?(?:(?:immediate|current|open|available|active|job) )+(?:openings?|positions?|roles?|vacanc(?:y|ies)|needs?)\b`,
    // "recruiting in anticipation of potential future openings ... No guarantee of position availability can be made"
    String.raw`\b(?:recruiting|hiring|interviewing) in anticipation of (?:potential |possible )?future (?:openings?|needs?|vacanc\w+|positions?)\b|\bno guarantee of (?:position|job) availability\b`,
    // "Apply now and we'll reach out when a project in your region mobilizes"; "building a pool of pre-qualified candidates so we can move quickly when a position becomes available"
    String.raw`\b(?:reach out|contact you|be in touch) when a (?:project|position|role|opening)\b[^.\n]{0,30}\b(?:mobilizes|becomes available|opens(?: up)?)\b|\bbuilding an? (?:pool|bench) of (?:[\w-]+ ){0,2}candidates so (?:that )?we can\b`,
    // "a pipeline requisition, meaning that no hires will be made against this req", "a bench requisition ... in advance of upcoming task order needs"
    String.raw`\bno hires will be made\b|\bthis is an? (?:bench|pipeline) req(?:uisition)?\b[^.\n]{0,80}\bin advance of\b|\bintended to pipeline candidates\b`,
    // "an evergreen job posting created to build candidate interest in preparation for when this position receives budget approval"
    String.raw`\bposting (?:is )?(?:created|designed|intended|meant) to (?:build|attract|gather|gauge)[^.\n]{0,60}\b(?:in preparation for when|receives? budget approval)|\b(?:a )?position may not be immediately available\b|\bdoes not (?:necessarily )?(?:indicate|guarantee|reflect|mean) (?:that there is )?an? (?:immediate|current|active|open)(?:ly)? (?:[\w-]+ )?(?:opening|vacancy|position|need|role)\b`,
    // "seeking potential General Managers to join our talent network for future opportunities", "is building a talent pipeline for upcoming Claims Adjuster positions"
    String.raw`\b(?:seeking|looking for) (?:[\w-]+ ){0,6}to join our (?:[\w-]+ ){0,2}(?:talent|candidate) (?:network|pool|pipeline|community|bench) for (?:future|upcoming)\b|\bcandidates to join our talent (?:network|pool|pipeline)\b|\bis building an? (?:talent|candidate) (?:pipeline|pool) for (?:future|upcoming)\b|\bjoin our (?:[\w-]+ ){0,4}talent (?:network|pool|pipeline|community) and be considered for opportunities as they open\b`,
    // "We're anticipating future openings and are connecting now with great talent", "conversations with leaders interested in a future opportunity at ..."
    String.raw`\banticipat(?:e|ing) future openings and (?:are|we(?: are|['’]re)) (?:connecting|speaking|talking|meeting)\b|\bconversations with [^.\n]{0,60}\binterested in a future (?:opportunity|role)\b|\bsubmitting your interest adds you to\b`,
    // "This is a future opportunity: we're building a pool", "This role is for a future opportunity with Acme", "This role is part of our future hiring plans"
    String.raw`\bthis (?:(?:post|(?:\w+ )?${JOB}) )?is (?:for |part of )?(?:an? |our )?(?:pipeline for an? )?(?:potential )?future (?:opportunit(?:y|ies)|roles?|openings?|hiring)\b|\bfuture (?:consideration|opportunit(?:y|ies)|openings?) only\b|\bnot (?:tied to|associated with|for) an? (?:active|specific|current|open)(?: (?:current|active|open))? (?:job )?(?:opening|vacancy|requisition)\b`,
    // "This is an ongoing talent pool role", "This posting serves as a general talent pool", "keeping this posting open to build a talent pool"
    String.raw`\bthis is an? (?:\w+ ){0,2}talent (?:pool|pipeline) (?:role|position|opportunity|post\w*|advert\w*)\b|\bthis (?:post|(?:\w+ )?${JOB}) (?:(?:serves|represents|is being opened) (?:as )?(?:an?|part of an?|the purpose of \w+ our)|supports an ongoing) (?:\w+ ){0,2}talent (?:pool|pipeline)\b|\b(?:this posting open|ongoing posting|post) (?:in order )?to (?:build|maintain) (?:an?|our) (?:\w+ ){0,3}(?:talent|candidate|applicant) (?:pool|pipeline)\b|\bwe(?: are|['’]re) (?:currently )?building an? talent pool of\b`,
    // "an evergreen requisition designed to identify candidates for anticipated future openings", "rather than an active, open vacancy"
    String.raw`\b(?:evergreen (?:requisition|posting|role)|we(?: are|['’]re) (?:identifying talent|building a pipeline)|recruiting a bench)\b[^.\n]{0,110}\b(?:for|in) (?:anticipat\w+ (?:of )?|potential |possible )?future (?:hiring|openings?|opportunit\w+)\b|\brather than (?:for )?(?:an?|one) (?:advertisement for an )?(?:active|specific|single|immediate|current|open),? (?:[\w-]+ ){0,3}?(?:vacancy|opening|open role)\b`,
    // "an interest list of potential candidates for future openings", "This General Interest posting is for", "we currently do not have any positions open"
    String.raw`\binterest list of (?:potential )?candidates?\b|\bthis (?:is an? )?(?:general[- ]|future )?interest (?:posting|application|form)\b|\bexpressions? of interest only\b|\bfor general interest (?:applicants|in future)\b|(?<!\bif )\bwe (?:currently |presently )?do not (?:currently )?have (?:any (?:positions?|roles?|jobs?) (?:open|available)|an open [^.\n]{0,40}\b(?:position|role))\b|\bby applying to this (?:future openings|talent pool|evergreen posting,? you['’]ll be considered for future)\b`,
    // "not an application for any existing vacancy", "This is not an actual open position", "While there is no active position at this time"
    String.raw`\bnot (?:an application|a job application|a listing) for an(?:y|) (?:existing|specific|current|open) (?:\w+ )?(?:vacancy|vacancies|position|role|job|opening)\b|\bnot an actual open position\b|\bdoes not represent an immediate opening\b|\b(?:there is|there are) (?:currently )?no (?:active|open) positions?(?: at this time|, but)\b|\bwe are not currently hiring, but\b|\b(?:is|are) not currently hiring for this position, but\b|\bwe (?:aren['’]t|are not) hiring at th(?:e|is) (?:time|moment)\b|\bmay not have an active need at this time\b|\bwe are not expanding our (?:\w+ )?pool\b`,
    // "is currently being used as a talent pool", "This is a general requisition to gather candidates for our talent pool", "posting is part of a pipeline for future opportunities"
    String.raw`\b(?:being|is) (?:used|utilized) (?:as an? talent pool|to build an? (?:pool|pipeline))\b|\b${POSTING} to (?:gather|build)\b[^.\n]{0,60}\b(?:talent|candidate) (?:pool|pipeline)\b|\bpart of (?:a|our ongoing effort to build a) (?:strong )?pipeline\b[^.\n]{0,60}\bfor future opportunities\b|\bthis is a talent[- ]pipeline posting\b|\bfor a future opening to join\b|\bconsidered for this future opportunity\b|\bapplicants will be contacted as soon as funding\b|\bexpression of interest in future openings\b`,
    // "looking for AI Engineers to join our talent community", "seeking candidates interested in future opportunities", "building our 2027 talent pipeline"
    String.raw`\b(?:seeking|looking for|searching for)\b(?![^.\n]{0,60}\b(?:linguists?|1099|contract|freelance)\b)[^.\n]{0,90}\bto join our (?:[\w-]+ ){0,2}talent (?:network|pool|community)\b(?! (?:team|manager|(?:and|to) support))|\bseeking\b[^.\n]{0,60}\binterested in (?:being considered for )?future opportunities\b|\bbuilding our (?:20\d\d )?(?:talent|candidate) pipeline\b[^.\n]{0,60}\b(?:for future|and are seeking)\b|\bbuilding a (?:\w+ )?talent (?:network|pool|community) of\b[^.\n]{0,120}\b(?:potential|upcoming|future) (?:upcoming )?(?:programs|projects|opportunities|openings)\b|\btalent community allows us to\b`,
  ].join('|'),
  'i',
);
/** How a page that is no job starts: "Don't see the right opening? We'd still love to hear from you", "Join Our BCBA Talent Network". */
const NO_JOB_FIRST = /^\W*(?:(?:[\w’',]+ ){0,12}but )?don['’]?t see (?:the |a |an )?(?:right |perfect |suitable )?(?:opening|position|role|job|fit)\b|^\W*join our (?:[\w&]+ ){0,3}talent (?:network|community|pool)\b|^\W*explore future opportunities with\b/i;

/** The posting says itself that there is no job to get now. */
export function saysNotOpen(title: string, description: string): boolean {
  if (TAKEN_TITLE.test(title) || POOL_MARK.test(title) || (POOL_TITLE.test(title) && !RUNS_ONE.test(title)) || PIPELINE_TITLE.test(title)) return true;
  const text = plainOf(description);
  if (ON_A_LIST.test(text) || NO_JOB_FIRST.test(text.trimStart().slice(0, 200)) || (text.length < 400 && SIGNPOST.test(text))) return true;
  if (!NOT_NOW.some((re) => re.test(text))) return false; // most jobs stop here, before anything is cut up
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .some((s) => NOT_NOW.some((re) => {
      const m = re.exec(s);
      return m !== null && !NOT_SAID_YET.test(s.slice(0, m.index)) && !(/accept|hiring|recruiting/i.test(m[0]) && FROM_SOME.test(s));
    }) && !NOT_SAID.test(s.replace(/\bfor (?:when|whenever|if|once|(?:roles?|positions?|openings?) (?:that|which) (?:may|might|could))\b.*$/i, '')));
}

const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const DAY_NAME = String.raw`(?:(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?,? )?`;
const DATE = String.raw`${DAY_NAME}((?:jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)[a-z]*\.? \d{1,2}(?:st|nd|rd|th)?(?:,? |,)20\d\d|\d{1,2}/\d{1,2}/(?:20)?\d\d|20\d\d-\d\d-\d\d)\b`;
/** "Posting Expires: 12/22", "Application Deadline: December 10": the year is left out. */
const NO_YEAR = String.raw`${DAY_NAME}((?:jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)[a-z]*\.? \d{1,2}(?:st|nd|rd|th)?(?!\d|,? ?20\d\d)|\d{1,2}/\d{1,2}(?![\d/]))\b`;
/** "Application deadline: December 1, 2026", "applications will be accepted through 11/7/26", "Posting Close Date: 12/01/2026". */
const deadlines = (date: string) => [
  new RegExp(String.raw`\b(?:apply by|application window|(?:appli\w*tion|posting|job|position|submission|final|closing)s? (?:deadline|due date|clos(?:e|ing) date|end date|closes|closing|expires|ends)|closes(?= ?:)|deadline of|deadline (?:to apply|for (?:applications|this (?:job|position|role|posting)(?: posting)?|submission\w*|applying)|date)|clos(?:e|ing) (?:date|on)|^\W*deadline)(?: (?:is|will be|on|closes|until|for this (?:job|position|role|posting)|(?:has been )?extended (?:to|until|through)|at \d{1,2}(?::\d\d)? ?[ap]\.?m\.?))*\s*[-:–*]*\s*(?:\d{1,2}:\d\d ?[ap]\.?m\.?,? (?:on )?)?${date}`, 'im'),
  new RegExp(String.raw`\b(?:apply|applications?(?: for this \w+)?(?: \w+){0,3} (?:accepted|submitted|received|open|considered|due)|accept(?:ing)? applications(?: \w+){0,4}|submit (?:your|an?|the|all) (?:\w+ ){0,2}applications?(?: materials)?|receive your application|application window(?: \w+){0,2}) (?:by|before|until|through|no later than|on or before|closes?(?: on)?|on)(?: \d{1,2}(?::\d\d)? ?[ap]\.?m\.?(?: \w+)?(?: on)?)?(?: \w+){0,1}?,? ?${date}`, 'i'),
];
const DEADLINE = deadlines(DATE);
const DEADLINE_NO_YEAR = deadlines(NO_YEAR);
/** The date is a floor, a guess, or of something else than the last day to apply. */
const SOFT = /\b(?:at least|expected|anticipated|estimated|approximately|until filled|filled|priority|first|initial|early|preferred|consideration|review(?:ed)?|(?:may|might|can|could) be extended|rolling|ongoing|or later|encouraged|(?:who|that) apply|preferences?|bonus|20\d\d start(?! date)|round 1)\b/i;

const dayOf = (said: string): string | null => {
  const iso = /^20\d\d-\d\d-\d\d$/.exec(said);
  const slash = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(said);
  const named = /^([a-z]{3})[a-z]*\.? (\d{1,2})(?:st|nd|rd|th)?,? ?(20\d\d)$/i.exec(said);
  const [y, m, d] = iso ? said.split('-').map(Number) : slash ? [Number(slash[3]!.slice(-2)) + 2000, Number(slash[1]), Number(slash[2])] : named ? [Number(named[3]), MONTHS.indexOf(named[1]!.toLowerCase()) + 1, Number(named[2])] : [0, 0, 0];
  return y && m && d && m <= 12 && d <= 31 ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null;
};
const DAY = 86_400_000;
/** How long ago an undated posting's deadline may be: January 5 of this year, said in December, is most likely a slip for next year. */
const LONG_AGO = 200;

/** A day with no year, in the year that puts it closest to `near`. */
function closest(said: string, near: string): string | null {
  const year = Number(near.slice(0, 4));
  const days = [year - 1, year, year + 1].map((y) => dayOf(/^\d/.test(said) ? `${said}/${y}` : `${said}, ${y}`)).filter((d) => d !== null);
  const away = (d: string) => Math.abs(Date.parse(d) - Date.parse(near));
  return days.sort((a, b) => away(a) - away(b))[0] ?? null;
}

/** The last day to apply, when the posting gives one plainly. A day with no year counts when the day it was posted is known. */
export function deadlineOf(description: string, posted: string | null = null): string | null {
  if (!/\b(?:deadline|clos(?:e|es|ing)|appl(?:y|ications?)|end date|expires)\b/i.test(description)) return null;
  const text = plainOf(description);
  const plain = DEADLINE.some((re) => re.test(text));
  if (!plain && !(posted && DEADLINE_NO_YEAR.some((re) => re.test(text)))) return null;
  for (const line of text.split(/(?<=[.!?]) +(?=[A-Z])|\n+/)) {
    for (const re of plain ? DEADLINE : DEADLINE_NO_YEAR) {
      const said = re.exec(line);
      if (said && !SOFT.test(line)) return plain ? dayOf(said[1]!) : closest(said[1]!, posted!);
    }
  }
  return null;
}

/**
 * The posting's own last day to apply is over. A deadline before the day it was posted is a slip ("January 3, 2026" in
 * December) or left from an earlier round, so it says nothing.
 */
export function deadlinePassed(description: string, posted: string | null, today: string): boolean {
  const last = deadlineOf(description, posted?.slice(0, 10));
  if (!last || last >= today) return false;
  return posted ? last >= posted.slice(0, 10) : (Date.parse(today) - Date.parse(last)) / DAY <= LONG_AGO;
}

/** "Start Date: June 2022", "The start date for the positions is August 2022". */
const START_DATE = /\bstart date(?:s)?(?: (?:for|of) (?:the|this) \w+)?(?: is| will be)?\s*:?\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?: \d{1,2}(?:st|nd|rd|th)?)?,? (20\d\d)\b/i;
/** The job began half a year ago or more, so the posting is a leftover. */
export function startedLongAgo(description: string, today: string): boolean {
  if (!/start date/i.test(description)) return false;
  const said = START_DATE.exec(plainOf(description));
  if (!said) return false;
  const months = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - (Number(said[2]) * 12 + MONTHS.indexOf(said[1]!.toLowerCase()) + 1);
  return months >= 6;
}

/** "Please only use this for Our Power interns", "For open positions in the United States, please visit the careers page": a note to staff or a signpost. */
const SIGNPOST = /\bplease (?:only use this|use (?:this (?:opening|posting|requisition|job) )?only|use this (?:opening|posting|requisition|job)) for\b|^\W*internal use only\b|^\W*test for training purposes\W*$|\bfor open positions in [^.\n]{3,40}, please visit\b/im;
/** Under a title no stranger could read ("OH ISR Pivots"): moves between a company's own teams. */
const PIVOTS = /\bpivots\W*$/i;

const EVENT = /\b(?:(?:hiring|job|career|recruit(?:ing|ment)) (?:event|fair|day|party|expo)|open house|open interviews?)\b/i;
const EVENT_DAY = /\b(\d{1,2})\/(\d{1,2})(?:\/((?:20)?\d\d))?\b(?!\/)/g;

/** "Open Interviews for Assistant Teachers, December 10th" */
const EVENT_DAY_NAMED = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}(?:st|nd|rd|th)?\b(?:,? (20\d\d))?/gi;

/** "Security Officer Hiring Event 12/2" on December 24: the event is over. A day with no year is the nearest one. */
export function eventOver(title: string, today: string): boolean {
  if (!EVENT.test(title)) return false;
  const named = [...title.matchAll(EVENT_DAY_NAMED)].map(([said, , year]) => (year ? dayOf(said) : closest(said, today)));
  const days = [...title.matchAll(EVENT_DAY)].map(([, m, d, y]) => {
    if (y) return dayOf(`${m}/${d}/${y}`);
    return closest(`${m}/${d}`, today);
  }).concat(named);
  return days.length > 0 && days.every((d) => d !== null && d < today);
}

/** The month a season's jobs are over by; winter runs into the next year. */
const OVER_AFTER: Record<string, number> = { spring: 5, summer: 8, fall: 11, autumn: 11 };
const SEASON = /\b(spring|summer|fall|autumn)\b\W{0,3}(?:(?:spring|summer|fall|autumn|winter)\W{0,3})?(20\d\d)\b|\b(20\d\d)\b\W{0,3}(spring|summer|fall|autumn)\b/gi;
/** "Summer Camp 2026", "Summer (2 weeks) 2026" */
const SEASON_SPLIT = /\b(spring|summer|fall|autumn) (?:camps?|programs?|session|season|semester|term|\([^()]*\))(?: |\W{1,3})(?=20\d\d\b)/gi;
/** "Summer Camp Assistant Director - 2026" */
const CAMP_JOB = /\bsummer camps?\b[^\d]{1,60}(?=20\d\d$)/gi;
/** "Holiday Seasonal Associate", "Holiday Gift Guide Sales Ambassador", "Christmas Lighting Installer"; not "Holiday Inn", "No Holidays" or "Christmas Tree Farm Manager". */
const HOLIDAY_JOB = /(?<!weekends?\W{1,3}(?:and |or )?)\bholiday (?:seasonal|season associate|stock|cashier|gift|sales|retail|associate|helper|help|temp|temporary|light(?:s|ing)?|d[eé]cor\w*|pop-?up)\b|\bseasonal holiday\b|\bchristmas (?:light(?:s|ing)?|d[eé]cor\w*|break|help|helper|temp|seasonal|season)\b|\bsanta(?:'s|’s)? (?:helper|claus|photo\w*)\b/i;
const SCHOOL_YEAR = /\b(20\d\d)\s?[-–/]\s?(?:20)?(\d\d)\b(?![-\d])/g;
const SCHOOL = /\b(?:school|academic|teach\w*|tutor|sy|coach|educat\w*|counselor|para\w*|instruct\w*|substitute|aide)\b/i;

/** "Outside Sales Intern Fall 2026" in December, "Lead Teacher (2025-2026 School Year)" once that year is over. */
export function seasonOver(title: string, today: string): boolean {
  const [year, month] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
  // The holidays end with the year; stores hire for the next ones from late summer on.
  if (HOLIDAY_JOB.test(title)) {
    const newest = month >= 8 ? year : year - 1;
    const theirs = Math.max(...[...title.matchAll(/\b20\d\d\b/g)].map((m) => Number(m[0])), 0) || newest;
    if (`${theirs}-12-25` < today) return true;
  }
  const over: boolean[] = [];
  let left = title.replace(SEASON_SPLIT, '$1 ').replace(CAMP_JOB, 'summer ');
  if (SCHOOL.test(title)) {
    left = left.replace(SCHOOL_YEAR, (all, a: string, b: string) => {
      const end = 2000 + Number(b);
      if (end !== Number(a) + 1) return all;
      over.push(end < year || (end === year && month >= 8));
      return ' ';
    });
  }
  left = left.replace(SEASON, (all: string, s1: string | undefined, y1: string | undefined, y2: string | undefined, s2: string | undefined) => {
    const y = Number(y1 ?? y2);
    // Two seasons before one year ("Spring/Summer 2026"): the later one counts.
    const last = Math.max(...[...all.matchAll(/spring|summer|fall|autumn/gi)].map((m) => OVER_AFTER[m[0].toLowerCase()]!), OVER_AFTER[(s1 ?? s2)!.toLowerCase()]!);
    over.push(y < year || (y === year && month > last));
    return ' ';
  });
  // Another year still to come is named too: "Fall 2026 - Spring 2027".
  return over.length > 0 && over.every(Boolean) && ![...left.matchAll(/\b20\d\d\b/g)].some((m) => Number(m[0]) >= year);
}
