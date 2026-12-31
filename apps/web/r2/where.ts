/** Where a job file stands in its bundle (bundle.ts). Shared by the build and the Worker. */
export const THIRD = '0123456789abcdefghijklmnopqrstuvwxyz';
export const HEAD_BYTES = THIRD.length * 4;

/** The bundle and the place in it of `/d/abc.gz`; null for any other address. */
export function whereIs(path: string): { key: string; at: number } | null {
  const m = /^\/d\/([0-9a-z]{2})([0-9a-z])\.gz$/.exec(path);
  return m && { key: `d/${m[1]}.bin`, at: THIRD.indexOf(m[2]!) };
}

/** Offset and length of the file at that place; null when there is none. */
export function sliceOf(head: ArrayBuffer, at: number): { offset: number; length: number } | null {
  const lengths = new DataView(head);
  let offset = HEAD_BYTES;
  for (let i = 0; i < at; i++) offset += lengths.getUint32(i * 4);
  const length = lengths.getUint32(at * 4);
  return length ? { offset, length } : null;
}
