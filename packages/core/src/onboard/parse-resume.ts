import type { MasterResume, SectionKind } from '../config/schema.ts';
import { findSkills, SKILL_KIND } from '../ranking/skills.ts';
import { findDates, DATE, formatMonth, toYearMonth, type FoundDates } from './dates.ts';
import { carriesOn, DID, isCity, COUNTRIES, EMPLOYER_WORD, entriesOf, itemsOf, type Entry, type RoleHeader, looksLikeTitle, namesJobOrEmployer, employerThenTitle, plainlyBusiness, REGION_CODES, REGION_NAMES, rejoin, roleHeader, splitAtComma, splitWhereSet, splitParts, splitRunOn } from './entries.ts';
import { BULLET, headingOf, headingRules, headingText, isContactHeading, inlineHeading, isContinued, isPageMark, SKILL_GROUP, withoutMarks } from './headings.ts';
import { contactLink, withAddress } from './links.ts';
import { firstNameFirst, PRONOUNS } from './name-parts.ts';
import { yearsOfExperience } from './years.ts';

export { toYearMonth, yearsOfExperience };

/**
 * Turns a resume (PDF text with positions, or pasted plain text) into a DRAFT master resume.
 *
 * Rules, same as the rest of the bot: every line in the draft is copied from the resume word for word, and
 * nothing is inferred beyond structure (which line is a title, which is a bullet, which dates belong to a
 * role). Anything it can't find is left empty and listed in `warnings`, and a person reviews the draft before
 * it is used. This is heuristic by nature: resumes have no standard layout.
 */
export interface ResumeLine {
  text: string;
  /** Left edge in points (0 for pasted text). */
  x: number;
  /** Font size in points (0 when unknown). */
  size: number;
  /**
   * The line's columns, when wide gaps split it (a right-aligned city or date in a PDF, tabs or runs of
   * spaces in pasted text). Only header lines use them; `text` stays the line's words, joined by one space.
   */
  cells?: string[];
  /** The line's look beyond its size (font name, or a Word style with bold or italic). Same look, same string. */
  style?: string;
  /** Its level when the file itself marks it as a heading (Word). */
  heading?: number;
  /** The words before a comma where the type changes, once: a job in bold, then its employer in plain type. */
  lead?: string;
  /** The line above ran out of room and carries on here, so the two are one sentence. */
  continues?: boolean;
}

export interface ResumeDraft {
  name: string;
  email: string;
  phone: string;
  location: string;
  linkedin: string;
  github: string;
  master: MasterResume;
  /** Total years across roles (overlaps counted once), rounded to the half year. */
  experienceYears: number;
  warnings: string[];
}

// ------------------------------------------------------------------ text extraction

interface PdfItem {
  x: number;
  str: string;
  size: number;
  width: number;
  font: string;
}

/**
 * Groups a PDF's positioned text items into lines, top to bottom, page by page. On a two-column page (a sidebar
 * beside the main column) each column is read whole, so a row never mixes the two: the left one first, unless the
 * person's name stands over the right one.
 */
export async function pdfLines(pdf: Uint8Array): Promise<ResumeLine[]> {
  const { getDocumentProxy, getResolvedPDFJS } = await import('unpdf');
  const doc = await getDocumentProxy(pdf);
  const lines: ResumeLine[] = [];
  let left: PdfLine[] = [];
  let right: PdfLine[] = [];
  // Pages have the same margin on both sides: where the right column ends, however short its lines are.
  let far = Infinity;
  const flush = () => {
    const biggest = (ls: PdfLine[]) => Math.max(0, ...ls.map((l) => l.size));
    const columns = !lines.length && biggest(right) > biggest(left) ? [right, left] : [left, right];
    // A phone and email at the top of a sidebar with no heading over them belong with the name, not after the last job.
    const headed = right.findIndex((l) => headingOf(l) !== null);
    const start = left.findIndex((l) => headingOf(l) !== null);
    const contact = columns[0] === left && start >= 0 && headed > 0 && right.slice(0, headed).some((l) => EMAIL.test(l.text) || PHONE.test(l.text)) ? right.splice(0, headed) : [];
    if (contact.length) lines.push(...joined(left.splice(0, start)), ...contact.map(({ end: _, lastAt: __, ...l }) => l));
    lines.push(...columns.flatMap((c) => joined(c, c === left && right.length ? Math.min(...right.map((l) => l.x)) - 16 : c === right ? far : undefined)));
    left = [];
    right = [];
  };
  let split: number | null = null;
  let margin: number | null = null;
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const byY = new Map<number, PdfItem[]>();
    const items = content.items as Array<{ str?: string; transform?: number[]; height?: number; width?: number; fontName?: string }>;
    if (items.some((i) => isSpaced(i.str ?? ''))) {
      const { OPS } = await getResolvedPDFJS();
      const { fnArray, argsArray } = await page.getOperatorList();
      const drawn = fnArray.map((fn, i) => (fn === OPS.showText ? (argsArray[i]![0] as Array<{ unicode?: string } | number>).map((g) => (typeof g === 'object' ? (g?.unicode ?? '') : '')).join('') : '')).join('');
      const close = unspacer(drawn);
      for (const i of items) if (isSpaced(i.str ?? '')) i.str = close(i.str!);
    }
    for (const item of items) {
      if (item.str) item.str = item.str.replace(BAR, '').replace(ICON, (_, at: number) => (item.str!.slice(0, at).trim() ? ' | ' : ''));
      if (!item.str?.trim() || !item.transform) continue;
      const y = Math.round(item.transform[5]! / 2) * 2; // items on one baseline differ by a fraction of a point
      const row = byY.get(y) ?? [];
      row.push({ x: item.transform[4]!, str: item.str, size: item.height ?? 0, width: item.width ?? 0, font: item.fontName ?? '' });
      byY.set(y, row);
    }
    if (p === 1) addressesFor(byY, await page.getAnnotations().catch(() => []));
    const ys = [...byY.keys()].sort((a, b) => b - a);
    far = page.view[2]! - Math.min(...[...byY.values()].flat().map((r) => r.x)) + 2;
    lettersOnly(byY, ys);
    const rows = notesBeside(datesLevel(cellsWhole(datesWhole(headsWhole(ys.map((y) => wordsWhole(byY.get(y)!.sort((a, b) => a.x - b.x))), ys), ys), ys), ys), ys);
    // "Education | Skills | Languages" side by side at the foot of the page: each is read whole, after what stands above.
    for (const mark of WINGDINGS) {
      // Older Word PDFs give the bullet as the letter its symbol font draws it from ("§", "Ø"): the same one alone at the start of several lines.
      const marked = rows.filter((row) => row.length > 1 && row[0]!.str.trim() === mark);
      if (marked.length > 1) for (const row of marked) row[0] = { ...row[0]!, str: '•' };
    }
    const foot = sideBySide(rows);
    if (foot) {
      flush();
      split = null;
      margin = null;
      const above = rows.slice(0, foot.row);
      lines.push(...joined(above.map(lineOf)));
      foot.starts.forEach((x, i) => {
        const until = foot.starts[i + 1] ?? Infinity;
        lines.push(...joined(rows.slice(foot.row).flatMap((row) => { const own = row.filter((r) => r.x >= x && r.x < until); return own.length ? [lineOf(own)] : []; })));
      });
      continue;
    }
    // A later page keeps the columns of the one before when nothing on it crosses them, so each column carries on.
    const before: number | null = split;
    // Nothing but section names on the left is a margin of labels, not a column.
    split = labelMargin(rows, null) !== null ? null : gutter(rows) ?? (before !== null && !rows.some((row) => row.some((r) => crosses(r, before))) ? before : null);
    if (split === null || before === null || Math.abs(split - before) > 12) flush();
    if (split === null) {
      margin = labelMargin(rows, margin);
      lines.push(...joined(margin === null ? rows.map(lineOf) : labelsFirst(rows, ys, margin)));
      continue;
    }
    const g = split;
    // Rows that span the gutter (the name, a contact line) end a two-column stretch and are read in place.
    for (const row of rows) {
      if (row.some((r) => crosses(r, g))) {
        flush();
        lines.push(...joined([lineOf(row)]));
        continue;
      }
      const l = row.filter((r) => r.x < g);
      const r = row.filter((r) => r.x >= g);
      if (l.length) left.push(lineOf(l));
      if (r.length) right.push(lineOf(r));
    }
  }
  flush();
  return lines;
}

/**
 * Puts the address in place of a word that links to it at the top of the page ("LinkedIn", "Portfolio", "Email"). An
 * icon that links to a LinkedIn or GitHub profile or an email has no words at all, so its address is added to its row.
 */
function addressesFor(byY: Map<number, PdfItem[]>, annotations: unknown[]): void {
  // "Website" in a job's line is that job's. The person's own stands above the first section, or under "Contact".
  const top = [...byY.entries()].sort(([a], [b]) => b - a).find(([, row]) => isHeading([...row].sort((a, b) => a.x - b.x)) && !isContactHeading(lineOf(row).text))?.[0] ?? 0;
  const written = () => [...byY.values()].flatMap((row) => row.map((r) => r.str)).join(' ').toLowerCase();
  for (const a of annotations as Array<{ subtype?: string; url?: string; unsafeUrl?: string; rect?: number[] }>) {
    const url = a.url ?? a.unsafeUrl;
    if (a.subtype !== 'Link' || !url || a.rect?.length !== 4) continue;
    const [x1, y1, x2, y2] = a.rect as [number, number, number, number];
    const link = contactLink(url);
    if (!link || (link.kind === 'site' && y2 < top) || written().includes(link.address.toLowerCase())) continue;
    const beside = [...byY.entries()].filter(([y]) => y >= y1 - 3 && y <= y2);
    const under = beside.flatMap(([, row]) => row.filter((r) => r.x < x2 - 1 && r.x + r.width > x1 + 1));
    const named = under.map((r) => ({ r, str: withAddress(r.str, url) })).find((n) => n.str);
    if (named) named.r.str = named.str!;
    else if (!under.some((r) => /[\p{L}\d]/u.test(r.str)) && link.kind !== 'site' && beside.length) {
      const row = beside.sort(([p], [q]) => Math.abs(p - (y1 + y2) / 2) - Math.abs(q - (y1 + y2) / 2))[0]![1];
      // The biggest type is the name's: an icon beside it goes under it, not into it.
      const size = Math.min(...row.map((r) => r.size));
      row.push({ x: x1, str: ` | ${link.address} | `, size, width: x2 - x1, font: row[0]!.font });
    }
  }
}

/** Little pictures beside contact details and dates (an envelope, a pin, a calendar). Icon fonts use the private range; Word's own bullets there stay. */
const ICON = /(?:[\u{1F000}-\u{1FAFF}\u2302\u2706\u2709\u260E\u260F\u{E000}-\u{F075}\u{F077}-\u{F0A6}\u{F0A9}-\u{F0B6}\u{F0B8}-\u{F0D7}\u{F0D9}-\u{F0FB}\u{F0FD}-\u{F8FF}]\uFE0F?\s*)+/gu;

/** What a picture font gives when its file names no letter for a glyph: a control character. */
const NO_LETTER = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFD]/g;
/**
 * Those glyphs are bullets when several stand in one place left of plain text, and little pictures otherwise (an
 * envelope, a timeline's dot). A bullet set a hair off its line goes to the line it marks. Rows left empty are taken out.
 */
function lettersOnly(byY: Map<number, PdfItem[]>, ys: number[]): void {
  const blank = (r?: PdfItem) => !!r && !r.str.replace(NO_LETTER, '').trim();
  const firsts = new Map<number, number>();
  for (const row of byY.values()) {
    row.sort((a, b) => a.x - b.x);
    if (blank(row[0])) firsts.set(Math.round(row[0]!.x), (firsts.get(Math.round(row[0]!.x)) ?? 0) + 1);
  }
  for (const [i, y] of ys.entries()) {
    const row = byY.get(y)!;
    const mark = row[0];
    if (blank(mark) && firsts.get(Math.round(mark!.x))! > 1) {
      const near = (r?: PdfItem) => !!r && !blank(r) && r.x > mark!.x && r.x < mark!.x + 40;
      const off = [ys[i - 1], ys[i + 1]].map((o) => (o !== undefined && Math.abs(o - y) <= 4 ? byY.get(o)! : [])).find((r) => near(r[0]));
      const beside = near(row[1]) ? row.slice(1) : off;
      const text = beside && lineOf(beside).text.replace(NO_LETTER, '').trim();
      if (text && !headingOf({ text }) && !EMAIL.test(text) && !PHONE.test(text) && !isCity(text) && !BULLET.test(text)) {
        if (beside === off) off!.unshift({ ...mark!, str: '•' });
        else row[0] = { ...mark!, str: '•' };
      }
    }
  }
  for (const [y, row] of byY) {
    const kept = row.map((r) => ({ ...r, str: r.str.replace(NO_LETTER, ' ') })).filter((r) => r.str.trim());
    if (kept.length) byY.set(y, kept);
    else {
      byY.delete(y);
      ys.splice(ys.indexOf(y), 1);
    }
  }
}

/** "▌Experience": a bar drawn beside a section name. */
const BAR = /^\s*[\u2588-\u2590\u2503\u2758-\u275A]+\s*(?=\p{L})/u;

