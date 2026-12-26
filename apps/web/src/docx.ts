/**
 * Reads the text of a Word (.docx) resume in the browser, with no library: a .docx is a zip file, and its text is
 * in word/document.xml. Paragraphs become lines. What a reader sees but the text doesn't say is kept with them: list
 * points get their mark back, tabs and table cells stay columns, and each line knows its style, so a heading is known
 * by its look.
 */
import { headingOf, isContactHeading, SKILL_GROUP } from '@applypilot/core/onboard/headings.ts';
import { contactLink, withAddress } from '@applypilot/core/onboard/links.ts';
import { leadOf, textLines, type ResumeLine } from '@applypilot/core/onboard/parse-resume.ts';

const u16 = (b: Uint8Array, i: number) => b[i]! | (b[i + 1]! << 8);
const u32 = (b: Uint8Array, i: number) => (u16(b, i) | (u16(b, i + 2) << 16)) >>> 0;

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** One file from a zip, found through the zip's central directory. */
async function unzipOne(zip: Uint8Array, name: string): Promise<Uint8Array | null> {
  // The end-of-central-directory record is in the last 64 KB + 22 bytes.
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65_557); i--) {
    if (u32(zip, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('not a zip file');
  const count = u16(zip, eocd + 10);
  let p = u32(zip, eocd + 16);
  const want = new TextEncoder().encode(name);
  for (let n = 0; n < count && p + 46 <= zip.length; n++) {
    if (u32(zip, p) !== 0x02014b50) break;
    const method = u16(zip, p + 10);
    const size = u32(zip, p + 20);
    const nameLen = u16(zip, p + 28);
    const extra = u16(zip, p + 30);
    const comment = u16(zip, p + 32);
    const local = u32(zip, p + 42);
    const fname = zip.subarray(p + 46, p + 46 + nameLen);
    if (fname.length === want.length && fname.every((c, i) => c === want[i])) {
      const start = local + 30 + u16(zip, local + 26) + u16(zip, local + 28);
      const body = zip.subarray(start, start + size);
      if (method === 0) return body;
      if (method === 8) return inflateRaw(body);
      throw new Error('unsupported compression');
    }
    p += 46 + nameLen + extra + comment;
  }
  return null;
}

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const charOf = (code: number, asWritten: string) => (code <= 0x10ffff ? String.fromCodePoint(code) : asWritten);
const decode = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => (e[0] === '#' ? charOf(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)), m) : (ENT[e] ?? m)));

const attr = (tag: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
/** An on/off property ("<w:b/>", "<w:b w:val="0"/>"). */
const on = (xml: string, name: string) => {
  const tag = new RegExp(`<${name}(?:\\s[^>]*)?/?>`).exec(xml)?.[0];
  return !!tag && !/^(?:0|false|none)$/.test(attr(tag, 'w:val') ?? '');
};

interface Style {
  /** Its paragraphs are list points, though they hold no mark of their own. */
  list: boolean;
  heading?: number;
}

/** What each paragraph style means for reading: a list, a heading, both possibly taken from the style it is based on. */
function stylesOf(xml: string): Map<string, Style> {
  const raw = new Map<string, { list: boolean; heading?: number; from?: string }>();
  for (const m of xml.matchAll(/<w:style\s[^>]*>[\s\S]*?<\/w:style>/g)) {
    const id = attr(m[0].slice(0, m[0].indexOf('>') + 1), 'w:styleId');
    if (!id) continue;
    const named = /<w:name\s+w:val="heading (\d)"/i.exec(m[0])?.[1];
    const outline = /<w:outlineLvl\s+w:val="(\d)"/.exec(m[0])?.[1];
    const heading = named ? Number(named) : outline && Number(outline) < 9 ? Number(outline) + 1 : undefined;
    const from = /<w:basedOn\s+w:val="([^"]*)"/.exec(m[0])?.[1];
    raw.set(id, { list: /<w:numPr>/.test(m[0]), ...(heading ? { heading } : {}), ...(from ? { from } : {}) });
  }
  const out = new Map<string, Style>();
  for (const id of raw.keys()) {
    let list = false;
    let heading: number | undefined;
    for (let at: string | undefined = id, n = 0; at && n < 10; at = raw.get(at)?.from, n++) {
      list ||= raw.get(at)?.list ?? false;
      heading ??= raw.get(at)?.heading;
    }
    out.set(id, { list: list && !heading, ...(heading ? { heading } : {}) });
  }
  return out;
}

