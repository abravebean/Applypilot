import { PDFDocument, PDFString, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { formatMonth } from '../onboard/dates.ts';
import type { PageStyle } from './fit.ts';
import { pageLayout } from './layout.ts';
import { plainLetter, plainWords } from './printable.ts';
import type { TailoredResume } from './types.ts';

/**
 * Renders a tailored resume to a PDF in the browser (no server, no Chrome print), with the same ATS-friendly
 * layout as the bot's: one column, real selectable text, standard headings, Helvetica, Letter size.
 * Returns the bytes and the page count, which the core fit loop uses to keep it to one page.
 */
const PAGE = { w: 612, h: 792 };
const MARGIN = { x: 39.6, y: 32.4 }; // 0.55in sides, 0.45in top and bottom
const SIZE = { name: 18, contact: 9.5, h2: 11, body: 10 };
const LEADING = 1.25;
/** Slightly smaller and closer, still easy to read: used before any line of the resume is given up to fit the page. */
const TIGHT = { body: 9.5, leading: 1.17 };
/** Larger and further apart, for a short resume that would leave much of its page empty. */
const ROOMY = { body: 11, leading: 1.4 };

/** Characters the standard PDF fonts can't draw become their closest plain-text form. */
const REPLACE: Record<string, string> = { '→': '->', '←': '<-', '≤': '<=', '≥': '>=', '≈': '~', ' ': ' ', '​': '' };
function safe(font: PDFFont, s: string): string {
  let out = '';
  // An accent typed as a character of its own joins its letter first.
  for (const ch of s.normalize('NFC')) {
    const r = REPLACE[ch] ?? ch;
    try {
      font.widthOfTextAtSize(r, 10);
      out += r;
    } catch {
      out += plainLetter(ch) || '?';
    }
  }
  return out;
}

/** An address as the resume writes it ("linkedin.com/in/jordan", "jordan@example.com") as a link opens it; null when it isn't one. */
export function hrefOf(text: string | undefined): string | null {
  const t = text?.trim() ?? '';
  if (/^[^\s@:/]+@[^\s@]+\.[a-z]{2,}$/i.test(t)) return `mailto:${t}`;
  if (!/^(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?:[/?#]\S*)?$/i.test(t)) return null;
  const url = /^https?:/i.test(t) ? t : `https://${t}`;
  try {
    // Brackets and backslashes end a string inside a PDF.
    return new URL(url).href.replace(/[()\\]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);
  } catch {
    return null;
  }
}

class Writer {
  page!: PDFPage;
  y = 0;
  private readonly doc: PDFDocument;
  readonly f: { regular: PDFFont; bold: PDFFont; italic: PDFFont };
  private readonly tight: boolean;
  private readonly set: { body: number; leading: number };
  constructor(doc: PDFDocument, f: { regular: PDFFont; bold: PDFFont; italic: PDFFont }, style: PageStyle = {}) {
    this.tight = !!style.tight;
    this.set = style.tight ? TIGHT : style.roomy ? ROOMY : { body: SIZE.body, leading: LEADING };
    this.doc = doc;
    this.f = f;
    this.newPage();
  }
  newPage() {
    this.page = this.doc.addPage([PAGE.w, PAGE.h]);
    this.y = PAGE.h - MARGIN.y;
  }
  private room(h: number) {
    if (this.y - h < MARGIN.y) this.newPage();
  }
  /** Wrapped lines of text; returns nothing, moves the cursor down. */
  text(s: string, opts: { font?: PDFFont; size?: number; indent?: number; center?: boolean; bulletGlyph?: boolean; boldLead?: string; after?: number; /** Room kept free on the right as well as the left. */ right?: number; /** Addresses in the text that can be clicked. */ links?: ReadonlyArray<string | undefined> } = {}) {
    const font = opts.font ?? this.f.regular;
    const size = opts.size ?? this.set.body;
    const indent = opts.indent ?? 0;
    const width = PAGE.w - 2 * MARGIN.x - indent - (opts.right ?? 0);
    // The words a line opens with in bold ("Testing:"), so each skill group can be found at a glance.
    const lead = opts.boldLead ? safe(this.f.bold, opts.boldLead) : '';
    const wider = lead ? this.f.bold.widthOfTextAtSize(lead, size) - font.widthOfTextAtSize(lead, size) : 0;
    const words = safe(font, s).split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let line = '';
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (font.widthOfTextAtSize(next, size) + (lines.length ? 0 : wider) <= width || !line) line = next;
      else {
        lines.push(line);
        line = w;
      }
    }
    if (line) lines.push(line);
    const lh = size * this.set.leading;
    lines.forEach((l, i) => {
      this.room(lh);
      this.y -= lh;
      const x = opts.center ? (PAGE.w - font.widthOfTextAtSize(l, size)) / 2 : MARGIN.x + indent;
      if (opts.bulletGlyph && i === 0) this.page.drawText('•', { x: x - 9, y: this.y + 2, size, font: this.f.regular });
      if (lead && i === 0 && l.startsWith(lead)) {
        this.page.drawText(lead, { x, y: this.y + 2, size, font: this.f.bold });
        this.page.drawText(l.slice(lead.length), { x: x + this.f.bold.widthOfTextAtSize(lead, size), y: this.y + 2, size, font });
      } else this.page.drawText(l, { x, y: this.y + 2, size, font, color: rgb(0, 0, 0) });
      for (const written of opts.links ?? []) {
        const href = hrefOf(written);
        const at = href ? l.indexOf(written!.trim()) : -1;
        if (at < 0) continue;
        const from = x + font.widthOfTextAtSize(l.slice(0, at), size);
        this.link(href!, [from, this.y, from + font.widthOfTextAtSize(written!.trim(), size), this.y + size]);
      }
    });
    this.y -= opts.after ?? 0;
  }
  private link(href: string, rect: number[]) {
    const { context } = this.doc;
    this.page.node.addAnnot(
      context.register(context.obj({ Type: 'Annot', Subtype: 'Link', Rect: rect, Border: [0, 0, 0], A: { Type: 'Action', S: 'URI', URI: PDFString.of(href) } })),
    );
  }
  heading(s: string) {
    this.room(SIZE.h2 * LEADING + 14);
    this.y -= this.tight ? 5 : 8;
    this.text(s.toUpperCase(), { font: this.f.bold, size: SIZE.h2 });
    this.page.drawLine({ start: { x: MARGIN.x, y: this.y }, end: { x: PAGE.w - MARGIN.x, y: this.y }, thickness: 0.75, color: rgb(0, 0, 0) });
    this.y -= 3;
  }
}

export async function renderResumePdf(r: TailoredResume, opts: PageStyle = {}): Promise<{ pdf: Uint8Array; pages: number }> {
  const doc = await PDFDocument.create();
  doc.setTitle(`${r.contact.name} - Resume`);
  doc.setAuthor(r.contact.name);
  doc.setCreator('ApplyPilot');
  doc.setProducer('ApplyPilot');
  const w = new Writer(doc, {
    regular: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
    italic: await doc.embedFont(StandardFonts.HelveticaOblique),
  }, opts);
  const c = r.contact;
  w.text(c.name, { font: w.f.bold, size: SIZE.name, center: true, after: 1 });
  if (c.headline) w.text(c.headline, { size: SIZE.contact + 1, center: true });
  // Broken only between two details, so no line opens with a lone "|".
  const reach: string[] = [];
  for (const part of [c.location, c.availability_note, c.phone, c.email, c.linkedin, c.github, c.website]) {
    if (!part) continue;
    const longer = `${reach.at(-1)} | ${part}`;
    if (reach.length && w.f.regular.widthOfTextAtSize(safe(w.f.regular, longer), SIZE.contact) <= PAGE.w - 2 * MARGIN.x) reach[reach.length - 1] = longer;
    else reach.push(part);
  }
  reach.forEach((l, i) => w.text(l, { size: SIZE.contact, center: true, after: i === reach.length - 1 ? 2 : 0, links: [c.email, c.linkedin, c.github, c.website] }));

  // Each section under the resume's own heading, in its own order (tailoring/layout.ts). A part the resume doesn't
  // have gets no heading. (A tailored resume always has a summary, skills and dates; the person's whole resume,
  // downloaded as it is, may not have them yet.)
  let above = '';
  const heading = (s: string) => {
    // One heading over a paragraph and its bullets, kept as two sections, prints once.
    if (s !== above) w.heading(s);
    above = s;
  };
  const points = (bullets: TailoredResume['experience'][number]['bullets']) => {
    let under: string | undefined;
    for (const b of bullets) {
      if (b.under && b.under !== under) w.text(b.under, { font: w.f.italic, indent: 5 });
      under = b.under;
      w.text(b.text, { indent: 14, bulletGlyph: true });
    }
    w.y -= 3;
  };
  for (const s of pageLayout(r)) {
    const ids = new Set(s.ids ?? []);
    if (s.kind === 'summary') {
      if (!r.summary.text.trim()) continue;
      heading(s.heading);
      w.text(r.summary.text);
    } else if (s.kind === 'skills') {
      const groups = r.skills.filter((g) => ids.has(g.category) && g.items.length);
      if (!groups.length) continue;
      heading(s.heading);
      // A plain list has no category of its own to name.
      if (groups.length === 1 && groups[0]!.category === 'Skills') w.text(groups[0]!.items.join(', '));
      else for (const g of groups) w.text(`${g.category}: ${g.items.join(', ')}`, { boldLead: `${g.category}:` });
    } else if (s.kind === 'experience') {
      const jobs = r.experience.filter((e) => ids.has(e.id));
      if (!jobs.length) continue;
      heading(s.heading);
      for (const e of jobs) {
        w.text(e.title, { font: w.f.bold });
        // Only the dates the resume gives: both, one, or none.
        const dates = e.dates ?? [e.start, e.end].filter(Boolean).map(formatMonth).join(' – ');
        const under = [e.company, e.detail, e.location, dates].filter(Boolean).join(' | ');
        if (under) w.text(under, { font: w.f.italic });
        points(e.bullets);
      }
    } else if (s.kind === 'projects') {
      const projects = r.projects.filter((p) => ids.has(p.id));
      if (!projects.length) continue;
      heading(s.heading);
      for (const p of projects) {
        w.text([p.name, p.url, p.detail].filter(Boolean).join(' | '), { font: w.f.bold, links: [p.url] });
        points(p.bullets);
      }
    } else {
      const lines = (s.lines ?? []).filter((l) => l.text.trim());
      if (!lines.length) continue;
      heading(s.heading);
      // Names stand out; a sentence ("Quinn R. Soil carbon in dry years.") or a labelled fact ("Coursework: ...") does not.
      for (const l of lines) w.text(l.text, l.bullet ? { indent: 14, bulletGlyph: true } : l.text.length > 90 || /[.!]$|^[^|,]{3,30}:\s/.test(l.text) ? {} : { font: w.f.bold });
    }
  }

  const pdf = await doc.save();
  return { pdf, pages: doc.getPageCount() };
}

/** A letter's sides are an inch wide: this much more than the resume's. */
const LETTER_SIDE = 72 - MARGIN.x;

/** The cover letter (tailoring/cover-letter.ts) as a plain one-column letter, same fonts as the resume. */
export async function renderCoverLetterPdf(letter: { text: string }, name: string): Promise<{ pdf: Uint8Array; pages: number }> {
  const doc = await PDFDocument.create();
  doc.setTitle(`${name} - Cover Letter`);
  doc.setAuthor(name);
  doc.setCreator('ApplyPilot');
  doc.setProducer('ApplyPilot');
  const w = new Writer(doc, {
    regular: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
    italic: await doc.embedFont(StandardFonts.HelveticaOblique),
  });
  w.y -= 36;
  for (const block of letter.text.split('\n\n')) {
    for (const line of block.split('\n')) {
      if (line.startsWith('- ')) w.text(line.slice(2), { size: 11, indent: LETTER_SIDE + 14, right: LETTER_SIDE, bulletGlyph: true, after: 2 });
      else w.text(line, { size: 11, indent: LETTER_SIDE, right: LETTER_SIDE });
    }
    w.y -= 11;
  }
  const pdf = await doc.save();
  return { pdf, pages: doc.getPageCount() };
}

/** A file name a recruiter would recognise: First_Last_Resume.pdf (first and last name only; Resume.pdf without one). */
export function resumeFileName(name: string): string {
  const words = plainWords(name).split(/\s+/).filter(Boolean);
  const who = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return `${[...who, 'Resume'].join('_')}.pdf`;
}
