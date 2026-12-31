import { createHash } from 'node:crypto';
import { STATE_NAMES } from '@applypilot/core/config/states.ts';
import { HttpError, type PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { parsePay, payFromField, type Pay } from '@applypilot/core/discovery/pay.ts';
import { divInside, type JobPostingData } from './site-data.ts';
import { decodeEntities, htmlToText } from '@applypilot/core/discovery/normalize.ts';
import { parseAshby, type AshbyResponse } from '@applypilot/core/discovery/sources/ashby.ts';
import { parseGreenhouse, type GreenhouseResponse } from '@applypilot/core/discovery/sources/greenhouse.ts';
import { parseLever, type LeverResponse } from '@applypilot/core/discovery/sources/lever.ts';
import { workdayPostedOn } from '@applypilot/core/discovery/sources/workday.ts';
import type { RawJob } from '@applypilot/core/discovery/types.ts';
import { countryOf } from '../classify.ts';
import { applitrack } from './applitrack.ts';
import { bambooForm, jazzForm, recruiteeForm, type BambooForm, type RecruiteeForm } from './forms.ts';
import { employerSite, type EmployerSite } from '../employer-sites.ts';
import { HIREOLOGY_FIRST_RECENT } from '../seeds.ts';
import { MAX_AGE_DAYS } from '../store.ts';
import { readUsajobs, type UsajobsKey } from './usajobs.ts';
import { trustedUrl } from '../trust.ts';
import { zipState } from '../zip-state.ts';
import type { Ats, BoardRead, IndexedJob, Posting, Seed } from '../types.ts';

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
  /** The board's number, when an earlier read had to find it out (iSolved; on AppliTrack the district's town). */
  siteId?: string;
  /** True when this job's own page was read on an earlier night, so it isn't asked for again. */
  known?: (sourceJobId: string, title: string) => boolean;
  /** True when a known job's page has something more to say than was kept when it was read. */
  again?: (sourceJobId: string) => boolean;
  /** The jobs an earlier read saved. */
  savedJobs?: readonly IndexedJob[];
  /** The job as an earlier read saved it, on systems whose list says nothing but addresses. */
  saved?: (sourceJobId: string) => IndexedJob | undefined;
  /** Given by USAJOBS for reading its search API. */
  usajobsKey?: UsajobsKey;
  /** Whether robots.txt allows a page beyond the board's list. */
  allowed?: (url: string) => Promise<boolean>;
  /**
   * Given a way to read more of this board's job pages when the first few didn't cover them all. It fills in the
   * same postings, and answers how many it read: 0 when none are left or the site asked to stop. `closed` asks
   * whether jobs that dropped off a capped list are closed, which adds no text.
   */
  later?: (more: () => Promise<number>, what?: 'closed') => void;
}

const employer = (seed: Seed) => ({ name: seed.name ?? seed.slug, ats: seed.ats as never, board: seed.slug });
const fromRaw = (r: RawJob, remote?: boolean): Posting => ({
  sourceJobId: r.sourceJobId,
  title: r.title,
  locations: r.locations,
  description: r.descriptionText,
  url: r.listingUrl,
  postedAt: r.postedAt,
  pay: r.pay,
  workType: r.workType,
  ...(r.told ? { told: r.told } : {}),
  ...(r.starter ? { starter: true } : {}),
  opening: r.opening,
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

/**
 * The employer's name as the title of its job page has it ("Rothy's Jobs"), for systems whose job list names nobody:
 * without it a new employer is called by its address ("Rothys", "Ppgny"). Asked once, when a board has no name yet.
 */
async function nameInTitle(page: string, { http, knownCompany, allowed }: ReadContext): Promise<string | undefined> {
  if (knownCompany) return undefined;
  try {
    if (!(await allowed?.(page))) return undefined;
    const html = await (await http.request(page, { headers: { Accept: 'text/html' } })).text();
    const title = decodeEntities(/<title>([^<]{1,200})<\/title>/i.exec(html)?.[1] ?? '');
    return title.replace(/\s+Jobs$/, '').trim() || undefined;
  } catch {
    return undefined; // The name is a nicety; the jobs are what matter.
  }
}

async function lever(seed: Seed, context: ReadContext): Promise<BoardRead> {
  const { http } = context;
  const data = await http.json<LeverResponse>(`https://api.lever.co/v0/postings/${encodeURIComponent(seed.slug)}?mode=json`);
  const company = data.length ? await nameInTitle(`https://jobs.lever.co/${encodeURIComponent(seed.slug)}`, context) : undefined;
  return { company, postings: parseLever(data, employer(seed)).map((r, i) => fromRaw(r, data[i]?.workplaceType === 'remote' ? true : undefined)) };
}

async function ashby(seed: Seed, context: ReadContext): Promise<BoardRead> {
  const { http } = context;
  const data = await http.json<AshbyResponse & { jobBoard?: { name?: string } }>(
    `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(seed.slug)}?includeCompensation=true`,
  );
  const company = data.jobs.length ? await nameInTitle(`https://jobs.ashbyhq.com/${encodeURIComponent(seed.slug)}`, context) : undefined;
  return { company, postings: parseAshby(data, employer(seed)).map((r) => fromRaw(r)) };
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
  offers: Array<RecruiteeForm & {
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
    hybrid?: boolean;
    on_site?: boolean;
    published_at?: string;
    created_at?: string;
    /** "fulltime_permanent", "parttime_fixed_term", "contract", "freelance"… */
    employment_type_code?: string | null;
    /** "entry_level", "mid_level", "experienced", "student_college"… */
    experience_code?: string | null;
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
      // An offer may be open in several ways at once: only a single one says anything.
      const told = o.remote || o.hybrid === o.on_site ? undefined : o.hybrid ? ('hybrid' as const) : ('onsite' as const);
      return {
        sourceJobId: String(o.id),
        title: o.title,
        locations,
        description: htmlToText(`${o.description ?? ''}\n${o.requirements ?? ''}`).trim(),
        url: `https://${slug}.recruitee.com/o/${encodeURIComponent(o.slug)}`,
        postedAt: o.published_at ?? o.created_at ?? null,
        workType: o.employment_type_code,
        ...(o.experience_code === 'entry_level' ? { starter: true } : {}),
        ...(told ? { told } : {}),
        form: recruiteeForm(o),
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

/** BambooHR's public job list. It has no description, pay or posting date: those are on each job's own page (below). */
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
          listOnly: true,
          order: Number(p.id),
          ...(remote ? { remote: true } : {}),
        };
      }),
  };
}

interface BambooDetail {
  result?: { jobOpening?: { description?: string | null; compensation?: string | null; datePosted?: string | null; employmentStatusLabel?: string | null; minimumExperience?: string | null }; formFields?: BambooForm | null };
}

/** What a BambooHR job's own page adds: its text, with the pay and job type the company filled in, and the day it was posted. */
export function parseBambooDetail(data: BambooDetail): Pick<Posting, 'description' | 'postedAt' | 'form' | 'starter'> | null {
  const o = data.result?.jobOpening;
  if (!o) return null;
  const facts = [
    ['Compensation', o.compensation],
    ['Job type', o.employmentStatusLabel],
  ].flatMap(([label, value]) => (value?.trim() ? [`${label}: ${value.trim()}`] : []));
  const text = htmlToText(o.description ?? '').trim();
  const day = /^\d{4}-\d{2}-\d{2}/.exec(o.datePosted ?? '')?.[0] ?? null;
  // Dates before 2015 count as broken elsewhere; here they are real, and very old.
  return {
    description: text ? [...facts, text].join('\n') : '',
    postedAt: day && day < '2015-01-01' ? '2015-01-01' : day,
    form: bambooForm(data.result?.formFields),
    ...(o.minimumExperience === 'Entry-level' ? { starter: true } : {}),
  };
}

/** Job pages read on one visit to a board, newest first; the rest wait for the next visit. BambooHR has several times the boards of the others in the same one-second lane. */
export const PAGES_A_VISIT = { bamboohr: 8, breezy: 60, jazzhr: 60, paylocity: 10, oracle: 12, isolved: 20 } as const;

