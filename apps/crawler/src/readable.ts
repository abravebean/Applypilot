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

/** "monthly bonuses.Factors which may": two sentences run together. Never an address or a name ("node.Js"). */
const STUCK = /([.!?])(?=(?!(?:Js|Net|Io|Com|Org|Ai|Co)\b)[A-Z][a-z]* [a-z])(?<=(?:^|[\s(])[a-z]{3,}.)/gm;

const LONE_MARK = /^[ \t]*[-•·*][ \t]*$/m;
const LONE_MARKS = /^[ \t]*[-•·*][ \t]*\n\s*(?=[^\s\-•·*])/gm;

const HAS_LETTERS = /\p{L}\P{L}*\p{L}\P{L}*\p{L}/u;
/** A label and nothing after it, or a note to whoever fills the template in. */
const SAYS_NOTHING = /^\W*(?:job type: [\w-]+|(?:enter |update )?(?:job )?description(?: here)?|test|tbd|n\/?a|see (?:above|below|attached))\W*$/i;

export function readable(text: string): string {
  let s = text;
  if (s.includes('data:image')) s = s.replace(/!?\[?(?:\]\()?data:image\/[\w.+-]+;base64,[A-Za-z0-9+/=]{40,}[\])]?/g, '\n');
  if (s.includes('<!--')) s = s.replace(/<!--[^\n]*?-->/g, '');
  if (s.includes('&')) s = decodeEntities(s);
  // Some boards write the code twice: "the job&amp;#39;s duties".
  if (/&(?:#\d{2,5}|amp|nbsp|quot|apos|[lr][sd]quo|[mn]dash);/.test(s)) s = decodeEntities(s);
  if (/[\u00c2-\u00f4]/.test(s)) s = s.replace(MISREAD, reread);
  if (s.includes('\ufffd')) s = s.replace(/\ufffd+(?=\s?[·•])/g, '').replace(/(?<=\p{L})\ufffd(?=(?:s|t|re|ve|ll|d|m)\b)/gu, '’').replace(/(?<!\p{L})\ufffd+(?!\p{L})/gu, '');
  // A word processor's own signs: "\uf0b7" is a bullet in its symbol font and an empty box everywhere else.
  if (/[\ue000-\uf8ff]/.test(s)) s = s.replace(/^[ \t]*(?:[-•·*][ \t]*)?[\ue000-\uf8ff]+[ \t]*/gm, '- ').replace(/[\ue000-\uf8ff]+(?=[ \t]*\S)/g, '•').replace(/[\ue000-\uf8ff]+/g, '');
  if (s.includes('\\u')) s = s.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
  if (s.includes('{')) s = s.replace(/(?:\b(?:a|p|t[rdh]|table|div|span|li|ul|ol|body|h[1-6]|\.[\w-]+)\b[a-z0-9, .:-]{0,40}\{\s*[a-z-]+\s*:[^{}\n;]*;[^{}\n]*\}\s*)+/g, ' ').replace(/\{\{\s*([^{}\n]{1,80}?)\s*\}\}/g, '$1');
  if (s.includes('[[')) s = s.replace(/\[\[\s*([^[\]\n]{1,80}?)\s*\]\]/g, '$1');
  // "Schedule: [Insert hours]" was never filled in.
  if (/\[(?:insert|enter|add)\b/i.test(s)) s = s.replace(/^[^\n[\]]{0,40}\[(?:insert|enter|add)\b[^\]\n]{0,80}\]\W*$/gim, '');
  if (/#LI/i.test(s)) s = s.replace(/#LI[-_ ]?[A-Z0-9]+(?:[-_][A-Z0-9]+)*\b/gi, '');
  if (s.includes('___')) s = s.replace(/_{3,}/g, ' ');
  if (s.includes('**')) s = s.replace(/\*{2,}/g, '');
  if (/^#{1,5} /m.test(s)) s = s.replace(/^#{1,5} +/gm, '');
  if (/[<>=~]{3}/.test(s)) s = s.replace(/[<>=~]{3,}/g, ' ');
  s = s.replace(STUCK, '$1 ');
  // A list whose marks stand on lines of their own: "-", then the item.
  if (LONE_MARK.test(s)) s = s.replace(LONE_MARKS, '- ');
  // "at acme.com http://acme.com"
  if (s.includes('http')) s = s.replace(/(?<![\w./@-])((?:www\.)?[\w-]+(?:\.[\w-]+)+) https?:\/\/(?:www\.)?\1\/?(?![\w/])/gi, '$1');
  if (s === text) return text;
  return s
    .split('\n')
    .map((l) => l.replace(/[ \t\u00a0\u202f]+/g, ' ').trim())
    .filter((l, i, all) => l !== '' || (i > 0 && all[i - 1] !== ''))
    .join('\n')
    .trim();
}

/** Lines a job system writes itself ("Job type: full-time"), and what recruiters leave in place of a text ("JD to be added", "x"). */
const FACT_LINE = /^\W*(?:(?:compensation|job type|shift|schedule|allow text messages to candidate|career job type)\s*:.{0,80}|job type (?:full|part)-time|description|requirements|responsibilities|qualifications)\W*$/i;
const NO_TEXT_YET = /^\W*(?:n\/?a|x+|none|not available|see (?:above|below|attached|description)|jd to be added|(?:enter|add|insert) (?:job )?description(?: here)?|click to view the full job description|coming soon|job description)\W*$/i;
/** The posting tells nothing of the work: what little it has is worth showing, with a word that the rest is on the company's page. */
export const tellsNothing = (text: string): boolean => text.length < 400 && text.split(/\n+/).every((l) => !HAS_LETTERS.test(l) || FACT_LINE.test(l) || NO_TEXT_YET.test(l) || SAYS_NOTHING.test(l));

/** The text a page can show: empty when a posting says nothing at all ("TBD", "."), so the page says so and links on. */
export function postingText(text: string): string {
  const s = readable(text);
  return !HAS_LETTERS.test(s) || s.split('\n').every((l) => !HAS_LETTERS.test(l) || SAYS_NOTHING.test(l)) ? '' : s;
}
