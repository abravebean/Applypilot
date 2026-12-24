import type { BotConfig } from '@applypilot/core/config/types.ts';
import { postingKey } from '@applypilot/core/apply/application-id.ts';
import { readStories, type SavedStory } from '@applypilot/core/tailoring/story.ts';
import type { RememberedAnswers } from '@applypilot/core/apply/remembered.ts';
import type { SourceName } from '@applypilot/core/discovery/types.ts';
import { coverLetterFileName, writeCoverLetter } from '@applypilot/core/tailoring/cover-letter.ts';
import { writeWhyHere } from '@applypilot/core/tailoring/why-here.ts';
import { renderCoverLetterPdf } from '@applypilot/core/tailoring/resume-pdf.ts';
import { getConfig } from './profile.ts';
import { getApplications, getJobs, getPrefs, KEYS, type KV, type StoredJob } from './store.ts';
import { getOwnResume } from './own-resume.ts';
import { placeFor } from './places.ts';
import { resumeFileName, tailorJob } from './tailor.ts';

/**
 * What a form filler needs on a company's application page, from the person's own stored data:
 * their config (contact details and the answers only they gave; EEO always "decline"), the job this page
 * belongs to (matched by its application or posting URL), and that job's one-page resume as a file.
 *
 * The filler fills; the person reviews and presses Submit. Nothing here submits or sends anything.
 */
export interface FillContext {
  config: BotConfig;
  job: StoredJob | null;
  resume: { file: File; name: string } | null;
}

// One rule for "same posting" everywhere: core's, which application ids are built from too.
export { postingKey } from '@applypilot/core/apply/application-id.ts';

export function samePosting(pageUrl: string, jobUrl: string | null): boolean {
  if (!jobUrl) return false;
  const a = postingKey(pageUrl);
  return a !== '' && a === postingKey(jobUrl);
}

/** Greenhouse's embeddable form names the board and job in its query instead of the path. */
function greenhouseEmbed(pageUrl: string): string | null {
  try {
    const u = new URL(pageUrl);
    if (!/greenhouse\.io$/.test(u.hostname) || !u.pathname.startsWith('/embed/job_app')) return null;
    const board = u.searchParams.get('for');
    const token = u.searchParams.get('token');
    return board && token ? `https://job-boards.greenhouse.io/${board}/jobs/${token}` : null;
  } catch {
    return null;
  }
}

export async function fillContextFor(kv: KV, pageUrl: string): Promise<FillContext | null> {
  const config = await getConfig(kv);
  if (!config) return null; // not set up: the filler should say so instead of guessing
  const url = greenhouseEmbed(pageUrl) ?? pageUrl;
  // Exactly one job must match; with two candidates the wrong resume could be attached, so neither is used.
  const matches = Object.values(await getJobs(kv)).filter((j) => samePosting(url, j.applyUrl) || samePosting(url, j.listingUrl));
  const job = matches.length === 1 ? matches[0]! : null;
  let resume: FillContext['resume'] = null;
  if (job) {
    const r = await tailorJob(kv, config, job.id);
    if (r.ok && r.pdf) {
      const name = resumeFileName(config.profile.display_name);
      resume = { name, file: new File([r.pdf as BlobPart], name, { type: 'application/pdf' }) };
    }
  }
  return { config, job, resume };
}

/** A file as a message can carry it (extension messages are JSON: no Blob or Uint8Array). */
export interface PayloadFile {
  name: string;
  base64: string;
}

/**
 * What the background sends to the form filler on a company's page. Plain JSON. When she already recorded this
 * job as applied, `appliedAt` is set and no resume or letter is built: the filler shows that and fills nothing.
 */
