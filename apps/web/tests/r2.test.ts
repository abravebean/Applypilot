import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeBundles } from '../r2/bundle.ts';
import { BUCKET, changed, cloudflare, ensureBucket, MOST, putWorker, whose, within, WORKER } from '../r2/publish.ts';
import { whereIs } from '../r2/where.ts';
import worker, { type Env } from '../r2/worker.ts';

const names = ['000', '00a', '00z', '0a0', 'zz9', 'zzz'];
const made = (version = '') => {
  const dir = mkdtempSync(join(tmpdir(), 'r2-'));
  mkdirSync(join(dir, 'd'));
  for (const n of names) writeFileSync(join(dir, 'd', `${n}.gz`), gzipSync(`{"job${n}":"Line Cook ${n}${version}"}`));
  writeFileSync(join(dir, 'd', 'old.json'), '{}');
  return { said: writeBundles(join(dir, 'd'), join(dir, 'out')), out: join(dir, 'out') };
};

/** R2 as the Worker sees it. `between` runs after each read. */
function bucket(dir: string, between = () => {}) {
  let from = dir;
  const JOBS: Env['JOBS'] = {
    get: async (key, { range, onlyIf }) => {
      const name = key.replace('d/', '');
      if (!readdirSync(from).includes(name)) return null;
      const etag = from;
      if (onlyIf && onlyIf.etagMatches !== etag) return { etag };
      const bytes = readFileSync(join(from, name)).subarray(range.offset, range.offset + range.length);
      between();
      return { etag, arrayBuffer: async () => new Uint8Array(bytes).buffer };
    },
  };
  return { env: { JOBS }, swap: (to: string) => (from = to) };
}

const kept = new Map<string, Response>();
const site = 'https://applypilot.example.test';
const pages = vi.fn(async () => new Response('from Pages', { status: 404 }));
const ask = async (env: Env, path: string, init?: RequestInit) => {
  const work: Promise<unknown>[] = [];
  const res = await worker.fetch(new Request(site + path, init), env, { waitUntil: (w) => void work.push(w) });
  await Promise.all(work);
  return res;
};
const text = async (res: Response) => gunzipSync(await res.arrayBuffer()).toString();

