import { decodeEntities } from '@applypilot/core/discovery/normalize.ts';

/**
 * A posting's text without what was never meant to be read: recruiters' tracking codes ("#LI-Remote"), rows of
 * underscores, raw image code, template braces and characters broken on the way to the board. The employer's words
 * stay as written.
 */

/** Windows-1252's own characters for bytes 80-9F, which is how UTF-8 text looks once read with the wrong code page. */
const CP1252 = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';
const byteOf = (c: string): number => {
  const at = CP1252.indexOf(c);
  return at >= 0 ? 0x80 + at : c.charCodeAt(0);
};
const HIGH = String.raw`[\u0080-\u00bf${CP1252}]`;
/** "asâ€¯directed", "tÃ©cnicos": a lead byte and as many followers as it calls for. */
const MISREAD = new RegExp(`[ÂÃ]${HIGH}|[âï]${HIGH}{2}|ð${HIGH}{3}`, 'g');
const utf8 = new TextDecoder('utf-8', { fatal: true });
function reread(s: string): string {
  try {
    return utf8.decode(Uint8Array.from([...s].map(byteOf)));
  } catch {
    return s;
  }
}

/** "The Vanilla Bean CafÃ©": the same slip in a name or a title. */
export const rightLetters = (s: string): string => (/[\u00c2-\u00f4]/.test(s) ? s.replace(MISREAD, reread) : s);

