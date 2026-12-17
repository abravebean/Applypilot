/**
 * Reads the text of a Word (.docx) resume in the browser, with no library: a .docx is a zip file, and its text is
 * in word/document.xml. Paragraphs become lines; formatting is dropped.
 */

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
const decode = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENT[e] ?? m)));

/** The document's paragraphs as plain text lines (empty paragraphs dropped). */
export function docxXmlLines(xml: string): string[] {
  const body = xml.replace(/<w:tab\/>/g, '\t').replace(/<w:br\/>/g, '\n');
  return body
    .split(/<\/w:p>/)
    .map((p) => decode([...p.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|(\t)|(\n)/g)].map((m) => m[1] ?? (m[2] ? ' ' : '\n')).join('')))
    .flatMap((t) => t.split('\n'))
    .map((t) => t.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

export async function docxLines(bytes: Uint8Array): Promise<string[]> {
  if (u32(bytes, 0) !== 0x04034b50) throw new Error('not a .docx file');
  const xml = await unzipOne(bytes, 'word/document.xml');
  if (!xml) throw new Error('no document text in this file');
  return docxXmlLines(new TextDecoder().decode(xml));
}
