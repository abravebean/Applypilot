import { headerContext, isBoilerplateLine, isCompanyBlurb, listAsks, sentences, type LineContext } from '@applypilot/core/ranking/sections.ts';
import { esc } from './shared.ts';

/**
 * The part of a posting a job page shows: the work and what it asks for, in the posting's own words and order, with
 * its headings and lists. The company's story, its perks and legal notices are left out, and it stays short: the
 * full text belongs to the employer, on their site, and the page links there.
 */
const MAX = 1400;
/** Of a long posting, this much is kept for what the job asks for: it usually comes last. */
const FOR_ASKS = 800;

const BULLET = /^[-–•*·◦▪●○‣➢➤✓✔]\s*(?=\S)/;
/** A heading over the company's story, its perks or a notice. The words `headerContext` doesn't know. */
const NOT_THE_JOB = /\b(benefits?|perks?|offers?|rewards?|insurance|paid|bonus(es)?!*$|time off|401|compensation|salary|disclosures?|disclaimer|accommodations?|privacy|our (culture|values|guarantee|promise|commitment|story|mission)|equal opportunity|eeo|how we work|hiring process|next steps|in it for you|get in return)\b|^why\b|^who (are we|we are)\b|^(please )?note\b|^about (?!(the|this|your|you)\b)|^(ready|belong) to\b/i;
/** Said at the top of the page already. */
const REPEATS = /^(job title|title|position( title)?|company( name)?|employer)\s*[:：]/i;
/** A field of the employer's own hiring system, or one nobody filled in: "Is this position grant-funded?: No", "Shift: Level 5", "Pay: null". */
const FOR_STAFF =
  /^[-–•*\s]*(?:(?:is this position )?grant[- ]funded\b[^:]{0,3}:|shift: level \w+\W*$|(?:workday start time|alternative work schedule|(?:ukg )?pay rule|cost center|charge to location|recruiting type|requisition [\w ]{2,30}|marketing category|posting (?:requirement|option)|diversity reporting|quality requisition|vault access|converted from hiring plan|export to early career|allow text messages to candidate|indeed organization name|temp conversion|loss control video link)\b[^:]{0,20}:|additional information: ?\*|[^:]{2,60}: ?(?:null|undefined|n\/?a|not applicable|show\/hide|\$?null ?- ?\$?null)\W*$)/i;
