import { HttpError, type PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { htmlToText } from '@applypilot/core/discovery/normalize.ts';
import { parseAshby, type AshbyResponse } from '@applypilot/core/discovery/sources/ashby.ts';
import { parseGreenhouse, type GreenhouseResponse } from '@applypilot/core/discovery/sources/greenhouse.ts';
import { parseLever, type LeverResponse } from '@applypilot/core/discovery/sources/lever.ts';
import { workdayPostedOn } from '@applypilot/core/discovery/sources/workday.ts';
import type { RawJob } from '@applypilot/core/discovery/types.ts';
import type { Ats, BoardRead, Posting, Seed } from '../types.ts';

/** One request at most per this many postings is the point of list-level reads: no per-job detail calls. */
export const WORKDAY_PAGE = 20;
export const WORKDAY_MAX_PAGES = 25;
export const SMARTRECRUITERS_PAGE = 100;
export const SMARTRECRUITERS_MAX_PAGES = 10;

export interface ReadContext {
  http: PoliteHttp;
  now: Date;
  /** Company name already known (seed list or an earlier read); saves Greenhouse's separate name request. */
  knownCompany?: string;
}

const employer = (seed: Seed) => ({ name: seed.name ?? seed.slug, ats: seed.ats as never, board: seed.slug });
const fromRaw = (r: RawJob, remote?: boolean): Posting => ({
  sourceJobId: r.sourceJobId,
  title: r.title,
  locations: r.locations,
  description: r.descriptionText,
  url: r.listingUrl,
  postedAt: r.postedAt,
  ...(remote === undefined ? {} : { remote }),
});

async function greenhouse(seed: Seed, { http, knownCompany }: ReadContext): Promise<BoardRead> {
  const slug = encodeURIComponent(seed.slug);
  const data = await http.json<GreenhouseResponse & { meta?: unknown }>(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`);
  let company: string | undefined;
  if (!knownCompany) {
    try {
      company = (await http.json<{ name?: string }>(`https://boards-api.greenhouse.io/v1/boards/${slug}`)).name || undefined;
    } catch {
      // The name is a nicety; the jobs are what matter.
    }
  }
  // Only first_published is a posting date: updated_at changes whenever the company edits the job.
  const published = new Map(data.jobs.map((j) => [String(j.id), j.first_published ?? null]));
  return { company, postings: parseGreenhouse(data, employer(seed)).map((r) => ({ ...fromRaw(r), postedAt: published.get(r.sourceJobId) ?? null })) };
}

async function lever(seed: Seed, { http }: ReadContext): Promise<BoardRead> {
  const data = await http.json<LeverResponse>(`https://api.lever.co/v0/postings/${encodeURIComponent(seed.slug)}?mode=json`);
  return { postings: parseLever(data, employer(seed)).map((r, i) => fromRaw(r, data[i]?.workplaceType === 'remote' ? true : undefined)) };
}

async function ashby(seed: Seed, { http }: ReadContext): Promise<BoardRead> {
  const data = await http.json<AshbyResponse & { jobBoard?: { name?: string } }>(
    `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(seed.slug)}?includeCompensation=true`,
  );
  return { postings: parseAshby(data, employer(seed)).map((r) => fromRaw(r)) };
}

interface SrList {
  totalFound?: number;
  content: Array<{
    id: string;
    name: string;
    releasedDate?: string;
    company?: { name?: string };
    location?: { city?: string; region?: string; country?: string; remote?: boolean; fullLocation?: string };
  }>;
}

export function parseSmartRecruitersList(data: SrList, slug: string): BoardRead {
  return {
    company: data.content[0]?.company?.name,
    postings: data.content.map((p) => {
      const l = p.location ?? {};
      const where = l.fullLocation || [l.city, l.region, l.country?.toUpperCase()].filter(Boolean).join(', ');
      const locations = [where, ...(l.remote ? [`Remote (${l.country?.toUpperCase() ?? 'unspecified'})`] : [])].filter(Boolean);
      return {
        sourceJobId: p.id,
        title: p.name,
        locations,
        description: '',
        url: `https://jobs.smartrecruiters.com/${encodeURIComponent(slug)}/${encodeURIComponent(p.id)}`,
        postedAt: p.releasedDate ?? null,
        ...(l.remote ? { remote: true } : {}),
      };
    }),
  };
}

