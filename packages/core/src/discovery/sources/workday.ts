import type { Employer } from '../../config/schema.ts';
import { HttpError } from '../http.ts';
import { htmlToText } from '../normalize.ts';
import { Robots } from '../robots.ts';
import type { RawJob, SourceContext } from '../types.ts';

/**
 * A company's public Workday career site, read the way its own job search page reads it (the `/wday/cxs/` JSON
 * the page itself calls). The nightly crawler can't always do this (Workday's shared edge rate-limits GitHub's
 * runners), so the browser extension reads the sites a person names, from their own browser, slowly: robots.txt
 * first, a search by their own titles, a few pages, and the full text only of jobs whose titles fit, a few per
 * read. Applying on Workday needs the person's own candidate account, so nothing here goes past the job pages.
 */
export interface WorkdaySite {
  host: string;
  tenant: string;
  site: string;
}

export const WORKDAY_PAGE = 20;
/** List pages per search term; Workday sorts by relevance, so later pages rarely fit. */
export const WORKDAY_PAGES_PER_TERM = 3;
export const WORKDAY_MAX_TERMS = 4;
/** New jobs whose full text is read per company per read; the rest wait for the next one. */
export const WORKDAY_MAX_DETAILS = 15;

const LOCALE = '(?:[a-z]{2}-[a-z]{2}/)?';
const SITE = '([a-z0-9_-]{1,80})';
const JOBS_HOST = new RegExp(`^https://([a-z0-9-]{1,63})\\.(wd\\d{1,3})\\.myworkdayjobs\\.com/${LOCALE}${SITE}(?:[/?#]|$)`, 'i');
const SITE_HOST = new RegExp(`^https://(wd\\d{1,3})\\.myworkdaysite\\.com/${LOCALE}recruiting/([a-z0-9-]{1,63})/${SITE}(?:[/?#]|$)`, 'i');

/** "https://acme.wd5.myworkdayjobs.com/en-US/External/job/..." → its site, or null for anything else. */
export function parseWorkdayUrl(url: string): WorkdaySite | null {
  const text = url.trim();
  let m = JOBS_HOST.exec(text);
  if (m && !/^(wday|job|details)$/i.test(m[3]!)) return { host: `${m[1]!.toLowerCase()}.${m[2]!.toLowerCase()}.myworkdayjobs.com`, tenant: m[1]!.toLowerCase(), site: m[3]! };
  m = SITE_HOST.exec(text);
  if (m) return { host: `${m[1]!.toLowerCase()}.myworkdaysite.com`, tenant: m[2]!.toLowerCase(), site: m[3]! };
  return null;
}

/** The stored site is checked again before any request is built from it. */
export function isWorkdaySite(w: unknown): w is WorkdaySite {
  const x = w as WorkdaySite | null;
  return (
    typeof x?.host === 'string' &&
    typeof x.tenant === 'string' &&
    typeof x.site === 'string' &&
    /^([a-z0-9-]{1,63}\.wd\d{1,3}\.myworkdayjobs\.com|wd\d{1,3}\.myworkdaysite\.com)$/.test(x.host) &&
    /^[a-z0-9-]{1,63}$/.test(x.tenant) &&
    /^[A-Za-z0-9_-]{1,80}$/.test(x.site)
  );
}

const apiBase = (w: WorkdaySite) => `https://${w.host}/wday/cxs/${encodeURIComponent(w.tenant)}/${encodeURIComponent(w.site)}`;
const publicBase = (w: WorkdaySite) => (w.host.endsWith('.myworkdaysite.com') ? `https://${w.host}/recruiting/${w.tenant}/${w.site}` : `https://${w.host}/${w.site}`);

/** "Posted Today", "Posted Yesterday", "Posted 3 Days Ago", "Posted 30+ Days Ago" → a date, or null. */
export function workdayPostedOn(text: string | undefined, now: Date): string | null {
  if (!text) return null;
  const day = (n: number) => new Date(now.getTime() - n * 86_400_000).toISOString().slice(0, 10);
  if (/today/i.test(text)) return day(0);
  if (/yesterday/i.test(text)) return day(1);
  const m = /(\d+)(\+)?\s*days?\s*ago/i.exec(text);
  if (!m) return null;
  // "30+ days" only says "a month or more": keep it unknown rather than invent a date.
  return m[2] ? null : day(Number(m[1]));
}

interface ListPage {
  total?: number;
  jobPostings?: Array<{ title?: string; externalPath?: string; locationsText?: string; postedOn?: string }>;
}
interface Detail {
  jobPostingInfo?: { title?: string; jobDescription?: string; location?: string; additionalLocations?: string[]; startDate?: string; externalUrl?: string; remoteType?: string };
}