const WINGDINGS = ['§', 'Ø', 'ü', 'Ÿ', '¨', 'v', 'q', 'n', 'l'];
const MONTH_YEAR = "(?:[A-Z][A-Za-z]{2,8}\\.?,? (?:\\d{4}|['’]\\d{2})|\\d{1,2}/\\d{2,4}|\\d{4}-\\d{2}|\\d{4})";
const TO = '(?:[–—-]|(?<=\\s)to(?=\\s|$))';
const NOW = '[Pp]resent|PRESENT|[Cc]urrent|CURRENT|[Nn]ow|NOW';
const OPEN_DATES = new RegExp(`^${MONTH_YEAR}\\s*${TO}(?:\\s*[A-Z][A-Za-z]{2,8}\\.?)?$`);
const DATES_ALONE = new RegExp(`^${MONTH_YEAR}(?:\\s*${TO}\\s*|\\s+)(?:${MONTH_YEAR}|${NOW})$`);
/** "Cook, Sample Diner, 2020 – 2022", "Bartender (April 2017 –": the dates of a job close the line, whole or cut off after the dash. */
const ENDS_IN_DATES = new RegExp(`${MONTH_YEAR}\\s*${TO}\\s*(?:${MONTH_YEAR}|${NOW}|[A-Z][A-Za-z]{2,8})?\\)?$`);
const REST_OF_DATES = new RegExp(`^(?:${MONTH_YEAR}|['’]\\d{2}|${NOW})$`);

/** "Certi" + "fications": a word drawn in pieces of one type that touch is one piece. */
function wordsWhole(row: PdfItem[]): PdfItem[] {
  const out: PdfItem[] = [];
  for (const r of row) {
    const before = out.at(-1);
    if (before && before.width > 0 && before.font === r.font && before.size === r.size && /\p{L}$/u.test(before.str) && /^\p{Ll}/u.test(r.str) && Math.abs(r.x - before.x - before.width) < 0.1 * r.size) out[out.length - 1] = { ...before, str: before.str + r.str, width: r.x + r.width - before.x };
    else out.push(r);
  }
  return out;
}

/** The pieces of a row that have a column to themselves: a wide gap, or the edge, on both sides. */
const alone = (row: PdfItem[]) => row.filter((r, i) => (i === 0 || breaksAfter(row[i - 1]!, r)) && (i === row.length - 1 || breaksAfter(r, row[i + 1]!)));
const takeOut = (row: PdfItem[], r: PdfItem) => void row.splice(row.indexOf(r), 1);

/** "PROFESSIONAL" over "EXPERIENCE" in a narrow column: one section name on two lines, put back together on its first. */
function headsWhole(rows: PdfItem[][], ys: number[]): PdfItem[][] {
  // Only in the type of the page's other section names: "Grill" over "Knife skills" in a list is two skills.
  const looks = new Set(rows.flatMap(alone).filter((r) => headingOf({ text: r.str }) !== null).map((r) => `${r.font} ${r.size}`));
  const most = new Map<string, number>();
  for (const r of rows.flat()) most.set(`${r.font} ${r.size}`, (most.get(`${r.font} ${r.size}`) ?? 0) + r.str.length);
  looks.delete([...most].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '');
  rows.forEach((row, i) => {
    for (const first of alone(row)) {
      if (BULLET.test(first.str) || !looks.has(`${first.font} ${first.size}`)) continue;
      const rest = below(rows, ys, i, first, (r, of) => (Math.abs(r.x - first.x) <= 1 || Math.abs(r.x + r.width / 2 - first.x - first.width / 2) <= 3) && r.font === first.font && r.size === first.size && alone(of).includes(r) && !(headingOf({ text: r.str }) && headingOf({ text: first.str }) && !/&\s*$/.test(first.str)) && headingOf({ text: `${first.str.trim()} ${r.str.trim()}` }) !== null);
      if (!rest) continue;
      first.str = `${first.str.trim()} ${rest.item.str.trim()}`;
      first.width = Math.max(first.width, rest.item.width);
      takeOut(rest.row, rest.item);
    }
  });
  return withoutEmpty(rows, ys);
}

const MONTH_ALONE = /^(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec|January|February|March|April|June|July|August|September|October|November|December)\.?$/i;
const ONE_DATE = new RegExp(`^${MONTH_YEAR}$`);
const YEAR_ALONE = /^(?:19|20)\d{2}$/;
/** "B.S. Construction   December" over "Management   2015": both columns of a line wrapped, so each half goes back to its own. */
function cellsWhole(rows: PdfItem[][], ys: number[]): PdfItem[][] {
  /** Puts the rest of a wrapped column back on its first line, when its next word would have passed `edge`. */
  const carryUp = (row: PdfItem[], i: number, last: PdfItem, edge: number, end = last.x + last.width): void => {
    let start = row.indexOf(last);
    while (start > 0 && !breaksAfter(row[start - 1]!, row[start]!)) start--;
    const cell = row[start]!;
    if (BULLET.test(cell.str)) return;
    const rest = below(rows, ys, i, cell, (r, of) => Math.abs(r.x - cell.x) <= 1 && r.font === last.font && r.size === last.size && alone(of).includes(r) && r.x + r.width < edge && !BULLET.test(r.str) && !DATES_ALONE.test(r.str.trim()));
    if (!rest) return;
    const word = (rest.item.width / rest.item.str.length) * (rest.item.str.trim().split(' ')[0]!.length + 1);
    if (end + word < edge) return;
    last.str = `${last.str.trimEnd()} ${rest.item.str.trim()}`;
    const at = rows.indexOf(rest.row);
    takeOut(rest.row, rest.item);
    carryUp(row, at, last, edge, rest.item.x + rest.item.width);
  };
  rows.forEach((row, i) => {
    for (const date of alone(row)) {
      const beside = row[row.indexOf(date) - 1];
      if (!beside) continue;
      if (MONTH_ALONE.test(date.str.trim())) {
        const year = below(rows, ys, i, date, (r) => YEAR_ALONE.test(r.str.trim()) && (Math.abs(r.x - date.x) < 3 || Math.abs(r.x + r.width - date.x - date.width) < 3));
        if (year) {
          date.str = `${date.str.trim()} ${year.item.str.trim()}`;
          takeOut(year.row, year.item);
        }
      }
      // The words beside the date wrapped when the next one would not have fitted before it.
      if (ONE_DATE.test(date.str.trim()) || DATES_ALONE.test(date.str.trim())) carryUp(row, i, beside, date.x - 1.6 * beside.size);
    }
    // "03/2022 - Present   Supply Clerk, Example Marine Repair, Hampton," over "VA": beside its dates, up to the end of the column.
    for (const dates of alone(row).filter((r) => DATES_ALONE.test(r.str.trim()))) {
      const from = row.indexOf(dates) + 1;
      let to = from;
      while (row[to + 1] && !breaksAfter(row[to]!, row[to + 1]!)) to++;
      const last = row[to];
      if (last) carryUp(row, i, last, /,$/.test(last.str.trim()) ? last.x + last.width : columnEnd(rows, row[from]!.x, last.x));
    }
  });
  return withoutEmpty(rows, ys);
}

/** Where the lines end that start between two places. */
const columnEnd = (rows: PdfItem[][], from: number, to: number) =>
  Math.max(...rows.map((row) => {
    let end = 0;
    row.forEach((r, i) => { if (r.x >= from - 1 && (r.x <= to || (end && !breaksAfter(row[i - 1]!, r)))) end = r.x + r.width; });
    return end;
  }));

/** The first piece that fits on the line right under one; the other column's lines may stand between. */
function below(rows: PdfItem[][], ys: number[], i: number, from: PdfItem, fits: (r: PdfItem, row: PdfItem[]) => boolean): { item: PdfItem; row: PdfItem[] } | null {
  for (let k = i + 1; k < rows.length && ys[i]! - ys[k]! <= 1.7 * from.size; k++) {
    const item = rows[k]!.find((r) => r.x < from.x + from.width && r.x + r.width > from.x);
    if (item) return fits(item, rows[k]!) ? { item, row: rows[k]! } : null;
  }
  return null;
}

/** A row whose text went up to another is gone; the rows keep their places in `ys`. */
function withoutEmpty(rows: PdfItem[][], ys: number[]): PdfItem[][] {
  for (let i = rows.length - 1; i >= 0; i--) if (!rows[i]!.length) (rows.splice(i, 1), ys.splice(i, 1));
  return rows;
}

/** "Mar 2021 –" over "Present" in a narrow column of dates is one range: put back together on its first line. */
function datesWhole(rows: PdfItem[][], ys: number[]): PdfItem[][] {
  rows.forEach((row, i) => {
    for (const r of row) {
      // "2021-08 – 2021-" over "12".
      const cut = /(?:^|[–—-] ?)\d{4}-$/.test(r.str.trim()) ? below(rows, ys, i, r, (x) => Math.abs(x.x - r.x) < 3 && /^(?:0[1-9]|1[0-2])(?!\d)/.test(x.str.trim())) : null;
      if (cut) {
        r.str = `${r.str.trim()}${cut.item.str.trim()}`;
        takeOut(cut.row, cut.item);
      }
      if (!OPEN_DATES.test(r.str.trim())) continue;
      const rest = below(rows, ys, i, r, (x) => Math.abs(x.x - r.x) < 3 && REST_OF_DATES.test(x.str.trim()));
      if (!rest) continue;
      r.str = `${r.str.trim()} ${rest.item.str.trim()}`;
      takeOut(rest.row, rest.item);
    }
  });
  return withoutEmpty(rows, ys);
}

/** Dates at the right edge in smaller type often sit a few points above or below the job's own baseline: one line to the eye. */
function datesLevel(rows: PdfItem[][], ys: number[]): PdfItem[][] {
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i]!;
    const text = lineOf(row).text;
    if (!DATES_ALONE.test(text) && !OPEN_DATES.test(text)) continue;
    const beside = [i + 1, i - 1].find((k) => rows[k]?.length && Math.abs(ys[k]! - ys[i]!) <= 0.45 * rows[k]![0]!.size && breaksAfter(rows[k]!.at(-1)!, row[0]!));
    if (beside === undefined) continue;
    rows[beside]!.push(...row);
    rows.splice(i, 1);
    ys.splice(i, 1);
  }
  return rows;
}

/**
 * Jobs with a narrow column to their left: "Mar 2021 – Present" over "Portland, OR", or the employer, the place and the
 * dates. Its lower lines stand level with the job's points, so they go up to the job's own lines.
 */
function notesBeside(rows: PdfItem[][], ys: number[]): PdfItem[][] {
  const isDates = (r: PdfItem) => DATES_ALONE.test(r.str.trim());
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    const [first, job] = row;
    if (!first || !job || (!isDates(first) && !breaksAfter(first, job)) || BULLET.test(first.str)) continue;
    // The lines under it in the column (dates put back together may have taken two), set as close as lines of one paragraph.
    const notes = [first];
    let y = ys[i]!;
    for (let k = i + 1; k < rows.length && y - ys[k]! <= (notes.length === 1 && isDates(first) ? 3 : 1.7) * first.size; k++) {
      const r = rows[k]![0];
      if (!r || Math.abs(r.x - first.x) > 3) continue;
      if (r.x + r.width > job.x - 3 || BULLET.test(r.str)) break;
      notes.push(r);
      y = ys[k]!;
    }
    // "Cascade Paper" over "Company": one name, when the next word would not have fitted.
    const wrapped = notes[1];
    if (wrapped && !isDates(first) && !isDates(wrapped) && !isCity(wrapped.str.trim()) && notes.slice(2).some(isDates) && looksLikeTitle(job.str)) {
      const word = (wrapped.width / wrapped.str.length) * (wrapped.str.trim().split(' ')[0]!.length + 1);
      if (first.x + first.width + word > job.x - 2.5 * first.size) {
        first.str = `${first.str.trim()} ${wrapped.str.trim()}`;
        notes.splice(1, 1);
        for (const r of rows.slice(i + 1)) if (r[0] === wrapped) r.shift();
      }
    }
    const lower = notes.slice(1);
    const place = isDates(first) ? lower.find((r) => isCity(r.str.trim())) : undefined;
    const up = place ? [place] : !isDates(first) && notes.length <= 4 && lower.some(isDates) && looksLikeTitle(job.str) ? lower : [];
    if (!up.length) continue;
    // A place goes after the employer when that has a line of its own under the title.
    const next = (rows[i + 1] ?? []).filter((r) => !up.includes(r));
    const under = place && next.length > 0 && Math.abs(next[0]!.x - job.x) < 3 && !BULLET.test(lineOf(next).text) && lineOf(next).text.length <= 60;
    const to = under ? rows[i + 1]! : row;
    for (const r of rows.slice(i + 1)) for (const n of up) if (r.includes(n)) r.splice(r.indexOf(n), 1);
    for (const n of up) {
      const last = to.at(-1)!;
      to.push({ ...n, x: last.x + last.width + 3 * n.size });
    }
  }
  return withoutEmpty(rows, ys);
}

/** Where a row of two or more section names side by side starts a stretch of columns that runs to the end of the page, under a part with none. */
function sideBySide(rows: PdfItem[][]): { row: number; starts: number[] } | null {
  for (let i = 1; i < rows.length; i++) {
    const cells: PdfItem[][] = [];
    rows[i]!.forEach((r, n, row) => (n === 0 || breaksAfter(row[n - 1]!, r) ? cells.push([r]) : cells.at(-1)!.push(r)));
    if (cells.length < 2 || !cells.every(isHeading)) continue;
    const starts = cells.map((c) => c[0]!.x - 2);
    if (rows.slice(i).some((row) => row.some((r) => starts.slice(1).some((g) => crosses(r, g))))) return null;
    // Under a name and contact line alone these are the page's own columns, read by `gutter`.
    const above = rows.slice(0, i);
    return above.some((row) => isHeading(row)) && gutter(above) === null ? { row: i, starts } : null;
  }
  return null;
}

