import { wholeJob, type MayShare } from '../same-text.ts';
import { dataUrl, fetchAgain, fromPack, packOf } from '../shared.ts';

declare global {
  interface Window {
    askedEarly?: { url: string; answer: Promise<Response> };
  }
}

/** The answer early.ts, or the home page itself, already asked for, once; any other file, or a second look, is a new request. */
export function askedEarly(url: string): Promise<Response> {
  const early = window.askedEarly;
  delete window.askedEarly;
  return early?.url === url ? early.answer : fetch(url);
}

/**
 * What a pack holds under `key`, or null. A copy kept by the browser or by Cloudflare can be older than the list that
 * linked here, so a job missing from it is looked for once in this version of the site's data before it is called closed.
 */
export async function readPack<T>(base: string, file: string, key: string): Promise<T | null> {
  const read = async (res: Response) => {
    if (!res.ok && res.status !== 404) throw new Error(String(res.status));
    return res.ok ? fromPack<T>(res, key) : null;
  };
  return (await read(await fetchAgain(base + file, {}, askedEarly))) ?? read(await fetchAgain(dataUrl(base, file)));
}

/** A job from its file, with its whole text also when that is kept under another job. */
export const readJob = async <T extends MayShare>(base: string, id: string): Promise<T | null> =>
  wholeJob(await readPack<T>(base, packOf(id), id), async (other, fresh) => {
    if (!fresh) return readPack<T>(base, packOf(other), other);
    const res = await fetchAgain(dataUrl(base, packOf(other)));
    return res.ok ? fromPack<T>(res, other) : null;
  });
