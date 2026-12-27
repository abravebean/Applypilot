/**
 * Whether a sentence of a posting takes only US citizens, or only "US persons" (citizens, green card holders,
 * refugees and people granted asylum, as the export laws count them).
 */
const US = String.raw`(?:\bu\.?\s?s\.?|\bunited states|\bamerican)`;
const CITIZEN = `${US} citizens?\\b`;
const CITIZENSHIP = `${US} citizenship\\b`;
const PERSON = `${US} persons?\\b`;
/** Words between "must be" and the citizen: "a (i)", "either a", "currently authorized to access ITAR-controlled data as a". */
const BETWEEN = String.raw`[^.;?!]{0,70}?["“'‘(]?`;

const ASKS = new RegExp(
  [
    String.raw`\b(?:must be (?:a )?u\.?\s?s\.? person|u\.?\s?s\.? persons? (?:only|status)|must be (?:a )?u\.?\s?s\.? citizen|u\.?\s?s\.? citizen(?:s|ship)? (?:is |are )?(?:required|only)|only u\.?\s?s\.? (?:citizens|persons)|(?:only open|open only|limited|restricted) to u\.?\s?s\.? (?:citizens|persons)|must be u\.?\s?s\.? persons|u\.?\s?s\.? citizenship is (?:needed|mandatory|a must)|citizenship is required|green card holders only|(?:requires?|requiring) (?:active )?u\.?\s?s\.? citizenship)\b`,
    // "Applicant must be a (i) U.S. citizen or national", "must qualify as a US person", "must possess U.S. citizenship".
    String.raw`\b(?:must|should|shall|required to) (?:(?:either|also|currently|each|all|\(\w{1,3}\)) )*(?:be|qualify as|meet|possess|have|hold|(?:provide|show) proof of|fall (?:under|into))\b${BETWEEN}(?:${CITIZEN}|${CITIZENSHIP}|${PERSON})`,
    // "We can only hire U.S. persons", "is only able to employ US persons", "only to individuals who are classified as 'U.S. persons'".
    String.raw`\bonly (?:(?:able|allowed|permitted) to )?(?:hire|employ|consider|for|to (?:people|individuals|applicants|candidates))\b${BETWEEN}(?:${CITIZEN}|${PERSON})`,
    String.raw`\bonly (?:people|individuals|applicants|candidates|those) who\b${BETWEEN}(?:${CITIZEN}|${PERSON})`,
    String.raw`\bable to only (?:hire|employ|consider)\b${BETWEEN}(?:${CITIZEN}|${PERSON})`,
    String.raw`\brestrict\w* (?:(?:employment|hiring|this (?:role|position|job)) )?to\b${BETWEEN}(?:${CITIZEN}|${PERSON})`,
    // "requires access to controlled items that require 'U.S. Person' status", "a 'U.S. Person' as defined by 22 C.F.R. is required".
    String.raw`\brequir\w+ (?:that )?${BETWEEN}${PERSON}["”'’]? (?:citizenship )?status`,
    String.raw`\brequires? an? ${PERSON}`,
    String.raw`\brequir\w* [^.;?!]{0,50}\b(?:candidates?|applicants?|employees?) (?:to )?be\b${BETWEEN}(?:${CITIZEN}|${PERSON})`,
    String.raw`\bopen to ${CITIZEN}`,
    String.raw`\brequires? that (?:candidates|applicants|employees|you)\b${BETWEEN}(?:${CITIZEN}|${PERSON})`,
    String.raw`${PERSON}["”'’]? as defined (?:by|in|under)\b[^;?!]{0,40} is required`,
    String.raw`\bcontingent (?:up)?on\b${BETWEEN}(?:${CITIZEN}|${CITIZENSHIP}|${PERSON})`,
    // "U.S. citizenship or valid permanent resident status is required", "a clean record and proof of U.S. citizenship".
    String.raw`(?:${CITIZEN}|${CITIZENSHIP}|${PERSON})[^.;?!]{0,90}\b(?:is|are) (?:(?:legally )?required|a requirement|requirements|essential)\b`,
    String.raw`\bproof of (?:either )?${CITIZENSHIP}`,
    // USAJOBS: "Who May Apply: US Citizens".
    String.raw`\bwho may apply:? ${CITIZEN}`,
  ].join('|'),
  'i',
);
/** A line of its own among what is asked: "U.S. Citizenship.", "US citizen with an active clearance", "Eligibility: US Citizen". */
const ON_ITS_OWN = new RegExp(
  String.raw`^\W*(?:as required by [^)]{0,60}\) ?)?(?:(?:eligibility|citizenship|work authorization|(?:security )?clearance|security)(?: (?:requirements?|status|& clearance))?: ?)?(?:(?:valid|be|are|currently|a) )*(?:${CITIZENSHIP}|${CITIZEN}|${PERSON})(?=\W*$|\s?[,;/|]|\W*(?:\(|and\b|with\b|or\b|required\b|lawful\b|green\b|permanent\b|national\b|due\b|as\b|under\b|who\b|eligible\b|holding\b|allowing\b))`,
  'i',
);

