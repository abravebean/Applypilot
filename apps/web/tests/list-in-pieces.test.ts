import { describe, expect, it } from 'vitest';
import { packedText, readColumns, type PackedIndex } from '../src/shared.ts';

const file = { v: 2, day: '2026-12-26', companies: ['Café Olé', 'A, "B" [C]\nD'], places: [], skills: [], cols: [['a', 'b'], ['Sôlder, "x"],[', '日本 job'], [1, 2], []] } as unknown as PackedIndex;
const bytes = new TextEncoder().encode(packedText(file));
/** The same bytes as a server might send them: so many at a time, splitting letters and lines anywhere. */
const sent = (all: Uint8Array, size: number) =>
  new Response(new ReadableStream({ start: (c) => { for (let i = 0; i < all.length; i += size) c.enqueue(all.slice(i, i + size)); c.close(); } }));

describe('the list’s files are read a column at a time', () => {
  it('as plain JSON they are the same file', () => expect(JSON.parse(packedText(file))).toEqual(file));
  it.each([1, 3, 7, 64, 1e6])('%i bytes at a time', async (size) => expect(await readColumns(sent(bytes, size))).toEqual(file));
  it('a file on one line is read too', async () => expect(await readColumns(new Response(JSON.stringify(file)))).toEqual(file));
  it.each([1, 3, 20, 60])('one cut off %i bytes early is refused, not shown short', async (less) => {
    await expect(readColumns(sent(bytes.slice(0, bytes.length - less), 16))).rejects.toThrow();
  });
  it('an empty file or an error page is refused', async () => {
    await expect(readColumns(new Response(''))).rejects.toThrow();
    await expect(readColumns(new Response('<!doctype html>\n<p>Sorry</p>\n'))).rejects.toThrow();
  });
});