/** Text set with wide letter spacing comes out as "W O R K  E X P E R I E N C E" (a kerned pair may stay together). */
const isSpaced = (s: string) => {
  const parts = s.trim().split(/\s+/);
  return parts.length >= 3 && /^[\p{L}\d&'’.,/|–-]+$/u.test(parts.join('')) && parts.filter((x) => x.length === 1).length >= 0.75 * parts.length && parts.every((x) => x.length <= 3) && /\p{L}{3}/u.test(parts.join(''));
};

/** Puts spaced letters back into words. The gaps look alike, so where a word ends is read from the letters as the page draws them. */
function unspacer(drawn: string): (s: string) => string {
  const at: number[] = [];
  let letters = '';
  for (let i = 0; i < drawn.length; i++) {
    if (/\s/.test(drawn[i]!)) continue;
    letters += drawn[i];
    at.push(i);
  }
  let from = 0;
  return (s) => {
    const want = s.replace(/\s+/g, '');
    let i = letters.indexOf(want, from);
    if (i < 0) i = letters.indexOf(want);
    if (i < 0) return want;
    from = i + want.length;
    return drawn.slice(at[i]!, at[from - 1]! + 1).replace(/\s+/g, ' ');
  };
}

const isHeading = (row: PdfItem[]) => row.length > 0 && headingOf(lineOf(row)) !== null;

/**
 * Some resumes keep the section names in the left margin, beside the text they head. Returns where that text starts:
 * everything left of it is a section name, two or more of them (one is enough on a page after such a page).
 */
function labelMargin(rows: PdfItem[][], before: number | null): number | null {
  const labelled = (row: PdfItem[]) => row.length > 1 && isHeading([row[0]!]) && breaksAfter(row[0]!, row[1]!);
  const starts = rows.filter(labelled).map((row) => row[1]!.x - 2);
  for (const g of new Set([...starts, ...(before === null ? [] : [before])])) {
    // The name and contact lines stand above the first section name, across both.
    const first = rows.findIndex((row) => row[0]!.x + row[0]!.width <= g && isHeading(row.filter((r) => r.x < g)));
    const below = first < 0 || before !== null ? rows : rows.slice(first);
    const labels = below.filter((row) => row[0]!.x < g);
    if (labels.length < (before === null ? 2 : 0) || (labels.length < 3 && below.length < 3 * labels.length)) continue;
    if (labels.every((row) => !row.some((r) => crosses(r, g)) && isHeading(row.filter((r) => r.x < g)))) return g;
  }
  return null;
}

/** The rows as lines, each section name from the margin on a line of its own above its text. */
function labelsFirst(rows: PdfItem[][], ys: number[], g: number): PdfLine[] {
  const out: PdfLine[] = [];
  rows.forEach((_, i) => {
    const row = rows[i]!;
    if (!row.length) return;
    const label = row.filter((r) => r.x + r.width <= g);
    if (!isHeading(label)) return void out.push(lineOf(row));
    const rest = row.filter((r) => r.x >= g);
    // "WORK" over "EXPERIENCE": one name on two lines.
    const below = rows[i + 1]?.filter((r) => r.x + r.width <= g) ?? [];
    if (below.length && ys[i]! - ys[i + 1]! < 2 * label[0]!.size && isHeading([...label, ...below])) {
      label.push(...below);
      rows[i + 1] = rows[i + 1]!.filter((r) => !below.includes(r));
    }
    // Set a little lower than the first line of its text: a line that close under it, with more space above, is its own.
    const drop = i > 0 && rows[i - 1]![0]!.x >= g ? ys[i - 1]! - ys[i]! : Infinity;
    const under = drop <= 1.5 * rows[i - 1]![0]!.size && (i < 2 || ys[i - 2]! - ys[i - 1]! > 1.3 * drop);
    out.splice(under ? out.length - 1 : out.length, 0, lineOf(label));
    if (rest.length) out.push(lineOf(rest));
  });
  return out;
}

const crosses = (r: PdfItem, g: number) => r.x < g && r.x + r.width > g;
/** A gap wider than the letters are tall (more in a big name, which is often spaced out) is a column break, never a space between words. */
const breaksAfter = (before: PdfItem, next: PdfItem) =>
  before.width > 0 && (next.x - (before.x + before.width) > (before.size > 14 ? 1.5 : 1.1) * Math.max(before.size, 6) || (next.font !== before.font && DATES_ALONE.test(before.str.trim()) && /^\p{Lu}/u.test(next.str) && next.x > before.x + before.width - 1));

/**
 * Where a two-column page splits: just left of where some lines start, at the place the fewest rows cross, with a
 * section heading on each side of it. A right-aligned date or city column has no headings, so a one-column page has
 * no split.
 */
function gutter(rows: PdfItem[][]): number | null {
  const starts = new Set(rows.flatMap((row) => row.flatMap((r, i) => (i === 0 || breaksAfter(row[i - 1]!, r) ? [Math.round(r.x) - 2] : []))));
  let best: { g: number; crossed: number; begin: number } | null = null;
  // Section names centered over each other stand on a page of one column, however far in the short ones start.
  const middle = (Math.min(...rows.map((row) => row[0]!.x)) + Math.max(...rows.map((row) => row.at(-1)!.x + row.at(-1)!.width))) / 2;
  const heads = rows.filter(isHeading).map((row) => ({ x: row[0]!.x, middle: (row[0]!.x + row.at(-1)!.x + row.at(-1)!.width) / 2 }));
  const centered = heads.filter((h) => Math.abs(h.middle - middle) < 25 && Math.abs(h.x - heads[0]!.x) < 150);
  if (centered.length > 2 && centered.length > heads.length / 2 && centered.every((h) => centered.some((o) => o !== h && Math.abs(h.middle - o.middle) < 3)) && centered.some((h) => Math.abs(h.x - centered[0]!.x) > 6)) return null;
  for (const g of [...starts].sort((a, b) => a - b)) {
    const split = rows.filter((row) => !row.some((r) => crosses(r, g)));
    const headed = (side: (r: PdfItem) => boolean) =>
      split.some((row) => {
        const part = row.filter(side);
        return part.length > 0 && (headingOf(lineOf(part)) !== null || isContactHeading(lineOf(part).text));
      });
    const crossed = rows.length - split.length;
    // A real gutter is crossed by a few rows at the top, never by most of the page.
    // Dates at the right of one column stand between the two as well: the column is where more lines begin.
    const begin = rows.filter((row) => row.some((r, i) => Math.abs(r.x - 2 - g) <= 1 && (i === 0 || breaksAfter(row[i - 1]!, r)))).length;
    if (crossed <= rows.length / 3 && (!best || crossed < best.crossed || (crossed === best.crossed && begin > best.begin)) && headed((r) => r.x < g) && headed((r) => r.x >= g)) best = { g, crossed, begin };
  }
  return best?.g ?? null;
}

const namesCredential = (text: string) => [...findSkills(text)].some((skill) => SKILL_KIND.get(skill) === 'credential');

interface PdfLine extends ResumeLine {
  end: number;
  /** Where the last column of the line starts, when it has columns. */
  lastAt?: number;
}

/** "2018 | Certificate, Example" over "College": the rest of a line set in a table beside its year, which the edge of the page cut. */
function besideYear(lines: PdfLine[]): PdfLine[] {
  const edge = Math.max(0, ...lines.map((l) => l.end));
  const out: PdfLine[] = [];
  for (const line of lines) {
    const before = out.at(-1);
    const [year, words] = before?.cells ?? [];
    if (before?.lastAt !== undefined && before.cells!.length === 2 && /^(?:19|20)\d{2}$/.test(year!) && !line.cells && !BULLET.test(line.text) && !BULLET.test(words!) && line.size === before.size && Math.abs(line.x - before.lastAt) < 3) {
      const letter = (before.end - before.lastAt) / words!.length;
      if (before.end + (line.text.split(' ')[0]!.length + 1) * letter > edge) {
        out[out.length - 1] = { ...before, text: rejoin(before.text, line.text), cells: [year!, rejoin(words!, line.text)], end: line.end };
        continue;
      }
    }
    out.push(line);
  }
  return out;
}

/**
 * "• Ran the budget" over "— and trained two people": a sentence that wrapped right before its own dash, which looks like
 * a new point. The dash goes back to the end of the line above, where the file has the room or the point is long.
 */
function dashesBack<T extends ResumeLine & { end?: number }>(lines: T[]): T[] {
  const edge = Math.max(0, ...lines.map((l) => l.end ?? 0));
  const mark = (l: T) => BULLET.exec(l.text)?.[0].trim();
  let point: string | undefined;
  let pointAt = 0;
  const out: T[] = [];
  for (const line of lines) {
    const before = out.at(-1);
    const m = /^([–—]) (?=[a-z])(.+)$/.exec(line.text);
    if (m && before && point && !/^[–—-]/.test(point) && !before.cells && !line.cells && !/[.!?:;–—]$/.test(before.text) && line.x < pointAt + 20) {
      const letter = ((before.end ?? 0) - before.x) / before.text.length;
      const full = before.end === undefined ? before.text.length >= 60 && m[1] === '—' : before.end + (m[2]!.split(' ')[0]!.length + 3) * letter > edge;
      if (full) {
        out[out.length - 1] = { ...before, text: `${before.text} ${m[1]}`, ...(before.end === undefined ? {} : { end: before.end + 2 * letter }) };
        out.push({ ...line, text: m[2]! });
        continue;
      }
    }
    if (mark(line)) [point, pointAt] = [mark(line), line.x];
    else if (headingOf(line) || line.cells) point = undefined;
    out.push(line);
  }
  return out;
}

/** "(PMP)" at the end of the second line stands for the words of both. */
function abbreviated(above: string, line: string): boolean {
  const letters = /^([^()]*)\(([A-Z]{3,6})\)$/.exec(line);
  const words = (t: string) => t.replace(BULLET, '').split(/[\s-]+/).filter((w) => /^[A-Z]/.test(w)).map((w) => w[0]).join('');
  return !!letters && words(letters[1]!).length < letters[2]!.length && `${words(above)}${words(letters[1]!)}`.endsWith(letters[2]!);
}

/**
 * Marks the lines that carry on the one above. A line wrapped when its next word would not have fitted before the
 * column's right edge; a line that stopped short ended on purpose. Columns (a date on the right) never wrap.
 */
function joined(all: PdfLine[], limit = Infinity): ResumeLine[] {
  const lines = dashesBack(besideYear(all));
  const edge = Math.max(0, ...lines.map((l) => l.end));
  // One long line alone doesn't show where the column ends: in a sidebar's list it is only the longest entry.
  const known = lines.filter((l) => !l.cells && l.end > edge - 20).length > 1;
  // Where the rest of a point stands under its first word, a line back at the bullet's own edge is something new.
  const rest = (l: PdfLine, next?: PdfLine) => !!next && BULLET.test(l.text) && !BULLET.test(next.text) && next.x > l.x + 4 && next.x < l.x + 45;
  const hangs = lines.some((l, i) => rest(l, lines[i + 1]));
  // The line below ends in a range of dates, or the one below that does with only an employer between.
  const datesFollow = (i: number) => {
    const [one, two] = [lines[i + 1], lines[i + 2]];
    if (!one || BULLET.test(one.text)) return false;
    return ENDS_IN_DATES.test(one.text) || (!!two && !BULLET.test(two.text) && one.text.length <= 60 && ENDS_IN_DATES.test(two.text));
  };
  /** The next line's first word would have gone past the end of the column. */
  const passes = (before: PdfLine, next: PdfLine) => {
    const letter = Math.max(...[before, next].map((l) => (l.end - l.x) / l.text.length));
    return before.end + (next.text.split(' ')[0]!.length + 1) * letter > edge;
  };
  return lines.map(({ end: _, lastAt: __, ...line }, i) => {
    const before = lines[i - 1];
    if (before && DATES_ALONE.test(line.text)) return line;
    // "Registered Nurse at Granite Regional" over "Hospital (2020 – 2023)": the employer's name wrapped, and the dates with it.
    if (before && !before.cells && !line.cells && !BULLET.test(before.text) && before.size === line.size && looksLikeTitle(before.text) && / at | [|·•—–] /.test(before.text) && ENDS_IN_DATES.test(line.text) && !looksLikeTitle(line.text) && passes(before, lines[i]!)) return { ...line, continues: true };
    // "Dishwasher, Sample Diner, 2020 – 2022": a line that ends in its own dates is a job, not the rest of a point.
    if (before && /^[\p{Lu}\d]/u.test(line.text) && ENDS_IN_DATES.test(line.text) && !carriesOn(before.text, line.text)) return line;
    // "BAKING CONTESTS" centered under a point that fills its line: a section name nobody listed, not the rest of the point.
    if (before && BULLET.test(before.text) && line.x > before.x + 45) return line;
    // Back out to the left of the line above: the next job under a list of points.
    if (before && !before.cells && /^\p{Lu}/u.test(line.text) && line.x < before.x - 10) return line;
    if (before && hangs && line.x < (BULLET.test(before.text) ? before.x + 4 : before.x - 4)) return line;
    // "Project Management" over "Professional (PMP)": the letters in the brackets stand for both lines.
    // Nor is "License" alone, under "Texas Journeyman Electrician", anything but its end.
    if (before && !before.cells && !line.cells && before.size === line.size && !BULLET.test(line.text) && (abbreviated(before.text, line.text) || (/^(?:licen[sc]e|certifi(?:cate|cation)|level|association|[A-Z]|\d[\d-]*)$/i.test(line.text) && before.end + (line.text.length + 1) * ((before.end - before.x) / before.text.length) > edge))) return { ...line, continues: true };
    if (!before || before.cells || line.cells || before.size !== line.size || BULLET.test(line.text) || (before.text.length < 25 && !(before.text.length > 11 && (/^[a-z]/.test(line.text) || /[,|]$/.test(before.text)))) || headingOf(line)) return line;
    // "Registered Nurse License, Georgia" over "BLS and ACLS": the next license, not the rest of one.
    if (!BULLET.test(before.text) && before.text.length <= 60 && !carriesOn(before.text, line.text) && namesCredential(line.text.split(' ').slice(0, 2).join(' '))) return line;
    // Further right than a line that is no bullet: a point under it, not the rest of it.
    if (!BULLET.test(before.text) && line.x > before.x + 4) return line;
    // Points whose marks are drawn, not typed: a line that starts with what was done is the next one.
    if (/^[A-Z]/.test(line.text) && DID.test(line.text) && !carriesOn(before.text, line.text)) return line;
    // "Assistant Project Manager" with its dates on the next line.
    if (/^\p{Lu}/u.test(line.text) && lines[i + 1] && DATES_ALONE.test(lines[i + 1]!.text) && looksLikeTitle(line.text) && !carriesOn(before.text, line.text)) return line;
    // The next job's title under a point that fills its line: its employer and dates follow ("Example Bank | Dallas, TX | 2023 – 2024"),
    // and it is set in another type, stands left of the bullet, or reads as a title.
    if (/^\p{Lu}/u.test(line.text) && line.text.length <= 80 && !/[.!;]$/.test(line.text) && !carriesOn(before.text, line.text) && datesFollow(i) && (line.style !== before.style || (BULLET.test(before.text) && line.x < before.x - 4) || looksLikeTitle(line.text))) return line;
    // "Example Hospital — Phoenix, AZ" over "Registered Nurse, Emergency Department"
    if (/, [A-Z]{2}$/.test(before.text) && /^\p{Lu}/u.test(line.text) && looksLikeTitle(line.text) && !BULLET.test(before.text)) return line;
    const letter = Math.max(...[before, lines[i]!].map((l) => (l.end - l.x) / l.text.length));
    const word = line.text.split(' ')[0]!.length + 1;
    // A line cut off mid-phrase needs less proof: a long next word leaves more room at its end.
    const nearlyFull = before.end - before.x > (/^[a-z]/.test(line.text) || /[,|]$/.test(before.text) ? 0.5 : 0.7) * (edge - before.x);
    return (known || /^[a-z(]/.test(line.text) || /[,|]$/.test(before.text) || before.end + word * letter > limit) && nearlyFull && before.end + word * letter > edge ? { ...line, continues: true } : line;
  });
}

/** The words before the one comma where a line's type changes; undefined when it changes elsewhere, more than once, or not at all. */
export function leadOf(pieces: Array<{ text: string; look: string }>): string | undefined {
  // Dates in a column of their own to the left are no part of the job's words.
  const dates = pieces.findIndex((p) => /[\p{L}\d]/u.test(p.text));
  if (dates >= 0 && DATES_ALONE.test(pieces[dates]!.text.trim())) return leadOf(pieces.slice(dates + 1));
  const words = pieces.filter((p) => /[\p{L}\d]/u.test(p.text));
  const turn = words.findIndex((p) => p.look !== words[0]!.look);
  if (turn < 1 || words.slice(turn).some((p) => p.look === words[0]!.look)) return undefined;
  const at = pieces.indexOf(words[turn]!);
  const before = pieces.slice(0, at).map((p) => p.text).join('').replace(/\s+/g, ' ').trim();
  if (!before.endsWith(',') && !/^\s*,/.test(pieces[at]!.text)) return undefined;
  return before.replace(/[\s,]+$/, '');
}

function lineOf(row: PdfItem[]): PdfLine {
  const collapse = (s: string) => s.replace(/\s+/g, ' ').trim();
  // "★ Experience": the star is a decoration on a section name, not a bullet.
  if (/^[★☆✦✪⭐]/.test(row[0]!.str)) {
    const bare = row.map((r, i) => (i ? r : { ...r, str: r.str.replace(/^[★☆✦✪⭐]\s*/, '') })).filter((r) => r.str.trim());
    if (bare.length && headingOf({ text: collapse(bare.map((r) => r.str).join(' ')) })) return lineOf(bare);
  }
  // Small capitals ("E" + "XPERIENCE") and a word half in bold are drawn in pieces that touch: no space goes between.
  const touches = (r: PdfItem, i: number) => {
    const before = row[i - 1];
    return !!before && before.width > 0 && !(DATES_ALONE.test(before.str.trim()) && /^\p{Lu}/u.test(r.str)) && Math.abs(r.x - (before.x + before.width)) < 0.1 * Math.max(before.size, r.size);
  };
  const text = collapse(row.map((r, i) => (touches(r, i) ? r.str : ` ${r.str}`)).join(''));
  const cells: string[] = [];
  let cell = '';
  let lastAt = row[0]!.x;
  row.forEach((r, i) => {
    const before = row[i - 1];
    if (before && breaksAfter(before, r)) {
      cells.push(collapse(cell));
      cell = '';
      lastAt = r.x;
    }
    cell += touches(r, i) ? r.str : ` ${r.str}`;
  });
  cells.push(collapse(cell));
  const size = Math.round(Math.max(...row.map((r) => r.size)));
  // Its look is the fonts it uses, leaving out a bullet glyph's own and, on a line with columns, those after the first.
  const upTo = row.findIndex((r, i) => i > 0 && breaksAfter(row[i - 1]!, r));
  const style = [...new Set((upTo < 0 ? row : row.slice(0, upTo)).filter((r) => /[\p{L}\d]/u.test(r.str)).map((r) => r.font))].join('+');
  const last = row.at(-1)!;
  // Dates in a column of their own, left of the job they belong to: the line stands where the job does.
  const job = row.length > 1 && DATES_ALONE.test(row[0]!.str.trim()) ? row.slice(1) : row;
  const lead = leadOf(row.map((r, i) => ({ text: touches(r, i) ? r.str : ` ${r.str}`, look: r.font })));
  return { text, x: Math.round(job[0]!.x), size, end: last.x + last.width, ...(cells.length > 1 ? { lastAt } : {}), ...(style ? { style } : {}), ...(lead ? { lead } : {}), ...withCells(cells) };
}

/** A resume copied from a chat with an AI keeps its marks: "## Experience", "**Fresh Mart** | *2021 – Present*". The words stay, the marks go. */
function withoutMarkdown(text: string): string {
  if (!/^#{1,6} \S/m.test(text) && !/\*\*[^*\n]+\*\*/.test(text) && !/^\|(?:\s*:?-+:?\s*\|)+$/m.test(text)) return text;
  return text
    .replace(/^\|(?:\s*:?-+:?\s*\|)+$/gm, '')
    .replace(/^\|\s*(.*?)\s*\|$/gm, '$1')
    .replace(/^[ \t]*#{1,6} +/gm, '')
    .replace(/\[([^\]\n]+)\]\((?:https?:|mailto:|tel:)[^)\s]*\)/g, '$1')
    .replace(/(\*\*\*|\*\*|__)(?=\S)([^\n]*?\S)\1/g, '$2')
    .replace(/(^|[\s|(])([*_])(?=[^\s*_])([^*_\n]*[^\s*_])\2(?=$|[\s|),.;:])/gm, '$1$3')
    .replace(/\\([-*_.#|+&])/g, '$1');
}

export function textLines(text: string): ResumeLine[] {
  const lines = withoutMarkdown(text)
    .split(/\r?\n/)
    // "📅 Feb 2022", "💼 EXPERIENCE": small pictures in front of words, as a PDF's are read.
    .map((l) => l.replace(BAR, '').replace(ICON, (_, at: number) => (l.slice(0, at).trim() ? ' | ' : l.slice(0, at))))
    .map((l) => ({ raw: l, text: l.replace(/\s+/g, ' ').trim() }))
    .filter((l) => l.text)
    .map((l) => ({ text: l.text, x: l.raw.search(/\S/) * 4, size: 0, ...withCells(l.raw.trim().split(/\t+\s*|\s{2,}/)) }));
  return dashesBack(lines);
}

function withCells(cells: string[]): { cells?: string[] } {
  const kept = cells.map((c) => c.replace(/\s+/g, ' ').trim()).filter(Boolean);
  return kept.length > 1 ? { cells: kept } : {};
}

// ------------------------------------------------------------------ patterns

const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/;
/** On one line, and never starting inside another number: "OR 97201" above "503-555-0161" is no "1 503-555-0161". */
const PHONE = /(?<!\d)(\+?1[^\S\n.]?[.-]?)?\(?\d{3}\)?(?:[^\S\n]?[.\/‐-–-]?|[^\S\n][‐-–-][^\S\n])\d{3}(?:[^\S\n]?[.‐-–-]?|[^\S\n][‐-–-][^\S\n])\d{4}(?!\d)/;
/** The top row of a table of jobs ("Dates | Employer | Position") names its columns. */
const namesColumns = (l: ResumeLine) => {
  const cells = l.cells ?? l.text.split(/\s*\|\s*/);
  return cells.length > 1 && cells.every((c) => COLUMN_NAME.test(c.replace(/:$/, '')));
};
const COLUMN_NAME = /^(?:dates?|years?|period|from|to|employers?|compan(?:y|ies)|company name|organi[sz]ations?|positions?|titles?|job titles?|roles?|locations?|duties|responsibilities|degrees?|schools?|institutions?|skills?|levels?|proficiency|descriptions?)$/i;
const PHONE_ABROAD = /\+\d(?:[\d().-]|[^\S\n]){7,17}\d/;
const LINKEDIN = /(https?:\/\/)?(www\.)?linkedin\.com\/in\/[\w-]+\/?/i;
/** "LinkedIn: maya-torres-12ab", "in/maya-torres", "GitHub: @mayat": a profile given by its own name alone. "LinkedIn: Maya Torres" is not one. */
const LINKEDIN_NAME = /(?:\blinked\s?in\s*[:–-]\s*@?|(?:^|[\s|•·:])\/?in\/)([a-z\d][a-z\d-]{4,})\/?(?=\s*(?:$|[|•·\n]))/i;
const GITHUB_NAME = /\bgit\s?hub\s*(?:[:–-]\s*@?|@)([a-z\d][a-z\d-]{2,})\/?(?=\s*(?:$|[|•·\n]))/i;
const profileNamed = (site: string, re: RegExp, text: string) => {
  const name = re.exec(text)?.[1];
  return name && !/^(?:profile|available|upon|link|here)$/i.test(name) ? `${site}${name}` : '';
};
const GITHUB = /(https?:\/\/)?(www\.)?github\.com\/[\w-]+\/?/i;
// "rileyquinn.dev", "https://www.sam-park.com/work": a web address, never part of an email ("@" before it).
const WEBSITE = /(?<![@\w.-])(?:https?:\/\/)?(?:www\.)?[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:com|dev|io|me|net|org|app|site|page|co|xyz|tech|ai|info|design|portfolio|us)(?:\/[\w./%-]*)?(?![\w@])/gi;
// "Dallas, TX", "Toronto, ON", "Vancouver, British Columbia", "Toronto, Ontario, Canada". The region is kept as
// the resume gives it: a Canadian province is never turned into a US state.
const CITY_NAME = "[A-Z\\u00C0-\\u00DE][\\w\\u00C0-\\u024F.'’-]*(?: (?:[A-Z\\u00C0-\\u00DE][\\w\\u00C0-\\u024F.'’-]*|de|du|la|st\\.?|d['’][A-Z]\\w+))*";
const CITY_REGION = new RegExp(
  `(?<![\\w\\u00C0-\\u024F])(${CITY_NAME}),\\s*([A-Z]{2}|${REGION_NAMES}|${COUNTRIES})(?:,\\s*(Canada|USA|U\\.S\\.A?\\.?|United States(?: of America)?))?(?![\\w\\u00C0-\\u024F])`,
  'g',
);
const CITY_CODE_ONLY = new RegExp(`^(${CITY_NAME}) ([A-Z]{2})(?: \\d{5}(?:-\\d{4})?)?$`);
// A document title at the top of a CV: never a person's name.
const DOC_TITLE = /^(curriculum vitae|curriculum vit[aä]e|c\.?v\.?|r[eé]sum[eé]|academic cv|professional (cv|r[eé]sum[eé]))(\s+(of|for)\s+(.+))?$/i;

const STANDARD_SUMMARY = 'Professional Summary';

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24) || 'item';

// ------------------------------------------------------------------ parsing

/** A name that isn't on top (a sidebar read first, a table's second cell) is still by far the biggest line: it goes first. */
function nameFirst(lines: ResumeLine[]): ResumeLine[] {
  const top = lines.reduce<ResumeLine | null>((a, l) => (l.size > (a?.size ?? 0) ? l : a), null);
  if (!top || lines[0] === top || lines.some((l) => l !== top && l.size * 1.25 > top.size)) return lines;
  if (!/^\p{Lu}[\p{L}.'’-]*(?: [\p{L}.'’-]+){1,3}$/u.test(top.text) || headingOf(top) || looksLikeTitle(top.text) || DOC_TITLE.test(top.text)) return lines;
  return [top, ...lines.filter((l) => l !== top)];
}

/** Splits a list on commas, semicolons, bars and bullets (or spaced slashes, when there are only those) that are outside brackets, so "Office (Word, Excel)" stays whole. */
const SKILL_LEVEL = /^(?:\d+\+?\s*(?:years?|yrs?|months?)\b[^,]*|(?:native|fluent|bilingual|conversational|advanced|intermediate|beginner|basic|novice|proficient|expert)(?: (?:level|user|speaker|proficiency))?)$/i;
/** Stands for a comma that is part of a sentence while a list of skills is split. */
const IN_SENTENCE = '\u0001';
/** "Proficient in Excel, Word, and PowerPoint; SQL": the sentence is one skill, or its halves would be printed in another order. */
const sentencesWhole = (text: string) =>
  text.replace(/, (?=both \w+ and \w)/gi, `${IN_SENTENCE} `).replace(/(?<=^|[.;]\s+)(?:highly )?(?:proficien|experience|skilled|knowledge|familiar|able|ability|strong|excellent|solid|working|hands-on|fluent|comfortable|good (?:at|with)|great (?:at|with)|I(?: am|['’]m| have| know| can)?\b)[^.;:|]*(?=$|[.;](?:\s|$))/gi, (one) => (one.length <= 100 && /, (?:and|or|&) |, with (?:a|an|the|customers|clients|patients|guests|people)\b|^I\b/.test(one) ? one.replaceAll(',', IN_SENTENCE) : one));

export function splitOutsideParens(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
    if (depth === 0 && /[,;|•·]/.test(ch)) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  // "Cash handling / Food safety / Inventory": a list that uses nothing else between its items.
  if (out.length === 1 && s.split(' / ').length > 2) return splitOutsideParens(s.replaceAll(' / ', ' | '));
  return out.map((x) => x.trim().replace(/\.$/, '')).filter(Boolean);
}

/** The first "City, ST" / "City, Province[, Country]" in the header text that isn't a job title or employer. */
export function headerLocation(written: string): string {
  const text = written.replace(/\bWashington,? D\. ?C\b\.?/g, 'Washington, DC');
  for (const m of text.matchAll(CITY_REGION)) {
    const city = m[1]!;
    if (looksLikeTitle(city) || EMPLOYER_WORD.test(city)) continue;
    // Two capitals that are no state or province are something else ("Sample, RN").
    if (/^[A-Z]{2}$/.test(m[2]!) && !REGION_CODES.has(m[2]!)) continue;
    // Keep the resume's own wording, minus a trailing country only when it is the United States.
    return m[0]!.replace(/,\s*(USA|U\.S\.A?\.?|United States(?: of America)?)$/, '');
  }
  // "Reno NV 89501" on its own, written without the comma.
  for (const part of text.split(/\s*[|•·]\s*/)) {
    const m = part.replace(/ USA?$/, '').match(CITY_CODE_ONLY);
    if (m && REGION_CODES.has(m[2]!) && !looksLikeTitle(m[1]!) && !EMPLOYER_WORD.test(m[1]!)) return `${m[1]}, ${m[2]}`;
    // "ATLANTA, GA"
    const loud = part.match(/^([A-Z][A-Z.'’-]{2,}(?: [A-Z][A-Z.'’-]+){0,2}),? ([A-Z]{2})(?: \d{5})?(?:,? USA?)?$/);
    if (loud && REGION_CODES.has(loud[2]!) && !looksLikeTitle(loud[1]!) && !EMPLOYER_WORD.test(loud[1]!)) return `${loud[1]!.toLowerCase().replace(/(^|[ -])\p{L}/gu, (c) => c.toUpperCase())}, ${loud[2]}`;
  }
  return '';
}

type Run = { heading: string; kind: SectionKind; lines: ResumeLine[] };

/**
 * Splits the resume into sections, each under its own heading and in the resume's order; everything before the first
 * heading is the header (name + contact). Two headings of one kind ("Work Experience", "Research Experience") stay two
 * sections; "Experience (continued)" on the next page carries on the first.
 */
function sectionsOf(lines: ResumeLine[]): { head: ResumeLine[]; runs: Run[]; above: ResumeLine[] } {
  const head: ResumeLine[] = [];
  let above: ResumeLine[] = [];
  const runs: Run[] = [];
  const rules = headingRules(lines, { namesJobOrEmployer });
  const standing = new Set(lines.map(headingOf));
  let inline = false;
  let contact = false;
  for (const [i, line] of lines.entries()) {
    // "Contact" over an email and a city, often in a sidebar: they belong with the name at the top.
    if (isContactHeading(line.text)) {
      contact = true;
      continue;
    }
    const current = runs.at(-1);
    const kind = rules.kindAt(i, current?.kind ?? null);
    if (kind) {
      const heading = headingText(line.text);
      const same = runs.find((r) => r.kind === kind && r.heading.toLowerCase() === heading.toLowerCase());
      if (same && isContinued(line.text)) runs.push(...runs.splice(runs.indexOf(same), 1));
      else runs.push({ heading, kind, lines: [] });
      inline = contact = false;
      continue;
    }
    // "Skills: SQL, Excel" is a section on one line, when the resume has no such heading on a line of its own.
    const one = BULLET.test(line.text) || (current?.kind === 'skills' && !inline) ? null : inlineHeading(line.text);
    // LinkedIn puts such a line under each job; with another job still to come, it is part of this one.
    const ofThisJob = one?.kind === 'skills' && current?.kind === 'experience' && rules.jobBelow(i);
    if (one && !ofThisJob && !standing.has(one.kind) && !runs.some((r) => r.kind === one.kind)) {
      runs.push({ heading: one.heading, kind: one.kind, lines: [{ ...line, text: one.rest, cells: undefined }] });
      inline = true;
      contact = false;
      continue;
    }
    if (current && !contact) current.lines.push(line);
    else head.push(line);
  }
  // A resume whose jobs stand under a heading nobody could place ("My Journey"), or whose only entries are volunteer or
  // campus roles: dated entries with points under them are that person's experience.
  if (!runs.some((r) => r.kind === 'experience')) {
    const jobs = runs.find((r) => r.kind === 'other' && r.lines.length > 1 && entriesOf(r.lines).entries.some((e) => e.dates && e.points.length && looksLikeTitle(e.header.join(' '))));
    if (jobs) jobs.kind = 'experience';
  }
  // Service with a rank, dates and points is a job like any other.
  for (const r of runs) {
    if (r.kind === 'other' && /\b(military|army|navy|air force|marines?)\b/i.test(r.heading) && r.lines.length && entriesOf(r.lines).entries.some((e) => e.dates && e.points.length)) r.kind = 'experience';
  }
  // Jobs right under the contact details with no heading over them, in a resume with other headings or none at all.
  if (!runs.some((r) => r.kind === 'experience')) {
    const reach = head.findLastIndex((l) => EMAIL.test(l.text) || PHONE.test(l.text));
    // A paragraph above the first job is the summary, not part of it.
    const dated = head.findIndex((l, i) => i > reach && findDates(l.cells?.join(' | ') ?? l.text));
    let from = runs.length ? Math.max(reach, head.findLastIndex((l, i) => i > reach && i < dated && l.text.length > 60)) + 1 : reach + 1;
    const body = head.slice(from);
    // "Class A CDL, clean record" over a job that names its own title and employer: about the person, so it stays above.
    const at = body.findIndex((l) => findDates(l.cells?.join(' | ') ?? l.text));
    const whole = (l?: ResumeLine) => {
      const h = l && roleHeader(findDates(l.text)?.rest ?? l.text);
      return !!h && ((!!h.title && !!h.company && looksLikeTitle(h.title)) || !!employerThenTitle(h.title) || (plainlyBusiness(h.title) && !!splitAtComma(h.title)));
    };
    const top = body.slice(0, at + 1).findIndex((l, i) => i > 0 && whole(l));
    if (top > 0 && !whole(body[0]) && !BULLET.test(body[at]!.text)) {
      above = body.splice(0, top).filter((l) => !headerLocation(l.text));
      from += top;
    }
    if (reach >= 0 && body.length && entriesOf(body).entries.some((e) => e.dates && e.points.length && (!runs.length || looksLikeTitle(e.header.join(' '))))) runs.unshift({ heading: 'Work Experience', kind: 'experience', lines: head.splice(from) });
  }
  // "About" over a city, an email and a phone, often in a sidebar: they belong with the name.
  for (const r of runs) {
    if (r.kind === 'education') {
      // A sidebar's phone and email, set level with the next column's heading.
      const alone = (l: ResumeLine) => /^\S+@\S+\.\w+$/.test(l.text) || l.text.replace(PHONE, '').trim() === '';
      head.push(...r.lines.filter(alone));
      r.lines = r.lines.filter((l) => !alone(l));
    }
    if (r.kind !== 'summary' || !r.lines.some((l) => EMAIL.test(l.text) || PHONE.test(l.text))) continue;
    const reached = r.lines.filter((l) => l.text.length <= 60 && (EMAIL.test(l.text) || PHONE.test(l.text) || headerLocation(l.text)));
    head.push(...reached);
    r.lines = r.lines.filter((l) => !reached.includes(l));
  }
  if (runs.filter((r) => r.kind === 'summary').length > 1) runs.splice(0, runs.length, ...runs.filter((r) => r.kind !== 'summary' || r.lines.length));
  for (const r of runs.filter((x) => x.kind === 'experience')) moveSchooling(r, runs);
  moveLanguages(runs);
  return { head, runs, above };
}

/** "High school diploma 2023", "GED": schooling written as the last line under the jobs, with no heading of its own. */
const SCHOOLING = /^(?:(?:my )?high school (?:diploma|graduate|equivalency)\b|GED\b|G\.E\.D|diploma\b|(?:associate|bachelor|master)(?:['’]?s\b| (?:of|degree)\b)|(?:A\.?A\.?S?|B\.?[AS]|M\.?[AS])\.? (?:in|degree)\b)/i;
function moveSchooling(jobs: Run, runs: Run[]): void {
  const lines: ResumeLine[] = [];
  for (;;) {
    const line = jobs.lines.at(-1);
    if (!line) break;
    const text = line.text.replace(BULLET, '');
    // "Diploma Program Coordinator" is a job.
    if (jobs.lines.length < 2 || !SCHOOLING.test(text) || looksLikeTitle(text.replace(SCHOOLING, ''))) break;
    jobs.lines.pop();
    lines.unshift({ ...line, text });
  }
  if (!lines.length) return;
  const school = runs.find((r) => r.kind === 'education');
  if (school) school.lines.push(...lines);
  else runs.splice(runs.indexOf(jobs) + 1, 0, { heading: 'Education', kind: 'education', lines });
}

/** "Languages: English, Spanish" as the last line under Education: skills, not a school. */
function moveLanguages(runs: Run[]): void {
  const school = runs.find((r) => r.kind === 'education' && r.lines.length > 1 && /^(?:languages?|computer skills)\s*:\s*\S/i.test(r.lines.at(-1)!.text));
  if (!school) return;
  const line = school.lines.pop()!;
  const skills = runs.find((r) => r.kind === 'skills' && r.lines.length);
  if (skills) skills.lines.push(line);
  else runs.splice(runs.indexOf(school) + 1, 0, { heading: 'Skills', kind: 'skills', lines: [line] });
}

/** Letters after a name ("Maria Lopez RN", "Grace Kim, CNA"): a license, not a surname. After a comma more of them are plain. */
const LETTERS = 'RN|BSN|MSN|LPN|LVN|CNA|CPA|PMP|MBA|EMT|DNP|FNP|LCSW|LMSW|Ph\\.?D\\.?|PharmD';
const NAME_LETTERS = new RegExp(`^(.+?)(?:,? (?:${LETTERS})|, ?(?:${LETTERS}|M\\.?D\\.?|D\\.?O\\.?|MA|MS|MPH|MEd|M\\.Ed\\.?|JD|Esq\\.?|PE|CMA|CCMA|RMA|LMT|NP|PA-C|DDS|DVM|CDL|MSW|LSW|BSW|LICSW|LPC|LMHC|LMFT|EIT|MBA|CFA|CISSP|RDH|CPhT|RRT|SPHR|SHRM-SCP|CSM|CAPM|CPM|SHRM-CP|PHR|OTR/L|DPT|RDN|RD))$`);
function lettersOff(written: string): { name: string; letters: string } {
  const said = PRONOUNS.exec(written)?.[1] ?? '';
  const name = said ? written.replace(PRONOUNS, '').trim() : written;
  let bare = name;
  for (let m = NAME_LETTERS.exec(bare); m && m[1]!.trim().includes(' '); m = NAME_LETTERS.exec(bare)) bare = m[1]!.trim();
  // Any other letters after a comma ("CSCS", "M.S.", "Ed.D."): capitals or dots, so never a word, and "Jr." and "III" stay.
  const more = /^([^\s,]+(?: [^\s,]+){1,4})((?:,\s*(?!(?:Jr|Sr|II|III|IV)\b)(?:\p{Lu}[\p{Lu}\d/+-]{1,7}|(?:\p{Lu}\p{Ll}{0,2}\.){2,4}))+)$/u.exec(bare);
  if (more) bare = more[1]!;
  const letters = name.slice(bare.length).replace(/^[,\s]+/, '');
  // "SGT Marcus Bell", "Mr. Sam Lee": a rank or title before the name isn't part of it either. "Dr. Ana Ruiz" is how a doctor's resume is headed, so it stays.
  const rank = /^((?:SGT|SSG|SFC|MSG|CPL|SPC|PFC|CPT|MAJ|LTC|COL|Sgt|Cpl|Mr|Mrs|Ms|Mx)\.?) (?=\S+ \S)/.exec(bare)?.[1] ?? '';
  if (rank) bare = bare.slice(rank.length + 1);
  return { name: firstNameFirst(bare), letters: [/^M(?:rs?|s|x)\b/.test(rank) ? '' : rank, letters, said].filter(Boolean).join(' | ') };
}

/** More than a year between two roles, the later one listed first. Unknown dates decide nothing. */
function apart(later: FoundDates | null, earlier: FoundDates | null): boolean {
  if (!later?.start || !earlier?.end || earlier.end === 'present') return false;
  const months = (ym: string, end: boolean) => Number(ym.slice(0, 4)) * 12 + (ym.length > 4 ? Number(ym.slice(5, 7)) : end ? 12 : 1);
  return months(later.start, false) - months(earlier.end, true) > 12;
}

const REFERENCES = /^references?(?: are| will be)? (?:available|furnished|provided|given)(?: up)?(?: ?on)? request\.?$|^referencias disponibles.*$/i;

/** Indeed's own resumes write "Fresh Mart-Phoenix, AZ" with the dates on the next line: a hyphen between the employer and the city. */
const EMPLOYER_HYPHEN_CITY = /^(?!(?:Winston|Wilkes)-[^-]*$)(.+?)-((?:(?:Winston|Wilkes)-)?[A-Z][A-Za-z.'’ ]*, [A-Z]{2})$/;
const INDEED_DATES = /^(?:[A-Z][a-z]+ )?\d{4} to (?:Present|(?:[A-Z][a-z]+ )?\d{4})$/;

/**
 * Text copied from LinkedIn's "Save to PDF" starts with its sidebar (Contact, Top Skills, Certifications); the name, headline
 * and place come after it, right above Summary or Experience. The line that the profile's own address spells is the name.
 */
function linkedInFirst(lines: ResumeLine[]): ResumeLine[] {
  if (!/^contact$/i.test(lines[0]?.text ?? '')) return lines;
  const slug = lines.map((l) => /linkedin\.com\/in\/([\w-]+)/i.exec(l.text)?.[1]).find(Boolean)?.toLowerCase().replace(/[^a-z]/g, '');
  const body = lines.findIndex((l, i) => i > 2 && /^(?:summary|experience)$/i.test(l.text));
  if (!slug || body < 0) return lines;
  const spelled = (t: string) => /^\p{Lu}[\p{L}.'’-]*(?: [\p{L}.'’-]+){1,3}$/u.test(t) && slug.includes(t.normalize('NFD').toLowerCase().replace(/[^a-z]/g, ''));
  const name = lines.findIndex((l, i) => i > 0 && i < body && i >= body - 7 && spelled(l.text));
  return name < 0 ? lines : [...lines.slice(name, body), ...lines.slice(0, name), ...lines.slice(body)];
}

/**
 * "Target — Team Lead (Nov 2021–Present); Cashier (Sep 2019–Nov 2021)": two roles on one line, the points under them.
 * The points stay with the first, the one held last, and the other follows them as a role of its own.
 */
const TWO_ROLES = /^(.*\S \([^()]*\d{4}[^()]*\));\s+([^();]+ \([^()]*\d{4}[^()]*\))$/;
function oneRoleALine(lines: ResumeLine[]): ResumeLine[] {
  const out: ResumeLine[] = [];
  let next: ResumeLine | null = null;
  for (const l of lines) {
    if (next && !BULLET.test(l.text) && !l.continues) {
      out.push(next);
      next = null;
    }
    const m = BULLET.test(l.text) ? null : TWO_ROLES.exec(l.text);
    if (m && findDates(m[1]!) && findDates(m[2]!)) {
      out.push({ ...l, text: m[1]!, cells: undefined });
      // The employer and city written before the first role are the second one's too.
      const employer = /^.*\s[|•·–—]\s+/.exec(m[1]!.replace(/\([^()]*\)$/, ''))?.[0] ?? '';
      next = { ...l, text: `${employer}${m[2]!}`, cells: undefined };
    } else out.push(l);
  }
  return next ? [...out, next] : out;
}

/** "Cook (September 2021 –" over "Present)" is one line. A line of dates that stops at its dash ("2021-09 —") has not ended yet. */
function datesClosed(lines: ResumeLine[]): ResumeLine[] {
  const out: ResumeLine[] = [];
  for (const l of lines) {
    const before = out.at(-1);
    // "sam@example.co" over "m": an address cut by a narrow column.
    if (before && /^[\w.+-]+@[\w.-]+$/.test(before.text) && /^[a-z]{1,2}$/i.test(l.text) && /\.(?:c|co|ne|or|ed)$/i.test(before.text)) {
      out[out.length - 1] = { ...before, text: `${before.text}${l.text}` };
      continue;
    }
    if (before && !before.cells && ((CUT_AT_MONTH.test(before.text) && /^(?:\d{4}|['’]\d{2})\)?$/.test(l.text)) || (DATES_BEGIN.test(before.text) && DATES_GO_ON.test(l.text)) || (/[(|•·]\s*(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?$/i.test(before.text) && /^(?:\d{4}|['’]\d{2})\b/.test(l.text)))) {
      out[out.length - 1] = { ...before, text: `${before.text} ${l.text}` };
      continue;
    }
    // "2015-" over "04 – present".
    if (before && !before.cells && /(?<![\d-])(?:19|20)\d{2}-$/.test(before.text) && /^(?:0[1-9]|1[0-2])(?!\d)/.test(l.text)) {
      out[out.length - 1] = { ...before, text: `${before.text}${l.text}` };
      continue;
    }
    const end = /^((?:[\p{L}]+\.? |\d{1,2}\/)?\d{4}|[\p{L}]+\.? ['’]\d{2}|\d{4}-\d{2}|present|current|now)\)?$/iu;
    if (before && !before.cells && !l.cells && CUT_AT_DASH.test(before.text) && end.test(l.text)) out[out.length - 1] = { ...before, text: `${before.text} ${l.text}` };
    else out.push(l);
  }
  const open = (t: string) => (OPEN_ALONE.test(t) ? `${t} Present` : t.replace(NO_DASH, '$1 – $2'));
  // "2017" over "2018", each on its own line.
  const year = /^(?:19|20)\d{2}$/;
  for (let i = out.length - 1; i > 0; i--) if (!out[i]!.cells && !out[i - 1]!.cells && year.test(out[i]!.text) && year.test(out[i - 1]!.text) && out[i - 1]!.text <= out[i]!.text) out.splice(i - 1, 2, { ...out[i - 1]!, text: `${out[i - 1]!.text} – ${out[i]!.text}` });
  return out.map((l) => (l.cells ? (l.cells.some((c) => open(c) !== c) ? { ...l, cells: l.cells.map(open) } : l) : open(l.text) !== l.text ? { ...l, text: open(l.text) } : l));
}
const CUT_AT_MONTH = new RegExp(`(?:${DATE}|\\b[a-z]{3,9}\\.? ['’]\\d{2})\\s*(?:[–—-]|to)\\s*(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?$`, 'i');
/** "Cook | Reno, NV | 2025-08" over "– present": the line broke before the dash. */
const DATES_BEGIN = new RegExp(`[(|•·]\\s*(?:${DATE}|[a-z]{3,9}\\.? ['’]\\d{2})$`, 'i');
const DATES_GO_ON = new RegExp(`^(?:[–—-]|to)\\s*(?:${MONTH_YEAR}|${NOW})\\)?$`);
const CUT_AT_DASH = new RegExp(`(?:${DATE}|\\b[a-z]{3,9}\\.? ['’]\\d{2})\\s*(?:[–—-]|to)$`, 'i');
/** "September 2021 Present", "2017 2018": a range whose dash was a picture, or none. */
const NO_DASH = new RegExp(`^(${DATE}) ((?:${DATE})|present|current)$`, 'i');
const OPEN_ALONE = new RegExp(`^(?:${DATE})\\s*[–—-]$`, 'i');

/** Lines as a person would have set them: Indeed's hyphen is a separator, and points run together on one line stand apart. */
function setApart(lines: ResumeLine[]): ResumeLine[] {
  return lines.flatMap((l, i) => {
    const m = INDEED_DATES.test(lines[i + 1]?.text ?? '') ? EMPLOYER_HYPHEN_CITY.exec(l.text) : null;
    if (m && REGION_CODES.has(m[2]!.slice(-2))) return [{ ...l, text: `${m[1]!.trim()} | ${m[2]}`, cells: undefined }];
    const points = /^[•●▪]/.test(l.text) ? l.text.split(/\s+(?=[•●▪] ?[A-Z])/) : [];
    return points.length > 1 && points.every((p) => p.split(' ').length > 4) ? points.map((text) => ({ ...l, text, cells: undefined })) : [l];
  });
}

const JOB_LABELS: Array<[part: 'title' | 'company' | 'client' | 'place' | 'dates' | 'start' | 'end' | 'duties', words: string]> = [
  ['title', '(?:job )?title|position(?: held)?|role|designation'],
  ['company', 'company(?: name)?|employer(?: name)?|organi[sz]ation'],
  ['client', '(?:end )?client(?: name)?'],
  ['place', '(?:company |job )?location|city(?:,? ?(?:and )?state)?'],
  ['start', 'start(?: date)?|from'],
  ['end', 'end(?: date)?|to'],
  ['dates', 'dates?(?: (?:of employment|employed|worked))?|employment dates|period|duration'],
  ['duties', '(?:job |key |main )?(?:duties|responsibilities)(?: (?:and|&) (?:duties|responsibilities))?|(?:job )?description'],
];
const JOB_LABEL = new RegExp(`(?:^|[\\s|;,•·]+)(?:${JOB_LABELS.map(([part, words]) => `(?<${part}>${words})`).join('|')})\\s*:\\s*`, 'gi');

/**
 * Jobs written like a form ("Company: Acme Co", "Position: Cook", "Dates: ..."), a line each or several on one: put on
 * one line the usual way, "Cook | Acme Co | 2019 - 2021". Only where a title and an employer are both labelled.
 * "Client: Northwind Bank" is the employer when the section opens with one and it has dates of its own; under an employer
 * it is one of that job's clients.
 */
function labelledJobs(lines: ResumeLine[]): ResumeLine[] {
  const out: ResumeLine[] = [];
  const opens = lines.findIndex((l) => headingOf(l) === 'experience');
  const byClient = opens >= 0 && /^(?:end )?client(?: name)?\s*:/i.test(lines[opens + 1]?.text ?? '');
  for (let i = 0; i < lines.length; i++) {
    const job: Record<string, string> = {};
    let at = i;
    for (; at < lines.length; at++) {
      const text = lines[at]!.text;
      const marks = [...text.matchAll(JOB_LABEL)];
      if (BULLET.test(text) || marks[0]?.index !== 0) break;
      const parts = marks.map((m, k) => [Object.entries(m.groups!).find(([, v]) => v)![0], text.slice(m.index + m[0].length, marks[k + 1]?.index).trim()] as const);
      // The same label again is the next job.
      if (parts.some(([part]) => part in job)) break;
      for (const [part, value] of parts) job[part] = value;
      if ('duties' in job) {
        at++;
        break;
      }
    }
    // "Company: Acme Co, Reno, NV    Mar 2021 – Present": the dates at the end of the employer's own line.
    for (const part of ['company', 'client'] as const) {
      const found = job[part] && !job['dates'] && !job['start'] ? findDates(job[part]) : null;
      if (found && found.start !== found.end && found.rest) {
        job[part] = found.rest;
        job['dates'] = `${formatMonth(found.start)} - ${formatMonth(found.end)}`;
      }
    }
    if (!job['company'] && byClient && job['client'] && (job['dates'] || job['start'])) job['company'] = job['client'];
    if (!job['title'] || !job['company']) {
      out.push(lines[i]!);
      continue;
    }
    const dates = job['dates'] || [job['start'], job['end']].filter(Boolean).join(' - ');
    out.push({ ...lines[i]!, text: [job['title'], job['company'], job['place'], dates].filter(Boolean).join(' | '), cells: undefined, lead: undefined });
    if (job['duties']) out.push({ ...lines[at - 1]!, text: `• ${job['duties']}`, cells: undefined });
    i = at - 1;
  }
  return out;
}

/** What USAJOBS prints of a job between its dates and its title. */
const FEDERAL_DETAIL = /^(?:salary|hours(?: worked)? per week|series|pay plan|grade)\s*:/i;
const FEDERAL_DUTIES = /^duties, accomplishments,? (?:and|&) related skills\s*:?\s*/i;

/**
 * A resume made on USAJOBS gives each job as employer, street, city, dates, pay, hours, grade, then the title over its
 * duties. Put the usual way, "Analyst | Bureau of Examples | Reno, NV | 01/2020 - Present", with the rest below it.
 */
function federalJobs(lines: ResumeLine[]): ResumeLine[] {
  const out: ResumeLine[] = [];
  for (const line of lines) {
    const from = FEDERAL_DUTIES.test(line.text) ? out.findLastIndex((l, i) => i < out.length - 1 && !FEDERAL_DETAIL.test(l.text)) : -1;
    const dates = from > 1 ? findDates(out[from]!.text) : null;
    if (!dates || dates.rest) {
      out.push(line);
      continue;
    }
    const title = out.at(-1)!.text.replace(/\s*\(this is a federal job\)$/i, '');
    let at = from - 1;
    // "Reno, NV 89501 US", then the street.
    const city = out[at]!.text.replace(/,? (?:US|USA|United States)$/, '').replace(/ \d{5}(?:-\d{4})?$/, '');
    const place = isCity(city) ? city : undefined;
    if (place) at--;
    const street = /^(?:\d+ |p\.?\s?o\.? box )/i.test(out[at]?.text ?? '') ? out[at--] : undefined;
    const employer = out[at];
    if (!employer || at < 1 || headingOf(employer) || BULLET.test(employer.text)) {
      out.push(line);
      continue;
    }
    const details = [...(street ? [street] : []), ...out.slice(from + 1, -1)];
    const rest = line.text.replace(FEDERAL_DUTIES, '');
    out.splice(at, out.length - at, { ...employer, text: [title, employer.text, place, out[from]!.text].filter(Boolean).join(' | '), cells: undefined, lead: undefined }, ...details, ...(rest ? [{ ...line, text: rest, cells: undefined, lead: undefined }] : []));
  }
  return out;
}

export function parseResume(given: ResumeLine[]): ResumeDraft {
  const input = oneRoleALine(setApart(datesClosed(labelledJobs(linkedInFirst(federalJobs(withoutMarks(given))))))).filter((l) => !/^(?:[_=~*—–-]{3,}|[\u2E3A\u2E3B\u2500\u2501\u2550\u2015]+)$/.test(l.text) && !REFERENCES.test(l.text.replace(BULLET, '')) && !namesColumns(l));
  const warnings: string[] = [];
  const first = input.find((l) => !DOC_TITLE.test(l.text.trim()))?.text ?? '';
  const seen = new Set<string>();
  const lines = input.filter((l) => {
    // A page number, or the name and contact line printed again at the top of the next page.
    if (isPageMark(l.text, first.split(/\s*[|•·,]\s*/)[0]!)) return false;
    const contact = l.text === first || EMAIL.test(l.text);
    if (contact && seen.has(l.text)) return false;
    seen.add(l.text);
    return true;
  });
  const all = lines.map((l) => l.text).join('\n');
  const email = all.match(EMAIL)?.[0] ?? '';
  const phone = (all.match(PHONE_ABROAD) ?? all.match(PHONE))?.[0]?.trim().replace(/(\d) ?[‐-–\/-] ?(?=\d)/g, '$1-') ?? ''; // a form's box takes a plain hyphen, not a dash or a slash
  const { head, runs, above } = sectionsOf(nameFirst(lines));
  const layout: NonNullable<MasterResume['sections']> = [];

  // The name is the biggest line of the header that isn't a document title ("Curriculum Vitae"), contact line or link.
  const candidates = head.filter((l) => !DOC_TITLE.test(l.text.trim()) && !EMAIL.test(l.text) && !/^(https?:\/\/|www\.)/i.test(l.text));
  const biggest = candidates.length ? candidates.reduce((a, b) => (b.size > a.size ? b : a), candidates[0]!) : null;
  // Name and contact details all on one line ("Sam Lee | Dallas, TX | sam@example.com"): the name is its first part.
  const oneLine = head.find((l) => /[|•·]/.test(l.text) && /^\p{L}[\p{L}.'’-]*(?: [\p{L}.'’-]+){1,4}$/u.test(l.text.split(/\s*[|•·]/)[0]!));
    const titled = head.map((l) => l.text.trim().match(DOC_TITLE)?.[5]?.trim()).find((t) => t && !looksLikeTitle(t));
  // "Résumé of Maya Torres" in plain text: the line under it is a city, not a name.
  const nameLine = (biggest && biggest.size > 0 ? biggest : titled ? undefined : candidates[0]) ?? (titled ? undefined : oneLine);
  // "Sam Lee | Dallas, TX": the name is what comes before the first separator; the rest is read as contact details.
  const nameParts = (nameLine?.cells?.join(' | ') ?? nameLine?.text ?? '').split(/\s*[|•·]\s*/);
  // "Maya" over "Torres", both in the biggest type.
  const word = (l?: ResumeLine) => !!l && !l.cells && /^\p{Lu}[\p{L}'’-]+$/u.test(l.text);
  const under = nameLine && nameLine.size > 0 ? head[head.indexOf(nameLine) + 1] : undefined;
  const surname = word(nameLine ?? undefined) && word(under) && under!.size === nameLine!.size ? under! : null;
  // "Mei Chen, Data Analyst" in the big type: the name, then what they do.
  if (nameParts[0]) nameParts[0] = nameParts[0].replace(/^(?:full )?name\s*:\s*/i, '');
  // "Maya Torres - Registered Nurse", "Maya Torres | QA Engineer".
  const dashed = /^(\p{Lu}[\p{L}.'’-]*(?: [\p{L}.'’-]+){1,3})\s+[–—-]\s+(.+)$/u.exec(nameParts[0] ?? '');
  const titleBeside = dashed && looksLikeTitle(dashed[2]!) && !looksLikeTitle(dashed[1]!) ? dashed[2]! : '';
  if (titleBeside) nameParts[0] = dashed![1]!;
  const beside = /^(\p{Lu}[\p{L}.'’-]*(?: [\p{L}.'’-]+){1,3}),\s+(.+)$/u.exec(nameParts[0] ?? '');
  const does = beside && (beside[2]!.split(' ').length > 1 || beside[2]!.length > 4) && /[a-z]{3}/.test(beside[2]!) && !looksLikeTitle(beside[1]!) ? beside[2]! : titleBeside || (nameParts[1] && nameParts[1].length <= 60 && looksLikeTitle(nameParts[1]) && !headerLocation(nameParts[1]) && !EMAIL.test(nameParts[1]) ? nameParts[1] : '');
  if (does && does === beside?.[2]) nameParts[0] = beside[1]!;
  const { name, letters } = lettersOff(nameLine ? [nameParts[0]!, ...(surname ? [surname.text] : [])].join(' ') : (titled ?? ''));
  if (!name) warnings.push('Could not find the name at the top of the resume.');
  // The location comes only from the header block at the very top (the name and contact lines), never from a job below.
  const headerLines = head.filter((l) => l !== nameLine && l !== surname).slice(0, 9);
  const headerText = [...nameParts.slice(1), ...headerLines.map((l) => (l.cells ? l.cells.join(' | ') : l.text))].join(' | ');
  const linkedin = all.match(LINKEDIN)?.[0]?.replace(/^(?:https?:\/\/)?(www\.)?/i, '').replace(/\/$/, '') ?? profileNamed('linkedin.com/in/', LINKEDIN_NAME, headerText);
  const github = all.match(GITHUB)?.[0]?.replace(/^(?:https?:\/\/)?(www\.)?/i, '').replace(/\/$/, '') ?? profileNamed('github.com/', GITHUB_NAME, headerText);
  const location = headerLocation(headerText) || (/\bremote\b/i.test(headerText) ? 'Remote' : '');
  // A personal site or portfolio: a web address in the header that isn't the email's, LinkedIn or GitHub.
  const website =
    [...headerText.matchAll(WEBSITE)]
      .map((m) => m[0].replace(/^https?:\/\/(www\.)?/i, '').replace(/[/.,;]+$/, ''))
      .find((u) => !/(^|\.)(linkedin|github)\.com/i.test(u) && !(email && email.toLowerCase().endsWith(`@${u.toLowerCase()}`)) && !email.includes(u)) ?? '';
  // The line right under the name when it says what the person does, not how to reach them.
  const below = nameLine && !/[|•·]/.test(nameLine.text) ? head[head.indexOf(nameLine) + 1] : undefined;
  const reach = (t: string) => EMAIL.test(t) || PHONE.test(t) || PHONE_ABROAD.test(t) || new RegExp(WEBSITE.source, 'i').test(t) || /^\d+\s/.test(t);
  const said = below && !below.cells && below.text.length <= 140 && !/[.!]$/.test(below.text) && !reach(below.text) && looksLikeTitle(below.text) ? below.text : looksLikeTitle(does) ? does : '';
  // The letters keep their place at the top, under the name, so forms and letters get the name alone.
  const title = above.length === 1 && above[0]!.text.split(' ').length <= 5 && looksLikeTitle(above[0]!.text) ? above[0]!.text : '';
  const headline = [letters, said || title].filter(Boolean).join(' | ');
  if (!email) warnings.push('No email address found.');
  if (!phone) warnings.push('No phone number found.');
  if (!location) warnings.push('No "City, State" or "City, Province" location found in the header.');

  // Summary: the section's text as one paragraph. Its bullets, if it has any, stay bullets under the same heading.
  const summaryRun = runs.find((r) => r.kind === 'summary');
  const summaryItems = summaryRun?.lines.length ? itemsOf(summaryRun.lines) : [];
  const bulleted = summaryItems.filter((i) => i.bullet).length > 1;
  // A paragraph or a sentence above the first heading, with no heading of its own, is a summary too.
  const loose = summaryRun ? [] : head.filter((l) => l !== nameLine && !EMAIL.test(l.text));
  const opening = loose.findIndex((l) => (l.text.length > 60 || (/[a-z]\.$/.test(l.text) && l.text.split(' ').length > 5)) && !/[|•·]/.test(l.text) && !headerLocation(l.text));
  const summaryText = (bulleted ? summaryItems.filter((i) => !i.bullet).map((i) => i.text) : summaryRun ? summaryRun.lines.map((l) => l.text.replace(BULLET, '')) : opening >= 0 ? loose.slice(opening).filter((l) => !PHONE.test(l.text) && !headerLocation(l.text)).map((l) => l.text) : headline.endsWith(title || '\n') ? [] : above.map((l) => l.text)).reduce(rejoin, '').trim();
  if (!summaryText && !bulleted) warnings.push('No summary section: adding one or two sentences is a good idea (it goes at the top of every tailored resume).');

  // Skills: "Category: a, b, c" lines, a category on a line of its own over its list, or a plain list.
  const skills: MasterResume['skills'] = [];
  const skillCategories = (given: ResumeLine[]): string[] => {
    // "Software: Excel, Word      Languages: Spanish": two groups side by side, each with its own name.
    const run = given.flatMap((l) => {
      const groups = l.cells ?? l.text.split(/\s+[|•·]\s+/);
      return groups.length > 1 && groups.every((c) => /^[^:,()]{2,40}:\s*\S/.test(c.replace(BULLET, ''))) ? groups.map((c) => ({ ...l, text: c, cells: undefined })) : [l];
    });
    const rawSkills: Array<{ category: string; text: string }> = [];
    const texts = run.map((l) => l.text.replace(BULLET, ''));
    const isList = (i: number) => i < run.length && (BULLET.test(run[i]!.text) || /[,;|•·]/.test(texts[i]!));
    // "Languages" over "Python, Java": a category line has no list of its own and always has one below it.
    const lone = run.flatMap((l, i) => (!BULLET.test(l.text) && !l.cells && !l.continues && !/[,;|•·]|:\s*\S/.test(texts[i]!) && texts[i]!.length <= 40 ? [i] : []));
    const over = new Set(lone.length && lone[0] === 0 && lone.every((i) => isList(i + 1)) ? lone : lone.filter((i) => /:\s*$/.test(texts[i]!) || (SKILL_GROUP.test(texts[i]!) && i + 1 < run.length && !lone.every((n) => SKILL_GROUP.test(texts[n]!)))));
    for (const [i, line] of run.entries()) {
      const text = texts[i]!;
      const last = rawSkills.at(-1);
      if (over.has(i)) {
        rawSkills.push({ category: text.replace(/[\s:]+$/, ''), text: '' });
        continue;
      }
      // "NetSuite: 5 years", "Spanish: Fluent" is one skill, not a group with its years in it.
      const m = /^[^:,;|()]{2,40}:\s*[^,;|]+$/.test(text) && SKILL_LEVEL.test(text.replace(/^[^:]*:\s*/, '')) ? null : text.match(/^([^:,()]{2,40}):\s*(.+)$/) ?? text.match(/^([^:,()–—]{2,40})\s+[–—-]\s+(.+,.+)$/);
      const [label, ...columns] = line.cells ?? [];
      if (m) rawSkills.push({ category: m[1]!.replace(BULLET, '').trim(), text: m[2]! });
      // "Languages      Python, Java": the category in a column of its own.
      else if (label && columns.length === 1 && !/,/.test(label) && /,/.test(columns[0]!)) rawSkills.push({ category: label.replace(BULLET, '').trim(), text: columns[0]! });
      else {
        const own = line.cells ? line.cells.map((c) => c.replace(BULLET, '')).join(', ') : sentencesWhole(text);
        if (!last) rawSkills.push({ category: 'Skills', text: own });
        else {
          // A line wraps when the file says so, or when the list above it was cut off mid-way on a full line.
          const above = run[i - 1]!;
          const wraps = !BULLET.test(line.text) && !line.cells && ((line.continues && (/[,|•·]/.test(above.text) || /^[a-z]/.test(text))) || (/^[a-z]/.test(text) && /[,|•·]\s*\p{Lu}[^,|•·]*$/u.test(above.text)) || (!above.style && !over.has(i - 1) && !(/\.$/.test(above.text) && /^\p{Lu}/u.test(text)) && /,/.test(above.text) && above.text.length >= 50 && /[,;]|^[a-z]/.test(text)));
          last.text += last.text ? `${wraps || /[,;|•·]\s*$/.test(last.text) ? ' ' : ', '}${own}` : own;
        }
      }
    }
    const categories: string[] = [];
    for (const { category, text } of rawSkills) {
      const items = splitOutsideParens(text.replace(/\s*[★☆⭐●○◉◯]{3,}/g, ' ')).map((x, n) => (n ? x.replace(/^(?:and|&) (?=\S)/, '') : x).replaceAll(IN_SENTENCE, ',').trim()).filter((x) => x).filter((x) => x.length <= 100 && !/^(?:\d{1,3} ?%|etc\.?|more|others?)$/i.test(x));
      if (!items.length) continue;
      const existing = skills.find((x) => x.category === category);
      if (existing) existing.items.push(...items);
      else skills.push({ category, items });
      if (!categories.includes(category)) categories.push(category);
    }
    return categories;
  };
  /** A skills section written as sentences ("Answered 60 calls a day") rather than a list: kept as it stands. */
  const isFunctional = (run: ResumeLine[]) => {
    const points = run.length ? itemsOf(run).filter((i) => i.bullet) : [];
    return points.length > 1 && points.filter((p) => p.text.split(' ').length >= 6 && !/^[^:,()]{2,40}:\s/.test(p.text) && (p.text.match(/,/g)?.length ?? 0) < 3).length > points.length / 2;
  };

  const usedIds = new Set<string>();
  const uniqueId = (base: string) => {
    let id = slug(base);
    for (let i = 2; usedIds.has(id); i++) id = `${slug(base)}-${i}`;
    usedIds.add(id);
    return id;
  };

  // Experience: header lines carry title / company / location / dates.
  const experience: MasterResume['experience'] = [];
  const read = new Map<Run, { jobs: Array<{ entry: Entry; h: RoleHeader }>; unmarked: boolean }>();
  for (const run of runs) {
    if (run.kind !== 'experience' || !run.lines.length) continue;
    const { entries, unmarked } = entriesOf(run.lines);
    read.set(run, { jobs: entries.map((entry) => ({ entry, h: roleHeader(entry.header.join(' | ')) })), unmarked });
  }
  // When the words don't tell a title from an employer, the order the rest of this resume uses does.
  const told = [...read.values()].flatMap((r) => r.jobs).filter(({ h }) => h.sure && h.title && h.company);
  const employerFirst = told.filter(({ h }) => h.swapped).length > told.length / 2;
  for (const { h } of [...read.values()].flatMap((r) => r.jobs)) {
    if (!h.sure && employerFirst) [h.title, h.company] = [h.company, h.title];
  }
  const leads = new Set(lines.flatMap((l) => l.lead ?? []));
  /** Employers told from the title by a comma alone: named once for the person to check. */
  const atComma: string[] = [];
  /** Set further in than the job above it, and within its dates. */
  const inside = (e: Entry, job: Entry) => e.x > job.x + 6 && !!e.dates && !!job.dates && e.dates.start >= job.dates.start && (job.dates.end === 'present' || (e.dates.end !== 'present' && e.dates.end <= job.dates.end));
  const roles = (run: Run): string[] => {
    const ids: string[] = [];
    // The employer written once on its own line ("Acme Corp | Austin, TX") over several of its roles, each a title and dates.
    let employer: { company: string; location: string | null } | null = null;
    let above: FoundDates | null = null;
    const { jobs, unmarked } = read.get(run) ?? { jobs: [], unmarked: false };
    let whole: (typeof jobs)[number] | null = null;
    if (unmarked) warnings.push('Your jobs have no bullet marks, so each line under a job was read as one point. Check that every line is under the right job.');
    for (const [n, { entry, h }] of jobs.entries()) {
      const { runTogether } = h;
      let { title, company, location: loc, detail } = h;
      // "Consultant, Acme Corp" with no points of its own, then "Project Lead — Large Bank" set further in and within the
      // same dates: work for a client, still at Acme Corp. The client stays beside it.
      if (whole && inside(entry, whole.entry)) {
        detail = [company, detail].filter(Boolean).join(' | ') || undefined;
        company = whole.h.company;
        loc ??= whole.h.location;
      } else whole = !entry.points.length && title && company && !runTogether && jobs[n + 1] && inside(jobs[n + 1]!.entry, entry) ? jobs[n]! : null;
      // An employer with its own dates over its roles: "Acme Corp, 2016 – Present", then each title.
      const next = jobs[n + 1]?.h;
      if (!entry.points.length && title && !company && !runTogether && !looksLikeTitle(title) && next && next.title && !next.company) {
        employer = { company: title, location: loc };
        above = null;
        continue;
      }
      const employerLine = entry.header.length > 1 && !looksLikeTitle(entry.header[0]!);
      if (company && !runTogether) employer = employerLine ? { company, location: loc } : null;
      // A role far from the one above in time, or freelance, was not at that employer.
      else if (!company && !runTogether && title && employer && !/\b(freelance|self[- ]employed|independent|various (?:companies|employers|clients)|temp(?:orary)? (?:agency|assignments?|work))\b/i.test(title) && !apart(above, entry.dates)) {
        company = employer.company;
        loc ??= employer.location;
      }
      // "**Data Analyst**, Example Retail Co.": the type changes at the comma.
      const set = leads.has(title.slice(0, title.lastIndexOf(',')).trim());
      // The city, or a name only a business has, is needed: "Barista, Boston" names a place, "Barista, Cafe Uno, Boston, MA" an employer.
      const split = company || runTogether ? null : ((h.location?.includes(',') || plainlyBusiness(title) || set ? splitAtComma(title) ?? (set ? splitWhereSet(title) : null) : null) ?? employerThenTitle(title) ?? splitRunOn(title));
      if (split) {
        ({ title, company } = split);
        atComma.push(company);
      }
      above = entry.dates;
      const label = `${title || '?'} at ${company || '?'}`;
      if (!entry.dates) warnings.push(`${label}: no date range found; enter its start and end below.`);
      if (runTogether) warnings.push(`${label}: "${runTogether}" runs the employer and city together; enter the company below.`);
      else if (!company) warnings.push(`${label}: could not tell the company apart from the title.`);
      if (!entry.points.length && whole?.entry !== entry) warnings.push(`${label}: no points under this job. Add one or two things you did.`);
      // "Cook / Corner Grill / Reno, NV" on lines of their own, with no bullet marks below: the city is no point.
      const points = unmarked && !loc && isCity(entry.points[0]?.text ?? '') ? entry.points.slice(1) : entry.points;
      if (points !== entry.points) loc = entry.points[0]!.text;
      const id = uniqueId(company || title);
      ids.push(id);
      experience.push({
        id,
        title,
        company,
        location: loc,
        // Left empty when the resume has no dates: the setup page asks for them instead of inventing any.
        start: entry.dates?.start ?? '',
        end: entry.dates?.end ?? '',
        ...(entry.dates?.words ? { dates: entry.dates.words } : {}),
        ...(detail ? { detail } : {}),
        bullets: points.map((p, i) => ({ id: `${id}-${i + 1}`, ...p })),
      });
    }
    return ids;
  };

  const projects: MasterResume['projects'] = [];
  const projectsOf = (run: ResumeLine[]): string[] => {
    const ids: string[] = [];
    if (!run.length) return ids;
    // "Project: Trail Finder" is a project's name here, not a subheading inside one.
    const named = run.map((l) => (/^projects?(?: name)?\s*:\s*\S/i.test(l.text) && !l.cells ? { ...l, text: l.text.replace(/^[^:]*:\s*/, '') } : l));
    for (const b of entriesOf(named, 'projects').entries) {
      const header = b.header.join(' | ');
      const url = header.match(/https?:\/\/[^\s)|]+|(?:github\.com|gitlab\.com)\/[^\s)|]+/)?.[0];
      const [title = '', ...rest] = splitParts(header);
      // The link prints beside the name, so it is not repeated in the name or the details.
      const bare = (s: string) => (url ? s.replace(url, '').replace(/\s*[([]\s*[)\]]/g, '').trim() : s);
      const words = b.dates && (b.dates.words ?? [b.dates.start, b.dates.end].map(formatMonth).join(' – '));
      const detail = [...rest.map(bare), words].filter(Boolean).join(' | ');
      const name = bare(title) || title || 'Project';
      const id = uniqueId(name);
      ids.push(id);
      projects.push({ id, name, ...(url ? { url } : {}), ...(detail ? { detail } : {}), bullets: b.points.map((p, i) => ({ id: `${id}-${i + 1}`, ...p })) });
    }
    return ids;
  };

  // Education and certifications: one line each, kept verbatim.
  const DEGREE_WORDS = /\b(b\.?s\.?c?|b\.?a|m\.?s\.?c?|m\.?a|bsn|msn|associate'?s?|degree|major|minor|gpa|coursework)\b/i;
  const certifications: string[] = [];
  const education: MasterResume['education'] = [];
  // A line that only carries dates, a GPA or an honor belongs to the school or degree line above it.
  const EDU_DETAIL = new RegExp(`^(?:\\(?(?:expected|anticipated|class of|graduat\\w*)?[:\\s]*${DATE}(?:\\s*(?:–|—|-|to)\\s*(?:${DATE}|present|current))?\\)?|gpa[:\\s].*|(?:cum laude|magna cum laude|summa cum laude|dean.s list.*|honors.*))$`, 'i');
  const ONLY_DATES = new RegExp(`^${DATE}(?:\\s*(?:–|—|-|to)\\s*(?:${DATE}|present|current))?$`, 'i');
  const schooling = (section: 'education' | 'certifications', run: ResumeLine[]): string[] => {
    const items: string[] = [];
    // Dates or a GPA join the school line above them in this section, never one in another section.
    let last: MasterResume['education'][number] | null = null;
    const found = run.length ? itemsOf(run) : [];
    // The dates over each school rather than under it: they go with the line that comes next.
    const datesFirst = section === 'education' && found.length > 1 && ONLY_DATES.test(found[0]!.header) && !ONLY_DATES.test(found.at(-1)!.header);
    let dates = '';
    /** A school's name, and nothing about what was studied there. */
    const schoolAlone = (t: string) => /\b(?:college|university|institute|academy|polytechnic|bootcamp|(?<!high )school)\b/i.test(t) && !/\b(?:certificate|diploma|degree|bachelor|master)/i.test(t) && !DEGREE_WORDS.test(t);
    const schoolFirst = schoolAlone(found[0]?.header ?? '');
    for (const [n, item] of found.entries()) {
      // Columns ("State University | 2019") stay apart, as in the resume's own layout.
      const text = item.header;
      // "January 2020 to January 2023" under a license: the years it is good for, not another license.
      if (section === 'certifications' && items.length && certifications.at(-1) === items.at(-1) && ONLY_DATES.test(text)) {
        items[items.length - 1] = certifications[certifications.length - 1] = `${certifications.at(-1)} | ${text}`;
        continue;
      }
      if (datesFirst && ONLY_DATES.test(text)) {
        dates = text;
        continue;
      }
      // "Example Community" over "College": a school's name on two lines.
      if (section === 'education' && last && /^(?:College|University|Institute|School|Academy)$/.test(text) && !new RegExp(`\\b${text}\\b`).test(last.line)) {
        last.line = items[items.length - 1] = `${last.line} ${text}`;
        continue;
      }
      if (section === 'education' && last && EDU_DETAIL.test(text)) {
        last.detail = last.detail ? `${last.detail} | ${text}` : text;
        continue;
      }
      // A line naming a school is education even when it says "certificate" (a college certificate program).
      const isSchool = /\b(college|university|institute|academy|school|bootcamp|polytechnic|universit[eéy]|bachelor|master'?s|ph\.?d|doctorate|diploma|mba)\b/i.test(text);
      // Under a certifications heading every other line is one ("BLS", "CDL Class A"), with or without the word.
      // Under education, so is a line that names a known license or certification and no degree.
      // One with its own line of dates is a course taken, and keeps them.
      const dated = section === 'education' && !!found[n + 1] && EDU_DETAIL.test(found[n + 1]!.header);
      // "Medical Assisting Certificate" over "Example College": what was studied there, not a license.
      const next = found[n + 1]?.header ?? '';
      const taught = section === 'education' && /\bcertificate\b/i.test(text) && !namesCredential(text) && (schoolAlone(next) || (schoolFirst && schoolAlone(found[n - 1]?.header ?? '')));
      const isCert =
        !isSchool &&
        !taught &&
        !dated &&
        (section === 'certifications' || /\b(security|secret|public trust|sci) clearance\b/i.test(text) || /\b(certifi\w*|licen[sc]e\w*|ISTQB|PMP|CompTIA)/i.test(text) || (!DEGREE_WORDS.test(text) && namesCredential(text)));
      if (isCert) certifications.push(text);
      else {
        const entry: MasterResume['education'][number] = { line: text, ...(dates ? { detail: dates } : {}), ...(item.bullet && last ? { bullet: true } : {}) };
        education.push(entry);
        dates = '';
        if (!entry.bullet) last = entry;
      }
      items.push(text);
    }
    return items;
  };

  // Clubs, Volunteering, Activities and the like: their lines word for word, bullets marked, under their own heading.
  const ownLines = (run: ResumeLine[]): Array<{ text: string; bullet?: boolean }> => (run.length ? itemsOf(run).map((i) => (i.bullet ? { text: i.text, bullet: true } : { text: i.header })) : []);

  if (summaryText && !summaryRun) layout.push({ heading: STANDARD_SUMMARY, kind: 'summary' });
  for (const run of runs) {
    const { heading, kind } = run;
    if (kind === 'summary' && run === summaryRun) {
      if (summaryText || !bulleted) layout.push({ heading, kind });
      if (bulleted) layout.push({ heading, kind: 'other', lines: summaryItems.filter((i) => i.bullet).map((i) => ({ text: i.text, bullet: true })) });
    } else if (kind === 'skills' && !isFunctional(run.lines)) layout.push({ heading, kind, items: skillCategories(run.lines) });
    else if (kind === 'experience') layout.push({ heading, kind, items: roles(run) });
    else if (kind === 'projects') layout.push({ heading, kind, items: projectsOf(run.lines) });
    else if (kind === 'education' || kind === 'certifications') layout.push({ heading, kind, items: schooling(kind, run.lines) });
    else {
      const own = ownLines(run.lines);
      if (own.length) layout.push({ heading, kind: 'other', lines: own });
    }
  }
  if (!skills.length && !runs.some((r) => r.kind === 'skills')) warnings.push('No skills section found.');
  if (atComma.length) warnings.push(`Check that ${atComma.length > 1 ? 'these are' : 'this is'} where you worked: ${[...new Set(atComma)].join(', ')}.`);
  if (!experience.length) warnings.push('No work experience with bullet points found.');

  return {
    name,
    email,
    phone,
    location,
    linkedin,
    github,
    experienceYears: yearsOfExperience(experience),
    warnings,
    master: {
      contact: {
        name,
        ...(headline ? { headline } : {}),
        location,
        phone,
        email,
        ...(linkedin ? { linkedin } : {}),
        ...(github ? { github } : {}),
        ...(website ? { website } : {}),
      },
      summaries: [{ id: 'sum-resume', approved: true, text: summaryText }],
      skills,
      experience,
      projects,
      certifications,
      education,
      sections: layout,
    },
  };
}

/**
 * A resume saved before it kept its own sections, given them back from the text it was read from. Only the headings
 * and their order come from the text; everything else stays as saved. Unchanged when it has them or there is no text.
 */
export function withOwnSections(m: MasterResume, text: string): MasterResume {
  if (m.sections || !text.trim()) return m;
  const read = parseResume(textLines(text)).master;
  if (!read.sections?.length) return m;
  // The text read again may name a job differently: each one is found by its lines, and keeps its saved id and place.
  const found = new Set<string>();
  const savedId = (kind: 'experience' | 'projects', id: string) => {
    const lines = new Set(read[kind].find((x) => x.id === id)?.bullets.map((b) => b.text));
    // Two sections can hold the same job word for word: each finds its own.
    const same = m[kind].filter((x) => !found.has(x.id) && x.bullets.some((b) => lines.has(b.text)));
    const one = (same.find((x) => x.id === id) ?? same[0])?.id;
    if (one) found.add(one);
    return one;
  };
  const sections = read.sections.map((s) => {
    if (s.kind !== 'experience' && s.kind !== 'projects') return s;
    const kind = s.kind;
    const only = read.sections!.filter((x) => x.kind === kind).length === 1;
    const ids = new Set((s.items ?? []).map((id) => savedId(kind, id)));
    return { ...s, items: m[kind].map((x) => x.id).filter((id) => only || ids.has(id)) };
  });
  return { ...m, sections };
}