async function smartrecruiters(seed: Seed, { http }: ReadContext): Promise<BoardRead> {
  const out: BoardRead = { postings: [] };
  for (let page = 0; page < SMARTRECRUITERS_MAX_PAGES; page++) {
    const offset = page * SMARTRECRUITERS_PAGE;
    const url = `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(seed.slug)}/postings?limit=${SMARTRECRUITERS_PAGE}&offset=${offset}`;
    const data = await http.json<SrList>(url);
    const read = parseSmartRecruitersList(data, seed.slug);
    out.company ??= read.company;
    out.postings.push(...read.postings);
    if (data.content.length < SMARTRECRUITERS_PAGE || offset + SMARTRECRUITERS_PAGE >= (data.totalFound ?? 0)) return out;
  }
  out.truncated = true;
  return out;
}

interface WorkableAccount {
  name?: string;
  jobs: Array<{
    title: string;
    shortcode: string;
    url?: string;
    shortlink?: string;
    city?: string;
    state?: string;
    country?: string;
    telecommuting?: boolean;
    published_on?: string;
    created_at?: string;
    description?: string;
    locations?: Array<{ city?: string; region?: string; country?: string }>;
  }>;
}

export function parseWorkable(data: WorkableAccount, slug: string): BoardRead {
  return {
    company: data.name,
    postings: data.jobs.map((j) => {
      const places = j.locations?.length ? j.locations.map((l) => [l.city, l.region, l.country].filter(Boolean).join(', ')) : [[j.city, j.state, j.country].filter(Boolean).join(', ')];
      const locations = [...places.filter(Boolean), ...(j.telecommuting ? [`Remote (${j.country ?? 'unspecified'})`] : [])];
      return {
        sourceJobId: j.shortcode,
        title: j.title,
        locations,
        description: htmlToText(j.description ?? ''),
        url: j.url ?? `https://apply.workable.com/${encodeURIComponent(slug)}/j/${encodeURIComponent(j.shortcode)}/`,
        postedAt: j.published_on ?? j.created_at ?? null,
        ...(j.telecommuting ? { remote: true } : {}),
      };
    }),
  };
}

async function workable(seed: Seed, { http }: ReadContext): Promise<BoardRead> {
  const data = await http.json<WorkableAccount>(`https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(seed.slug)}?details=true`);
  return parseWorkable(data, seed.slug);
}

interface RecruiteeOffers {
  offers: Array<{
    id: number | string;
    slug: string;
    title: string;
    status?: string;
    company_name?: string;
    description?: string;
    requirements?: string;
    city?: string;
    state_name?: string;
    country?: string;
    remote?: boolean;
    published_at?: string;
    created_at?: string;
    locations?: Array<{ city?: string; state?: string; country?: string }>;
  }>;
}

/** Recruitee's public offers list. The link is built on the company's own Recruitee host, which forwards to its custom careers domain. */
export function parseRecruitee(data: RecruiteeOffers, slug: string): BoardRead {
  const offers = data.offers.filter((o) => !o.status || o.status === 'published');
  return {
    company: offers[0]?.company_name,
    postings: offers.map((o) => {
      const places = o.locations?.length ? o.locations.map((l) => [l.city, l.state, l.country].filter(Boolean).join(', ')) : [[o.city, o.state_name, o.country].filter(Boolean).join(', ')];
      const locations = [...new Set(places.filter(Boolean))];
      if (o.remote) locations.push(`Remote (${o.country || 'unspecified'})`);
      return {
        sourceJobId: String(o.id),
        title: o.title,
        locations,
        description: htmlToText(`${o.description ?? ''}\n${o.requirements ?? ''}`).trim(),
        url: `https://${slug}.recruitee.com/o/${encodeURIComponent(o.slug)}`,
        postedAt: o.published_at ?? o.created_at ?? null,
        ...(o.remote ? { remote: true } : {}),
      };
    }),
  };
}

async function recruitee(seed: Seed, { http }: ReadContext): Promise<BoardRead> {
  return parseRecruitee(await http.json<RecruiteeOffers>(`https://${seed.slug}.recruitee.com/api/offers/`), seed.slug);
}

interface BambooList {
  result: Array<{
    id: string;
    jobOpeningName: string;
    location?: { city?: string | null; state?: string | null } | null;
    atsLocation?: { city?: string | null; state?: string | null; country?: string | null } | null;
    isRemote?: boolean | null;
    /** "0" on site, "1" remote, "2" hybrid (checked against the postings' own words). */
    locationType?: string | null;
  }>;
}

