/**
 * The job posting a form belongs to, read when the person presses Fill (or has filling by itself on), so a resume can
 * be made for it. It is on the form's own page, or on the page the form was opened from on the same site ("/jobs/12"
 * for "/jobs/12/apply"). Whatever isn't clearly one job's description is not used: a resume for the wrong job is worse
 * than the person's own.
 */
export interface Posting {
  title: string;
  company: string;
  text: string;
}
const LONGEST = 60_000;
const SHORTEST = 300;

const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const BLOCKS = 'p,div,section,h1,h2,h3,h4,h5,h6,ul,ol,tr,dt,dd';

/** Text with its lines, also from a page that isn't on screen (innerText needs one that is). */
function linesOf(root: Element): string {
  const copy = root.cloneNode(true) as Element;
  for (const e of copy.querySelectorAll('script, style, noscript, template, svg, form, nav, header, footer, aside, button, select, textarea, input, applypilot-filler')) e.remove();
  for (const e of copy.querySelectorAll('br')) e.replaceWith('\n');
  for (const e of copy.querySelectorAll('li')) {
    e.prepend('\n- ');
    e.append('\n');
  }
  for (const e of copy.querySelectorAll(BLOCKS)) {
    e.prepend('\n');
    e.append('\n');
  }
  return (copy.textContent ?? '').replace(/[^\S\n]+/g, ' ').replace(/ ?\n[\s]*/g, '\n').trim().slice(0, LONGEST);
}

const textOfHtml = (html: string) => {
  const parse = (h: string) => linesOf(new DOMParser().parseFromString(h, 'text/html').body);
  const text = parse(html);
  return /<(p|li|br|div|h\d)\b/i.test(text) ? parse(text) : text; // some sites escape it twice
};

/** The page's own data for search engines, when it describes exactly one job. */
function fromData(doc: Document): Posting | null {
  const jobs: Array<Record<string, unknown>> = [];
  const visit = (x: unknown): void => {
    if (Array.isArray(x)) return x.forEach(visit);
    if (!x || typeof x !== 'object') return;
    const o = x as Record<string, unknown>;
    if ([o['@type']].flat().includes('JobPosting')) jobs.push(o);
    else visit(o['@graph']);
  };
  for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      visit(JSON.parse(s.textContent ?? ''));
    } catch {
      // not JSON
    }
  }
  const job = jobs[0];
  if (jobs.length !== 1 || typeof job?.['title'] !== 'string' || typeof job['description'] !== 'string') return null;
  const org = job['hiringOrganization'] as { name?: unknown } | string | undefined;
  const company = typeof org === 'string' ? org : typeof org?.name === 'string' ? org.name : '';
  return { title: clean(job['title']), company: clean(company), text: textOfHtml(job['description']) };
}

/** What the page calls the job, for the record of what was sent. */
export function jobName(doc: Document = document): { title: string; company: string } {
  const data = fromData(doc);
  if (data && (doc !== document || shows(doc, data.title))) return { title: data.title, company: data.company };
  const og = (p: string) => clean(doc.querySelector(`meta[property="og:${p}"]`)?.getAttribute('content'));
  const named = /^job application for (.+) at (.+)$/i.exec(clean(doc.title));
  if (named) return { title: named[1]!, company: named[2]! };
  const h1 = [...doc.querySelectorAll('h1')].map((h) => clean(h.textContent)).find((t) => t && !/^(apply|application|careers?|jobs?|step \d+)\b/i.test(t));
  return { title: (h1 || og('title') || clean(doc.title)).slice(0, 200), company: og('site_name').slice(0, 120) };
}

/** Pages that change without loading anew can still hold the data of the job looked at before. */
const shows = (doc: Document, title: string) => clean(`${doc.title} ${doc.body?.textContent ?? ''}`).toLowerCase().includes(title.toLowerCase());

const DESCRIPTIONS = '[data-automation-id="jobPostingDescription"], .job__description, .posting-page, [class*="jobDescription"], [class*="job-description"], [class*="description" i], [id*="description" i]';
const ABOUT_A_JOB = [/\b(responsibilit|duties|what you('|’)ll do|you will)/i, /\b(requirements?|qualifications?|must have|who you are)\b/i, /\bexperience\b/i, /\b(full|part)[- ]time\b|\bshifts?\b|\bsalary\b|\bper hour\b|\bbenefits\b/i, /\b(skills?|degree|diploma|license)\b/i];
const aboutAJob = (text: string) => text.length >= SHORTEST && ABOUT_A_JOB.filter((r) => r.test(text)).length >= 2;

/** The posting on this page, or null. `live`: the page on screen, not one just fetched. */
export function postingIn(doc: Document, live = doc === document): Posting | null {
  const data = fromData(doc);
  if (data && data.text.length >= SHORTEST && (!live || shows(doc, data.title))) return data;
  const texts = [...doc.querySelectorAll(DESCRIPTIONS)].filter((e) => !e.closest('form')).map(linesOf);
  const marked = texts.sort((a, b) => b.length - a.length)[0] ?? '';
  const rest = () => linesOf(doc.querySelector('main') ?? doc.querySelector('article') ?? doc.body);
  const text = aboutAJob(marked) ? marked : rest();
  return aboutAJob(text) ? { ...jobName(doc), text } : null;
}

/** The posting's own page for a form's address, on the same site. Null when the address doesn't say. */
export function postingUrl(form: string): string | null {
  let u: URL;
  try {
    u = new URL(form);
  } catch {
    return null;
  }
  if (/(^|\.)greenhouse\.io$/.test(u.hostname) && u.pathname.startsWith('/embed/job_app')) {
    const [board, token] = [u.searchParams.get('for'), u.searchParams.get('token')];
    return board && token && /^[\w-]+$/.test(board) && /^\d+$/.test(token) ? `${u.origin}/${board}/jobs/${token}` : null;
  }
  const path = u.pathname.replace(/\/(apply|application|apply-now)(\/.*)?$/i, '');
  if (path === u.pathname || !/\d|[a-z]+-[a-z]+/i.test(path)) return null;
  return u.origin + path;
}

/** Reads the posting on this page, else on the page it belongs to (one request, to the same site, without cookies). */
export async function readPosting(): Promise<Posting | null> {
  const here = postingIn(document);
  if (here) return here;
  const url = postingUrl(location.href);
  if (!url || !/^https?:/.test(url)) return null;
  try {
    const res = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(8000) });
    // Sent somewhere else, such as the company's list of jobs: not this posting.
    if (!res.ok || new URL(res.url || url).pathname.replace(/\/$/, '') !== new URL(url).pathname.replace(/\/$/, '')) return null;
    return postingIn(new DOMParser().parseFromString(await res.text(), 'text/html'), false);
  } catch {
    return null;
  }
}