export interface WorkdayRead {
  jobs: RawJob[];
  /** False when a page cap or the detail cap stopped the read: jobs not seen this time may still be open. */
  complete: boolean;
}

export interface WorkdayOptions {
  now: Date;
  /** What an earlier read already got for a job (by sourceJobId), so its page isn't fetched again. */
  known?: (sourceJobId: string) => Pick<RawJob, 'descriptionText' | 'locations' | 'postedAt'> | undefined;
}

export async function readWorkday(employer: Employer, ctx: SourceContext, opts: WorkdayOptions): Promise<WorkdayRead> {
  const w = employer.workday;
  if (!isWorkdaySite(w)) {
    throw new Error(`${employer.name}: not a Workday career site`);
  }
  const api = apiBase(w);
  const robots = new Robots({}, opts.now.toISOString().slice(0, 10), async (url) => {
    try {
      const res = await ctx.http.request(url, { headers: { Accept: 'text/plain' } });
      return { status: res.status, text: await res.text() };
    } catch (err) {
      // No robots.txt (4xx) allows everything; a busy or broken one (429, 5xx) keeps us away.
      if (err instanceof HttpError) return { status: err.status, text: '' };
      throw err;
    }
  });
  const verdict = await robots.check(`${api}/jobs`).catch(() => 'unreachable' as const);
  if (verdict === 'disallowed') throw new Error(`${w.host}'s robots.txt asks bots not to read its job list`);
  if (verdict === 'unreachable') throw new Error(`couldn't read ${w.host}'s robots.txt; try again later`);

  let complete = true;
  const seen = new Map<string, { title: string; externalPath: string; locationsText?: string; postedOn?: string }>();
  const terms = ctx.searchTerms.map((t) => t.trim()).filter(Boolean).slice(0, WORKDAY_MAX_TERMS);
  if (ctx.searchTerms.length > terms.length) complete = false;
  for (const searchText of terms.length ? terms : ['']) {
    let total = Infinity;
    let page = 0;
    for (; page < WORKDAY_PAGES_PER_TERM; page++) {
      const data = await ctx.http.postJson<ListPage>(`${api}/jobs`, { appliedFacets: {}, limit: WORKDAY_PAGE, offset: page * WORKDAY_PAGE, searchText });
      const list = Array.isArray(data.jobPostings) ? data.jobPostings : [];
      // Workday reports the total on the first page only (later pages may say 0).
      if (page === 0 && typeof data.total === 'number' && data.total > 0) total = data.total;
      for (const p of list) if (typeof p.title === 'string' && typeof p.externalPath === 'string' && p.externalPath.startsWith('/')) seen.set(p.externalPath, p as never);
      if (list.length < WORKDAY_PAGE || (page + 1) * WORKDAY_PAGE >= total) break;
    }
    if (page === WORKDAY_PAGES_PER_TERM) complete = false;
  }

  const jobs: RawJob[] = [];
  let opened = 0;
  for (const p of seen.values()) {
    if (!ctx.titleLooksRelevant(p.title)) continue;
    const sourceJobId = `${w.tenant}/${w.site}${p.externalPath}`;
    const listingUrl = `${publicBase(w)}${p.externalPath}`;
    const known = opts.known?.(sourceJobId);
    if (known) {
      jobs.push({ source: 'workday', sourceJobId, company: employer.name, title: p.title, ...known, listingUrl, applyUrl: listingUrl, ats: 'workday' });
      continue;
    }
    let info: NonNullable<Detail['jobPostingInfo']>;
    if (opened >= WORKDAY_MAX_DETAILS) {
      complete = false;
      continue;
    }
    opened++;
    info = (await ctx.http.json<Detail>(`${api}${p.externalPath}`)).jobPostingInfo ?? {};
    const listed = p.locationsText && !/^\d+\s+locations?$/i.test(p.locationsText) ? [p.locationsText] : [];
    const locations = [info.location, ...(Array.isArray(info.additionalLocations) ? info.additionalLocations : [])].filter((l): l is string => typeof l === 'string' && l.trim() !== '');
    jobs.push({
      source: 'workday',
      sourceJobId,
      company: employer.name,
      title: p.title,
      locations: locations.length ? [...new Set(locations)] : listed,
      descriptionText: htmlToText(info.jobDescription ?? ''),
      listingUrl,
      // The Apply button is on the posting itself, behind the person's own Workday account.
      applyUrl: listingUrl,
      ats: 'workday',
      postedAt: /^\d{4}-\d{2}-\d{2}$/.test(info.startDate ?? '') ? info.startDate! : workdayPostedOn(p.postedOn, opts.now),
    });
  }
  return { jobs, complete };
}