describe('job files in Cloudflare R2', () => {
  beforeEach(() => {
    kept.clear();
    pages.mockClear();
    vi.stubGlobal('fetch', pages);
    vi.stubGlobal('caches', { default: { match: async (r: Request) => kept.get(r.url)?.clone(), put: async (r: Request, res: Response) => void kept.set(r.url, res) } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('gives every file back byte for byte, at the address it always had', async () => {
    const { said, out } = made();
    expect(said).toMatchObject({ files: 6, bundles: 3 });
    const { env } = bucket(out);
    for (const n of names) {
      const res = await ask(env, `/d/${n}.gz?v=1`);
      expect(await text(res)).toBe(`{"job${n}":"Line Cook ${n}"}`);
      expect(res.headers.get('access-control-allow-origin')).toBe('*');
      expect(res.headers.get('content-encoding')).toBeNull();
    }
    expect(pages).not.toHaveBeenCalled();
  });

  it('leaves what it does not have, and other files, to GitHub Pages', async () => {
    const { env } = bucket(made().out);
    for (const path of ['/d/001.gz', '/d/abc.gz', '/d/old.json', '/d/..%2fx.gz', '/d/ABC.gz']) expect(await (await ask(env, path)).text()).toBe('from Pages');
    expect(pages).toHaveBeenCalledTimes(5);
    expect((await ask(env, '/d/000.gz', { method: 'HEAD' })).status).toBe(200);
    expect(whereIs('/data/list.js')).toBeNull();
  });

  it('asks GitHub Pages when R2 is down', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const env = { JOBS: { get: async () => Promise.reject(new Error('down')) } } as Env;
    expect(await (await ask(env, '/d/000.gz')).text()).toBe('from Pages');
    expect(kept.size).toBe(0);
  });

  it('never mixes two versions when a new one lands between its reads', async () => {
    const [old, fresh] = [made(), made(' of the new list, with a longer text')];
    let swapped = false;
    const b = bucket(old.out, () => {
      if (!swapped) b.swap(fresh.out);
      swapped = true;
    });
    expect(await text(await ask(b.env, '/d/00z.gz'))).toBe('{"job00z":"Line Cook 00z of the new list, with a longer text"}');
  });

  it('reads R2 once for a file many people open', async () => {
    const get = vi.fn(bucket(made().out).env.JOBS.get);
    await ask({ JOBS: { get } }, '/d/000.gz');
    await ask({ JOBS: { get } }, '/d/000.gz');
    expect(get).toHaveBeenCalledTimes(2); // its head and its bytes, for the first visitor only
  });
});

describe('putting them there', () => {
  const zone = { id: 'z1', name: 'example.test', account: { id: 'a1' } };
  /** Cloudflare's API with these answers; `asked` holds each call. */
  const api = (answers: Record<string, unknown>) => {
    const asked: string[] = [];
    const get = (async (url: string | URL | Request, init?: RequestInit) => {
      const call = `${init?.method ?? 'GET'} ${String(url).replace('https://api.cloudflare.com/client/v4', '')}`;
      asked.push(call);
      return call in answers ? Response.json({ success: true, result: answers[call] }) : Response.json({ success: false, errors: [{ code: 10006, message: 'not found' }] }, { status: 404 });
    }) as typeof fetch;
    return { asked, call: cloudflare('secret-token', get) };
  };

  it('finds the account and zone, and makes the bucket and the route only when they are missing', async () => {
    const first = api({ 'GET /zones?per_page=50': [zone], 'POST /accounts/a1/r2/buckets': {}, [`PUT /accounts/a1/workers/scripts/${WORKER}`]: {}, 'GET /zones/z1/workers/routes': [], 'POST /zones/z1/workers/routes': {} });
    expect(await whose(first.call, 'jobs.example.test')).toEqual({ account: 'a1', zone: 'z1' });
    await ensureBucket(first.call, 'a1');
    await putWorker(first.call, { account: 'a1', zone: 'z1', host: 'jobs.example.test', code: 'export default {}' });
    expect(first.asked.filter((a) => a.startsWith('POST'))).toHaveLength(2);

    const again = api({ [`GET /accounts/a1/r2/buckets/${BUCKET}`]: {}, [`PUT /accounts/a1/workers/scripts/${WORKER}`]: {}, 'GET /zones/z1/workers/routes': [{ pattern: 'jobs.example.test/d/*', script: WORKER }] });
    await ensureBucket(again.call, 'a1');
    await putWorker(again.call, { account: 'a1', zone: 'z1', host: 'jobs.example.test', code: 'export default {}' });
    expect(again.asked.filter((a) => a.startsWith('POST'))).toHaveLength(0);
  });

  it('says what was refused, and never the token', async () => {
    const said = await api({}).call('/zones?per_page=50').catch((e: Error) => e.message);
    expect(said).toBe('Cloudflare refused GET /zones?per_page=50: 404 10006 not found');
    await expect(whose(api({ 'GET /zones?per_page=50': [zone] }).call, 'other.test')).rejects.toThrow('Workers Routes');
  });

  it('sends only the bundles that changed', () => {
    const { out } = made();
    const md5 = (f: string) => createHash('md5').update(readFileSync(join(out, f))).digest('hex');
    expect(changed(out, new Map())).toHaveLength(3);
    expect(changed(out, new Map([['d/00.bin', md5('00.bin')], ['d/zz.bin', 'older']])).sort()).toEqual(['0a.bin', 'zz.bin']);
  });

  it('refuses before anything could cost money', () => {
    expect(within(null, '2027-01', 1300, 8e8)).toEqual({ month: '2027-01', saves: 1300 });
    expect(within({ month: '2027-01', saves: 1300 }, '2027-01', 1300, 8e8).saves).toBe(2600);
    expect(within({ month: '2026-12', saves: MOST.saves }, '2027-01', 1300, 8e8).saves).toBe(1300);
    expect(() => within({ month: '2027-01', saves: MOST.saves - 1000 }, '2027-01', 1300, 8e8)).toThrow('Nothing was sent');
    expect(() => within(null, '2027-01', 1300, MOST.bytes + 1)).toThrow('Nothing was sent');
    expect(() => within({ month: '2027-01' } as never, '2027-01', 1300, 8e8)).toThrow('Nothing was sent');
  });
});