/** The systems whose job pages may be worth reading once more (see `again`). */
const READ_AGAIN: ReadonlySet<string> = new Set(['bamboohr', 'jazzhr', 'paylocity']);

/**
 * Fills in what a board's list leaves out from each job's own public page: once per job, a few per visit. `queue`
 * is the order to read in. Jobs abroad keep the list's facts: the site is for people looking in the US.
 */
async function readPages(
  seed: Seed,
  queue: Posting[],
  { known, again, allowed, later }: ReadContext,
  page: (p: Posting) => string,
  get: (url: string) => Promise<Partial<Posting> | null>,
): Promise<void> {
  const here = queue.filter((p) => countryOf(p.locations) !== 'intl' && trustedUrl(seed, p));
  const unread = here.filter((p) => !known?.(p.sourceJobId, p.title));
  const reread = new Set(here.filter((p) => READ_AGAIN.has(seed.ats) && known?.(p.sourceJobId, p.title) && again?.(p.sourceJobId)));
  const rushed = unread.length > 0;
  unread.push(...reread);
  if (!unread.length || (await allowed?.(page(unread[0]!))) === false) return;
  const some = async (): Promise<number> => {
    let got = 0;
    for (const p of unread.splice(0, PAGES_A_VISIT[seed.ats as keyof typeof PAGES_A_VISIT])) {
      try {
        const read = await get(page(p));
        // What an earlier night read is worth more than a page that says nothing now.
        if (reread.has(p) && !read?.description) continue;
        // The list's own date wins: on Breezy it is when the job was published, and the page gives when it was first drafted.
        Object.assign(p, read, { postedAt: p.postedAt ?? read?.postedAt ?? null, listOnly: false });
        got++;
      } catch (err) {
        // Closed since the list was read: go on. Anything else (asked to slow down, an outage): the list still
        // stands, and the next visit tries again.
        const status = err instanceof HttpError ? err.status : 0;
        if (status >= 300 && status < 500 && status !== 429) continue;
        unread.length = 0;
      }
    }
    return got;
  };
  // Pages to read once more wait until every board has had its turn.
  if (!rushed) later?.(some);
  else if ((await some()) && unread.length) later?.(some);
}

async function bamboohr(seed: Seed, context: ReadContext): Promise<BoardRead> {
  const { http, knownCompany } = context;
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
  // Job numbers count up, so the highest is the newest.
  const newest = [...read.postings].sort((a, b) => b.order! - a.order!);
  const page = (p: Posting) => `${base}/${encodeURIComponent(p.sourceJobId)}/detail`;
  await readPages(seed, newest, context, page, async (url) => parseBambooDetail(await http.json<BambooDetail>(url, { redirect: 'manual' })));
  return read;
}

/** The schema.org data about the job a page is for, when it has any. */
function jobPostingIn(html: string): JobPostingData | undefined {
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      // Some sites leave tabs and line ends bare inside the text (a quarter of Kaiser Permanente's pages), which JSON forbids.
      const job = [JSON.parse(m[1]!.replace(/[\u0000-\u001f]+/g, ' ')) as JobPostingData | JobPostingData[]].flat().find((x) => x?.['@type'] === 'JobPosting');
      if (job) return job;
    } catch {
      // Broken data in one block: the others may be fine, and the page's own text can still be read.
    }
  }
  return undefined;
}

/** Words that tell a kind of job. Some sites put a code of their own there ("dp", "standard", "unavailable"). */
const KIND_OF_JOB = /\b(?:full|part|contract\w*|temp\w*|intern\w*|per[- ]diem|prn|seasonal|volunteer|flex\w*|freelance|casual|permanent|apprentice\w*|fellowship|hourly|on[- ]call)\b/;

/**
 * A job's own page on JazzHR, Breezy HR or iSolved. All put schema.org JobPosting data in it for machines to read (the text,
 * posting day, job type and, when the company gives it, pay). A page without that still shows its text to visitors.
 */