/** One paragraph as resume lines: a list point gets its mark back, tabs keep their columns, a line break starts a new line. */
function paragraph(xml: string, styles: ReadonlyMap<string, Style>): ResumeLine[] {
  const props = /<w:pPr>[\s\S]*?<\/w:pPr>/.exec(xml)?.[0] ?? '';
  const styleId = /<w:pStyle\s+w:val="([^"]*)"/.exec(props)?.[1] ?? '';
  const style = styles.get(styleId);
  const num = /<w:numId\s+w:val="(\d+)"/.exec(props)?.[1];
  const list = !style?.heading && (num ? num !== '0' : (style?.list ?? false));
  const runs = xml.slice(xml.indexOf(props) + props.length);
  const words = [...runs.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:(tab|br|cr|noBreakHyphen)(?:\s[^>]*)?\/>/g)]
    .map((m) => (m[2] === 'tab' ? '\t' : m[2] === 'noBreakHyphen' ? '-' : m[2] ? '\n' : decode(m[1]!)))
    .join('');
  // The look of its first words, enough to tell this resume's headings from its other lines.
  const run = [...runs.matchAll(/<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g)].find((m) => /<w:t[\s>]/.test(m[0]))?.[0] ?? '';
  const size = Number(/<w:sz\s+w:val="(\d+)"/.exec(run)?.[1] ?? 0) / 2;
  const look = [styleId, on(run, 'w:b') ? 'b' : '', on(run, 'w:i') ? 'i' : '', on(run, 'w:caps') || on(run, 'w:smallCaps') ? 'c' : '', /<w:color\s+w:val="([^"]*)"/.exec(run)?.[1] ?? ''].join('/');
  const pieces = [...runs.matchAll(/<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g)].map(([r]) => ({ text: [...r.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((m) => decode(m[1]!)).join(''), look: `${on(r, 'w:b')}${on(r, 'w:i')}` }));
  const lead = words.includes('\n') ? undefined : leadOf(pieces);
  return words.split('\n').flatMap((text, i) => {
    const [line] = textLines(list && i === 0 && text.trim() ? `• ${text.trim()}` : text.trim());
    return line ? [{ ...line, x: 0, size, style: look, ...(lead ? { lead } : {}), ...(style?.heading ? { heading: style.heading } : {}) }] : [];
  });
}

/** The pieces directly inside a block of the document: paragraphs, and tables with their rows and cells. */
function blocksOf(xml: string, names: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`<(/?)(w:(?:${names}))(?=[\\s>/])[^>]*?(/?)>`, 'g');
  let depth = 0;
  let start = 0;
  let open = '';
  for (const m of xml.matchAll(re)) {
    if (m[3]) continue;
    if (!m[1]) {
      if (depth === 0) {
        start = m.index;
        open = m[2]!;
      }
      if (m[2] === open) depth++;
    } else if (m[2] === open && --depth === 0) out.push(xml.slice(start, m.index + m[0].length));
  }
  return out;
}

const inside = (xml: string) => xml.slice(xml.indexOf('>') + 1, xml.lastIndexOf('<'));

