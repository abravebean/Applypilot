import { headerContext, isBoilerplateLine, isCompanyBlurb, sentences, type LineContext } from '@applypilot/core/ranking/sections.ts';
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
/** A sentence of an opening paragraph that is about the opening. The rest there is the company's story. */
const OF_THE_JOB = /\b(this (role|position|job|opportunity|person)|the (role|position|ideal)|as an? |you(’|')?(ll| will| are| have)|looking for|seeking|hiring|responsible for|to join|shifts?|schedule|full[- ]time|part[- ]time|hybrid|remote|on-?site)\b/i;
/** An opening paragraph or two sets the scene; the duties below it say more. */
const SCENE = 280;

type Line = { text: string; bullet: boolean };
type Section = { heading: string; context: LineContext; lines: Line[]; cut: boolean };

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
  const lines = text.split('\n').map((l) => l.trim()).filter((l) => /[\p{L}\p{N}]/u.test(l));
  const out: Section[] = [{ heading: '', context: 'other', lines: [], cut: false }];
  lines.forEach((l, i) => {
    if (isHeading(l, lines[i + 1])) out.push({ heading: l.replace(/\s*[:：]\s*$/, ''), context: contextOf(l, out.at(-1)!.context), lines: [], cut: false });
    else out.at(-1)!.lines.push({ text: l.replace(BULLET, ''), bullet: BULLET.test(l) });
  });
  return out;
}

/** Without the company's story, perks and notices. */
function aboutTheJob(all: Section[], company: string): Section[] {
  const headed = all.some((s) => s.heading && s.context !== 'ignore');
  const says = (s: Section, x: string) => !isBoilerplateLine(x) && !isCompanyBlurb(x, company) && (s.heading !== '' || !headed || OF_THE_JOB.test(x));
  return all
    .filter((s) => s.context !== 'ignore')
    .map((s) => ({
      ...s,
      lines: s.lines
        .map((l) => ({ ...l, text: REPEATS.test(l.text) || (l.bullet && isBoilerplateLine(l.text)) ? '' : l.bullet ? l.text : sentences(l.text).filter((x) => says(s, x)).join(' ') }))
        .filter((l) => l.text),
    }))
    .filter((s) => s.lines.length);
}

const size = (list: Section[]) => list.reduce((n, s) => n + s.heading.length + s.lines.reduce((m, l) => m + l.text.length, 0), 0);
const isAsk = (s: Section) => s.context === 'required' || s.context === 'preferred';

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
        if (!part && !kept.length && !out.length) part = l.text.slice(0, room).replace(/\s+\S*$/, '');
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
  const asks = list.filter(isAsk);
  let rest = list.filter((s) => !isAsk(s));
  if (rest.some((s) => s.lines.some((l) => l.bullet))) rest = rest.flatMap((s) => (s.lines.some((l) => l.bullet) ? [s] : shorten([s], s.heading.length + SCENE)));
  const forAsks = Math.min(size(asks), Math.max(FOR_ASKS, MAX - size(rest)));
  const kept = [...shorten(rest, MAX - forAsks), ...shorten(asks, forAsks)];
  // Back in the posting's order.
  const at = (s: Section) => list.findIndex((x) => x.heading === s.heading && x.lines[0]!.text.startsWith(s.lines[0]!.text));
  return kept.sort((a, b) => at(a) - at(b));
}

export function postingHtml(text: string, company = ''): string {
  return postingParts(text, company)
    .map((s, at) => {
      // The page's own heading already says "About the role".
      let html = s.heading && !(at === 0 && /^(about )?(the|this) (role|job|position)$/i.test(s.heading)) ? `<h3>${esc(s.heading)}</h3>` : '';
      let list = false;
      s.lines.forEach((l, i) => {
        if (l.bullet !== list) html += (list = l.bullet) ? '<ul>' : '</ul>';
        const words = esc(l.text) + (s.cut && i === s.lines.length - 1 ? ' …' : '');
        html += l.bullet ? `<li>${words}</li>` : `<p>${words}</p>`;
      });
      return html + (list ? '</ul>' : '');
    })
    .join('');
}