/** Anyone who may work here can apply: "a US citizen, green card holder, or otherwise authorized to work in the US". */
const OR_AUTHORIZED =
  /\bor (?:be )?(?:otherwise |legally |currently |an? )*(?:alien |individual |person |those )?(?:authori[sz]ed|eligible|permitted) to work\b|\bor (?:otherwise )?(?:have|hold|possess) (?:an? )?(?:valid |current |legal |existing )*(?:work (?:authori[sz]ation|permit)|authori[sz]ation to work)\b|\bor (?:proof of |an? |holder of an? )*(?:valid |current |legal |other |appropriate )*(?:(?:work|employment) (?:authori[sz]ation|permit|visa)|(?:authori[sz]ation|eligibility) to work|immigration status)\b|\band (?:those|all|anyone|individuals|people) (?:legally )?authori[sz]ed to work\b|\bor (?!(?:an? |lawful |legal |u\.?s\.? )*(?:permanent|green))[^.;,]{0,40}\bauthori[sz]ed to work\b|\b(?:EAD|H-?1B|form,? I-?9)\b/i;
const FOR_SOME_JOBS =
  /^(?!.*\bthis (?:role|position|job)\b).*\b(?:some|certain|many|most) (?:of our )?(?:other )?(?:roles|positions|jobs|project assignments|projects)\b|\b(?:citizen\w*|residency|residents?|status)\b[^.;(]{0,15}\b(?:may|might|could)\b|\b(?:may|might) (?:also )?(?:be (?:limited|restricted|contingent)|require|include)\b[^.;]{0,90}\b(?:citizen|person)|\b(?:citizen\w*|status)\b[^.;a-z]{0,3}if required\b/i;
/** "U.S. Citizenship Required: No", "preferred", or what the law forbids to look at. */
const NOT_ASKED = /\bare considered\b|\bcitizenship\b[^.;?]{0,20}[?:]+ ?(?:no|none|n\/a|not (?:required|applicable|needed))\b|\b(?:citizen(?:s|ship)?|persons?|status)\b[^.;,]{0,40}\b(?:not required|preferred|encouraged|a plus|desired|desirable)\b|\b(?:without regard|regardless of|equal opportunity(?!.*\bmust\b)|discriminat\w+)\b/i;

const RESIDENTS =
  /\bgreen[- ]?cards?\b|\bpermanent(?:ly)? resid\w+|\bpermanent residence\b|\b(?:legal|lawful) (?:u\.?\s?s\.? )?resident\b|\bor (?:the )?ability to comply\b|\brefugees?\b|\basylees?\b|\basylum\b|\bprotected (?:individual|person)|\b1324b\b/i;
const NOT_RESIDENTS =
  /\b(?:no|not|cannot|excluding|n['’]t)\b[^.;]{0,40}\b(?:green[- ]?cards?|permanent resid\w+)|\b(?:green[- ]?cards?(?: holders?)?|permanent resid\w+) (?:(?:are|is|do|does|can|will|may)(?: ?not\b|n['’]t\b| ineligible\b)|only\b)/i;
const US_PERSON = new RegExp(PERSON, 'i');
const CITIZENS_ONLY = /\bcitizen(?:s|ship)? (?:is |are )?(?:required|only)\b/i;

/** The line says itself that it is one of the asks: "Eligibility Requirements: US Citizen". */
const LABELED = /^\W*(?:eligibility|citizenship|(?:security )?clearance|work authorization)[^:]{0,20}:/i;

/** `listed`: the sentence stands among what the job asks, not under nice-to-haves or in the small print. */
export function asksCitizenship(sentence: string, listed: boolean): boolean {
  if (OR_AUTHORIZED.test(sentence) || FOR_SOME_JOBS.test(sentence) || NOT_ASKED.test(sentence)) return false;
  return ASKS.test(sentence) || ((listed || LABELED.test(sentence)) && ON_ITS_OWN.test(sentence));
}

/** Whether such a sentence also takes someone with a green card. Its list may go on below: "To comply with ITAR you must be a US citizen or one of:". */
export function takesResidents(sentence: string, line: string, below: string): boolean {
  const all = /[:,;(]\W*$|\bor\W*$/i.test(line) ? `${line} ${below}` : line;
  if (NOT_RESIDENTS.test(all)) return false;
  return RESIDENTS.test(all) || (US_PERSON.test(sentence) && !CITIZENS_ONLY.test(sentence));
}
