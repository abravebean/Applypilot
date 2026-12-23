import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { parseResume, pdfLines } from '@applypilot/core/onboard/parse-resume.ts';
import { encodeIndex, type Job } from '@applypilot/web/src/shared.ts';
import { SITE } from '../src/index-feed.ts';

/** A fictional Denver nurse's setup, built from her PDF resume the way the setup page builds it. */
type Board = { name: string; ats: 'greenhouse' | 'lever' | 'ashby'; board: string };
export async function nurseSetup(employers: Board[] = [{ name: 'Denver Health', ats: 'greenhouse', board: 'denverhealth' }]) {
  const draft = parseResume(await pdfLines(new Uint8Array(readFileSync('tests/fixtures/maria-lopez-rn.pdf'))));
  return {
    timezone: 'America/Denver',
    contact: { firstName: 'Maria', lastName: 'Lopez', email: 'maria.lopez@example.com', phone: '303-555-0188' },
    location: { city: 'Denver', state: 'CO' },
    experienceYears: 4,
    master: { ...draft.master, contact: { ...draft.master.contact, name: 'Maria Lopez', email: 'maria.lopez@example.com', phone: '303-555-0188', location: 'Denver, CO' } },
    targets: { titles: ['Registered Nurse', 'RN'], nearbyCities: ['Aurora', 'Lakewood'], remoteUs: false, industries: ['healthcare', 'hospital'], qaPreset: false, employers },
    answers: {
      authorizedToWorkInUs: true,
      requiresSponsorship: false,
      salaryUsd: null,
      noticeWeeks: 2,
      willingToRelocate: false,
      arrangements: ['onsite' as const],
      over18: true,
      backgroundCheckOk: true,
      consentDataProcessing: true,
    },
  };
}

const esc = (html: string) => html.replace(/</g, '&lt;').replace(/>/g, '&gt;');

export const NURSE_JOBS = [
  {
    id: 101,
    title: 'Registered Nurse - Telemetry',
    location: { name: 'Denver, CO' },
    absolute_url: 'https://job-boards.greenhouse.io/denverhealth/jobs/101',
    content: esc('<p>Join our telemetry unit.</p><h3>Requirements</h3><ul><li>Active Colorado RN license</li><li>2+ years of acute care experience</li><li>BLS and ACLS</li><li>Telemetry monitoring, IV therapy, patient assessment</li><li>Epic EHR</li></ul><p>A Level I trauma hospital and healthcare system.</p><p>Pay: $38.50 - $52.00 per hour, plus shift differentials.</p>'),
    first_published: '2026-12-07T10:00:00Z',
  },
  {
    id: 102,
    title: 'Registered Nurse - Medical Surgical',
    location: { name: 'Aurora, CO' },
    absolute_url: 'https://job-boards.greenhouse.io/denverhealth/jobs/102',
    content: esc('<h3>Requirements</h3><ul><li>Colorado RN license</li><li>1+ years med-surg experience</li><li>Wound care, medication administration, BLS</li></ul><p>Community hospital.</p>'),
    first_published: '2026-12-06T10:00:00Z',
  },
  {
    id: 103,
    title: 'Registered Nurse - ICU',
    location: { name: 'Seattle, WA' },
    absolute_url: 'https://job-boards.greenhouse.io/denverhealth/jobs/103',
    content: esc('<ul><li>ICU nursing</li></ul>'),
    first_published: '2026-12-06T10:00:00Z',
  },
  {
    id: 104,
    title: 'Senior Software Engineer',
    location: { name: 'Denver, CO' },
    absolute_url: 'https://job-boards.greenhouse.io/denverhealth/jobs/104',
    content: esc('<ul><li>8+ years of Java</li></ul>'),
    first_published: '2026-12-06T10:00:00Z',
  },
];

/** A job in the site's shared index, with its full-text file (d/<id>.json). */
export interface SiteJob {
  job: Partial<Job> & Pick<Job, 'id' | 'title' | 'company' | 'location'>;
  description: string;
  url: string;
  ats?: string;
}

/** One of the site's zipped job files (`packOf`), holding these jobs. */
export const packed = (jobs: Array<{ id: string }>) => new Response(gzipSync(JSON.stringify(Object.fromEntries(jobs.map((j) => [j.id, j])))), { headers: { 'content-type': 'application/gzip' } });

/** The site's index.json and d/ files for these jobs, keyed by URL. */
export function siteFiles(jobs: SiteJob[], day = '2026-12-08'): Map<string, unknown> {
  const full: Job[] = jobs.map(({ job }) => ({
    moreLocations: 0, states: [], country: 'us', workplace: 'onsite', field: 'healthcare' as Job['field'], level: 'mid', pay: null,
    posted: day, skills: [], yearsMin: null, place: '', otherPlaces: [], ...job,
  }));
  const files = new Map<string, unknown>([[`${SITE}/data/index.json`, encodeIndex(full, day)]]);
  jobs.forEach((s, i) => files.set(`${SITE}/d/${s.job.id}.json`, { ...full[i], locations: [s.job.location], description: s.description, url: s.url, ats: s.ats ?? 'greenhouse' }));
  return files;
}

const unescape = (html: string) => html.replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const plain = (html: string) =>
  unescape(html)
    .replace(/<li>/g, '- ')
    .replace(/<\/(p|li|h3|ul)>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .trim();

/** The nurse jobs as the site lists them: ids "dh-101", and so on (stored in the extension as "index:dh-101"). */
export const NURSE_SITE_JOBS: SiteJob[] = NURSE_JOBS.map((j) => ({
  job: { id: `dh-${j.id}`, title: j.title, company: 'Denver Health', location: j.location.name, posted: j.first_published.slice(0, 10) },
  description: plain(j.content),
  url: j.absolute_url,
  ats: 'greenhouse',
}));

/**
 * Answers the ApplyPilot site's shared index and job files (the nurse jobs unless `site` names others); everything
 * else, including every company job board, is a 404. `calls` lists every URL asked for.
 */
export function boardFetch(site: SiteJob[] = NURSE_SITE_JOBS): typeof fetch & { calls: string[] } {
  const files = siteFiles(site);
  const calls: string[] = [];
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const f = (async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push(url);
    if (files.has(url)) return json(files.get(url));
    return json({ status: 404 }, 404);
  }) as typeof fetch & { calls: string[] };
  f.calls = calls;
  return f;
}
