/**
 * Answers `/d/*` on the site's own address with job files from Cloudflare R2, so pages, the extension and installed add-ons
 * ask for the same address as before. On Cloudflare's free plan a Worker answers 100,000 requests a day and then stops: at two
 * reads each that is 6.2 million a month, under the 10 million R2 gives away, so no crowd can cost money. Anything it can't give comes from GitHub Pages, where the rest of the site is.
 */
import { HEAD_BYTES, sliceOf, whereIs } from './where.ts';

interface Stored {
  etag: string;
  arrayBuffer(): Promise<ArrayBuffer>;
}
export interface Env {
  JOBS: { get(key: string, options: { range: { offset: number; length: number }; onlyIf?: { etagMatches: string } }): Promise<Stored | { etag: string } | null> };
}
interface Later {
  waitUntil(work: Promise<unknown>): void;
}

/** The file's bytes; null when there is no such file. */
export async function readFile(env: Env, path: string): Promise<ArrayBuffer | null> {
  const where = whereIs(path);
  if (!where) return null;
  // A new version can land between the two reads: then the second gives no bytes, and both are done again.
  for (let tries = 0; tries < 2; tries++) {
    const head = await env.JOBS.get(where.key, { range: { offset: 0, length: HEAD_BYTES } });
    if (!head || !('arrayBuffer' in head)) return null;
    const slice = sliceOf(await head.arrayBuffer(), where.at);
    if (!slice) return null;
    const body = await env.JOBS.get(where.key, { range: slice, onlyIf: { etagMatches: head.etag } });
    if (body && 'arrayBuffer' in body) return body.arrayBuffer();
  }
  return null;
}

export default {
  async fetch(request: Request, env: Env, ctx: Later): Promise<Response> {
    const url = new URL(request.url);
    if (!['GET', 'HEAD'].includes(request.method) || !whereIs(url.pathname)) return fetch(request);
    const kept = (globalThis as unknown as { caches: { default: Cache } }).caches.default;
    // Someone's own headers (a range, "only if changed") don't choose what is kept.
    const key = new Request(url.href);
    const have = await kept.match(key);
    const answer = (res: Response) => (request.method === 'HEAD' ? new Response(null, res) : res);
    if (have) return answer(have);
    let file: ArrayBuffer | null = null;
    try {
      file = await readFile(env, url.pathname);
    } catch (e) {
      console.error('R2 did not answer', e);
    }
    if (!file) return fetch(request);
    // As GitHub Pages sends it: ten minutes, readable from anywhere (the extension and the add-on ask from elsewhere).
    const res = new Response(file, { headers: { 'content-type': 'application/gzip', 'cache-control': 'public, max-age=600', 'access-control-allow-origin': '*', 'x-from': 'r2' } });
    ctx.waitUntil(kept.put(key, res.clone()));
    return answer(res);
  },
};
