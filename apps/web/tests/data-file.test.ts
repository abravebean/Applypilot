import { afterEach, describe, expect, it, vi } from 'vitest';
import { dataUrl, fetchAgain } from '../src/data-file.ts';
import { LIST_FILES } from '../src/shared.ts';

/** File endings Cloudflare keeps copies of without being told to (its "Default cache behavior" page), among those a page could use. */
const KEPT = /\.(js|css|csv|gz|bin|zip|woff2?|svg|png|ico|webp)(\?|$)/;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('data files under a crowd', () => {
  it('the list has an address Cloudflare keeps, with the data’s version', () => {
    vi.stubGlobal('document', { documentElement: { dataset: { v: 'abc123' } } });
    for (const f of LIST_FILES) {
      expect(dataUrl('/', f)).toMatch(KEPT);
      expect(dataUrl('/', f)).toBe(`/${f}?v=abc123`);
    }
    vi.stubGlobal('document', { documentElement: { dataset: {} } });
    expect(dataUrl('/x/', 'data/a.js')).toBe('/x/data/a.js');
  });

  const answers = (...list: Array<number | Error>) => {
    const f = vi.fn(async () => {
      const a = list.shift()!;
      if (a instanceof Error) throw a;
      return new Response('', { status: a });
    });
    vi.stubGlobal('fetch', f);
    vi.useFakeTimers();
    return f;
  };
  const result = async (p: Promise<Response>) => {
    const settled = p.then((r) => r.status, () => 'failed');
    await vi.runAllTimersAsync();
    return settled;
  };

  it.each([429, 503, new Error('cut off')])('asks once more after %s', async (bad) => {
    const f = answers(bad, 200);
    expect(await result(fetchAgain('/a'))).toBe(200);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('never more than twice, and not at all for a file that isn’t there', async () => {
    const busy = answers(429, 429, 200);
    expect(await result(fetchAgain('/a'))).toBe(429);
    expect(busy).toHaveBeenCalledTimes(2);
    const gone = answers(404, 200);
    expect(await result(fetchAgain('/a'))).toBe(404);
    expect(gone).toHaveBeenCalledTimes(1);
  });
});