/** BambooHR's public job list. It has no description or posting date, and like Workday no request is made per job. */
export function parseBambooHr(data: BambooList, slug: string): BoardRead {
  return {
    postings: data.result
      .filter((p) => p.id && p.jobOpeningName)
      .map((p) => {
        const remote = p.locationType === '1' || p.isRemote === true;
        const a = p.atsLocation ?? {};
        const l = p.location ?? {};
        const where = [a.city, a.state, a.country].filter(Boolean).join(', ') || [l.city, l.state].filter(Boolean).join(', ');
        const locations = where ? [p.locationType === '2' ? `${where} (hybrid)` : where] : p.locationType === '2' ? ['Hybrid'] : [];
        if (remote) locations.push(`Remote (${a.country || 'unspecified'})`);
        return {
          sourceJobId: String(p.id),
          title: p.jobOpeningName,
          locations,
          description: '',
          url: `https://${slug}.bamboohr.com/careers/${encodeURIComponent(p.id)}`,
          postedAt: null,
          ...(remote ? { remote: true } : {}),
        };
      }),
  };
}

async function bamboohr(seed: Seed, { http, knownCompany }: ReadContext): Promise<BoardRead> {
  const base = `https://${seed.slug}.bamboohr.com/careers`;
  // A name BambooHR doesn't know redirects to its home page: that board doesn't exist (or no longer does).
  let data: BambooList;
  try {
    data = await http.json<BambooList>(`${base}/list`, { redirect: 'manual' });
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 0;
    if (status >= 300 && status < 400) throw new HttpError(404, `${base}/list`, 'redirected: no such BambooHR board');
    throw err;
  }
  const read = parseBambooHr(data, seed.slug);
  if (!knownCompany && read.postings.length) {
    try {
      read.company = (await http.json<{ result?: { name?: string } }>(`${base}/company-info`)).result?.name || undefined;
    } catch {
      // The name is a nicety; the jobs are what matter.
    }
  }
  return read;
}

interface BreezyJob {
  id?: string;
  friendly_id?: string;
  name?: string;
  url?: string;
  published_date?: string;
  location?: {
    name?: string;
    city?: string | null;
    is_remote?: boolean | null;
    country?: { name?: string | null; id?: string | null } | null;
    state?: { name?: string | null; id?: string | null } | null;
  } | null;
  company?: { name?: string | null } | null;
}

/** Breezy HR's public job list (`<company>.breezy.hr/json`): title, place, remote flag, posting date and link; no description. */
export function parseBreezy(data: BreezyJob[], slug: string): BoardRead {
  const jobs = Array.isArray(data) ? data : [];
  const postings: Posting[] = [];
  for (const j of jobs) {
    const id = j.friendly_id || j.id;
    if (!id || !j.name) continue;
    const l = j.location ?? {};
    const remote = l.is_remote === true || /\bremote\b/i.test(l.name ?? '');
    const place = [l.city, l.state?.name || l.state?.id].filter(Boolean);
    // A remote job that names only a country is "Remote (country)", not also a place in that country.
    const where = remote && !place.length ? '' : [...place, l.country?.name || l.country?.id].filter(Boolean).join(', ') || l.name || '';
    const locations = [...(where && !/^remote$/i.test(where) ? [where] : []), ...(remote ? [`Remote (${l.country?.name || 'unspecified'})`] : [])];
    const date = j.published_date ? new Date(j.published_date) : null;
    postings.push({
      sourceJobId: String(id),
      title: j.name,
      locations,
      description: '',
      url: j.url || `https://${slug}.breezy.hr/p/${encodeURIComponent(String(id))}`,
      postedAt: date && !Number.isNaN(date.getTime()) ? date.toISOString() : null,
      ...(remote ? { remote: true } : {}),
    });
  }
  return { company: jobs.find((j) => j.company?.name)?.company?.name || undefined, postings };
}

async function breezy(seed: Seed, { http }: ReadContext): Promise<BoardRead> {
  return parseBreezy(await http.json<BreezyJob[]>(`https://${seed.slug}.breezy.hr/json`), seed.slug);
}

