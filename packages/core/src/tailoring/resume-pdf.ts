import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { pageLayout } from './layout.ts';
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
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatMonth(ym: string): string {
  if (ym === 'present') return 'Present';
  if (/^\d{4}$/.test(ym)) return ym;
  const [y, m] = ym.split('-');
  return `${MONTHS[Number(m) - 1] ?? ''} ${y}`.trim();
}

/** Characters the standard PDF fonts can't draw become their closest plain-text form. */
const REPLACE: Record<string, string> = { '→': '->', '←': '<-', '≤': '<=', '≥': '>=', '≈': '~', ' ': ' ', '​': '' };
function safe(font: PDFFont, s: string): string {
  let out = '';
  for (const ch of s) {
    const r = REPLACE[ch] ?? ch;
    try {
      font.widthOfTextAtSize(r, 10);
      out += r;
    } catch {
      out += ch.normalize('NFKD').replace(/[^\x20-\x7e]/g, '') || '?';
    }
  }
  return out;
}

class Writer {
  page!: PDFPage;
  y = 0;
  private readonly doc: PDFDocument;
  readonly f: { regular: PDFFont; bold: PDFFont; italic: PDFFont };
  constructor(doc: PDFDocument, f: { regular: PDFFont; bold: PDFFont; italic: PDFFont }) {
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
  text(s: string, opts: { font?: PDFFont; size?: number; indent?: number; center?: boolean; bulletGlyph?: boolean; after?: number } = {}) {
    const font = opts.font ?? this.f.regular;
    const size = opts.size ?? SIZE.body;
    const indent = opts.indent ?? 0;
    const width = PAGE.w - 2 * MARGIN.x - indent;
    const words = safe(font, s).split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let line = '';
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (font.widthOfTextAtSize(next, size) <= width || !line) line = next;
      else {
        lines.push(line);
        line = w;
      }
    }
    if (line) lines.push(line);
    const lh = size * LEADING;
    lines.forEach((l, i) => {
      this.room(lh);
      this.y -= lh;
      const x = opts.center ? (PAGE.w - font.widthOfTextAtSize(l, size)) / 2 : MARGIN.x + indent;
      if (opts.bulletGlyph && i === 0) this.page.drawText('•', { x: x - 9, y: this.y + 2, size, font: this.f.regular });
      this.page.drawText(l, { x, y: this.y + 2, size, font, color: rgb(0, 0, 0) });
    });
    this.y -= opts.after ?? 0;
  }
  heading(s: string) {
    this.room(SIZE.h2 * LEADING + 14);
    this.y -= 8;
    this.text(s.toUpperCase(), { font: this.f.bold, size: SIZE.h2 });
    this.page.drawLine({ start: { x: MARGIN.x, y: this.y }, end: { x: PAGE.w - MARGIN.x, y: this.y }, thickness: 0.75, color: rgb(0, 0, 0) });
    this.y -= 3;
  }
}

export async function renderResumePdf(r: TailoredResume): Promise<{ pdf: Uint8Array; pages: number }> {
  const doc = await PDFDocument.create();
  doc.setTitle(`${r.contact.name} - Resume`);
  doc.setAuthor(r.contact.name);
  doc.setCreator('ApplyPilot');
  doc.setProducer('ApplyPilot');
  const w = new Writer(doc, {
    regular: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
    italic: await doc.embedFont(StandardFonts.HelveticaOblique),
  });
  const c = r.contact;
  w.text(c.name, { font: w.f.bold, size: SIZE.name, center: true, after: 1 });
  w.text([c.location, c.availability_note, c.phone, c.email, c.linkedin, c.github, c.website].filter(Boolean).join(' | '), { size: SIZE.contact, center: true, after: 2 });

  // Each section under the resume's own heading, in its own order (tailoring/layout.ts). A part the resume doesn't
  // have gets no heading. (A tailored resume always has a summary, skills and dates; the person's whole resume,
  // downloaded as it is, may not have them yet.)
  for (const s of pageLayout(r)) {
    const ids = new Set(s.ids ?? []);
    if (s.kind === 'summary') {
      if (!r.summary.text.trim()) continue;
      w.heading(s.heading);
      w.text(r.summary.text);
    } else if (s.kind === 'skills') {
      const groups = r.skills.filter((g) => ids.has(g.category) && g.items.length);
      if (!groups.length) continue;
      w.heading(s.heading);
      for (const g of groups) w.text(`${g.category}: ${g.items.join(', ')}`);
    } else if (s.kind === 'experience') {
      const jobs = r.experience.filter((e) => ids.has(e.id));
      if (!jobs.length) continue;
      w.heading(s.heading);
      for (const e of jobs) {
        w.text(e.title, { font: w.f.bold });
        // Only the dates the resume gives: both, one, or none.
        const dates = [e.start, e.end].filter(Boolean).map(formatMonth).join(' – ');
        const under = [e.company, e.location, dates].filter(Boolean).join(' | ');
        if (under) w.text(under, { font: w.f.italic });
        for (const b of e.bullets) w.text(b.text, { indent: 14, bulletGlyph: true });
        w.y -= 3;
      }
    } else if (s.kind === 'projects') {
      const projects = r.projects.filter((p) => ids.has(p.id) && p.bullets.length);
      if (!projects.length) continue;
      w.heading(s.heading);
      for (const p of projects) {
        w.text(p.url ? `${p.name} | ${p.url}` : p.name, { font: w.f.bold });
        for (const b of p.bullets) w.text(b.text, { indent: 14, bulletGlyph: true });
        w.y -= 3;
      }
    } else {
      const lines = (s.lines ?? []).filter((l) => l.text.trim());
      if (!lines.length) continue;
      w.heading(s.heading);
      for (const l of lines) w.text(l.text, l.bullet ? { indent: 14, bulletGlyph: true } : { font: w.f.bold });
    }
  }

  const pdf = await doc.save();
  return { pdf, pages: doc.getPageCount() };
}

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
      if (line.startsWith('- ')) w.text(line.slice(2), { size: 11, indent: 14, bulletGlyph: true, after: 2 });
      else w.text(line, { size: 11 });
    }
    w.y -= 11;
  }
  const pdf = await doc.save();
  return { pdf, pages: doc.getPageCount() };
}

/** A file name a recruiter would recognise: First_Last_Resume.pdf (first and last name only; Resume.pdf without one). */
export function resumeFileName(name: string): string {
  const words = name.normalize('NFKD').replace(/[^A-Za-z0-9 ]/g, '').trim().split(/\s+/).filter(Boolean);
  const who = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return `${[...who, 'Resume'].join('_')}.pdf`;
}