const OPEN_DATE = /^(?:\p{L}{3,9}\.? \d{4}|\d{1,2}\/\d{2,4}|\d{4})\s*(?:[–—-]|to)$/u;
const END_DATE = /^(?:\p{L}{3,9}\.? \d{4}|\d{1,2}\/\d{2,4}|\d{4}|present|current|now)$/iu;
/** "Mar 2021 –" over "Present" in a narrow cell is one range of dates. */
const datesWhole = (cell: ResumeLine[]): ResumeLine[] => cell.flatMap((l, i) => (OPEN_DATE.test(l.text) && cell[i + 1] && END_DATE.test(cell[i + 1]!.text) ? [{ ...l, text: `${l.text} ${cell[i + 1]!.text}` }] : i && END_DATE.test(l.text) && OPEN_DATE.test(cell[i - 1]!.text) ? [] : [l]));

function blockLines(xml: string, styles: ReadonlyMap<string, Style>): ResumeLine[] {
  return blocksOf(xml, 'p|tbl').flatMap((block) => {
    if (!block.startsWith('<w:tbl')) {
      // Text boxes sit inside a paragraph: their own paragraphs are read after its words.
      const boxes = blocksOf(block, 'txbxContent');
      const own = boxes.reduce((s, b) => s.replace(b, ''), block);
      return [...paragraph(own, styles), ...boxes.flatMap((b) => blockLines(inside(b), styles))];
    }
    const rows = blocksOf(inside(block), 'tr').map((row) => blocksOf(inside(row), 'tc').map((c) => datesWhole(blockLines(inside(c), styles))).filter((c) => c.length));
    // "Networking | Cisco, VPN" in one row says that "Tools | ServiceNow" in another is a group of skills, not a section named Tools.
    const label = (c: ResumeLine[]) => c.length === 1 && c[0]!.text.length <= 40 && !/[,\d]/.test(c[0]!.text);
    const grouped = rows.some((r) => r.length === 2 && label(r[0]!) && !headingOf(r[0]![0]!) && /,/.test(r[1]![0]!.text));
    return rows.flatMap((cells) => {
      // A sidebar, or headings beside their text: one column after the other, contact details without a heading first.
      const isHead = (l: ResumeLine) => !!l.heading || (!!headingOf(l) && !(grouped && SKILL_GROUP.test(l.text)));
      const headed = (c: ResumeLine[]) => c.some(isHead);
      if (cells.length < 2) return cells.flat();
      if (cells.some(headed)) {
        const contact = cells.filter((c) => !headed(c) && c.some((l) => /\S@\S/.test(l.text)));
        const columns = cells.filter((c) => !contact.includes(c));
        // A phone and email on top of a later column, over its first heading, belong with the name in the first one.
        const [main, ...rest] = columns as [ResumeLine[], ...ResumeLine[][]];
        const top = rest.flatMap((c) => (c.slice(0, c.findIndex(isHead)).some((l) => /\S@\S/.test(l.text)) ? c.splice(0, c.findIndex(isHead)) : []));
        const at = main.findIndex(isHead);
        return [...contact.flat(), ...main.slice(0, Math.max(at, 0)), ...top, ...main.slice(Math.max(at, 0)), ...rest.flat()];
      }
      // Dates or a city beside a job: the first lines are one row, and the rest follow it.
      const first = cells.map((c) => c[0]!);
      const texts = first.flatMap((l) => l.cells ?? [l.text]);
      return [{ ...first[0]!, text: texts.join(' '), cells: texts }, ...cells.flatMap((c) => c.slice(1))];
    });
  });
}

/** The document's text as resume lines, top to bottom (empty paragraphs dropped). */
export function docxXmlLines(xml: string, stylesXml = ''): ResumeLine[] {
  // A drawing is written twice, the second time for old versions of Word; deleted text is still in the file.
  // Text moved elsewhere is in the file twice, and hidden text is nothing a reader sees.
  const body = xml.replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, '').replace(/<w:del\s(?:[^>]*[^/>])?>[\s\S]*?<\/w:del>/g, '').replace(/<w:moveFrom\s(?:[^>]*[^/>])?>[\s\S]*?<\/w:moveFrom>/g, '').replace(/<w:r(?:\s[^>]*)?>(?:(?!<\/w:r>)[\s\S])*?<\/w:r>/g, (run) => (on(/<w:rPr>[\s\S]*?<\/w:rPr>/.exec(run)?.[0] ?? '', 'w:vanish') ? '' : run));
  return blockLines(body, stylesOf(stylesXml));
}