/** "monthly bonuses.Factors which may": two sentences run together. Never an address or a name ("node.Js"). */
const STUCK = /([.!?])(?=(?!(?:Js|Net|Io|Com|Org|Ai|Co)\b)[A-Z][a-z]*(?:[’'][a-z]+)?,? [A-Za-z])(?<=(?:^|[\s(])[a-z]{3,}\)?.)/gm;
/** "Performs other duties as assigned.Responsibilities": the next heading, stuck to the end of a sentence. */
const HEADING_STUCK = /(?<=[a-z]{3}[.!?])(?=(?:(?:Job|Key|Essential|Minimum|Preferred|Required|Basic|Additional) )?(?:Responsibilities|Qualifications|Requirements|Duties|Skills|Education|Experience|Benefits)[ \t]*:?[ \t]*$)/gm;
/** "Preferred Qualifications:Certifications in", "The Drexel Way:We don't": a label run into what it says. Names stay ("Generate:Biomedicines"). */
const LABEL_STUCK = /:(?=([A-Z][a-z]*)[a-z ,’'])/g;
const LABELS = /^(?:qualifications?|requirements?|responsibilities|duties|skills|knowledge|education|experience|combination|benefits|supervisor|department|location|schedule|hours|salary|leadership|preferences|time|areas|include|includes|following)$/i;
const unstuck = (colon: string, next: string, at: number, all: string): string => {
  const label = /[A-Za-z]{3,}$/.exec(all.slice(Math.max(0, at - 20), at))?.[0];
  return label && (LABELS.test(label) || OPENS.test(next)) ? ': ' : colon;
};
const OPENS = /^(?:This|These|We|The|You|Your|Our|Please|If|As|At|In|An?)$/;

/**
 * "experience requiredThree years of", "New Grads Welcome 3K Hire On BonusThe Staff Nurse is", "Carver CountyPay Rate: $19", "Job
 * RequirementsRequired": lines that lost the break between them. Only before words that open a line and go on as one, so that
 * "SentinelOne", "OpenShift" and "DailyPay" stay whole.
 */
const RUN_ON = new RegExp(
  [
    String.raw`(?<=[a-z]{3})(?<!\b(?:Thank|Healthiest|Answer))(?=(?:(?:The|This|Our) [A-Za-z(]|(?:We|You|Must|Minimum)(?:['’](?:re|ll|ve))? [a-z(]|(?:Bachelor|Master|Associate)['’]?s [Dd]egree|High [Ss]chool [Dd]iploma|(?:Experience (?:with|in|working|using)|Ability to|Knowledge of) |(?:One|Two|Three|Four|Five|Six|Seven|Eight|Ten)(?: ?\(\d+\))?(?: (?:to|or) \w+(?: ?\(\d+\))?)?\+? (?:years?|months?)\b))`,
    String.raw`(?<=[a-z]{3})(?=(?:Location|Pay (?:Rate|Range)|Salary|Schedule|Hours|(?:Job|Position) (?:Type|Title|Summary|Overview|Description)|Compensation|Requirements|Qualifications|Responsibilities) ?:)`,
    String.raw`(?<=(?:Requirements|Qualifications|Required|Preferred|Description|Responsibilities|Education|Overview|Summary))(?<!Minimum Required)(?=(?:Required|Preferred|Minimum|Responsibilities|Qualifications|Requirements|Valid|License)\b)`,
  ].join('|'),
  'g',
);

/** One of its words, right after a small letter: looked for first, since the rule itself stops at every letter. */
const RUNS_ON = /[a-z](?:The|This|Our|We|You|M(?:ust|inimum)|Bachelor|Master|Associate|High|Experience|Ability|Knowledge|One|Two|Three|Four|Five|Six|Seven|Eight|Ten|Location|Pay|P(?:osition|referred)|Salary|Schedule|Hours|Job|Compensation|Re(?:quire|sponsib)|Qualifications|Valid|License)/;

/** "…evaluating associatesMaintains safety of the facility…managementSupports the club": a whole list of duties in one line, not a full stop in it. */
const DUTY = /(?<=[a-z]{3})(?=[A-Z][a-z]{3,} [A-Za-z])/;
const asList = (line: string): string => {
  if (/[.!?;•] /.test(line)) return line;
  const duties = line.split(DUTY);
  return duties.length < 3 ? line : duties.map((d) => `- ${d.trim()}`).join('\n');
};

/** Recruiters' tags alone on a line: "#nowhiring #OhioJobs", "[Hashtags]". */
const TAG_LINE = /^[ \t]*(?:\[hashtags?\]|#\p{L}[\p{L}\d_&’'-]*(?:[ \t,.;|]*#[\p{L}\d][\p{L}\d_&’'-]*)*)[ \t,.;|]*$/gimu;
/** A picture's address, which is all a text can keep of a picture, with an emoji's name before it (":dart: [https://…]"). */
const PICTURE = /(?::[a-z0-9_+-]{2,40}: ?)?\[?https?:\/\/[^\s\]]+(?:\/images\/user-content\/[^\s\]]*|\.(?:png|jpe?g|gif|svg|webp)(?:\?[^\s\]]*)?)(?:\]|(?=\s|$))/gi;
/** A link's long address after the words it was on: the words say it. Kept after "at", "here" or a colon, which point to it. */
const LINK_ADDRESS = /(?<=[\p{L}\d.!?”"’')%])(?<!\b(?:at|via|here|link|below|to|on|see|visit|by|from|url|website|page|form|and|or|is|in|this)) https?:\/\/\S{70,}?(?=[.,;:!?)]*(?:\s|$))/giu;
/** "o Lead a team", "¨ Answers calls": a word processor's second kind of bullet. */
const ODD_BULLET = /^[ \t]*(?:o[ \t]+(?=[\p{Lu}\d(“"$])|[¨§Øüqv][ \t]+(?=\p{Lu}\p{Ll}))/gmu;
/** The checks, squares and arrows people type for a bullet; one alone may be a sign in a sentence. */
const TYPED_BULLET = /^[ \t]*(?:[✓✔✅☑➢➤►▶▸❖‣⁃∙■□➔➜→»›▪]\ufe0f?[ \t]*(?=[\p{L}\p{N}“"($])|[?.][ \t]+(?=\p{Lu}))/gmu;
const typedBullets = (s: string): string => ((s.match(TYPED_BULLET)?.length ?? 0) > 1 ? s.replace(TYPED_BULLET, '- ') : s);
const LOOKS_PLAIN = /[\t\u00a0\u202f\u2002-\u2009\u2010\u2011\u2028\u2029\ufb00-\ufb04]/;
/** Marks that take no room: "Health\u200c, Vision, and Dental \u200cInsurance". The one that joins two emoji stays, and so do those Persian and Hindi are written with. */
const NO_ROOM = /[\u200b\u200e\u2060\ufeff]|(?<=[\n\x20-\x7e\u00a0])[\u200c\u200d]+|^[\u200c\u200d]+|[\u200c\u200d]+(?=[\n\x20-\x7e\u00a0])/g;
const saysTwice = (text: string): boolean => {
  if (text.length < 320) return false;
  const long = text.split('\n').filter((l) => l.length >= 160);
  return new Set(long).size < long.length;
};
/** "at acme.com http://acme.com" */
const SAME_ADDRESS = / https?:\/\/((?:www\.)?[\w-]+(?:\.[\w-]+)+)\/?(?![\w/])/gi;
const saidAlready = (link: string, address: string, at: number, all: string): string => {
  const before = /(?<![\w./@-])(?:www\.)?([\w-]+(?:\.[\w-]+)+)$/i.exec(all.slice(Math.max(0, at - 80), at))?.[1];
  return before?.toLowerCase() === address.replace(/^www\./i, '').toLowerCase() ? '' : link;
};
/** The same long paragraph a second time. */
function saidOnce(lines: string[]): string[] {
  const seen = new Set<string>();
  return lines.filter((l) => {
    if (l.length < 160 || /^[-•·*]/.test(l)) return true;
    if (seen.has(l)) return false;
    seen.add(l);
    return true;
  });
}

/** Characters lost on the way ("\ufffd"): an apostrophe between letters or after a plural, a dash between words, else nothing. */
const withoutLost = (s: string): string =>
  s
    .replace(/\ufffd+(?=\s?[·•])/g, '')
    .replace(/(?<=\br)\ufffd(sum)\ufffd/gi, 'é$1é')
    .replace(/(?<=\p{L})\ufffd(?=(?:s|t|re|ve|ll|d|m)\b)/gu, '’')
    .replace(/(?<=\p{L}s)\ufffd(?= \p{Ll})/gu, (_, i: number, all: string) => (quoted(all, i) ? '' : '’'))
    .replace(/(?<=\d) ?\ufffd ?(?=\d)/g, '–')
    .replace(/(?<=\p{L})\ufffd(?=\p{Lu}\p{Ll}|\d)/gu, '-')
    .replace(/(?<=\p{L}{3}) ?\ufffd ?(?=\p{Lu}\p{Ll})/gu, (at) => (at.endsWith(' ') ? ' – ' : ' '))
    .replace(/(?<!\p{L})\ufffd+|\ufffd+(?!\p{L})/gu, '')
    .replace(/(?<=\p{Ll})\ufffd(?=\p{Ll}{4})/gu, '');
/** "\ufffdgreat time, every times\ufffd": the mark closes a quotation that one before a word opened. */
const quoted = (s: string, at: number): boolean => /(?:^|[\s(])\ufffd(?=[\p{L}\d])[^\ufffd\n]{0,80}$/u.test(s.slice(Math.max(0, at - 90), at));

const LONE_MARK = /^[ \t]*[-•·*][ \t]*$/m;
const LONE_MARKS = /^[ \t]*[-•·*][ \t]*\n\s*(?=[^\s\-•·*])/gm;

const HAS_LETTERS = /\p{L}\P{L}*\p{L}\P{L}*\p{L}/u;
/** A label and nothing after it, or a note to whoever fills the template in. */
const SAYS_NOTHING = /^\W*(?:job type: [\w-]+|(?:enter |update )?(?:job )?description(?: here)?|test|tbd|n\/?a|see (?:above|below|attached))\W*$/i;

export function readable(text: string): string {
  let s = text;
  if (s.includes('data:image')) s = s.replace(/!?\[?(?:\]\()?data:image\/[\w.+-]+;base64,[A-Za-z0-9+/=]{40,}[\])]?/g, '\n');
  if (s.includes('Fragment--')) s = s.replace(/<?!--(?:Start|End)Fragment--[\]>]?/g, '');
  if (s.includes('<!--')) s = s.replace(/<!--[^\n]*?-->/g, '');
  if (s.includes('&')) s = decodeEntities(s);
  // Some boards write the code twice: "the job&amp;#39;s duties".
  if (/&(?:#\d{2,5}|[a-z]{2,8}\d{0,2});/i.test(s)) s = decodeEntities(s);
  if (s.includes('&')) s = s.replace(/&(?:nbsp|[lr][sd]quo|[mn]dash|bull|middot|hellip)(?![a-z;])/gi, (code) => decodeEntities(`${code};`));
  s = rightLetters(s);
  // A picture nobody sees, there to count who reads the posting.
  if (s.includes('<img')) s = s.replace(/<img\b[^>\n]{0,2000}>/gi, '');
  // "Teamwork â€" Wholeness": the last of a dash's three characters was made a plain quote. "SOCÂ 2": a lost space.
  if (/â€|Â /.test(s)) s = s.replace(/ ?â€\\?" ?/g, ' – ').replace(/(?<=\S)Â (?=\S)/g, ' ');
  if (s.includes('\ufffd')) s = withoutLost(s);
  // A word processor's own signs: "\uf0b7" is a bullet in its symbol font and an empty box everywhere else.
  if (/[\ue000-\uf8ff]/.test(s)) s = s.replace(/^[ \t]*(?:[-•·*][ \t]*)?[\ue000-\uf8ff]+[ \t]*/gm, '- ').replace(/[\ue000-\uf8ff]+(?=[ \t]*\S)/g, '•').replace(/[\ue000-\uf8ff]+/g, '');
  // Letters that look like a plain one and are another to every rule: "not yet\u00a0approved", "Full\u2011Time", "\ufb01nd".
  if (LOOKS_PLAIN.test(s)) s = s.replace(/[\t\u00a0\u202f\u2002-\u2009]/g, ' ').replace(/[\u2010\u2011]/g, '-').replace(/[\u2028\u2029]/g, '\n').replace(/[\ufb00-\ufb04]/g, (two) => two.normalize('NFKC'));
  if (s.includes('\\n ')) s = s.replace(/\\n(?= )/g, '');
  if (s.includes('\\u')) s = s.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
  if (s.includes('{')) s = s.replace(/(?:\b(?:a|p|t[rdh]|table|div|span|li|ul|ol|body|h[1-6]|\.[\w-]+)\b[a-z0-9, .:-]{0,40}\{\s*[a-z-]+\s*:[^{}\n;]*;[^{}\n]*\}\s*)+/g, ' ').replace(/\{\{\s*([^{}\n]{1,80}?)\s*\}\}/g, '$1');
  if (s.includes('[[')) s = s.replace(/\[\[\s*([^[\]\n]{1,80}?)\s*\]\]/g, '$1');
  // "Schedule: [Insert hours]" was never filled in.
  if (/\[(?:insert|enter|add)\b/i.test(s)) s = s.replace(/^[^\n[\]]{0,40}\[(?:insert|enter|add)\b[^\]\n]{0,80}\]\W*$/gim, '');
  // GE Vernova explains its code, and its text says the opposite further up: "#LI-Remote - This is a remote position".
  if (/#LI/i.test(s)) s = s.replace(/#LI-\w+ - This is an? [\w-]+ position\b\.?[ \t]*$/gim, '').replace(/#LI[-_ ]?[A-Z0-9]+(?:[-_][A-Z0-9]+)*\b/gi, '');
  if (s.includes('```')) s = s.replace(/`{3,}/g, '');
  if (s.includes('___')) s = s.replace(/_{3,}/g, ' ');
  if (s.includes('**')) s = s.replace(/\*{2,}/g, '');
  if (/^#{1,5} /m.test(s)) s = s.replace(/^#{1,5} +/gm, '');
  if (/[<>=~]{3}/.test(s)) s = s.replace(/[<>=~]{3,}/g, ' ');
  s = s.replace(/^[^\n]{600,}$/gm, asList);
  if (RUNS_ON.test(s)) s = s.replace(RUN_ON, '\n');
  s = s.replace(HEADING_STUCK, '\n').replace(STUCK, '$1 ').replace(LABEL_STUCK, unstuck);
  // "page turns.- Assist with"
  if (s.includes('.- ')) s = s.replace(/(?<=[a-z]{3}\.)- (?=[A-Z][a-z])/g, '\n- ');
  // Oracle's own words for its fields: "Workplace: ORA_ON_SITE", "Recruiting Type: ORA_HOURLY".
  if (s.includes('ORA_')) s = s.replace(/: ?ORA_ON_SITE[ \t]*$/gm, ': On-site').replace(/^[^\n]{0,60}: ?ORA_[A-Z_]+[ \t]*(?:\n|$)/gm, '');
  // Macy's form, one line per part of the address it also gives as the place.
  if (s.includes('Location Postal Code:')) s = s.replace(/^(?:Location (?:Country|City|State|Postal Code): [^\n]{1,60}|Additional Information: \* based on job, location, and schedule)(?:\n|$)/gm, '').replace(/^(Pay Basis: [^\n*]{1,40})\*$/m, '$1');
  if (/: ?(?:null|undefined|NaN)[ \t]*$/m.test(s)) s = s.replace(/^[^\n]{0,80}: ?(?:null|undefined|NaN)[ \t]*$/gm, '');
  if (/^\W{0,4}(?:undefined|null|NaN)\W{0,2}$/m.test(s)) s = s.replace(/^[^\w\n]{0,4}(?:undefined|null|NaN)[^\w\n]{0,2}(?:\n|$)/gm, ''); // a list item its system failed to fill in
  if (s.includes('undefined')) s = s.replace(/\bundefined(?=\p{Lu})/gu, '');
  if (s.includes('<The')) s = s.replace(/<The [^<>\n]{10,200}>/g, '');
  if (s.includes('](')) s = s.replace(/\[([^[\]\n]{1,200})\]\((?:https?:|mailto:)[^\s()]*(?:\([^\s()]*\))?[^\s()]*\)/g, '$1');
  if (s.includes("\\'") || s.includes('\\"')) s = s.replace(/\\(?=['"])/g, '');
  if (/[-–—*_=.]{6}/.test(s)) s = s.replace(/[-–—*=]{6,}/g, '\n').replace(/\.{6,}/g, ' … ');
  s = typedBullets(s.replace(NO_ROOM, '').replace(ODD_BULLET, '- '));
  if (s.includes('#') || /\[hashtag/i.test(s)) s = s.replace(TAG_LINE, '');
  // A list whose marks stand on lines of their own: "-", then the item.
  if (LONE_MARK.test(s)) s = s.replace(LONE_MARKS, '- ');
  if (s.includes('http')) s = s.replace(PICTURE, '').replace(LINK_ADDRESS, '').replace(SAME_ADDRESS, saidAlready);
  if (s === text && !saysTwice(text)) return text;
  return saidOnce(s.split('\n').map((l) => l.replace(/ {2,}/g, ' ').trim()))
    .filter((l, i, all) => l !== '' || (i > 0 && all[i - 1] !== ''))
    .join('\n')
    .trim();
}

/** Lines a job system writes itself ("Job type: full-time"), and what recruiters leave in place of a text ("JD to be added", "x"). */
const FACT_LINE = /^\W*(?:(?:compensation|job type|shift|schedule|allow text messages to candidate|career job type)\s*:.{0,80}|job type (?:full|part)-time|description|requirements|responsibilities|qualifications)\W*$/i;
const NO_TEXT_YET = /^\W*(?:n\/?a|x+|none|not available|see (?:above|below|attached|description)|jd to be added|(?:enter|add|insert) (?:job )?description(?: here)?|(?:click (?:here )?to )?view (?:the )?(?:full )?job description|coming soon|job description)\W*$/i;
/** The posting tells nothing of the work: what little it has is worth showing, with a word that the rest is on the company's page. */
export const tellsNothing = (text: string): boolean => text.length < 400 && text.split(/\n+/).every((l) => !HAS_LETTERS.test(l) || FACT_LINE.test(l) || NO_TEXT_YET.test(l) || SAYS_NOTHING.test(l));

/** The text a page can show: empty when a posting says nothing at all ("TBD", "."), so the page says so and links on. */
export function postingText(text: string): string {
  const s = readable(text);
  return !HAS_LETTERS.test(s) || s.split('\n').every((l) => !HAS_LETTERS.test(l) || SAYS_NOTHING.test(l)) ? '' : s;
}