export function parseJobPage(html: string, visible = '', data = jobPostingIn(html)): Partial<Posting> {
  const shown = () => divInside(html, /<div[^>]*(?:\bid=["']job-description["']|\bclass=["']description["'])[^>]*>/i);
  const text = visible || htmlToText(data?.description ?? '').trim() || htmlToText(shown()).trim();
  const type = [data?.employmentType ?? []].flat().map((t) => t.toLowerCase().replace(/_/g, '-')).filter((t) => KIND_OF_JOB.test(t)).join(', ');
  const v = data?.baseSalary?.value;
  const [min, max, unit] = typeof v === 'object' && v ? [v.minValue ?? v.value, v.maxValue ?? v.value, v.unitText] : [v, v, undefined];
  const usd = (n: number | string | undefined) => {
    const amount = Number(String(n ?? '').replace(/,/g, ''));
    return amount > 0 ? `$${amount.toLocaleString('en-US')}` : '';
  };
  const range = usd(max) && usd(max) !== usd(min) ? `${usd(min)} - ${usd(max)}` : usd(min);
  const pay = data?.baseSalary?.currency === 'USD' && usd(min) ? `${range}${unit ? ` per ${unit.toLowerCase()}` : ''}` : '';
  const facts = [...(pay ? [`Compensation: ${pay}`] : []), ...(type ? [`Job type: ${type}`] : [])];
  const day = /^\d{4}-\d{2}-\d{2}/.exec(data?.datePosted ?? '')?.[0];
  return { description: text ? [...facts, text].join('\n') : '', ...(day ? { postedAt: day } : {}), ...(data?.experienceRequirements === 'Entry Level' ? { starter: true } : {}) };
}

/** Reads the job pages of a JazzHR, Breezy HR or iSolved board. */
async function readJobPages(seed: Seed, queue: Posting[], context: ReadContext, parse: (html: string) => Partial<Posting> = parseJobPage): Promise<void> {
  const get = async (url: string) => {
    const res = await context.http.request(url, { headers: { Accept: 'text/html' }, redirect: 'manual' });
    return parse(await res.text());
  };
  await readPages(seed, queue, context, (p) => p.url, get);
}

interface BreezyJob {
  id?: string;
  friendly_id?: string;
  name?: string;
  url?: string;
  published_date?: string;
  type?: { name?: string | null } | null;
  location?: {
    name?: string;
    city?: string | null;
    is_remote?: boolean | null;
    /** Set beside `is_remote`: "remote", "remote-location" (from home, near the place) or "hybrid" (some days in person). */
    remote_details?: { value?: string | null } | null;
    country?: { name?: string | null; id?: string | null } | null;
    state?: { name?: string | null; id?: string | null } | null;
  } | null;
  company?: { name?: string | null } | null;
}

/** Breezy HR's public job list (`<company>.breezy.hr/json`): title, place, remote flag, posting date and link; the text is on each job's own page. */
export function parseBreezy(data: BreezyJob[], slug: string): BoardRead {
  const jobs = Array.isArray(data) ? data : [];
  const postings: Posting[] = [];
  for (const j of jobs) {
    const id = j.friendly_id || j.id;
    if (!id || !j.name) continue;
    const l = j.location ?? {};
    const hybrid = l.is_remote === true && l.remote_details?.value === 'hybrid';
    const remote = !hybrid && (l.is_remote === true || /\bremote\b/i.test(l.name ?? ''));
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
      listOnly: true,
      workType: j.type?.name,
      postedAt: date && !Number.isNaN(date.getTime()) ? date.toISOString() : null,
      ...(remote ? { remote: true } : {}),
      ...(hybrid ? { told: 'hybrid' as const } : {}),
    });
  }
  return { company: jobs.find((j) => j.company?.name)?.company?.name || undefined, postings };
}

async function breezy(seed: Seed, context: ReadContext): Promise<BoardRead> {
  const read = parseBreezy(await context.http.json<BreezyJob[]>(`https://${seed.slug}.breezy.hr/json`), seed.slug);
  // The list gives the date: newest first, and none for listings too old to show.
  const cutoff = new Date(context.now.getTime() - MAX_AGE_DAYS * 86_400_000).toISOString();
  const queue = read.postings.filter((p) => !p.postedAt || p.postedAt >= cutoff).sort((a, b) => (b.postedAt ?? '').localeCompare(a.postedAt ?? ''));
  await readJobPages(seed, queue, context);
  return read;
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
      workType: xmlText(xmlTag(pos, 'schedule')) || null,
      ...(xmlText(xmlTag(pos, 'seniority')) === 'entry-level' ? { starter: true } : {}),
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

interface GemPost {
  id?: string;
  title?: string;
  absolute_url?: string;
  content?: string;
  content_plain?: string;
  first_published_at?: string;
  /** "full_time", "part_time", "contract", "temporary" or "intern". */
  employment_type?: string | null;
  location?: { name?: string } | null;
  /** Offices carry their place as `location.name`, or as `name` on some boards. */
  offices?: Array<{ name?: string; location?: { name?: string } | null }>;
  /** "in_office", "hybrid" or "remote". */
  location_type?: string;
}

/**
 * Gem's public job board API (`api.gem.com/job_board/v0/<board>/job_posts/`): every open post with its full text,
 * place, work arrangement and first-published date in one request. Gem sends no company name; the board name stands in.
 */
export function parseGem(data: GemPost[], slug: string): BoardRead {
  const posts = Array.isArray(data) ? data : [];
  const postings: Posting[] = [];
  for (const p of posts) {
    if (!p.id || !p.title) continue;
    const remote = p.location_type === 'remote';
    const places = [p.location?.name, ...(p.offices ?? []).map((o) => o.location?.name ?? o.name)].map((n) => n?.trim()).filter((n): n is string => Boolean(n));
    const locations = [...new Set(places.map((l) => (p.location_type === 'hybrid' ? `${l} (hybrid)` : l)))];
    // A remote post names the place it is open in ("Remote (United States)"), like the other readers.
    if (remote && !locations.some((l) => /\bremote\b/i.test(l))) locations.push(`Remote (${locations[0] ?? 'unspecified'})`);
    const date = p.first_published_at ? new Date(p.first_published_at) : null;
    postings.push({
      sourceJobId: p.id,
      title: p.title,
      locations,
      description: p.content_plain?.trim() || htmlToText(p.content ?? ''),
      workType: p.employment_type,
      url: p.absolute_url ?? `https://jobs.gem.com/${encodeURIComponent(slug)}/${encodeURIComponent(p.id)}`,
      postedAt: date && !Number.isNaN(date.getTime()) ? date.toISOString() : null,
      ...(remote ? { remote: true } : {}),
    });
  }
  return { postings };
}

async function gem(seed: Seed, { http }: ReadContext): Promise<BoardRead> {
  return parseGem(await http.json<GemPost[]>(`https://api.gem.com/job_board/v0/${encodeURIComponent(seed.slug)}/job_posts/`), seed.slug);
}

const stateCodeIn = (address: string): string | null => {
  const code = /,\s*([A-Z]{2})\b/.exec(address)?.[1];
  return code && STATE_NAMES[code] ? code : null;
};

/**
 * Teamtailor's public job feed (`<company>.teamtailor.com/jobs.rss`): one <item> per job with the full description,
 * posting date, work arrangement and office. An office has a city, a ZIP and a country, and no state field.
 */
export function parseTeamtailor(xml: string, slug: string): BoardRead {
  const postings: Posting[] = [];
  const host = `${slug}.teamtailor.com`;
  for (const item of xml.match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi) ?? []) {
    const id = xmlText(xmlTag(item, 'guid'));
    const title = xmlText(xmlTag(item, 'title'));
    if (!id || !title) continue;
    const arrangement = xmlText(xmlTag(item, 'remoteStatus')).toLowerCase();
    const hybrid = arrangement === 'hybrid';
    const places: string[] = [];
    for (const loc of item.match(/<tt:location(?:\s[^>]*)?>[\s\S]*?<\/tt:location>/gi) ?? []) {
      const city = xmlText(xmlTag(loc, 'tt:city')) || xmlText(xmlTag(loc, 'tt:name'));
      const country = xmlText(xmlTag(loc, 'tt:country'));
      // The feed has no state field: it comes from a US ZIP code, else from a state's letters after a comma in the address.
      // The address's words are not read for a state name: "Port Washington Rd" is a street, not Washington.
      const isUs = /^(united states|usa|us)$/i.test(country);
      const state = isUs ? zipState(xmlText(xmlTag(loc, 'tt:zip'))) ?? stateCodeIn(xmlText(xmlTag(loc, 'tt:address'))) : null;
      const place = [city, state ? STATE_NAMES[state] : '', country].filter(Boolean).join(', ');
      if (place) places.push(hybrid ? `${place} (hybrid)` : place);
    }
    const remote = arrangement === 'fully' || arrangement === 'remote';
    const locations = [...new Set(places)];
    if (remote) locations.push(`Remote (${/,\s*([^,()]+)(?: \(hybrid\))?$/.exec(places[0] ?? '')?.[1] ?? 'unspecified'})`);
    // The feed links to the company's own careers domain when it has one; the same path on its Teamtailor host reaches the job.
    let url = `https://${host}/jobs`;
    try {
      const link = new URL(xmlText(xmlTag(item, 'link')));
      url = `https://${host}${link.pathname}`;
    } catch {
      // Without a usable link the job is dropped by the link check.
      url = '';
    }
    const date = new Date(xmlText(xmlTag(item, 'pubDate')));
    postings.push({
      sourceJobId: id,
      title,
      locations,
      description: htmlToText(xmlText(xmlTag(item, 'description'))),
      url,
      postedAt: Number.isNaN(date.getTime()) ? null : date.toISOString(),
      ...(remote ? { remote: true } : {}),
    });
  }
  return { postings };
}

async function teamtailor(seed: Seed, { http }: ReadContext): Promise<BoardRead> {
  const url = `https://${seed.slug}.teamtailor.com/jobs.rss`;
  const res = await http.request(url, { headers: { Accept: 'application/rss+xml, application/xml, text/xml' } });
  const text = await res.text();
  // A name Teamtailor doesn't know answers with its HTML 404 page, not a feed: that board doesn't exist (or no longer does).
  if (!/<rss[\s>]/i.test(text)) throw new HttpError(404, url, 'not a Teamtailor job feed');
  return parseTeamtailor(text, seed.slug);
}

/**
 * JazzHR's public careers page (`<company>.applytojob.com/apply`): the title, place and link of every opening.
 * There is no JSON or XML feed per company, so this reads the page every visitor sees; the text and date are on each job's own page.
 */
export function parseJazzHr(html: string): BoardRead {
  const attr = (re: RegExp) => htmlToText(re.exec(html)?.[1] ?? '').trim();
  const company = attr(/<script type="application\/ld\+json">\s*\{[^}]*"@type":\s*"Organization",\s*"name":\s*"([^"]+)"/i) || attr(/<meta property="og:title" content="([^"]+?)\s+-\s+Career Page"/i);
  const postings: Posting[] = [];
  for (const block of html.match(/<li class="list-group-item">[\s\S]*?<\/li>\s*<\/ul>\s*<\/li>/gi) ?? []) {
    const link = /<h3[^>]*list-group-item-heading[^>]*>\s*<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(block);
    const code = /\/apply\/([A-Za-z0-9]+)(?:\/|$)/.exec(link?.[1] ?? '')?.[1];
    const title = htmlToText(link?.[2] ?? '').trim();
    if (!link || !code || !title) continue;
    const raw = htmlToText(/fa-map-marker'?"?><\/i>([\s\S]*?)<\/li>/i.exec(block)?.[1] ?? '').trim();
    // Some companies write only the state's letters ("NJ"), which says nothing to a reader of the place.
    const place = STATE_NAMES[raw] ?? raw;
    const remote = /\bremote\b/i.test(place);
    postings.push({
      sourceJobId: code,
      title,
      locations: place ? [place] : [],
      description: '',
      url: link[1]!.replace(/&amp;/g, '&'),
      postedAt: null,
      listOnly: true,
      ...(remote ? { remote: true } : {}),
    });
  }
  return { ...(company ? { company } : {}), postings };
}

async function jazzhr(seed: Seed, context: ReadContext): Promise<BoardRead> {
  const url = `https://${seed.slug}.applytojob.com/apply`;
  const res = await context.http.request(url, { headers: { Accept: 'text/html' } });
  const html = await res.text();
  // A name JazzHR doesn't know answers with a page that has no job list at all: no such board.
  if (!/resumator-jobboard|job-board-list/i.test(html)) throw new HttpError(404, url, 'not a JazzHR careers page');
  const read = parseJazzHr(html);
  await readJobPages(seed, read.postings, context, (page) => ({ ...parseJobPage(page), form: jazzForm(page) }));
  return read;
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

interface HireologyPage {
  data?: Array<{
    id?: number;
    name?: string;
    created_at?: string;
    status?: string;
    /** "Full Time - hourly", "Part Time - salary", "Full Time - commission only". */
    employment_status?: string | null;
    job_description?: string | null;
    locations?: Array<{ city?: string | null; state?: string | null; zip_code?: string | null }>;
    remote?: boolean | null;
    hybrid?: boolean | null;
    /** The company asked not to be named. */
    blind_posted?: boolean | null;
    career_site_url?: string | null;
    organization?: { name?: string | null } | null;
    compensation?: { is_comp_range?: boolean | null; comp_single_amount?: string | null; comp_range_min?: string | null; comp_range_max?: string | null; comp_period?: string | null } | null;
  }>;
  count?: number;
}

/**
 * Hireology's public careers API (`api.hireology.com/v2/public/careers/<board>`), the one its careers pages show:
 * full text, place, pay and type in one request. A dealer group's board lists each store's jobs under the store's name.
 */
export function parseHireology(data: HireologyPage): BoardRead {
  const postings: Posting[] = [];
  for (const j of data.data ?? []) {
    // A job whose company asked not to be named can't be listed honestly.
    if (!j.id || !j.name || j.id < HIREOLOGY_FIRST_RECENT || j.blind_posted || (j.status && j.status !== 'Open')) continue;
    const canada = (zip?: string | null) => /^[A-Z]\d[A-Z]/i.test(zip?.trim() ?? '');
    const places = (j.locations ?? []).map((l) => [l.city?.trim(), l.state?.trim(), canada(l.zip_code) ? 'Canada' : ''].filter(Boolean).join(', ')).filter(Boolean);
    const locations = [...new Set(places)].map((l) => (j.hybrid ? `${l} (hybrid)` : l));
    if (j.remote) locations.push(`Remote (${locations.some((l) => /Canada/.test(l)) ? 'Canada' : 'United States'})`);
    const c = j.compensation;
    const [min, max] = (c?.is_comp_range ? [c.comp_range_min, c.comp_range_max] : [c?.comp_single_amount, c?.comp_single_amount]).map(Number);
    const written = j.created_at ? new Date(j.created_at) : null;
    const type = j.employment_status?.trim();
    postings.push({
      sourceJobId: String(j.id),
      title: j.name,
      ...(j.organization?.name ? { company: j.organization.name } : {}),
      locations,
      description: `${/commission only/i.test(type ?? '') ? `Job type: ${type}\n\n` : ''}${htmlToText(j.job_description ?? '')}`.trim(),
      url: j.career_site_url ?? '',
      workType: type,
      pay: payFromField({ min, max, currency: 'USD', interval: c?.comp_period ? `1 ${c.comp_period}` : '' }),
      postedAt: null,
      ...(written && !Number.isNaN(written.getTime()) ? { numbered: { n: j.id, written: written.toISOString() } } : {}),
      ...(j.remote ? { remote: true } : {}),
    });
  }
  // A single store's board carries its name; a group's has none of its own.
  const names = new Set(postings.map((p) => p.company));
  return { company: names.size === 1 ? postings[0]!.company : undefined, postings };
}

const HIREOLOGY_MAX_PAGES = 20;
async function hireology(seed: Seed, { http }: ReadContext): Promise<BoardRead> {
  const all: NonNullable<HireologyPage['data']> = [];
  let more = true;
  for (let page = 1; more && page <= HIREOLOGY_MAX_PAGES; page++) {
    const d = await http.json<HireologyPage>(`https://api.hireology.com/v2/public/careers/${encodeURIComponent(seed.slug)}?page_size=100&page=${page}`);
    all.push(...(d.data ?? []));
    more = Boolean(d.data?.length) && all.length < (d.count ?? 0);
  }
  // Jobs past the last page read are not closed ones.
  return { ...parseHireology({ data: all }), ...(more ? { truncated: true } : {}) };
}

interface PaylocityList {
  ModuleTitle?: string | null;
  Jobs?: Array<{
    JobId?: number;
    JobTitle?: string;
    LocationName?: string | null;
    PublishedDate?: string | null;
    IsInternal?: boolean | null;
    IsRemote?: boolean | null;
    /** For a remote job: 1 hybrid ("Hybrid Remote" on the page), otherwise fully remote. */
    IndeedRemoteType?: number | null;
    JobLocation?: { City?: string | null; State?: string | null; Country?: string | null } | null;
  }>;
}

/**
 * Paylocity's public careers page (`recruiting.paylocity.com/recruiting/jobs/All/<id>`): the page carries its list of
 * jobs as data, with title, place, publishing date and link. The text is on each job's own page.
 */
export function parsePaylocity(html: string): BoardRead | null {
  const raw = /window\.pageData\s*=\s*(\{[\s\S]*?\});?\s*<\/script>/.exec(html)?.[1];
  if (!raw) return null;
  const data = JSON.parse(raw) as PaylocityList;
  const postings: Posting[] = [];
  for (const j of data.Jobs ?? []) {
    if (!j.JobId || !j.JobTitle || j.IsInternal) continue;
    const l = j.JobLocation ?? {};
    const country = !l.Country || /^USA?$/i.test(l.Country) ? '' : l.Country;
    const hybrid = j.IsRemote === true && j.IndeedRemoteType === 1;
    const remote = j.IsRemote === true && !hybrid;
    // A remote job's place is often a made-up one ("Remote Worker - N/A"): only its city and state count.
    const place = [l.City?.trim(), l.State?.trim(), country].filter(Boolean).join(', ') || (remote ? '' : (j.LocationName?.trim() ?? ''));
    const locations = [...(place ? [hybrid ? `${place} (hybrid)` : place] : hybrid ? ['United States (hybrid)'] : []), ...(remote ? [`Remote (${country || 'United States'})`] : [])];
    const date = j.PublishedDate ? new Date(j.PublishedDate) : null;
    postings.push({
      sourceJobId: String(j.JobId),
      title: j.JobTitle,
      locations,
      description: '',
      url: `https://recruiting.paylocity.com/recruiting/jobs/Details/${j.JobId}`,
      listOnly: true,
      postedAt: date && !Number.isNaN(date.getTime()) ? date.toISOString() : null,
      ...(remote ? { remote: true } : {}),
    });
  }
  return { company: data.ModuleTitle?.trim() || undefined, postings };
}

/** A job's own page: every section it shows (job type, description, requirements, pay notes), and the pay from its schema.org data. */
export function parsePaylocityJob(html: string): Partial<Posting> {
  const shown = divInside(html, /<div[^>]*\bclass=["']job-preview-details["'][^>]*>/i).replace(/<a\b[^>]*apply-link-marker[\s\S]*?<\/a>/gi, '');
  return parseJobPage(html, htmlToText(shown).trim());
}

/** What a board still lists but is too old to show. */
const agedOut = (all: Posting[], cutoff: string) => all.filter((p) => p.postedAt && p.postedAt < cutoff).map((p) => p.sourceJobId);

async function paylocity(seed: Seed, context: ReadContext): Promise<BoardRead> {
  const url = `https://recruiting.paylocity.com/recruiting/jobs/All/${encodeURIComponent(seed.slug)}`;
  let html: string;
  try {
    html = await (await context.http.request(url, { headers: { Accept: 'text/html' }, redirect: 'manual' })).text();
  } catch (err) {
    // A careers page that is gone sends visitors to "job not found".
    if (err instanceof HttpError && err.status >= 300 && err.status < 400) throw new HttpError(404, url, 'no such Paylocity careers page');
    throw err;
  }
  const read = parsePaylocity(html);
  if (!read) throw new HttpError(404, url, 'not a Paylocity careers page');
  const cutoff = new Date(context.now.getTime() - MAX_AGE_DAYS * 86_400_000).toISOString();
  // Newest first, and none for listings too old to show, which are not kept either.
  const tooOld = agedOut(read.postings, cutoff);
  read.postings = read.postings.filter((p) => !p.postedAt || p.postedAt >= cutoff).sort((a, b) => (b.postedAt ?? '').localeCompare(a.postedAt ?? ''));
  await readJobPages(seed, read.postings, context, parsePaylocityJob);
  return { ...read, tooOld };
}

const ORACLE_PAGE = 200;
const ORACLE_MAX_PAGES = 10;
/** Saved jobs that a capped list no longer shows, asked about one by one: this many a visit, and a night. */
const ASKED_A_VISIT = 40;
const ASKED_A_NIGHT = 600;
const oracleApi = (slug: string) => `https://${slug}.oraclecloud.com/hcmRestApi/resources/latest`;
/** One page of an Oracle careers site's jobs, newest first: the same public list the site itself loads. */
export const oracleList = (slug: string, site: string, page = 0): string =>
  `${oracleApi(slug)}/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList.secondaryLocations,requisitionList.workLocation,requisitionList.otherWorkLocations&finder=findReqs;siteNumber=${encodeURIComponent(site)},limit=${ORACLE_PAGE},offset=${page * ORACLE_PAGE},sortBy=POSTING_DATES_DESC`;

/** One job's own record. */
const oracleDetail = (slug: string, site: string, id: string): string =>
  `${oracleApi(slug)}/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id=%22${encodeURIComponent(id)}%22,siteNumber=${encodeURIComponent(site)}`;

interface OracleList {
  items?: Array<{
    TotalJobsCount?: number;
    requisitionList?: Array<{
      Id?: string;
      Title?: string;
      PostedDate?: string | null;
      PrimaryLocation?: string | null;
      PrimaryLocationCountry?: string | null;
      /** "Remote", "Hybrid", "On-site" or "". */
      WorkplaceType?: string | null;
      secondaryLocations?: Array<{ Name?: string | null; CountryCode?: string | null }> | null;
      /** The building the job is done in, for employers who file it: often the only place that names the town. */
      workLocation?: OracleAddress[] | null;
      otherWorkLocations?: OracleAddress[] | null;
    }>;
  }>;
}

interface OracleAddress {
  LocationName?: string | null;
  TownOrCity?: string | null;
  /** The state: "OH", "Ohio" or nothing. */
  Region2?: string | null;
  PostalCode?: string | null;
  Country?: string | null;
}

/** "At Home, US", "US-Acme Remote": the address of an office nobody goes to. */
const NO_BUILDING = /\b(?:remote|home|virtual|telework|telecommut\w*|anywhere)\b/i;
const STATE_CODES = new Map(Object.entries(STATE_NAMES).flatMap(([code, name]) => [[code.toLowerCase(), code], [name.toLowerCase(), code]] as const));

/** "Texas, United States" → "TX", "United States" → '', and null for a place that names more than a state. */
const stateOnly = (place: string): string | null => {
  const [, state] = /^(?:(.+), )?united states(?: of america)?$/i.exec(place) ?? [];
  if (state) return STATE_CODES.get(state.toLowerCase()) ?? null;
  return /^united states/i.test(place) ? '' : null;
};

/**
 * The towns of a job's buildings, "Reno, NV, United States", for a job listed only under its state or the country.
 * None when an address gives neither a state nor a ZIP code, or is in another state than the job.
 */
function oracleTowns(places: readonly string[], buildings: readonly OracleAddress[]): string[] {
  const wide = places.map(stateOnly);
  if (wide.includes(null)) return [];
  const towns = buildings.flatMap((b) => {
    const town = b.TownOrCity?.replace(/\s+/g, ' ').trim();
    const state = STATE_CODES.get(b.Region2?.trim().toLowerCase() ?? '') ?? zipState(b.PostalCode?.trim() ?? '');
    return town && state && b.Country === 'US' && (wide.includes('') || wide.includes(state)) && !NO_BUILDING.test(b.LocationName ?? '') ? [`${town}, ${state}, United States`] : [];
  });
  return [...new Set(towns)];
}

/** The US jobs on one page of an Oracle list. Most of these employers hire worldwide; jobs abroad are left out. */
export function parseOracle(data: OracleList, slug: string, site: string): { postings: Posting[]; total: number; listed: number; oldest: string } {
  const list = data.items?.[0]?.requisitionList ?? [];
  const postings: Posting[] = [];
  for (const j of list) {
    if (!j.Id || !j.Title) continue;
    const places = [
      { name: j.PrimaryLocation, country: j.PrimaryLocationCountry },
      ...(j.secondaryLocations ?? []).map((l) => ({ name: l.Name, country: l.CountryCode })),
    ].flatMap((p) => (p.country === 'US' && p.name?.trim() ? [p.name.trim()] : []));
    if (!places.length) continue;
    const remote = j.WorkplaceType === 'Remote';
    const towns = remote ? [] : oracleTowns(places, [...(j.workLocation ?? []), ...(j.otherWorkLocations ?? [])]);
    const locations = towns.length ? towns : [...new Set(places)];
    postings.push({
      sourceJobId: j.Id,
      title: j.Title.trim(),
      locations: remote ? ['Remote (United States)', ...locations.filter((l) => l !== 'United States')] : j.WorkplaceType === 'Hybrid' ? locations.map((l) => `${l} (hybrid)`) : locations,
      description: '',
      url: `https://${slug}.oraclecloud.com/hcmUI/CandidateExperience/en/sites/${encodeURIComponent(site)}/job/${encodeURIComponent(j.Id)}`,
      listOnly: true,
      postedAt: /^\d{4}-\d{2}-\d{2}/.exec(j.PostedDate ?? '')?.[0] ?? null,
      ...(j.WorkplaceType === 'On-site' ? { told: 'onsite' as const } : {}),
      ...(remote ? { remote: true } : {}),
    });
  }
  return { postings, total: data.items?.[0]?.TotalJobsCount ?? 0, listed: list.length, oldest: list.at(-1)?.PostedDate ?? '' };
}

interface OracleDetail {
  items?: Array<{
    JobSchedule?: string | null;
    JobShift?: string | null;
    ExternalDescriptionStr?: string | null;
    ExternalResponsibilitiesStr?: string | null;
    ExternalQualificationsStr?: string | null;
    OrganizationDescriptionStr?: string | null;
    CorporateDescriptionStr?: string | null;
    /** The employer's own extra facts, shown beside the job: "Salary Range: $20 - $24", "FTE: 0.9". */
    requisitionFlexFields?: Array<{ Prompt?: string | null; Value?: string | null }> | null;
  }>;
}

/** A job's own record: its text in the order the page shows it, its extra facts, and its type. Null when it has closed. */
export function parseOracleJob(data: OracleDetail): Partial<Posting> | null {
  const j = data.items?.[0];
  if (!j) return null;
  const facts = [
    ...(j.JobShift?.trim() ? [`Shift: ${j.JobShift.trim()}`] : []),
    ...(j.requisitionFlexFields ?? []).flatMap((f) => (f.Prompt?.trim() && f.Value?.trim() ? [`${f.Prompt.trim().replace(/:$/, '')}: ${f.Value.trim()}`] : [])),
  ];
  const sections: Array<[string, string | null | undefined]> = [
    ['', j.ExternalDescriptionStr],
    ['Responsibilities', j.ExternalResponsibilitiesStr],
    ['Qualifications', j.ExternalQualificationsStr],
    ['', j.OrganizationDescriptionStr],
    ['', j.CorporateDescriptionStr],
  ];
  const text = sections.flatMap(([head, html]) => {
    const body = htmlToText(html ?? '').trim();
    return body ? [head && !body.toLowerCase().startsWith(head.toLowerCase()) ? `${head}\n${body}` : body] : [];
  });
  return { description: text.length ? [...facts, ...text].join('\n') : '', ...(j.JobSchedule?.trim() ? { workType: j.JobSchedule.trim() } : {}) };
}

/** Words a careers site adds around its employer's name: "Guthrie Careers", "Job Listings at Acme Inc.". */
const SITE_WORDS_BEFORE = /^(careers?|jobs|job listings|job openings|search jobs|opportunities)(\s+(at|with|for|in))?\s*[-–:|]?\s+/i;
const SITE_WORDS_AFTER =
  /(^|[\s\-–|:,]+)(careers?(\s+(site|section|portal|page|center|opportunities|search))?|candidate(\s+experience)?(\s+site)?|external|internal|orc|jobs?|job\s+(listings|openings|opportunities|search|board|portal)(\s*[-–]\s*global)?|([-–]\s*)?[a-z ]*\bopenings|interns?|internships?|talent acquisition|recruiting|recruitment|(web)?site|portal|opportunities|employment|20\d\d|minimal(\s+\d+)?)$/i;
/** What is left when a site was never given its employer's name, or is for one group of its people. */
const NO_EMPLOYER = /^(the|our|new|students?|faculty|staff|intern|service center|company|corporate|welcome|home|default|test|demo|global|us|usa|cx[\s_]?\d*|professional|hourly)$/i;

/** The employer in the name of an Oracle careers site, or null when it has none ("Candidate Experience site"). */
export function oracleEmployer(site: string): string | null {
  for (const part of decodeEntities(site).replace(/_/g, ' ').split(' | ')) {
    let name = part.replace(/\s+/g, ' ').trim();
    if (/^the .*\bsite$/i.test(name)) name = name.slice(4);
    for (let last = ''; last !== name; ) {
      last = name;
      name = name.replace(SITE_WORDS_AFTER, '').replace(SITE_WORDS_BEFORE, '').replace(/[\s\-–|:,]+$/, '').trim();
    }
    if (name.length > 1 && !NO_EMPLOYER.test(name)) return name;
  }
  return null;
}

/**
 * Oracle's public careers sites (`<code>.fa.<region>.oraclecloud.com`). One employer often has several that list the
 * same jobs, so the one with the most is read. The address says nothing about who the employer is: only the site's
 * own name does, and a site without one is left out rather than listed under a guess.
 */
async function oracle(seed: Seed, context: ReadContext): Promise<BoardRead> {
  const { http } = context;
  const read = async (site: string, page = 0) => parseOracle(await http.json<OracleList>(oracleList(seed.slug, site, page)), seed.slug, site);
  const sites: Array<{ site: string; first: ReturnType<typeof parseOracle> }> = [];
  let failed: unknown;
  for (const site of seed.sites ?? ['CX_1']) {
    try {
      sites.push({ site, first: await read(site) });
    } catch (err) {
      // One of the sites is gone: the others still count. Asked to slow down: stop.
      if (!(err instanceof HttpError) || err.status === 429) throw err;
      failed = err;
    }
  }
  if (!sites.length) throw failed;
  const most = Math.max(...sites.map((s) => s.first.total));
  const full = sites.filter((s) => s.first.total === most);
  const { site, first } = full[0]!;
  if (!first.listed) return { postings: [] };

  const cutoff = new Date(context.now.getTime() - MAX_AGE_DAYS * 86_400_000).toISOString().slice(0, 10);
  const postings = [...first.postings];
  let page = first;
  let truncated = false;
  for (let n = 1; page.listed === ORACLE_PAGE && n * ORACLE_PAGE < most && page.oldest >= cutoff; n++) {
    if (n === ORACLE_MAX_PAGES) {
      truncated = true;
      break;
    }
    page = await read(site, n);
    postings.push(...page.postings);
  }
  const recent = postings.filter((p) => !p.postedAt || p.postedAt >= cutoff);
  const tooOld = agedOut(postings, cutoff);
  if (!recent.length) return { postings: [], tooOld };

  // A board saved before its employer was known carries the address's code as its name ("Abcd.Fa.Us2").
  const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  let company = context.knownCompany && plain(context.knownCompany) !== plain(seed.slug) ? context.knownCompany : undefined;
  if (!company) {
    // A chain's homes can each have a site that lists the whole chain's jobs: with no name shared, whose job it is can't be told.
    const names = new Map<string, number>();
    for (const s of full) {
      const html = await (await http.request(`https://${seed.slug}.oraclecloud.com/hcmUI/CandidateExperience/en/sites/${encodeURIComponent(s.site)}`, { headers: { Accept: 'text/html' } })).text();
      const name = oracleEmployer(/<meta property="og:site_name" content="([^"]*)"/.exec(html)?.[1] ?? '');
      if (name) names.set(name, (names.get(name) ?? 0) + 1);
    }
    const [best] = [...names].sort((a, b) => b[1] - a[1]);
    if (!best || (names.size > 2 && best[1] === 1)) return { postings: [] };
    company = best[0];
  }
  const api = (p: Posting) => oracleDetail(seed.slug, site, p.sourceJobId);
  await readPages(seed, recent, context, api, async (url) => parseOracleJob(await http.json<OracleDetail>(url)));
  if (!truncated) return { company, postings: recent, tooOld };

  // Past the last page read, a job may still be open or be filled: in December 2026 over half of 143 asked about were
  // filled, and would have stayed on the site for ten days.
  const gone = new Set<string>();
  const listed = new Set(postings.map((p) => p.sourceJobId));
  const today = context.now.toISOString().slice(0, 10);
  const idOf = (j: IndexedJob) => decodeURIComponent(j.url.split('/').at(-1)!);
  const pageOf = (j: IndexedJob) => oracleDetail(seed.slug, decodeURIComponent(/\/sites\/([^/]+)\//.exec(j.url)?.[1] ?? site), idOf(j));
  const missing = (context.savedJobs ?? [])
    .filter((j) => j.lastSeen < today && !listed.has(idOf(j)) && (j.postedAt ?? j.firstSeen) >= cutoff)
    .sort((a, b) => (b.postedAt ?? '').localeCompare(a.postedAt ?? ''))
    .slice(0, ASKED_A_NIGHT);
  const ask = async (): Promise<number> => {
    const some = missing.splice(0, ASKED_A_VISIT);
    for (const j of some) {
      try {
        if (!parseOracleJob(await http.json<OracleDetail>(pageOf(j)))) gone.add(j.id);
      } catch {
        // Asked to slow down, or an outage: what wasn't answered stays as it was, and the next night asks again.
        missing.length = 0;
        break;
      }
    }
    return some.length;
  };
  if (missing.length && (await context.allowed?.(pageOf(missing[0]!))) !== false) context.later?.(ask, 'closed');
  return { company, postings: recent, truncated, gone, tooOld };
}

interface IsolvedList {
  success?: boolean;
  data?: {
    jobCount?: number | string;
    jobs?: Array<{
      id?: number | string;
      title?: string | null;
      city?: string | null;
      /** The state's letters, and its name. */
      abbreviation?: string | null;
      stateName?: string | null;
      iso3?: string | null;
      jobLocation?: string | null;
      /** "Dec 15, 2026" */
      startDateRef?: string | null;
      /** "Onsite", "Fully remote", "Work from home flexibility" or null. */
      workplaceType?: string | null;
      employmentType?: string | null;
      /** "Hourly", "Salary", "Base + Tips"… */
      payType?: string | null;
      /** "per hour", "per year", "per week", "other" or null. */
      payTypeFrame?: string | null;
      /** "85,000", "19.75" or "". */
      minSalary?: string | null;
      maxSalary?: string | null;
      payRate?: string | null;
      payDetails?: string | null;
    }>;
  };
}
type IsolvedJob = NonNullable<NonNullable<IsolvedList['data']>['jobs']>[number];

/** The pay an iSolved job states in its own fields; an amount with no unit takes it from "Hourly" or "Salary". */
export function isolvedPay(j: IsolvedJob): Pay | null {
  const words = [j.payRate, j.payDetails].map((s) => s?.trim() ?? '').filter(Boolean);
  if (j.iso3 !== 'USA' || words.some((w) => /\b(CAD|canadian)\b/i.test(w))) return null;
  const amount = (s: string | null | undefined) => Number((s ?? '').replace(/[$,\s]/g, '')) || 0;
  const [min, max] = [amount(j.minSalary), amount(j.maxSalary)];
  // Only a top amount is "up to": not what the job pays.
  if (min) return payFromField({ min, max: max || min, currency: 'USD', interval: (j.payTypeFrame ?? '').replace(' ', '-') });
  if (max) return null;
  const unit = j.payType === 'Hourly' ? ' per hour' : j.payType === 'Salary' ? ' per year' : '';
  for (const w of words) {
    const pay = parsePay(/^\$[\d,.]+(\s*(-|–|to)\s*\$?[\d,.]+)?$/i.test(w) ? w + unit : w);
    if (pay) return pay;
  }
  return null;
}

/** Countries as the site's place rules know them; most jobs abroad here are at US bases. */
const COUNTRY_NAMES: Record<string, string> = { CAN: 'Canada', MEX: 'Mexico', GBR: 'United Kingdom', IRL: 'Ireland', DEU: 'Germany', FRA: 'France', ITA: 'Italy', ESP: 'Spain', NLD: 'Netherlands', BEL: 'Belgium', POL: 'Poland', JPN: 'Japan', KOR: 'South Korea', IND: 'India', PHL: 'Philippines', AUS: 'Australia', SGP: 'Singapore', ARE: 'United Arab Emirates', PRI: 'Puerto Rico', GUM: 'Guam', VIR: 'US Virgin Islands' };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** An iSolved careers site's jobs, from the list its own page loads. */
export function parseIsolved(data: IsolvedList, host: string): Posting[] {
  const postings: Posting[] = [];
  for (const j of data.data?.jobs ?? []) {
    const title = decodeEntities(j.title ?? '').trim();
    if (!j.id || !title) continue;
    const us = j.iso3 === 'USA';
    const city = decodeEntities(j.city ?? '').trim();
    const state = (us ? j.abbreviation : j.stateName)?.trim() ?? '';
    const country = us ? '' : (COUNTRY_NAMES[j.iso3 ?? ''] ?? j.iso3?.trim() ?? '');
    const place = city ? [city, state, country].filter(Boolean).join(', ') : j.jobLocation?.trim().replace(/^USA$/, '') || j.stateName?.trim() || (us ? 'United States' : country);
    const remote = j.workplaceType === 'Fully remote';
    const day = /^([A-Z][a-z]{2}) (\d{2}), (\d{4})$/.exec(j.startDateRef ?? '');
    const month = MONTHS.indexOf(day?.[1] ?? '') + 1;
    postings.push({
      sourceJobId: String(j.id),
      title,
      locations: place ? [j.workplaceType === 'Work from home flexibility' ? `${place} (hybrid)` : place] : [],
      description: '',
      url: `https://${host}/jobs/${j.id}`,
      listOnly: true,
      postedAt: day && month ? `${day[3]}-${String(month).padStart(2, '0')}-${day[2]}` : null,
      pay: isolvedPay(j),
      ...(j.employmentType?.trim() ? { workType: j.employmentType.trim() } : {}),
      ...(j.workplaceType === 'Onsite' ? { told: 'onsite' as const } : {}),
      ...(remote ? { remote: true } : {}),
    });
  }
  return postings;
}

/**
 * iSolved's careers sites (`<company>.isolvedhire.com`, or `.applicantpro.com` from before it had that name), used by
 * small US employers. The page every visitor opens loads its list by the site's number, which only that page tells:
 * it is kept with the board, so later visits ask for the list alone.
 */
async function isolved(seed: Seed, context: ReadContext): Promise<BoardRead> {
  const { http } = context;
  const host = seed.host ?? `${seed.slug}.isolvedhire.com`;
  const list = (id: string) => http.json<IsolvedList>(`https://${host}/core/jobs/${id}?getParams=%7B%7D`, { redirect: 'manual' });
  let siteId = context.siteId;
  let company: string | undefined;
  let data: IsolvedList | undefined;
  if (siteId) {
    try {
      data = await list(siteId);
    } catch (err) {
      // Asked to slow down, or an outage: next time. Anything else: the site may have closed or moved, which its page says.
      if (!(err instanceof SyntaxError) && !(err instanceof HttpError && err.status < 500 && err.status !== 429)) throw err;
    }
  }
  if (!data?.data?.jobs) {
    const url = `https://${host}/jobs/`;
    const html = await (await http.request(url, { headers: { Accept: 'text/html' } })).text();
    // A closed site sends visitors to a page that says "This career site has been disabled."
    siteId = /"domain_id":\s*"?(\d+)/.exec(html)?.[1];
    if (!siteId) throw new HttpError(404, url, 'no iSolved careers site here');
    company = decodeEntities(/<meta property="og:title" content="Current Career Opportunities at ([^"]+)"/i.exec(html)?.[1] ?? '').trim() || undefined;
    try {
      data = await list(siteId);
    } catch (err) {
      if (err instanceof SyntaxError) throw new HttpError(500, url, 'its job list is not a list');
      throw err;
    }
  }
  const all = parseIsolved(data, host);
  const cutoff = new Date(context.now.getTime() - MAX_AGE_DAYS * 86_400_000).toISOString().slice(0, 10);
  const postings = all.filter((p) => !p.postedAt || p.postedAt >= cutoff);
  // Job numbers count up, so the highest is the newest.
  await readJobPages(seed, [...postings].sort((a, b) => Number(b.sourceJobId) - Number(a.sourceJobId)), context);
  // The list stops at 300 jobs.
  return { ...(company ? { company } : {}), siteId, postings, tooOld: agedOut(all, cutoff), ...(Number(data.data?.jobCount) > all.length ? { truncated: true } : {}) };
}

/** Codes are written out: as the last part of a place, "CA" would read as California, "DE" as Delaware and "IN" as Indiana. */
const SITE_COUNTRIES: Record<string, string> = { us: 'United States', usa: 'United States', 'united states of america': 'United States', ca: 'Canada', can: 'Canada' };
const REGION_NAMES = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
const countryName = (c: string) => SITE_COUNTRIES[c.toLowerCase()] ?? (/^[A-Z]{2}$/.test(c) ? REGION_NAMES.of(c) : undefined) ?? c;

/** One job on an employer's own careers site, or null when its page no longer offers one (filled, expired). */
export function parseSiteJob(html: string, site: EmployerSite, today: string): Omit<Posting, 'sourceJobId' | 'url'> | null {
  const data = site.read ? site.read(html) : jobPostingIn(html);
  const title = decodeEntities(data?.title ?? '').trim();
  const { description = '', postedAt } = parseJobPage(html, '', data);
  // With no posting day the job's age can't be told.
  if (!data || !title || !postedAt || (/^\d{4}-\d{2}-\d{2}/.test(data.validThrough ?? '') && data.validThrough!.slice(0, 10) < today)) return null;
  const locations = [data.jobLocation ?? []].flat().flatMap((p) => {
    const a = p?.address;
    const country = typeof a?.addressCountry === 'string' ? a.addressCountry : (a?.addressCountry?.name ?? '');
    // "Indiana, Pennsylvania" names two states unless the state is written as its code.
    const region = decodeEntities(a?.addressRegion ?? '').trim().replace(/,\s*US$/, ''); // "CA,US"
    const code = Object.keys(STATE_NAMES).find((c) => STATE_NAMES[c]!.toLowerCase() === region.toLowerCase());
    const place = [a?.addressLocality, code ?? region, countryName(country.trim())].map((x) => decodeEntities(x ?? '').trim()).filter(Boolean).join(', ');
    return place ? [place] : [];
  });
  const text = `${title}\n${description}`;
  const at = (brand: string) => text.search(new RegExp(`(?<![\\p{L}\\d])${brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/['’]/g, "['’]")}(?![\\p{L}\\d])`, 'iu'));
  // A page that names its own shop is believed over the first one its text names.
  const own = decodeEntities(data.hiringOrganization?.name ?? '').trim();
  const brand = site.read ? site.brands?.find((b) => b === own) : (site.brands ?? []).map((b) => ({ b, i: at(b) })).filter((x) => x.i >= 0).sort((a, b) => a.i - b.i)[0]?.b;
  const workType = [data.employmentType ?? []].flat().map((t) => t.toLowerCase().replace(/_/g, '-')).filter((t) => KIND_OF_JOB.test(t)).join(', ');
  return { title, locations: [...new Set(locations)], description, postedAt, ...(workType ? { workType } : {}), ...(brand ? { company: brand } : {}) };
}

/** Pages read on one turn of an employer's own site; it takes turns until all are read, and is saved after each. */
const SITE_PAGES_A_TURN = 150;
/** A turn is not stopped halfway, so on a slow site it is shorter: a long one would run past the end of the crawl, unsaved. */
const SITE_TURN_MS = 5 * 60_000;
/** One page that fails is passed over; this many in a row mean the site is down, and the rest waits for the next run. */
const SITE_FAILURES = 3;
/** A page shorter than this, without a word on it, is empty: real ones run to thousands of characters. */
const SITE_EMPTY = 200;
/** A sitemap can keep a job after it is filled, so a page is opened again this many days after it was last read. */
const SITE_REREAD_DAYS = 14;
const ENDS_IN_CODE = /, [A-Z]{2}$/;
/** Pages read before this day may hold a country's code instead of its name. */
const CODES_WRITTEN_OUT = '2026-12-27';

/**
 * An employer's own careers site (employer-sites.ts). Its sitemap says which jobs there are, and nothing but their
 * addresses, so a job is listed once its own page has been read; that is done once, then again every two weeks.
 */
async function site(seed: Seed, { http, now, saved, allowed, later }: ReadContext): Promise<BoardRead> {
  const from = employerSite(seed.slug);
  if (!from) throw new HttpError(404, `https://${seed.slug}/`, 'no longer in the list of employer sites');
  const today = now.toISOString().slice(0, 10);
  const load = async (url: string) => (await http.request(url, { headers: { Accept: 'application/xml,text/xml,*/*' } })).text();
  const locs = (xml: string) => [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s][^<\]]*)/gi)].map((m) => decodeEntities(m[1]!).trim());
  const map = await load(from.sitemap);
  let addresses = locs(map);
  if (/<sitemapindex/i.test(map)) {
    const parts = addresses.filter((u) => URL.canParse(u) && new URL(u).host === seed.slug);
    addresses = [];
    // One that can't be read fails the whole read: its jobs would look closed.
    for (const p of parts) if ((await allowed?.(p)) !== false) addresses.push(...locs(await load(p)));
  }
  const jobs = new Map(addresses.flatMap((u) => (from.job.exec(u) ? [[from.job.exec(u)![1]!, u] as const] : [])));
  // An empty sitemap is a broken one: an employer this size always has openings.
  if (!jobs.size) throw new HttpError(500, from.sitemap, 'its sitemap lists no jobs');

  const postings: Posting[] = [];
  let unread: string[] = [];
  let listed = 0;
  const again: string[] = [];
  const oldest = new Date(now.getTime() - MAX_AGE_DAYS * 86_400_000).toISOString().slice(0, 10);
  const reread = new Date(now.getTime() - SITE_REREAD_DAYS * 86_400_000).toISOString().slice(0, 10);
  // On a site that writes out "United States", a place that ends in a code is abroad, read before codes were written
  // out: "Barcelona, CT, ES" stood in Connecticut and "Pune, IN" in Indiana. Those pages are read again now.
  const saidBefore = [...jobs.keys()].flatMap((id) => saved?.(id)?.locations ?? []);
  const writesCountry = saidBefore.filter((l) => l.endsWith(', United States')).length > saidBefore.filter((l) => ENDS_IN_CODE.test(l)).length;
  for (const [id, url] of jobs) {
    const old = saved?.(id);
    if (!old?.pageRead) {
      unread.push(id);
      continue;
    }
    postings.push({ sourceJobId: id, title: old.title, locations: old.locations, description: '', url, postedAt: old.postedAt, company: old.company, listOnly: true, ...(old.workType ? { workType: old.workType } : {}) });
    if ((old.postedAt ?? today) < oldest) continue;
    if (old.country !== 'intl') listed++;
    if (writesCountry && old.pageRead < CODES_WRITTEN_OUT && old.locations.some((l) => ENDS_IN_CODE.test(l))) again.unshift(id);
    else if (old.pageRead < reread) again.push(id);
  }
  // Of a big employer's jobs only so many are listed: the same steady pick each day, spread over all its places.
  if (from.most !== undefined) {
    const at = (id: string) => createHash('sha256').update(id).digest('hex');
    unread = unread.map((id) => [at(id), id] as const).sort(([a], [b]) => (a < b ? -1 : 1)).slice(0, Math.max(0, from.most - listed)).map(([, id]) => id);
  }
  const queue = [...unread, ...again];
  const turn = Math.max(1, Math.min(SITE_PAGES_A_TURN, Math.floor(SITE_TURN_MS / (from.everyMs ?? 1000))));
  // More than a site puts up in a day: most of these have been there a while, whatever day their pages say.
  const filling = unread.length > Math.max(SITE_PAGES_A_TURN, jobs.size / 10);
  const some = async (): Promise<number> => {
    // What the last turn read is saved by now.
    for (const p of postings) p.listOnly = true;
    let got = 0;
    let failed = 0;
    for (const id of queue.splice(0, turn)) {
      const url = jobs.get(id)!;
      if ((await allowed?.(url)) === false) continue;
      let job: ReturnType<typeof parseSiteJob> = null;
      try {
        const html = await (await http.request(url, { headers: { Accept: 'text/html' }, redirect: 'manual' })).text();
        // A page with nothing on it is how some sites say "too fast": it says nothing about the job.
        if (html.length < SITE_EMPTY && !htmlToText(html).trim()) throw new Error('empty page');
        job = parseSiteJob(html, from, today);
      } catch (err) {
        // Gone or sent elsewhere: the job is closed. Asked to slow down or stay out: the rest waits for the next run.
        const status = err instanceof HttpError ? err.status : 0;
        if (!(status === 404 || status === 410 || (status >= 300 && status < 400))) {
          if (status === 429 || status === 403 || status === 401 || ++failed >= SITE_FAILURES) {
            queue.length = 0;
            break;
          }
          continue;
        }
      }
      failed = 0;
      got++;
      const at = postings.findIndex((p) => p.sourceJobId === id);
      if (at >= 0) postings.splice(at, 1);
      if (job) postings.push({ ...job, sourceJobId: id, url, listOnly: false });
    }
    return got;
  };
  if ((await some()) && queue.length) later?.(some);
  return { company: from.name, postings, ...(filling ? { filling } : {}), ...(from.newestOnly ? { truncated: true } : {}) };
}

/** All federal announcements, one board of many employers. Read only with a key (cli.ts). */
async function usajobs(_seed: Seed, { http, now, usajobsKey }: ReadContext): Promise<BoardRead> {
  if (!usajobsKey) throw new Error('no key for USAJOBS');
  return readUsajobs(http, usajobsKey, now.toISOString().slice(0, 10), new Date(now.getTime() - MAX_AGE_DAYS * 86_400_000).toISOString().slice(0, 10));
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
  gem,
  teamtailor,
  jazzhr,
  hireology,
  paylocity,
  oracle,
  isolved,
  applitrack,
  workday,
  site,
  usajobs,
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
    case 'gem':
      return 'api.gem.com';
    case 'teamtailor':
      return 'teamtailor.com';
    case 'jazzhr':
      return 'applytojob.com';
    case 'hireology':
      return 'api.hireology.com';
    case 'paylocity':
      return 'recruiting.paylocity.com';
    case 'oracle':
      return 'oraclecloud.com';
    case 'isolved':
      return seed.host?.endsWith('.applicantpro.com') ? 'applicantpro.com' : 'isolvedhire.com';
    case 'applitrack':
      return 'www.applitrack.com';
    case 'site':
      return seed.slug;
    case 'usajobs':
      return 'data.usajobs.gov';
    case 'workday':
      return 'myworkdayjobs.com';
  }
}
