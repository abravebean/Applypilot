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
  /\b(?:accommodat\w*|disabilit\w*|assistance|unable to|trouble|issues?|error|received|claim(?:s|ing)|pretend\w*|scams?|fraud\w*|phishing|agenc(?:y|ies)|third[- ]part(?:y|ies)|unsolicited|staffing firms?|privacy|personal (?:data|information)|referral|questions (?:about|regarding|on|concerning) (?:the|this|our)|separate review|report (?:it|them)|optional|not required|not necessary|no need|do(?:n['’]t| not) (?:need|include|send|submit|add|attach)|(?:our|the) (?:team|clients?|customers?|developers?|stakeholders?))\b/i;
/** A duty or a skill, not a request: "- Write short summaries", "You will submit". */
const DUTY = /^[-•*·]|\b(?:you(?:['’]ll| will)|responsib\w+|ability to|experience)\b/i;
const HEADING = /^(?:how to apply|to apply|application (?:process|instructions?)|next steps?)\W*$/i;
const BULLET = /^[-•*·]\s*/;

const MAX_LETTERS = 260;
/** A "sentence" longer than this is a table or a pasted file. */
const MAX_READ = 800;
const MAX_SENTENCES = 2;

const isRequest = (s: string, underHeading: boolean): boolean => {
  if (s.length > MAX_READ || NOT_THIS.test(s)) return false;
  if (BY_EMAIL.some((re) => re.test(s)) || LEFT_OUT.test(s)) return true;
  if (DUTY.test(s)) return false;
  return (APPLYING.test(s) || underHeading) && (ADD_THIS.test(s) || CODE.test(s) || IN_IT.test(s));
};

/** The posting's own sentences that ask for more than its form, at most two, or null. */
export function howToApply(description: string): string | null {
  const lines = description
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
    else if (new RegExp(`^${EMAIL.source}\\W*$`).test(lines[i + 1] ?? '')) text += ` ${lines[++i]!}`;
    for (const s of text.split(/(?<=[.!?])\s+(?=[A-Z"“(])/)) if (out.length < MAX_SENTENCES && isRequest(s, i - heading <= 3)) out.push(s.trim());
  }
  if (!out.length) return null;
  const said = out.join(' ');
  return said.length <= MAX_LETTERS ? said : `${said.slice(0, MAX_LETTERS).replace(/\s+\S*$/, '')}…`;
}
