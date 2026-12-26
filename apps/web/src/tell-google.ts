/**
 * Tells Google which job pages are new and which are gone, right after the site is published (jobs-site.yml), through
 * its Indexing API, which is meant for job pages. The sitemap still lists every page; this only gets the newest read sooner.
 *
 * Google takes 200 addresses a day, fewer than the job pages that come and go, so: jobs Google was told about and that
 * have closed go first (people shouldn't land on them), then the newest jobs. What is sent is read from the live site,
 * and each page is opened first, so Google never hears of a page that isn't there, or of a closed one that still is.
 *
 * GOOGLE_PROVIDER=… GOOGLE_ACCOUNT=… SITE_URL=https://… node apps/web/src/tell-google.ts --state <dir>
 * It works only in a GitHub run on main; without the settings it does nothing. Set-up: DEPLOY.md. It prints counts only: the log is public.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Google's daily limit for a project. More accounts to get around it would lose us the API. */
export const A_DAY = 200;
/** Older postings are left to the sitemap. */
const NEWEST_DAYS = 14;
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

/** What GitHub and Google need to know about each other (scripts/google-setup.sh prints the last two; none is secret). */
export interface Pass {
  /** GitHub gives a run these two when its job has `id-token: write`. */
  askUrl: string;
  askToken: string;
  provider: string;
  account: string;
}

/**
 * Signs in without a key: GitHub writes a note that says which repository and branch this run is, Google checks it and
 * swaps it for a pass, and that pass gets an hour as the service account, for the one thing asked.
 */
export async function signIn(p: Pass, get: Fetch, use: 'indexing' | 'siteverification' = 'indexing'): Promise<string> {
  const step = async (what: string, field: string, url: string, init: RequestInit): Promise<string> => {
    const res = await get(url, { ...init, signal: AbortSignal.timeout(20_000) });
    const answer = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    const value = answer?.[field];
    // Never the answer itself: the log is public.
    if (!res.ok || typeof value !== 'string') throw new Error(`Signing in to Google failed: ${what} (${res.status}).`);
    return value;
  };
  const post = (body: unknown, token?: string): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  const note = await step('GitHub gave no note about this run', 'value', `${p.askUrl}&audience=${encodeURIComponent(`https://iam.googleapis.com/${p.provider}`)}`, { headers: { authorization: `Bearer ${p.askToken}` } });
  const pass = await step("Google didn't accept GitHub's note", 'access_token', 'https://sts.googleapis.com/v1/token', post({
    grantType: 'urn:ietf:params:oauth:grant-type:token-exchange',
    audience: `//iam.googleapis.com/${p.provider}`,
    scope: 'https://www.googleapis.com/auth/cloud-platform',
    requestedTokenType: 'urn:ietf:params:oauth:token-type:access_token',
    subjectTokenType: 'urn:ietf:params:oauth:token-type:jwt',
    subjectToken: note,
  }));
  return step("this repository may not use the service account", 'accessToken', `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${p.account}:generateAccessToken`, post({ scope: [`https://www.googleapis.com/auth/${use}`] }, pass));
}

export interface Result {
  told: Told;
  added: number;
  removed: number;
  /** Pages that didn't agree with the sitemap (a copy kept by Cloudflare, no place on the job): asked again next time. */
  skipped: number;
  /** Why it stopped early. `broken` needs a person; the day's limit doesn't. */
  stop?: { broken: boolean; why: string; notOwner?: boolean };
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
      const off = /disabled|has not been used/i.test(reason);
      r.stop = { broken: true, notOwner: !off, why: off ? 'the Indexing API is not turned on in the Google project' : 'the service account is not an Owner of the site' };
      break;
    }
    if (++failed >= 5) {
      r.stop = { broken: true, why: `Google answered ${res ? res.status : 'nothing'} five times in a row` };
      break;
    }
  }
  return r;
}

/**
 * Makes the service account an Owner of the site, which Google asks of whoever tells it about pages. Search Console can't add
 * such an account ("email not found"), so it proves it itself, with the file google….html in apps/web/static.
 */
export async function proveOwner(site: string, token: string, get: Fetch): Promise<boolean> {
  const res = await get('https://www.googleapis.com/siteVerification/v1/webResource?verificationMethod=FILE', {
    method: 'POST',
    signal: AbortSignal.timeout(60_000),
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ site: { type: 'SITE', identifier: `${site}/` } }),
  }).catch(() => null);
  console.log(`Proving to Google that the site is ours: ${res?.ok ? 'done' : `refused (${res?.status ?? 'no answer'})`}.`);
  return !!res?.ok;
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
  const { GOOGLE_PROVIDER: provider, GOOGLE_ACCOUNT: account, ACTIONS_ID_TOKEN_REQUEST_URL: askUrl, ACTIONS_ID_TOKEN_REQUEST_TOKEN: askToken } = process.env;
  const site = process.env.SITE_URL?.replace(/\/$/, '');
  const at = process.argv.indexOf('--state');
  const dir = at > 0 ? process.argv[at + 1]! : '.told-google';
  if (!provider || !account || !askUrl || !askToken || !site) {
    console.log('Not set up here: Google finds new jobs through the sitemap only. Set-up: DEPLOY.md.');
  } else {
    try {
      const file = join(dir, 'told.json');
      await mkdir(dir, { recursive: true });
      const told = await readTold(file);
      const listed = await liveJobs(site, fetch);
      const us = { askUrl, askToken, provider, account };
      const token = await signIn(us, fetch);
      const tell = (from: Told) => tellGoogle({ listed, told: from, token, get: fetch, now: new Date(), save: (t) => writeFile(file, JSON.stringify(t)) });
      let r = await tell(told);
      // The first time ever, or after Google lost sight of the file. Google can take a few seconds to believe it everywhere.
      if (r.stop?.notOwner && (await proveOwner(site, await signIn(us, fetch, 'siteverification'), fetch))) {
        for (let i = 0; i < 4 && r.stop?.notOwner; i++) {
          await new Promise((done) => setTimeout(done, 15_000));
          r = await tell(r.told);
        }
      }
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