export type FillPayload =
  | { ok: false; reason: 'setup' }
  | {
      ok: true;
      config: BotConfig;
      source: SourceName;
      job: { id: string; title: string; company: string; places: string[] } | null;
      appliedAt: string | null;
      resume: PayloadFile | null;
      coverLetter: { text: string; body: string; why?: string; file: PayloadFile } | null;
      /** Answers they gave on earlier forms to questions setup doesn't cover. */
      remembered?: RememberedAnswers;
      /** Their “Tell us about a time” stories from the website, offered to tap on a story question. */
      stories?: SavedStory[];
      /** Whether new answers are kept too (they can turn it off). */
      remember?: boolean;
      /** What they typed on this very form before it closed. */
      place?: Record<string, string> | null;
      /** Their own resume file, and which of the two they want attached. */
      own?: PayloadFile | null;
      attach?: 'made' | 'own';
      /** Whether a copy of what they send is kept (they can turn it off). */
      saveSent?: boolean;
    };

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(b64: string): Uint8Array {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

/** The resume last built in the popup, and the posting it was built for. Kept until Chrome closes. */
export interface MadeResume extends PayloadFile {
  url: string;
}
export const MADE_KEY = 'madeResume';

/**
 * Whether a form page belongs to the posting a resume was built on: the same page, or a step under it
 * ("/jobs/123" and "/jobs/123/apply"). The address must name one job; a "/careers" page could show any.
 */
export function formOfPosting(posting: string, form: string): boolean {
  try {
    const [a, b] = [new URL(posting), new URL(form)];
    const path = (u: URL) => u.pathname.replace(/\/+$/, '');
    const own = [...a.searchParams].filter(([k]) => !/^(utm_|ref$|referrer$|source$|src$|gh_src$|lever-)/i.test(k));
    const names = path(a) + own.map(([, v]) => ` ${v}`).join('') + a.hash;
    if (!/\d|[a-z]+-[a-z]+/i.test(names)) return false;
    return (
      a.origin === b.origin &&
      (path(b) === path(a) || path(b).startsWith(`${path(a)}/`)) &&
      own.every(([k, v]) => b.searchParams.get(k) === v) &&
      (!/\d/.test(a.hash) || b.hash === a.hash || b.hash.startsWith(`${a.hash}/`))
    );
  } catch {
    return false;
  }
}

/** The board a form page belongs to, for "how did you hear about us?". */
function sourceOf(pageUrl: string, job: StoredJob | null): SourceName {
  if (job) return job.source;
  try {
    const host = new URL(pageUrl).hostname;
    if (/(^|\.)greenhouse\.io$/.test(host)) return 'greenhouse';
    if (host === 'jobs.lever.co') return 'lever';
    if (host === 'jobs.ashbyhq.com') return 'ashby';
  } catch {
    // not a URL
  }
  return 'manual';
}

export async function fillPayload(kv: KV, pageUrl: string, made?: MadeResume): Promise<FillPayload> {
  const config = await getConfig(kv);
  if (!config) return { ok: false, reason: 'setup' };
  const url = greenhouseEmbed(pageUrl) ?? pageUrl;
  const matches = Object.values(await getJobs(kv)).filter((j) => samePosting(url, j.applyUrl) || samePosting(url, j.listingUrl));
  const job = matches.length === 1 ? matches[0]! : null;
  const base = { ok: true as const, config, source: sourceOf(url, job), job: job && { id: job.id, title: job.title, company: job.company, places: job.locations } };
  const applied = job ? (await getApplications(kv))[job.id] : undefined;
  if (applied) return { ...base, appliedAt: applied.appliedAt, resume: null, coverLetter: null };
  let resume: PayloadFile | null = null;
  let coverLetter: Extract<FillPayload, { ok: true }>['coverLetter'] = null;
  if (job) {
    const r = await tailorJob(kv, config, job.id);
    if (r.ok && r.pdf) {
      const name = config.profile.display_name;
      resume = { name: resumeFileName(name), base64: toBase64(r.pdf) };
      const about = { ...job, description: job.descriptionText };
      const letter = writeCoverLetter(r.resume, about);
      const why = writeWhyHere(r.resume, about);
      const pdf = await renderCoverLetterPdf(letter, name);
      coverLetter = { ...letter, ...(why ? { why } : {}), file: { name: coverLetterFileName(name, job.company), base64: toBase64(pdf.pdf) } };
    }
  }
  if (!resume && made && formOfPosting(made.url, pageUrl)) resume = { name: made.name, base64: made.base64 };
  const prefs = await getPrefs(kv);
  return { ...base, appliedAt: null, resume, coverLetter, own: await getOwnResume(kv), attach: prefs.attachResume, saveSent: prefs.saveSent, remembered: (await kv.get<RememberedAnswers>(KEYS.remembered)) ?? {}, stories: readStories(await kv.get(KEYS.stories)), remember: prefs.rememberAnswers, place: await placeFor(kv, pageUrl) };
}
