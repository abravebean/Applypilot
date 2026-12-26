/**
 * What a posting asks applicants to do besides the form: email a resume, add a cover letter or a short note, put a code
 * in the subject line. It stands near the end, where a person applying to many jobs doesn't read, and an application
 * without it is often put aside. Only the posting's own sentences are shown: nothing is judged, held or sent by them.
 */
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
const RESUME = String.raw`(?:resum[eé]s?|r[eé]sum[eé]s?|cvs?|portfolio|applications?)\b`;
/** "Email resumes to jo@acme.example", "To apply, write to jo@acme.example". */
const BY_EMAIL = [
  new RegExp(String.raw`\b(?:send|e-?mail|submit|forward|share)\b.{0,90}\b${RESUME}.{0,120}${EMAIL.source}`, 'is'),
  // "Interested? Write to jo@acme.example", "Apply: jo@acme.example".
  new RegExp(String.raw`\b(?:apply(?: now| here| by e-?mail(?:ing)?| directly| at| to)?\s*[:–—-]|interested(?: candidates)?\b).{0,90}${EMAIL.source}`, 'is'),
  // "Please email jo@acme.example if you are interested."
  new RegExp(
    String.raw`\b(?:e-?mail|write to|contact)\b.{0,30}${EMAIL.source}.{0,40}\b(?:if|when) you(?:['’]re| are)? (?:interested|(?:would|['’]d) like to apply|ready to apply)`,
    'is',
  ),
  new RegExp(String.raw`\b(?:to apply|(?:to be considered|for (?:immediate )?consideration))\b.{0,90}${EMAIL.source}`, 'is'),
];
const ASKS = String.raw`\b(?:include|attach|submit|provide|add|send|write|share|tell us|mention|upload|state)\b`;
const EXTRA = String.raw`\b(?:cover letters?|(?:brief|short|quick|few)\b.{0,30}\b(?:note|summary|paragraph|statement|message|description|sentences|lines|video|intro\w*)|portfolio(?! (?:focus|compan|manage|strateg|review|perform|value|growth))|github|loom|writing samples?|code samples?|work samples?|(?:expected|desired) (?:salary|pay|rate)|salary (?:expectations?|requirements?)|links? to your)\b`;
const APPLYING = /\b(?:appl(?:y|ying|ication)|resum[eé]s?|r[eé]sum[eé]s?|cvs?|cover letters?|to be considered|for consideration)\b/i;
const ADD_THIS = new RegExp(`${ASKS}.{0,90}${EXTRA}`, 'is');
/** "In your application, tell us how you would like to fill this position." */
const IN_IT =
  /\bin (?:your|the) (?:application|cover letter|resum[eé]|e-?mail|message)\b.{0,40}\b(?:tell|include|mention|describe|explain|say|answer|love to hear)\b/i;