const xmlText = (raw: string | undefined): string =>
  (raw ?? '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, c: string) => c.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
const xmlTag = (xml: string, tag: string): string | undefined => new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i').exec(xml)?.[1];

/**
 * Personio's public job feed (`<company>.jobs.personio.de/xml`): one <position> per job with office, department,
 * employment type, creation date and the full description sections, so no request per job is needed.
 */
export function parsePersonio(xml: string, host: string): BoardRead {
  const postings: Posting[] = [];
  const positions = xml.match(/<position(?:\s[^>]*)?>[\s\S]*?<\/position>/gi) ?? [];
  for (const pos of positions) {
    const id = xmlText(xmlTag(pos, 'id'));
    const title = xmlText(xmlTag(pos, 'name'));
    if (!id || !title) continue;
    // Each description section is <jobDescription><name>…</name><value>html</value></jobDescription>.
    const sections = (pos.match(/<jobDescription(?:\s[^>]*)?>[\s\S]*?<\/jobDescription>/gi) ?? []).map((d) => {
      const heading = xmlText(xmlTag(d, 'name'));
      const body = htmlToText(xmlText(xmlTag(d, 'value')));
      return [heading, body].filter(Boolean).join('\n');
    });
    const office = xmlText(xmlTag(pos, 'office'));
    const created = xmlText(xmlTag(pos, 'createdAt'));
    const date = created ? new Date(created) : null;
    postings.push({
      sourceJobId: id,
      title,
      locations: office ? [office] : [],
      description: sections.join('\n\n'),
      url: `https://${host}/job/${encodeURIComponent(id)}`,
      postedAt: date && !Number.isNaN(date.getTime()) ? date.toISOString() : null,
    });
  }
  return { postings };
}

async function personio(seed: Seed, { http }: ReadContext): Promise<BoardRead> {
  const host = seed.host ?? `${seed.slug}.jobs.personio.de`;
  const res = await http.request(`https://${host}/xml`, { headers: { Accept: 'application/xml, text/xml' } });
  const text = await res.text();
  // A name Personio doesn't know answers with its HTML page, not the feed: that board doesn't exist (or no longer does).
  if (!/<workzag-jobs|<position/i.test(text)) throw new HttpError(404, `https://${host}/xml`, 'not a Personio job feed');
  return parsePersonio(text, host);
}

interface WorkdayList {
  total: number;
  jobPostings: Array<{ title: string; externalPath: string; locationsText?: string; postedOn?: string; remoteType?: string }>;
}

// One reading of Workday's "Posted 3 Days Ago" for the crawler and the extension.
export { workdayPostedOn };

export function parseWorkdayList(data: WorkdayList, host: string, site: string, now: Date): Posting[] {
  return data.jobPostings
    .filter((p) => p.title && p.externalPath)
    .map((p) => ({
      sourceJobId: p.externalPath,
      title: p.title,
      // "2 Locations" says nothing useful about where.
      locations: p.locationsText && !/^\d+\s+locations?$/i.test(p.locationsText) ? [p.locationsText] : [],
      description: '',
      url: `https://${host}/${site}${p.externalPath}`,
      postedAt: workdayPostedOn(p.postedOn, now),
      ...(p.remoteType && /remote/i.test(p.remoteType) ? { remote: true } : {}),
    }));
}

async function workday(seed: Seed, { http, now }: ReadContext): Promise<BoardRead> {
  const [tenant, site] = seed.slug.split('/') as [string, string];
  const host = seed.host!;
  const base = `https://${host}/wday/cxs/${encodeURIComponent(tenant)}/${encodeURIComponent(site)}/jobs`;
  const postings: Posting[] = [];
  // Workday reports the total on the first page only (later pages may say 0), so keep the first one.
  let total = Infinity;
  for (let page = 0; page < WORKDAY_MAX_PAGES; page++) {
    const data = await http.postJson<WorkdayList>(base, { appliedFacets: {}, limit: WORKDAY_PAGE, offset: page * WORKDAY_PAGE, searchText: '' });
    if (page === 0 && Number.isFinite(data.total) && data.total > 0) total = data.total;
    postings.push(...parseWorkdayList(data, host, site, now));
    if (data.jobPostings.length < WORKDAY_PAGE || (page + 1) * WORKDAY_PAGE >= total) return { postings };
  }
  return { postings, truncated: true };
}

export const READERS: Record<Ats, (seed: Seed, ctx: ReadContext) => Promise<BoardRead>> = {
  greenhouse,
  lever,
  ashby,
  smartrecruiters,
  workable,
  recruitee,
  bamboohr,
  breezy,
  personio,
  workday,
};

/** The host each board's requests go to, so different hosts can be read in parallel. */
export function hostOf(seed: Seed): string {
  switch (seed.ats) {
    case 'greenhouse':
      return 'boards-api.greenhouse.io';
    case 'lever':
      return 'api.lever.co';
    case 'ashby':
      return 'api.ashbyhq.com';
    case 'smartrecruiters':
      return 'api.smartrecruiters.com';
    case 'workable':
      return 'apply.workable.com';
    case 'recruitee':
      return 'recruitee.com';
    case 'bamboohr':
      return 'bamboohr.com';
    case 'breezy':
      return 'breezy.hr';
    case 'personio':
      // .de and .com are separate services, so each gets its own lane.
      return /\.personio\.com$/i.test(seed.host ?? '') ? 'jobs.personio.com' : 'jobs.personio.de';
    case 'workday':
      return 'myworkdayjobs.com';
  }
}
