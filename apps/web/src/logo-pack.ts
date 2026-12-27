/**
 * Every company logo in one file, for lists made from a visitor's resume or saved jobs. Asking for one logo at a time
 * would tell the host which companies matched; this file is the same for everybody.
 *
 * Its first 4 bytes are the length of a JSON list `[[name, size], …]`; the pictures follow in that order.
 */
/** The small copy of a saved logo, made by fetch-logos.ts beside it. */
export const smallLogo = (file: string): string => file.replace(/\.\w+$/, '.small.webp');

export function packLogos(files: ReadonlyArray<readonly [name: string, body: Uint8Array]>): Uint8Array {
  const head = new TextEncoder().encode(JSON.stringify(files.map(([name, body]) => [name, body.length])));
  const out = new Uint8Array(4 + head.length + files.reduce((n, [, body]) => n + body.length, 0));
  new DataView(out.buffer).setUint32(0, head.length, true);
  out.set(head, 4);
  let at = 4 + head.length;
  for (const [, body] of files) {
    out.set(body, at);
    at += body.length;
  }
  return out;
}

export function readLogos(pack: Uint8Array<ArrayBuffer>): Map<string, Uint8Array<ArrayBuffer>> {
  const headSize = new DataView(pack.buffer, pack.byteOffset).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(pack.subarray(4, 4 + headSize))) as Array<[string, number]>;
  const found = new Map<string, Uint8Array<ArrayBuffer>>();
  let at = 4 + headSize;
  for (const [name, size] of head) {
    found.set(name, pack.subarray(at, at + size));
    at += size;
  }
  return found;
}
