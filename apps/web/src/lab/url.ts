/**
 * Turns a job link from a public board into the site's own job id, so the lab can open that job from this
 * site's files. Nothing is fetched from the board: if the job is not in the index, the visitor pastes the text.
 */
import { jobId } from '@applypilot/crawler/src/classify.ts';

export interface BoardRef { ats: 'greenhouse' | 'lever' | 'ashby'; slug: string; sourceJobId: string }

export function boardRef(raw: string): BoardRef | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.toLowerCase();
  let parts: string[];
  try {
    parts = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    return null; // malformed escapes (%E0%A4%A): not a link we can read
  }
  if (/(^|\.)greenhouse\.io$/.test(host)) {
    // boards.greenhouse.io/<slug>/jobs/<id>, job-boards.greenhouse.io/<slug>/jobs/<id>, or ?for=<slug>&token=<id>
    const i = parts.indexOf('jobs');
    if (i === 1 && /^\d+$/.test(parts[2] ?? '')) return { ats: 'greenhouse', slug: parts[0]!.toLowerCase(), sourceJobId: parts[2]! };
    const slug = u.searchParams.get('for');
    const token = u.searchParams.get('token');
    if (slug && token && /^\d+$/.test(token)) return { ats: 'greenhouse', slug: slug.toLowerCase(), sourceJobId: token };
    return null;
  }
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (host === 'jobs.lever.co' && parts.length >= 2 && uuid.test(parts[1]!)) return { ats: 'lever', slug: parts[0]!.toLowerCase(), sourceJobId: parts[1]! };
  if (host === 'jobs.ashbyhq.com' && parts.length >= 2 && uuid.test(parts[1]!)) return { ats: 'ashby', slug: parts[0]!.toLowerCase(), sourceJobId: parts[1]! };
  return null;
}

/** The id the crawler gave this posting (same rule as crawl.ts: `<ats>:<slug>#<source id>`). */
export const idForRef = (r: BoardRef) => jobId(`${r.ats}:${r.slug}`, r.sourceJobId);
