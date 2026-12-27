import { says } from '@applypilot/core/discovery/quick.ts';
import { linesNotDenied } from '@applypilot/core/discovery/scam-signs.ts';
import { decoded } from './seeds.ts';
import type { Posting, Seed } from './types.ts';

/**
 * Only real openings, linked to the company's own posting on its own job system, reach the index.
 * Boards come from community-kept lists of real employers (seeds.ts); this is the per-posting check.
 */

/** Template, test and placeholder postings that some boards leave public. */
const FILLER_TITLE =
  /\b(default|sample|example|dummy|test|demo)\s+(job|posting|position|role|opening|requisition|template)\b|\bjob\s+template\b|\btemplate\W*$|^\W*\{\s*template\b|\bdo\s+not\s+(apply|use|post)\b|\blorem\s+ipsum\b|^(test|testing|template|tbd|n\/?a|placeholder)$|\b(internal\s+use\s+only|test\s+only)\b/i;

/** Common job-scam asks. A real employer's ATS posting never needs any of these. */
const SCAM_TEXT =
  /\b(?:whats\s?app|telegram)\b[^.\n]{0,40}\b(?:contact|reach|interview|hr|recruiter|to\s+apply)\b|\b(?:contact|message|text|reach)\b[^.\n]{0,40}\b(?:whats\s?app|telegram)\b|\b(?:deposit|cash)\s+(?:a\s+|the\s+|our\s+)(?:check|cheque)\b|\b(?:purchase|buy)\s+(?:your\s+own\s+)?(?:equipment|laptop|software)\b[^.\n]{0,80}\breimburs|\b(?:pay|fee)\s+(?:for|of)\s+(?:the\s+)?(?:training|background\s+check|onboarding|starter\s+kit)\b|\bno\s+interview\s+(?:is\s+)?(?:required|needed|necessary)\b|\b(?:hired\s+immediately|instant\s+hire)\b/i;

/** More scam asks: odd payments, money mules, up-front personal data, and "HR" on a personal email. */
const SCAM_MORE =
  /\b(?:buy|purchase|send)\b[^.\n]{0,40}\bgift\s?cards?\b|\bgift\s?cards?\b[^.\n]{0,60}\breimburs|\b(paid|pay|payment|salary)\b[^.\n]{0,30}\b(in|with|via)\s+(bitcoin|crypto(currency)?|usdt)\b|\b(reshipp?ing|re-shipping|package\s+forwarding|receive\s+(and\s+)?(re)?ship\s+packages)\b|\b(application|registration|processing|placement)\s+fee\b|\b(payment|money)\s+(processing|transfer)\s+(agent|representative|specialist)\b|\b(?:as|become|be)\s+an?\s+mystery\s+shopper\b|\b(send|provide|share)\b[^.\n]{0,40}\b(bank\s+(login|password|account\s+details)|online\s+banking|social\s+security\s+number|ssn)\b[^.\n]{0,40}\b(to\s+apply|before|upfront|up\s+front|first)\b|\b(hr|recruiter|hiring\s+manager|resume|cv|apply)\b[^.\n]{0,40}\b[a-z0-9._%+-]+@(gmail|yahoo|outlook|hotmail|aol|proton(mail)?)\.(com|me)\b/i;
/**
 * The same words in an honest sentence: the employer pays ("we pay for training"), it is the work itself (a cashier
 * sells gift cards, a clerk takes application fees from students), an agency is told it gets no fee, or a state
 * board charges for a license.
 */
const HONEST =
  /\b(?:we|we['’]ll|company|employer|will|to|and|also|gladly|paid|\w+ (?:pays?|covers?))\s+(?:pay|pays|cover|covers)\s+(?:for\s+)?(?:the\s+|your\s+|all\s+|any\s+)?(?:training|background|registration|application|onboarding)|\b(?:customers?|guests?|members?|students?|residents?|tenants?|clients?|patients?|vendors?|invoices?|tuition|waivers?|licens\w+|visa|i-140|unsolicited|referrals?|payments|without|no\s+(?:\w+\s+or\s+)?(?:placement|processing|application|registration)|agenc\w+|your share|point[- ]of[- ]sale|pos|registers?|transactions?|bonus|mailing)\b/i;

/** "Survey taker" ads: small sums for opinions, dressed up as home data entry. Not a job, and common bait. */
const SURVEY_TITLE = /\b(survey|poll) takers?\b|\b(paid|take) (online )?(surveys|polls)\b/i;
const SURVEY_TEXT = /\b(earn|extra (income|money|cash))\b[^.\n]{0,60}\b(by )?(taking|completing|answering) (paid |online )*(surveys|polls)\b|\b(join|participate in) paid (surveys|polls)\b|\btak(?:e|ing) surveys to earn\b|\bpanelist program\b|\bwork (?:from|at) home\b[^.\n]{0,40}\bresearch panel\b|\bpaid research\s?: you can\b|\bwe(?:['’]re| are) (?:running|conducting|doing) a (?:short )?paid (?:research )?(?:study|survey|interview)\b/i;
/** Paid to be studied or recorded for a day, not hired: "Physicians - AI Research Participants", "Finance Leaders: Interview on Reconciliation Tools"; not a "Participant Coordinator". */
const STUDY_TITLE =
  /\b(?:research|study|survey|focus[- ]group|clinical trial|(?:voice |audio |video |data )?(?:recording|collection)) (?:participants?|volunteers?|subjects?)\b(?! (?:\w+ )?(?:coordinator|recruit\w*|specialist|manager|services|support|experience|liaison|navigator))|\bparticipants? (?:needed|wanted)\b|: (?:(?:paid|\d+[- ]minute|short|remote) )*(?:interview|survey) on\b|\bpaid (?:\d+[- ]minute )?(?:interview|focus group)s?\b(?! (?:coordinator|recruit\w*|specialist|manager|moderator))|\b(?:usage|user|diary) study\s*(?:[(\[]|$)/i;
/** "APPLY AT : https://track.example.com/5de57": the ad sends people off to an advertiser's click counter. */
const CLICK_COUNTER = /\b(?:apply(?:\s+(?:at|here))?|link\s+to\s+apply)\s*:?\s*https?:\/\/(?:track\.|[^\s/]*(?:trk|tracking)[^\s/]*)/i;

/** Being paid for one's own opinions, not hired to do work. */
export function looksLikeSurveyAd(title: string, description: string): boolean {
  const plain = description.replace(/<[^>]+>/g, ' ');
  return SURVEY_TITLE.test(title) || STUDY_TITLE.test(title) || says(SURVEY_TEXT, plain) || says(CLICK_COUNTER, plain);
}

/** A scam posting by its own words (title and description). Also run on saved jobs, so new rules clear old ones. */
export function looksLikeScam(title: string, description: string): boolean {
  // Sentence by sentence, skipping the anti-scam warnings real employers add ("we will never ask for an
  // application fee or contact you on WhatsApp"), so honest postings aren't caught by their own warning.
  const plain = `${title}\n${description}`.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ');
  if (!says(SCAM_TEXT, plain) && !says(SCAM_MORE, plain)) return false; // most postings stop here, before anything is cut up
  return linesNotDenied(plain, WARNING).some((line) => !(HONEST.test(line) && !/\breimburs/i.test(line)) && (SCAM_TEXT.test(line) || SCAM_MORE.test(line)));
}
/** Unpaid or volunteer roles: not a job, and a common bait ("unpaid until funding is secured"). */
const UNPAID_TITLE = /\b(unpaid|volunteer)\b/i;
/** The paid job of leading volunteers: "Volunteer Program Manager", "Director of Volunteer Services". Not "Volunteer Assistant Coach". */
const LEADS = String.raw`(?:coordinat\w+|manager|management|director|specialist|supervisor|recruiter|administrator|liaison|lead)`;
const LEADS_VOLUNTEERS = new RegExp(
  [
    String.raw`\bvolunteer(?:(?: ?[&+/,] ?| and | )(?:services?|engagement|programs?|recruitment|relations|experience|resources|outreach|strategy|intern(?:ship)?|community|events?|training|member|donor))* ${LEADS}\b`,
    String.raw`\b${LEADS}(?:,| of| for| ?[-–])? (?:[\w-]+ (?:and|&) )?volunteer (?:services?|engagement|programs?|recruitment|relations|experience|resources|outreach|management|strategy)\b`,
  ].join('|'),
  'i',
);
const UNPAID = new RegExp(
  [
    // An intern, a volunteer or a board seat: "clinical experience as a student is unpaid", "Volunteer/Unpaid".
    String.raw`\b(?:interns?|students?|volunteers?|board (?:service|members?))\b[^.;]{0,40}\b(?:is|are) unpaid\b(?! (?:lunch|meal|break|leave|time))|\bvolunteer ?/ ?unpaid\b|\bunpaid ?/ ?volunteer\b`,
    // "Unpaid" said of the job. A lunch, a leave, an invoice or a claim can be unpaid in any paid job.
    String.raw`\bunpaid,? (?:[\w-]+,? ){0,3}(?:roles?|positions?|internships?|interns?|externships?|fellowships?|practicums?|apprenticeships?|traineeships?|opportunit(?:y|ies)|volunteer|gig|job)\b(?! departments?)`,
    String.raw`\bunpaid (?:basis|board|until|unless we|for (?:now|the first)|at (?:this|the) (?:time|moment|start)\b(?! of))|\b(?:role|position|internship),? unpaid\b`,
    String.raw`\b(?:this|it|the)(?: [\w-]+){0,2} (?:is|are|will be) (?:currently |initially |strictly |entirely |an? )?unpaid\b(?! (?:lunch|meal|break|leave|time))`,
    String.raw`\b(?:roles?|positions?|internships?|externships?|opportunity|appointments?|seats?|founders?|compensation|salary|pay|pay (?:rate|range|type)|job type|type|status)(?: (?:is|are|will be)|\s*[:–-])(?: [\w-]+){0,2} unpaid\b(?! (?:lunch|meal|break|leave|time))`,
    String.raw`^\W*unpaid\W*$|\(\s*unpaid\s*\)\W*$|^\W*unpaid (?=until\b)`,
    String.raw`\b(?:this|the) (?:is an? |position is an? |role is an? )?volunteer (?:position|role|opportunity|basis)\b|\bvolunteer (?:position|role|opportunity|basis)\b|\bon a volunteer basis\b`,
    String.raw`\b(?:no|without) (?:monetary |financial )?(?:compensation|pay|salary)\b`,
    String.raw`\b(?:compensation|pay) is not (?:provided|offered|included)\b`,
    String.raw`\bequity[- ]only\b|\bcommission[- ]only\b|\b(?:for |(?:academic|course|college|school) )credit only\b`,
  ].join('|'),
  'i',
);
/** Said of the seat itself, whatever else the sentence speaks of: "Paid board: No (all roles are voluntary)", "This is a volunteer leadership position", "This mentorship program is not compensated". */
const VOLUNTEER_SEAT =
  /\ball (?:board )?(?:roles|positions|members|seats) (?:are|serve as) (?:unpaid|volunt(?:eers?|ary))\b|\bpaid board: ?(?:no|non-?paid|unpaid)\b|\bthis is not a (?:paid|compensated|salaried) (?:position|role|internship|opportunity|job)\b|\bthis (?:\w+ ){0,2}(?:internship|externship|mentorship|fellowship|practicum|program|position|role)(?: program)? is (?:not (?:paid|compensated)|non-?paid|uncompensated)\b(?! (?:by the hour|hourly|on|during|for))|\bthis (?:\w+ )?(?:is|position is|role is) an? (?:unpaid |fully |part-time |strictly )?(?:volunteer|unpaid)(?: (?!coordinat|manage|engage|service|program|recruit|relation|outreach|support)[\w-]+){0,2} (?:position|role|opportunity|internship)\b|\bis an? volunteer (?:position|role)\b|\bconsidered for this volunteer (?:position|role)\b|\b(?:this|the) (?:position|role|internship|appointment) is (?:strictly |entirely |purely |completely )?(?:voluntary|unpaid|a volunteer)\b(?!-| (?:coordinat|manage|leader|engage|service|program|and paid))/i;
/** "Paid volunteer time off", "unpaid leave", "paid and unpaid experience counts": about benefits or the applicant, not the pay. */
const UNPAID_NOT_THE_JOB =
  /\b(paid )?volunteer(ing)? (time|hours|days?|program|programs|events?|opportunities in|leave)\b|\bvto\b|\bvolunteer(ing)? in (the|our|your) communit|\b(unpaid|without pay) (leave|time off|breaks?|meal)|\bleave without pay\b|\b(paid (and|or|&) )?(unpaid|volunteer) (experience|work (experience)?|service|activities)\b|\b(includ\w*|count\w*|credit for|consider\w*|such as)\b[^.]{0,40}\b(unpaid|volunteer)\b|\b(never|not|isn't|won't)\b[^.]{0,30}\b(unpaid|without (pay|compensation))\b/i;

/**
 * The same words about something else: no fee for an agency, a pay range that isn't shown, a suspension without pay, a
 * coordinator who fills volunteer roles, or a job that says it is not commission-only.
 */
const OTHER_PAY = new RegExp(
  [
    String.raw`\b(?:agenc(?:y|ies)|recruiters?|recruiting firms?|search firms?|staffing firms?|headhunters?|third[- ]part(?:y|ies)|unsolicited)\b`,
    String.raw`\bno po,? no pay\b|\bno (?:pay|salary|compensation) (?:range|bands?|information|info|details?|data|secrets?|secrecy|transparency|ceiling|cap|limit|cuts?|gaps?|reduction|decrease|history|discrimination|requirements?|expectations?|(?:is |was |has been )?(?:listed|shown|posted|stated|disclosed))\b`,
    String.raw`\b(?:suspen\w*|disciplin\w*|laid off|lay-?offs?|absen\w*|leaves?|time off|days? off|furlough\w*|after \d+ days) [^.]{0,60}\bwithout (?:pay|compensation)\b|\bwithout pay\b[^.]{0,40}\b(?:suspen\w*|disciplin\w*|leave|absence|time off)\b`,
    String.raw`\b(?:pay|compensation) is not (?:provided|offered|included) (?:for (?!this|the (?:role|position|internship))|in this|on this)`,
    String.raw`\b(?:recruit\w*|match\w*|fill\w*|post\w*|promot\w*|coordinat\w*|manag\w*|assign\w*|place|placing|find\w*|creat\w*|develop\w*|identify\w*|oversee\w*|support\w*|each|every|various|other|all|our|his|her|their|regarding|go-to) (?:[\w-]+ ){0,4}volunteer (?:positions?|roles?|opportunit(?:y|ies))\b`,
    // The applicant's past ("a work or volunteer position"), or a trip or a party someone may choose to join.
    String.raw`\b(?:paid|work|professional|internship|customer service),?(?: \w+)? or (?:a |in a )?volunteer (?:position|role)\b|\b(?:travel|asked|able to [\w -]+|not(?: [\w-]+)?),? on a volunteer basis\b`,
    String.raw`\b(?:not|never|no|isn['’]t|aren['’]t) (?:an? )?(?:commission|equity)[- ]only\b|\b(?:commission|equity)[- ]only (?:roles?|jobs?|positions?|pay) (?:is|are) not\b`,
    String.raw`\bunpaid internships? (?:do|does|will|can|may)(?: not|n['’]t)? (?:be )?count\w*`,
  ].join('|'),
  'i',
);
/** The seat's own pay, said beside one of those: "our agency offers this internship without pay". */
const THIS_SEAT_UNPAID =
  /\b(?:this|the) (?:[\w-]+ ){0,2}(?:role|position|internship|externship|fellowship|opportunity) (?:is|has|offers|comes with|pays) (?:[\w-]+ ){0,2}(?:unpaid|no (?:pay|salary|compensation)|without (?:pay|compensation|salary))\b|\bthere is no (?:pay|salary|compensation) for (?:this|the) (?:role|position|internship)\b/i;

/** An unpaid or volunteer role, by its title or a sentence about the role's pay. */
export function looksUnpaid(title: string, description: string): boolean {
  if ((UNPAID_TITLE.test(title) && !(LEADS_VOLUNTEERS.test(title) && !/\bunpaid\b/i.test(title))) || /^Job type: (unpaid|volunteer)/im.test(description)) return true;
  const plain = description.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ');
  if (!says(VOLUNTEER_SEAT, plain) && !says(THIS_SEAT_UNPAID, plain) && !/\bunpaid\b/i.test(plain) && !says(UNPAID, plain)) return false;
  return plain.split(/(?<=[.!?])\s+|\n+/).some((line) => VOLUNTEER_SEAT.test(line) || THIS_SEAT_UNPAID.test(line) || (UNPAID.test(line) && !UNPAID_NOT_THE_JOB.test(line) && !OTHER_PAY.test(line)));
}

/** Words that make a sentence a warning about scams, not a scam. */
const WARNING = /\b(never|not|n['’]t|no\s+one|nor|fraud(ulent)?|scam(s|mers)?|phishing|beware|impersonat\w*|be\s+aware|caution)\b/i;

const host = (u: URL) => u.hostname.toLowerCase();
const firstSegment = (u: URL) => decoded(u.pathname.split('/')[1] ?? '').toLowerCase();

/**
 * The link a job seeker opens: the company's own posting on its job system, so the application goes
 * straight into that system. Null when the board handed back a link somewhere else.
 */
export function trustedUrl(seed: Seed, p: Posting): string | null {
  // Greenhouse's job id alone names the company's posting, so a bad link there is replaced rather than dropped.
  const greenhousePosting = `https://job-boards.greenhouse.io/${encodeURIComponent(seed.slug)}/jobs/${encodeURIComponent(p.sourceJobId)}`;
  let u: URL;
  try {
    u = new URL(p.url);
  } catch {
    return seed.ats === 'greenhouse' ? greenhousePosting : null;
  }
  if (u.protocol !== 'https:' || u.username || u.password) return seed.ats === 'greenhouse' ? greenhousePosting : null;
  const h = host(u);
  const slug = seed.slug.toLowerCase();
  switch (seed.ats) {
    case 'greenhouse':
      // Greenhouse's own pages, or the company's careers page that embeds this exact Greenhouse job.
      if (/(^|\.)greenhouse\.io$/.test(h) || u.searchParams.get('gh_jid') === p.sourceJobId) return u.href;
      // Any other address: send people to the company's posting on Greenhouse itself.
      return greenhousePosting;
    case 'lever':
      return /^jobs(\.eu)?\.lever\.co$/.test(h) && firstSegment(u) === slug ? u.href : null;
    case 'ashby':
      return h === 'jobs.ashbyhq.com' && firstSegment(u) === slug ? u.href : null;
    case 'smartrecruiters':
      return (h === 'jobs.smartrecruiters.com' || h === 'careers.smartrecruiters.com') && firstSegment(u) === slug ? u.href : null;
    case 'workable':
      return h === 'apply.workable.com' && firstSegment(u) === slug ? u.href : null;
    case 'recruitee':
      return h === `${slug}.recruitee.com` ? u.href : null;
    case 'bamboohr':
      return h === `${slug}.bamboohr.com` ? u.href : null;
    case 'breezy':
      return h === `${slug}.breezy.hr` ? u.href : null;
    case 'personio':
      return h === (seed.host ?? `${slug}.jobs.personio.de`).toLowerCase() ? u.href : null;
    case 'gem':
      return h === 'jobs.gem.com' && firstSegment(u) === slug ? u.href : null;
    case 'teamtailor':
      return h === `${slug}.teamtailor.com` ? u.href : null;
    case 'jazzhr':
      return h === `${slug}.applytojob.com` ? u.href : null;
    case 'hireology':
      // A dealer group's board links each job to the store's own page: the job's number is what must match.
      return h === 'careers.hireology.com' && u.pathname.split('/')[2] === p.sourceJobId ? u.href : null;
    case 'paylocity':
      return h === 'recruiting.paylocity.com' && u.pathname === `/recruiting/jobs/Details/${p.sourceJobId}` ? u.href : null;
    case 'oracle':
      return h === `${slug}.oraclecloud.com` && u.pathname.endsWith(`/job/${encodeURIComponent(p.sourceJobId)}`) ? u.href : null;
    case 'isolved':
      return h === (seed.host ?? `${slug}.isolvedhire.com`).toLowerCase() && u.pathname === `/jobs/${p.sourceJobId}` ? u.href : null;
    case 'applitrack':
      return h === 'www.applitrack.com' && firstSegment(u) === slug && u.searchParams.get('AppliTrackJobId') === p.sourceJobId ? u.href : null;
    case 'site':
      return h === slug ? u.href : null;
    case 'usajobs':
      return h === 'www.usajobs.gov' && u.pathname === `/job/${p.sourceJobId}` ? u.href : null;
    case 'workday':
      return h === seed.host?.toLowerCase() ? u.href : null;
  }
}

/** Why a posting is left out, or null when it is a real opening with a direct company link. */
export function untrustedReason(seed: Seed, p: Posting): 'link' | 'filler' | 'scam' | 'survey' | 'unpaid' | null {
  if (!trustedUrl(seed, p)) return 'link';
  if (FILLER_TITLE.test(p.title.trim())) return 'filler';
  if (looksLikeScam(p.title, p.description)) return 'scam';
  if (looksLikeSurveyAd(p.title, p.description)) return 'survey';
  if (looksUnpaid(p.title, p.description)) return 'unpaid';
  return null;
}