/** "Mention the word 'otter'", "with Job Code 1234 in the subject line". */
const CODE = /\b(?:include|mention|use|write|put|add)\b[^.]{0,30}\b(?:the |this )(?:word|phrase|code)\b|\bin (?:the |your )?subject(?: line)?\b/i;
const LEFT_OUT =
  /\b(?:applications?|candidates?|resum[eé]s?|submissions?) (?:without|(?:that|who) (?:do not|don['’]t) (?:include|attach|submit|send|provide|mention|follow))\b(?! (?:this|these|it)\b)(?!.{0,60}\bexperience\b).{0,90}\b(?:not be (?:considered|reviewed|read)|rejected|ignored)\b/i;

/** Said to somebody else, or about something else: help with a disability, a broken form, agencies, scams, privacy. */
const NOT_THIS =
  /\b(?:accommodat\w*|disabilit\w*|assistance|unable to|trouble|difficult\w*|need help|issues?|error|received|claim(?:s|ing)|pretend\w*|scams?|fraud\w*|phishing|agenc(?:y|ies)|third[- ]part(?:y|ies)|unsolicited|staffing firms?|privacy|personal (?:data|information)|referral|questions (?:about|regarding|on|concerning) (?:the|this|our)|separate review|report (?:it|them)|optional|not required|not necessary|no need|do(?:n['’]t| not) (?:need|include|send|submit|add|attach)|(?:our|the) (?:team|clients?|customers?|developers?|stakeholders?))\b/i;
/** A duty or a skill, not a request: "- Write short summaries", "You will submit". */
const DUTY = /^[-•*·]|\b(?:you(?:['’]ll| will)|responsib\w+|ability to|experience)\b/i;
const HEADING = /^(?:how to apply|to apply|application (?:process|instructions?)|next steps?)\W*$/i;
const ADDRESS_ALONE = new RegExp(`^${EMAIL.source}\\W*$`);
const BULLET = /^[-•*·]\s*/;

const MAX_LETTERS = 260;
/** A "sentence" longer than this is a table or a pasted file. */
const MAX_READ = 800;
const MAX_SENTENCES = 2;

/** Plain pieces of APPLYING, BY_EMAIL and LEFT_OUT: a line with none of them asks for nothing, and most lines end here. */
const MAY_ASK = /@|appl|r[eé]sum|cv|cover letter|to be considered|for consideration|candidate|submission/i;

const isRequest = (s: string, underHeading: boolean): boolean => {
  if (s.length > MAX_READ) return false;
  const byEmail = s.includes('@') && BY_EMAIL.some((re) => re.test(s));
  const applying = underHeading || APPLYING.test(s);
  if (!byEmail && !applying && !LEFT_OUT.test(s)) return false;
  if (NOT_THIS.test(s)) return false;
  if (byEmail || LEFT_OUT.test(s)) return true;
  return applying && !DUTY.test(s) && (ADD_THIS.test(s) || CODE.test(s) || IN_IT.test(s));
};

/** "jo [at] acme [dot] example", as people write an address in a public post. */
const plainAddresses = (text: string): string =>
  /[[(]\s*at\s*[\])]/i.test(text)
    ? text.replace(
        /([\w.+-]{1,64}) ?[[(]\s*at\s*[\])] ?([\w-]{1,63}(?: ?(?:\.|[[(]\s*(?:dot|\.)\s*[\])]) ?[\w-]{1,63}){1,4})/gi,
        (_, who: string, host: string) => `${who}@${host.replace(/ ?[[(]\s*(?:dot|\.)\s*[\])] ?/gi, '.')}`,
      )
    : text;

/** The posting's own sentences that ask for more than its form, at most two. */
function requests(description: string): string[] {
  const lines = plainAddresses(description)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const out: string[] = [];
  let heading = -10;
  for (let i = 0; i < lines.length && out.length < MAX_SENTENCES; i++) {
    const line = lines[i]!;
    if (HEADING.test(line)) {
      heading = i;
      continue;
    }
    // An address on a line of its own, or a list, belongs to the line before it.
    let text = line;
    if (/:$/.test(line)) while (BULLET.test(lines[i + 1] ?? '')) text += `${text.endsWith(':') ? '' : ';'} ${lines[++i]!.replace(BULLET, '')}`;
    else if (lines[i + 1]?.includes('@') && ADDRESS_ALONE.test(lines[i + 1]!)) text += ` ${lines[++i]!}`;
    if (i - heading > 3 && !MAY_ASK.test(text)) continue;
    for (const s of text.split(/(?<=[.!?])(?<!\b[Ii]nterested\?)\s+(?=[A-Z"“(])/))
      if (out.length < MAX_SENTENCES && isRequest(s, i - heading <= 3)) out.push(s.trim());
  }
  return out;
}

/** Those sentences as one short text, or null. */
export function howToApply(description: string): string | null {
  const out = requests(description);
  if (!out.length) return null;
  const said = out.join(' ');
  return said.length <= MAX_LETTERS ? said : `${said.slice(0, MAX_LETTERS).replace(/\s+\S*$/, '')}…`;
}

export interface EmailRequest {
  /** The address the posting gives for resumes. */
  to: string;
  /** The code or number it wants to see ("Job Code CA26-2511914"), as written. */
  code: string | null;
  /** The sentence that says so, whole. */
  says: string;
}

const JOB_CODE = /\b(?:job|req(?:uisition)?|ref(?:erence)?|position)\.?\s*(?:code|id|number|no\.?|#)?\s*[:#]?\s*(?=[A-Z0-9_/-]*\d)([A-Z0-9][A-Z0-9_/-]{2,24})/i;

/** Where the posting takes resumes by email, or null. Never an address given for something else (help, agencies, scams). */
export function applyByEmail(description: string): EmailRequest | null {
  for (const says of requests(description)) {
    if (!BY_EMAIL.some((re) => re.test(says))) continue;
    const found = says.match(new RegExp(EMAIL.source, 'g')) ?? [];
    // Two different addresses in one sentence: which one is the person's to read.
    if (new Set(found.map((a) => a.toLowerCase())).size !== 1) continue;
    const code = says.replace(found[0]!, ' ').match(JOB_CODE);
    return { to: found[0]!, code: code ? code[0].trim() : null, says };
  }
  return null;
}