/** A sentence of an opening paragraph that is about the opening. The rest there is the company's story. */
const OF_THE_JOB = /\b(this (role|position|job|opportunity|person)|the (role|position|ideal)|as an? |you(’|')?(ll| will| are| have)|looking for|seeking|hiring|responsible for|to join|shifts?|schedule|full[- ]time|part[- ]time|hybrid|remote|on-?site)\b/i;
/** Said word for word in thousands of postings, and of no use to someone choosing a job. */
export const STOCK = new RegExp(
  [
    String.raw`^to perform (this|the) (job|position|role)s? successfully,? an individual must\b`,
    String.raw`^the (requirements|qualifications|physical demands|work environment)( characteristics)? (listed|described|outlined) (above|below|here)( are|,)`,
    String.raw`^(the )?(above|preceding|foregoing|following) (statements?|information|(job |position )?(description|duties|list))\b.*\b(intended|designed|describe|general nature|not (all|an? ))`,
    String.raw`^th(?:e|ese) (statements|declarations|duties|responsibilities|tasks)\b.*\b(not (intended|designed|meant|to be construed)|intended (only|solely|merely|to describe))\b`,
    String.raw`^(they|these) (are|is) (only |solely |merely )?intended (only |solely |merely )?(to|as) (an? )?(describe|general|representative|guide)`,
    String.raw`^this (job |position |role )?(description|posting|list|document)\b.*\b(not (intended|designed|meant|an? |all|necessarily|to be)|general (nature|summary|overview)|does not|may change|subject to change)`,
    String.raw`^(please note )?(the )?(duties|responsibilities|activities|job duties)( and [a-z]+){0,3} (may|are subject to) change\b`,
    String.raw`\b(nothing in this (job )?(description|posting)|reserves? the right to (change|modify|revise|assign|amend))\b`,
  ].join('|'),
  'i',
);
/** "Must pass a background check and drug screen": a notice to a keyword reader, but worth knowing before applying. */
const MUST_PASS = /^\W*(?:(?:must|ability to|able to|willing(?:ness)? to|you (?:must|will)|successful(?:ly)?|pass(?:es|ing)?)\b)(?=.*\b(?:background|drug|fingerprint\w*|criminal|screenings?|clearance)\b)(?!.*\b(?:equal|regardless|privacy|protected)\b)/i;
/** What the body does in the job, said for the law: the first to go when there is no room for every ask. */
const EITHER_WAY = /\bwith(?:out)?,? (?:or|and) with(?:out)? (?:an? )?(?:reasonable )?accommodations?\b/i;
/** An opening paragraph or two sets the scene; the duties below it say more. */
const SCENE = 280;

type Line = { text: string; bullet: boolean };
type Section = { heading: string; context: LineContext; lines: Line[]; cut: boolean; /** Taken for asks by its list alone: what the section before it was. */ after?: LineContext };

/** A line that names what follows it: a heading we know, or a short line right above a list or ending in ":". */
function isHeading(line: string, next: string | undefined): boolean {
  if (!next || BULLET.test(line) || line.length > 70) return false;
  if (headerContext(line)) return !/[:：]\s*\S/.test(line);
  if (NOT_THE_JOB.test(line) && line.split(/\s+/).length <= 7 && !/[.,;]$|\$\d|[:：]\s*\S/.test(line)) return true;
  if (/[.!,;]$|\$\d|[:：]\s*\S/.test(line) || line.split(/\s+/).length > 9 || !/^[\p{Lu}\d"“(]/u.test(line)) return false;
  return BULLET.test(next) || /[:：]$/.test(line) || (/^[^\p{Ll}]{6,}$/u.test(line) && !/^[\d\s\W]+$/.test(line));
}

/** An unknown heading ("Technical skills") belongs to the section it sits in, but never to the perks before it. */
function contextOf(heading: string, before: LineContext): LineContext {
  return headerContext(heading) ?? (NOT_THE_JOB.test(heading) ? 'ignore' : before === 'ignore' ? 'other' : before);
}

function sectionsOf(text: string): Section[] {
  const lines = text.split('\n').map((l) => l.trim()).filter((l) => /[\p{L}\p{N}]/u.test(l) && !FOR_STAFF.test(l));
  const out: Section[] = [{ heading: '', context: 'other', lines: [], cut: false }];
  const listAfter = (i: number): string[] => {
    let to = i + 1;
    while (to < lines.length && BULLET.test(lines[to]!)) to++;
    return lines.slice(i + 1, to);
  };
  lines.forEach((l, i) => {
    const { context, after } = out.at(-1)!;
    // Only its own list made that section asks: the next heading we don't know starts over.
    const before = after ?? context;
    const unknown = !BULLET.test(l) && BULLET.test(lines[i + 1] ?? '') && !headerContext(l) && !isAskContext(before);
    const asks = unknown && !/[.!;,]$/.test(l) ? listAsks(l, listAfter(i)) : null;
    if (isHeading(l, lines[i + 1])) out.push({ heading: l.replace(/\s*[:：]\s*$/, ''), context: asks ?? contextOf(l, before), lines: [], cut: false, ...(asks && { after: before }) });
    // "We want dependable people who are at least 18 and have:" is a sentence, and what follows is still what they ask for.
    else if (asks) out.push({ heading: '', context: asks, lines: [{ text: l, bullet: false }], cut: false, after: before });
    else out.at(-1)!.lines.push({ text: l.replace(BULLET, ''), bullet: BULLET.test(l) });
  });
  return out;
}

/** Without the company's story, perks and notices. */
function aboutTheJob(all: Section[], company: string): Section[] {
  const headed = all.some((s) => s.heading && s.context !== 'ignore');
  const says = (s: Section, x: string) => !isBoilerplateLine(x) && !STOCK.test(x.trim()) && !isCompanyBlurb(x, company) && (s.heading !== '' || isAsk(s) || !headed || OF_THE_JOB.test(x));
  return all
    .filter((s) => s.context !== 'ignore')
    .map((s) => ({
      ...s,
      lines: s.lines
        .map((l) => ({ ...l, text: REPEATS.test(l.text) || (l.bullet && ((isBoilerplateLine(l.text) && !MUST_PASS.test(l.text)) || STOCK.test(l.text))) ? '' : l.bullet ? l.text : sentences(l.text).filter((x) => says(s, x)).join(' ') }))
        .filter((l) => l.text),
    }))
    .filter((s) => s.lines.length);
}

const size = (list: Section[]) => list.reduce((n, s) => n + s.heading.length + s.lines.reduce((m, l) => m + l.text.length, 0), 0);
const isAskContext = (c: LineContext): boolean => c === 'required' || c === 'preferred';
const isAsk = (s: Section) => isAskContext(s.context);

/** Letters that tell nobody what the job is. */
const SO_LITTLE = 200;

/** The first `room` characters of these sections, cut between lines (or between sentences of one long line). */
function shorten(list: Section[], room: number): Section[] {
  const out: Section[] = [];
  for (const s of list) {
    if (room < 60 && size([s]) > room) break;
    room -= s.heading.length;
    const kept: Line[] = [];
    for (const l of s.lines) {
      if (l.text.length <= room) kept.push(l);
      else {
        let part = '';
        for (const x of sentences(l.text)) if (part.length + x.length + 1 <= room) part = part ? `${part} ${x}` : x; else break;
        // One endless sentence is all there is, but for a line such as "Job type: full time": show how it starts.
        if (!part && !kept.length && size(out) < SO_LITTLE) part = l.text.slice(0, room).replace(/\s+\S*$/, '');
        if (part) kept.push({ ...l, text: part });
        room = 0;
        break;
      }
      room -= l.text.length;
    }
    if (kept.length) out.push({ ...s, lines: kept, cut: s.cut || room === 0 });
  }
  return out;
}

/** The sections a job page shows. Exported for tests and for measuring on real postings. */
export function postingParts(text: string, company = ''): Section[] {
  const all = sectionsOf(text);
  const job = aboutTheJob(all, company);
  // Little left means the rules misread this posting: show it from the top instead.
  const list = size(job) >= Math.min(300, size(all) * 0.5) ? job : all.filter((s) => s.lines.length);
  if (size(list) <= MAX) return list;
  let asks = list.filter(isAsk);
  if (size(asks) > FOR_ASKS) asks = asks.map((s) => ({ ...s, lines: s.lines.filter((l) => !EITHER_WAY.test(l.text)) })).filter((s) => s.lines.length);
  let rest = list.filter((s) => !isAsk(s));
  if (rest.some((s) => s.lines.some((l) => l.bullet))) rest = rest.flatMap((s) => (s.lines.some((l) => l.bullet) ? [s] : shorten([s], s.heading.length + SCENE)));
  const forAsks = Math.min(size(asks), Math.max(FOR_ASKS, MAX - size(rest)));
  const kept = [...shorten(rest, MAX - forAsks), ...shorten(asks, forAsks)];
  // Back in the posting's order.
  const at = (s: Section) => list.findIndex((x) => x.heading === s.heading && x.lines[0]!.text.startsWith(s.lines[0]!.text));
  return kept.sort((a, b) => at(a) - at(b));
}

/** On a phone, 400 letters fill half the screen. */
const WALL = 400;
const EASY = 260;
/** A long paragraph as a few short ones, broken only between its sentences. The words stay as they are. */
export function shortParagraphs(text: string): string[] {
  if (text.length <= WALL) return [text];
  const out: string[] = [];
  for (const s of sentences(text)) {
    const last = out.at(-1);
    if (last !== undefined && last.length + s.length < EASY) out[out.length - 1] = `${last} ${s}`;
    else out.push(s);
  }
  // One short sentence left over stays with the one before it.
  const end = out.at(-1)!;
  return out.length > 1 && end.length < 80 ? [...out.slice(0, -2), `${out.at(-2)} ${end}`] : out;
}

export function postingHtml(text: string, company = ''): string {
  return postingParts(text, company)
    .map((s, at) => {
      // The page's own heading already says "About the role".
      let html = s.heading && !(at === 0 && /^(about )?(the|this) (role|job|position)$/i.test(s.heading)) ? `<h3>${esc(s.heading)}</h3>` : '';
      let list = false;
      s.lines.forEach((l, i) => {
        if (l.bullet !== list) html += (list = l.bullet) ? '<ul>' : '</ul>';
        const words = l.text + (s.cut && i === s.lines.length - 1 ? ' …' : '');
        html += l.bullet ? `<li>${esc(words)}</li>` : shortParagraphs(words).map((x) => `<p>${esc(x)}</p>`).join('');
      });
      return html + (list ? '</ul>' : '');
    })
    .join('');
}