const encode = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** A contact link's words with its address in their place ("LinkedIn" at the top of the page), in the document's own text. */
function addressesIn(xml: string, rels: string, sites = true): string {
  const targets = new Map([...rels.matchAll(/<Relationship\s[^>]*>/g)].map(([r]) => [attr(r, 'Id') ?? '', decode(attr(r, 'Target') ?? '')]));
  const put = (part: string, url: string | undefined) => {
    const words = decode([...part.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]!).join(''));
    const now = url && (sites || contactLink(url)?.kind !== 'site') ? withAddress(words, url) : null;
    if (!now) return part;
    let first = true;
    return part.replace(/(<w:t(?:\s[^>]*)?>)[^<]*(<\/w:t>)/g, (_, a: string, b: string) => {
      const text = first ? encode(now) : '';
      first = false;
      return a + text + b;
    });
  };
  return xml
    .replace(/<w:hyperlink\s[^>]*[^/]>[\s\S]*?<\/w:hyperlink>/g, (m) => put(m, targets.get(attr(m.slice(0, m.indexOf('>') + 1), 'r:id') ?? '')))
    // The older way: a field that says HYPERLINK "address", then its words.
    .replace(/<w:instrText(?:\s[^>]*)?>\s*HYPERLINK\s+(?:"|&quot;)([^"&<]*)(?:"|&quot;)[^<]*<\/w:instrText>(?:(?!<w:fldChar\s[^>]*"end")[\s\S])*/g, (m, url: string) => put(m, url));
}
/** "Website" in a job's line is that job's: such a word counts only above the first section, or under "Contact". */
function topAddresses(xml: string, rels: string): string {
  const texts = (p: string) => decode([...p.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]!).join('')).trim();
  const first = [...xml.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)].find(([p]) => headingOf({ text: texts(p) }) !== null && !isContactHeading(texts(p)));
  const end = first?.index ?? xml.length;
  return addressesIn(xml.slice(0, end), rels) + addressesIn(xml.slice(end), rels, false);
}

export async function docxLines(bytes: Uint8Array): Promise<ResumeLine[]> {
  if (u32(bytes, 0) !== 0x04034b50) throw new Error('not a .docx file');
  const text = async (name: string) => {
    const file = await unzipOne(bytes, name);
    return file ? new TextDecoder().decode(file) : '';
  };
  const xml = await text('word/document.xml');
  if (!xml) throw new Error('no document text in this file');
  const styles = await text('word/styles.xml');
  const lines = docxXmlLines(topAddresses(xml, await text('word/_rels/document.xml.rels')), styles);
  // Many templates put the name and contact details in the page header.
  const have = new Set(lines.map((l) => l.text));
  const top: ResumeLine[] = [];
  for (const n of [1, 2, 3]) {
    for (const l of docxXmlLines(addressesIn(await text(`word/header${n}.xml`), await text(`word/_rels/header${n}.xml.rels`)), styles)) {
      if (!have.has(l.text)) top.push(l);
      have.add(l.text);
    }
  }
  // Some put the contact details at the foot of the page instead.
  if (![...top, ...lines].some((l) => /\S@\S/.test(l.text))) {
    for (const n of [1, 2, 3]) {
      const foot = docxXmlLines(addressesIn(await text(`word/footer${n}.xml`), await text(`word/_rels/footer${n}.xml.rels`)), styles);
      if (!foot.some((l) => /\S@\S/.test(l.text))) continue;
      // Right after the name, above the first section.
      const all = [...top, ...lines];
      return [all[0]!, ...foot, ...all.slice(1)];
    }
  }
  return [...top, ...lines];
}
