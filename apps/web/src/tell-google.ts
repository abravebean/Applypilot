/**
 * Tells Google which job pages are new and which are gone, right after the site is published (jobs-site.yml), through
 * its Indexing API, which is meant for job pages. The sitemap still lists every page; this only gets the newest read sooner.
 *
 * Google takes 200 addresses a day, fewer than the job pages that come and go, so: jobs Google was told about and that
 * have closed go first (people shouldn't land on them), then the newest jobs. What is sent is read from the live site,
 * and each page is opened first, so Google never hears of a page that isn't there, or of a closed one that still is.
 *
 * GOOGLE_INDEXING_KEY=<service account key, JSON> SITE_URL=https://… node apps/web/src/tell-google.ts --state <dir>
 * Without the key it does nothing. Set-up: DEPLOY.md. It prints counts only: the log is public.
 */
import { createSign } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Google's daily limit for a project. More accounts to get around it would lose us the API. */
export const A_DAY = 200;
/** Older postings are left to the sitemap. */
const NEWEST_DAYS = 14;
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const PUBLISH_URL = 'https://indexing.googleapis.com/v3/urlNotifications:publish';

export interface Told {
  /** The day `sent` counts, by Google's clock (its limit starts over at midnight in California). */
  day: string;
  sent: number;
  /** Open jobs Google was told about: address → the day. */
  urls: Record<string, string>;
}
export interface Listed {
  url: string;
  posted: string;
}
export type Notice = { url: string; type: 'URL_UPDATED' | 'URL_DELETED' };
type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** The day and hour in California. */
export function googleClock(now: Date): { day: string; hour: number } {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(now).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

/** How many may go out now: half the day's number at once and the rest hour by hour, so the day's later crawl has some left. */
export const roomNow = (sent: number, hour: number): number => Math.max(0, Math.floor((A_DAY / 2) * (1 + (hour + 1) / 24)) - sent);

const unxml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

export function readSitemap(xml: string): Listed[] {
  return [...xml.matchAll(/<url><loc>([^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?<\/url>/g)].map((m) => ({ url: unxml(m[1]!), posted: m[2] ?? '' }));
}

/** What to say, most useful first: closed jobs, then the newest. */
export function toTell(listed: readonly Listed[], told: Readonly<Record<string, string>>, today: string): Notice[] {
  const open = new Set(listed.map((l) => l.url));
  const oldest = new Date(Date.parse(today) - NEWEST_DAYS * 86_400_000).toISOString().slice(0, 10);
  return [
    ...Object.keys(told).filter((u) => !open.has(u)).map((url) => ({ url, type: 'URL_DELETED' as const })),
    ...listed
      .filter((l) => !Object.hasOwn(told, l.url) && l.posted >= oldest)
      .sort((a, b) => b.posted.localeCompare(a.posted) || a.url.localeCompare(b.url))
      .map(({ url }) => ({ url, type: 'URL_UPDATED' as const })),
  ];
}

/** Does the live page agree? Google shows a job only with a place, or as remote. */
export async function agrees(n: Notice, get: Fetch): Promise<boolean> {
  const res = await get(n.url, { signal: AbortSignal.timeout(20_000) }).catch(() => null);
  if (!res) return false;
  const text = await res.text().catch(() => '');
  if (n.type === 'URL_DELETED') return res.status === 404 || res.status === 410;
  return res.ok && text.includes('"@type":"JobPosting"') && /"jobLocation":|"jobLocationType":"TELECOMMUTE"/.test(text);
}

export async function signIn(keyJson: string, get: Fetch, now = Date.now()): Promise<string> {
  let key: { client_email?: string; private_key?: string };
  try {
    // A key copied from a terminal can have line ends in the middle of its long line; the real ones are written \n.
    key = JSON.parse(keyJson.replace(/[\r\n]/g, ''));
  } catch {
    // The parser's own message can quote the text, and the log is public.
    throw new Error('GOOGLE_INDEXING_KEY is not a whole JSON key file: paste it again, from the first { to the last }.');
  }
  if (!key?.client_email || !key.private_key) throw new Error('GOOGLE_INDEXING_KEY has no client_email or private_key: it must be a service account key.');
  const part = (x: unknown) => Buffer.from(JSON.stringify(x)).toString('base64url');
  const iat = Math.floor(now / 1000);
  const body = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ iss: key.client_email, scope: 'https://www.googleapis.com/auth/indexing', aud: TOKEN_URL, iat, exp: iat + 3600 })}`;
  let signature: string;
  try {
    signature = createSign('RSA-SHA256').update(body).sign(key.private_key, 'base64url');
  } catch {
    throw new Error('The private_key in GOOGLE_INDEXING_KEY is damaged: paste the key file again.');
  }
  const res = await get(TOKEN_URL, { method: 'POST', signal: AbortSignal.timeout(20_000), body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${body}.${signature}` }) });
  const answer = (await res.json().catch(() => ({}))) as { access_token?: string; error?: string };
  if (!res.ok || !answer.access_token) throw new Error(`Google refused the key (${res.status}${answer.error ? `, ${answer.error}` : ''}).`);
  return answer.access_token;
}

