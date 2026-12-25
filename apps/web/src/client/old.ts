/**
 * What a browser from before 2023 lacks to run this site (Safari on an iPhone that stops at iOS 15, mostly), added before
 * any page script runs. Only such a browser asks for this file (`oldNow` in build.ts); a current one never downloads it.
 */
import { inflate, inflateRaw } from 'pako';
import { withLookbehind } from '../old/regexp.ts';

try {
  new RegExp('(?<!a)b');
} catch {
  window.RegExp = withLookbehind(RegExp);
}

if (!window.DecompressionStream) {
  /** Unpacks all at once, when the last piece is in: the files here are small. */
  window.DecompressionStream = class {
    readonly readable: ReadableStream;
    readonly writable: WritableStream;
    constructor(kind: string) {
      const pieces: Uint8Array[] = [];
      const through = new TransformStream<Uint8Array, Uint8Array>({
        transform: (piece) => void pieces.push(piece),
        flush: async (out) => {
          const all = new Uint8Array(await new Blob(pieces as BlobPart[]).arrayBuffer());
          out.enqueue(kind === 'deflate-raw' ? inflateRaw(all) : inflate(all));
        },
      });
      this.readable = through.readable;
      this.writable = through.writable;
    }
  } as unknown as typeof DecompressionStream;
}

// The page starts out saying the browser is too old; from here on it isn't.
document.documentElement.classList.remove('old');
