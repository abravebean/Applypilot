import { PDFDocument, PDFString, StandardFonts } from 'pdf-lib';
import { getDocumentProxy } from 'unpdf';
import { describe, expect, it } from 'vitest';
import { withAddress } from '../src/onboard/links.ts';
import { parseResume, pdfLines, textLines } from '../src/onboard/parse-resume.ts';
import { hrefOf, renderResumePdf } from '../src/tailoring/resume-pdf.ts';
import type { TailoredResume } from '../src/tailoring/types.ts';
import { fromMaster } from '../src/tailoring/validator.ts';

const LINKEDIN = 'https://www.linkedin.com/in/maya-torres-12ab/';

/** A one-page resume whose words carry links: [text, x, y, url?]. */
async function linkedPdf(words: Array<[string, number, number, string?]>): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([612, 792]);
  for (const [text, x, y, url] of words) {
    const size = y > 740 ? 18 : 10;
    page.drawText(text, { x, y, size, font });
    if (url) page.node.addAnnot(doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [x, y - 2, x + Math.max(12, font.widthOfTextAtSize(text, size)), y + size], A: { S: 'URI', URI: PDFString.of(url) } })));
  }
  return doc.save();
}
const BODY: Array<[string, number, number, string?]> = [
  ['EXPERIENCE', 40, 690],
  ['QA Tester | Acme Co | Oakland, CA | Jan 2021 - Present', 40, 675],
  ['• Tested the', 50, 660],
  ['website', 110, 660, 'https://acme.example.com'],
  ['PROJECTS', 40, 640],
  ['Bug Tracker |', 40, 625],
  ['GitHub', 110, 625, 'https://github.com/mayat/bugs'],
  ['• Built it in Python', 50, 610],
];

describe('links on a resume', () => {
  it('a word that links to a profile, an email or a site is read as its address', async () => {
    const pdf = await linkedPdf([['Maya Torres', 40, 750], ['Oakland, CA | (510) 555-0142 |', 40, 730], ['Email', 190, 730, 'mailto:maya@example.com'], ['LinkedIn', 230, 730, LINKEDIN], ['GitHub', 290, 730, 'https://github.com/mayat'], ['Portfolio', 340, 730, 'https://mayatorres.dev/'], ...BODY]);
    const { master } = parseResume(await pdfLines(pdf));
    expect(master.contact).toMatchObject({ name: 'Maya Torres', location: 'Oakland, CA', email: 'maya@example.com', linkedin: 'linkedin.com/in/maya-torres-12ab', github: 'github.com/mayat', website: 'mayatorres.dev' });
    // A link in the work itself stays the word it is.
    expect(master.experience[0]!.bullets[0]!.text).toBe('Tested the website');
  });

  it('an icon that links to a profile is read too', async () => {
    const pdf = await linkedPdf([['Maya Torres', 40, 750], ['Oakland, CA | (510) 555-0142 | maya@example.com', 40, 730], ['', 300, 730, LINKEDIN], ...BODY]);
    const { master } = parseResume(await pdfLines(pdf));
    expect(master.contact).toMatchObject({ name: 'Maya Torres', email: 'maya@example.com', linkedin: 'linkedin.com/in/maya-torres-12ab' });
  });

  it('leaves words that name something else', () => {
    expect(withAddress('LinkedIn', 'https://www.linkedin.com/company/acme')).toBeNull();
    expect(withAddress('GitHub', 'https://github.com/mayat/bugs')).toBeNull();
    expect(withAddress('Maya Torres', LINKEDIN)).toBeNull();
    expect(withAddress('Email: maya@example.com', 'mailto:old@example.com')).toBeNull();
    expect(withAddress('maya-torres-12ab', LINKEDIN)).toBe('linkedin.com/in/maya-torres-12ab');
  });

  it('the resume made here has addresses to click, and no line that opens with "|"', async () => {
    const m = parseResume(textLines('Maya Torres\nOakland, CA | (510) 555-0142 | maya.torres.example@example.com | linkedin.com/in/maya-torres-quality-engineer | github.com/mayatorres-example | mayatorres.dev\n\nSUMMARY\nTester of web shops.\n\nEXPERIENCE\nQA Tester | Acme Co | Oakland, CA | Jan 2021 - Present\n- Wrote 40 cases')).master;
    const r: TailoredResume = { ...fromMaster(m), projects: [{ id: 'p', name: 'Bug Tracker', url: 'github.com/mayat/bugs', bullets: [] }] };
    const { pdf } = await renderResumePdf(r);
    const page = await (await getDocumentProxy(new Uint8Array(pdf))).getPage(1);
    expect((await page.getAnnotations()).map((a: { url?: string }) => a.url)).toEqual(['mailto:maya.torres.example@example.com', 'https://linkedin.com/in/maya-torres-quality-engineer', 'https://github.com/mayatorres-example', 'https://mayatorres.dev/', 'https://github.com/mayat/bugs']);
    expect((await pdfLines(pdf)).filter((l) => /^\||\|$/.test(l.text))).toEqual([]);
  });

  it('only an address becomes a link', () => {
    expect(hrefOf('ask me')).toBeNull();
    expect(hrefOf('javascript:alert(1)')).toBeNull();
    expect(hrefOf('github.com/a/b_(c)')).toBe('https://github.com/a/b_%28c%29');
  });
});