export interface Result {
  told: Told;
  added: number;
  removed: number;
  /** Pages that didn't agree with the sitemap (a copy kept by Cloudflare, no place on the job): asked again next time. */
  skipped: number;
  /** Why it stopped early. `broken` needs a person; the day's limit doesn't. */
  stop?: { broken: boolean; why: string };
}

/** `save` is called after every accepted notice, so a run that is cut off doesn't tell Google the same thing twice. */
export async function tellGoogle(o: { listed: readonly Listed[]; told: Told; token: string; get: Fetch; now: Date; save?: (t: Told) => Promise<void> }): Promise<Result> {
  const { day, hour } = googleClock(o.now);
  const told: Told = { day, sent: o.told.day === day ? o.told.sent : 0, urls: { ...o.told.urls } };
  const r: Result = { told, added: 0, removed: 0, skipped: 0 };
  let room = roomNow(told.sent, hour);
  let failed = 0;
  // Opening pages is our own site's traffic: at most three for each notice there is room for.
  for (const n of toTell(o.listed, told.urls, day).slice(0, room * 3)) {
    if (room <= 0) break;
    if (!(await agrees(n, o.get))) {
      r.skipped++;
      continue;
    }
    const res = await o.get(PUBLISH_URL, { method: 'POST', signal: AbortSignal.timeout(20_000), headers: { 'content-type': 'application/json', authorization: `Bearer ${o.token}` }, body: JSON.stringify(n) }).catch(() => null);
    if (res?.ok) {
      failed = 0;
      room--;
      told.sent++;
      if (n.type === 'URL_DELETED') {
        delete told.urls[n.url];
        r.removed++;
      } else {
        told.urls[n.url] = day;
        r.added++;
      }
      await o.save?.(told);
      continue;
    }
    if (res?.status === 429) {
      r.stop = { broken: false, why: "today's limit is used up" };
      break;
    }
    if (res?.status === 401 || res?.status === 403) {
      const reason = ((await res.json().catch(() => null)) as { error?: { message?: string } } | null)?.error?.message ?? '';
      r.stop = { broken: true, why: /disabled|has not been used/i.test(reason) ? 'the Indexing API is not turned on in the Google project' : 'the service account is not an Owner of the site in Search Console' };
      break;
    }
    if (++failed >= 5) {
      r.stop = { broken: true, why: `Google answered ${res ? res.status : 'nothing'} five times in a row` };
      break;
    }
  }
  return r;
}

/** Every job page the live site lists. */
export async function liveJobs(site: string, get: Fetch, at = Date.now()): Promise<Listed[]> {
  const read = async (url: string) => {
    // The query gets past Cloudflare's copy.
    const res = await get(`${url}?at=${at}`, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`${url} answered ${res.status}`);
    return res.text();
  };
  const files = [...(await read(`${site}/sitemap.xml`)).matchAll(/<loc>([^<]*\/sitemap-jobs[^<]*\.xml)<\/loc>/g)].map((m) => unxml(m[1]!));
  const listed = (await Promise.all(files.map(read))).flatMap(readSitemap).filter((l) => l.url.startsWith(`${site}/j/`));
  if (!listed.length) throw new Error('The live sitemap lists no job pages.');
  return listed;
}

async function readTold(file: string): Promise<Told> {
  try {
    const t = JSON.parse(await readFile(file, 'utf8')) as Partial<Told> | null;
    if (typeof t?.day === 'string' && typeof t.sent === 'number' && t.urls && typeof t.urls === 'object') return t as Told;
  } catch {
    // None yet, or not whole: start over. The worst is telling Google of a page twice.
  }
  return { day: '', sent: 0, urls: {} };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const key = process.env.GOOGLE_INDEXING_KEY?.trim();
  const site = process.env.SITE_URL?.replace(/\/$/, '');
  const at = process.argv.indexOf('--state');
  const dir = at > 0 ? process.argv[at + 1]! : '.told-google';
  if (!key || !site) {
    console.log('No GOOGLE_INDEXING_KEY or SITE_URL: Google finds new jobs through the sitemap only. Set-up: DEPLOY.md.');
  } else {
    try {
      const file = join(dir, 'told.json');
      await mkdir(dir, { recursive: true });
      const told = await readTold(file);
      const listed = await liveJobs(site, fetch);
      const r = await tellGoogle({ listed, told, token: await signIn(key, fetch), get: fetch, now: new Date(), save: (t) => writeFile(file, JSON.stringify(t)) });
      console.log(`Told Google: ${r.added} new jobs, ${r.removed} closed ones; ${r.skipped} pages not ready. ${r.told.sent} of ${A_DAY} used today, ${listed.length} job pages live.${r.stop ? ` Stopped: ${r.stop.why}.` : ''}`);
      if (r.stop?.broken) {
        console.log(`::error::Google wasn't told: ${r.stop.why}. See "Telling Google about new jobs" in DEPLOY.md.`);
        process.exitCode = 1;
      }
    } catch (e) {
      console.log(`::error::${e instanceof Error ? e.message : 'Telling Google failed.'}`);
      process.exitCode = 1;
    }
  }
}
