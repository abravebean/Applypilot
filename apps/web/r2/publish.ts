/**
 * Puts the job files in Cloudflare R2 and the Worker that answers for them on the site's address (worker.ts). Run by
 * jobs-site.yml before the pages go up; when any step fails, the pages don't go up either and the live site stays whole.
 * Uses only what Node and GitHub's runner have (the aws command): no package sees the token.
 *
 * node r2/publish.ts --bundles <folder> --worker <worker.js> --site https://… --sample <three characters>
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const BUCKET = 'applypilot-jobs';
export const WORKER = 'applypilot-job-files';
const API = 'https://api.cloudflare.com/client/v4';

type Fetch = typeof fetch;
export type Cloudflare = <T>(path: string, init?: RequestInit) => Promise<T>;

/** Cloudflare's API: the result, or an error that says which step was refused and why, never the token. */
export function cloudflare(token: string, get: Fetch = fetch): Cloudflare {
  return async <T>(path: string, init: RequestInit = {}) => {
    const res = await get(`${API}${path}`, { ...init, headers: { ...(typeof init.body === 'string' ? { 'Content-Type': 'application/json' } : {}), Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(60_000) });
    const said = (await res.json().catch(() => ({}))) as { success?: boolean; result?: T; errors?: Array<{ code: number; message: string }> };
    if (!res.ok || !said.success) throw Object.assign(new Error(`Cloudflare refused ${init.method ?? 'GET'} ${path.replace(/[0-9a-f]{32}/g, '…')}: ${res.status} ${(said.errors ?? []).map((e) => `${e.code} ${e.message}`).join('; ')}`), { status: res.status });
    return said.result as T;
  };
}

/** The one account and the zone this token is for. */
export async function whose(api: Cloudflare, host: string): Promise<{ account: string; zone: string }> {
  const zones = await api<Array<{ id: string; name: string; account: { id: string } }>>('/zones?per_page=50');
  const zone = zones.find((z) => host === z.name || host.endsWith(`.${z.name}`));
  if (!zone) throw new Error(`The token can't see the zone of ${host}: it needs Zone › Workers Routes › Edit there.`);
  return { account: zone.account.id, zone: zone.id };
}

export async function ensureBucket(api: Cloudflare, account: string): Promise<void> {
  try {
    await api(`/accounts/${account}/r2/buckets/${BUCKET}`);
  } catch (e) {
    if ((e as { status?: number }).status !== 404) throw e;
    await api(`/accounts/${account}/r2/buckets`, { method: 'POST', body: JSON.stringify({ name: BUCKET }) });
  }
}

export async function putWorker(api: Cloudflare, o: { account: string; zone: string; host: string; code: string }): Promise<void> {
  const form = new FormData();
  form.set('metadata', new Blob([JSON.stringify({ main_module: 'worker.js', compatibility_date: '2026-12-01', bindings: [{ type: 'r2_bucket', name: 'JOBS', bucket_name: BUCKET }] })], { type: 'application/json' }));
  form.set('worker.js', new Blob([o.code], { type: 'application/javascript+module' }), 'worker.js');
  await api(`/accounts/${o.account}/workers/scripts/${WORKER}`, { method: 'PUT', body: form });
  const pattern = `${o.host}/d/*`;
  const routes = await api<Array<{ pattern: string; script?: string }>>(`/zones/${o.zone}/workers/routes`);
  const there = routes.find((r) => r.pattern === pattern);
  if (there && there.script !== WORKER) throw new Error(`${pattern} already goes to another Worker.`);
  if (!there) await api(`/zones/${o.zone}/workers/routes`, { method: 'POST', body: JSON.stringify({ pattern, script: WORKER }) });
}

/** The bundles R2 doesn't hold yet as they are (its etag is the file's MD5): only these count as saves. */
export function changed(dir: string, etags: ReadonlyMap<string, string>): string[] {
  return readdirSync(dir).filter((f) => etags.get(`d/${f}`) !== createHash('md5').update(readFileSync(join(dir, f))).digest('hex'));
}

/** Where this month's saves are counted, in the bucket itself. */
const COUNT = 'saves.json';
/** R2 gives 10 GB and a million saves a month away, and Cloudflare has no spending limit for it. Ours stop at half. */
export const MOST = { bytes: 5e9, saves: 500_000 } as const;
export interface Saves {
  month: string;
  saves: number;
}

/**
 * The month's count with this publish in it, or an error when R2 could start to cost money. `size` is what the
 * bucket would hold afterwards.
 */
export function within(before: Saves | null, month: string, saves: number, size: number): Saves {
  if (!(size <= MOST.bytes)) throw new Error(`R2 would hold ${(size / 1e9).toFixed(1)} GB, over our limit of ${MOST.bytes / 1e9} GB (10 are free). Nothing was sent.`);
  const total = (before?.month === month ? before.saves : 0) + saves;
  if (!(total <= MOST.saves)) throw new Error(`R2 would get save number ${total} of ${month}, over our limit of ${MOST.saves} (a million are free). Nothing was sent.`);
  return { month, saves: total };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (name: string) => {
    const at = process.argv.indexOf(name);
    if (at < 0 || !process.argv[at + 1]) throw new Error(`${name} is missing`);
    return process.argv[at + 1]!;
  };
  const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (!token) throw new Error('The secret CLOUDFLARE_API_TOKEN is not set (DEPLOY.md).');
  const [bundles, site] = [arg('--bundles'), arg('--site').replace(/\/$/, '')];
  const host = new URL(site).host;
  const api = cloudflare(token);
  const { account, zone } = await whose(api, host);
  await ensureBucket(api, account);

  // R2's own rule for its S3 address: the token's id, and the SHA-256 of the token.
  const { id } = await api<{ id: string }>('/user/tokens/verify');
  const env = {
    ...process.env,
    CLOUDFLARE_API_TOKEN: '',
    AWS_ACCESS_KEY_ID: id,
    AWS_SECRET_ACCESS_KEY: createHash('sha256').update(token).digest('hex'),
    AWS_DEFAULT_REGION: 'auto',
    AWS_REQUEST_CHECKSUM_CALCULATION: 'when_required',
    AWS_RESPONSE_CHECKSUM_VALIDATION: 'when_required',
  };
  const aws = (...args: string[]) => execFileSync('aws', [...args, '--endpoint-url', `https://${account}.r2.cloudflarestorage.com`], { env, encoding: 'utf8', maxBuffer: 64e6 });
  const listed = JSON.parse(aws('s3api', 'list-objects-v2', '--bucket', BUCKET, '--output', 'json') || '{}') as { Contents?: Array<{ Key: string; ETag: string; Size: number }> };
  const held = new Map((listed.Contents ?? []).map((o) => [o.Key, o]));
  const all = readdirSync(bundles);
  const todo = new Set(changed(bundles, new Map([...held].map(([key, o]) => [key, o.ETag.replaceAll('"', '')]))));
  const size = [...held.values()].filter((o) => !all.includes(o.Key.replace(/^d\//, ''))).reduce((n, o) => n + o.Size, 0) + all.reduce((n, f) => n + statSync(join(bundles, f)).size, 0);
  const counted = held.has(COUNT) ? (JSON.parse(aws('s3', 'cp', `s3://${BUCKET}/${COUNT}`, '-')) as Saves) : null;
  // A few more for the lists and the count itself. Counted before they are sent: a publish that breaks off counts in full.
  const count = within(counted, new Date().toISOString().slice(0, 7), todo.size + 10, size);
  const note = join(tmpdir(), COUNT);
  writeFileSync(note, JSON.stringify(count));
  aws('s3', 'cp', note, `s3://${BUCKET}/${COUNT}`, '--only-show-errors');
  for (const f of all) if (!todo.has(f)) rmSync(join(bundles, f));
  // One piece each, or the etag is no longer the MD5.
  execFileSync('aws', ['configure', 'set', 'default.s3.multipart_threshold', '1GB'], { env });
  if (todo.size) aws('s3', 'cp', bundles, `s3://${BUCKET}/d/`, '--recursive', '--only-show-errors', '--content-type', 'application/octet-stream');
  console.log(`R2: ${todo.size} of ${all.length} bundles were new; ${(size / 1e9).toFixed(2)} GB held, ${count.saves} saves in ${count.month}`);

  await putWorker(api, { account, zone, host, code: readFileSync(arg('--worker'), 'utf8') });
  // The pages without job files may only follow when this address answers from R2.
  const url = `${site}/d/${arg('--sample')}.gz`;
  for (let i = 0; ; i++) {
    const res = await fetch(`${url}?at=${Date.now()}`).catch(() => null);
    await res?.body?.cancel();
    if (res?.ok && res.headers.get('x-from') === 'r2') break;
    if (i === 40) throw new Error(`${url} doesn't answer from R2 (${res?.status ?? 'no answer'}).`);
    await new Promise((r) => setTimeout(r, 5000));
  }
  console.log(`${url} answers from R2`);
}
