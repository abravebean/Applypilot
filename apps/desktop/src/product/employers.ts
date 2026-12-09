import type { Employer } from '@applypilot/core/config/schema.ts';
import { HttpError, type PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { boardSlugs, probeCompanyBoard } from '../discovery/board-lookup.ts';

/**
 * Finds a company's public job board from its name, so a user can type "Intermountain Health"
 * instead of knowing which applicant tracking system the company uses.
 *
 * Greenhouse boards report their company name, so a Greenhouse match is verified by name.
 * Lever and Ashby boards don't, so they are only tried with the exact joined name
 * ("intermountainhealth") and must list at least one job; the app shows what it found so the
 * user can remove a wrong match.
 */
export interface EmployerLookup {
  name: string;
  /** The board to add, or null when none was found. */
  employer: Employer | null;
  /** Shown to the user under the company name. */
  note: string;
}

const notFound = (err: unknown) => err instanceof HttpError && (err.status === 404 || err.status === 400);

export async function findEmployerBoard(name: string, http: PoliteHttp): Promise<EmployerLookup> {
  const clean = name.trim().replace(/\s+/g, ' ').slice(0, 120);
  if (!clean) return { name: clean, employer: null, note: 'Empty name' };
  const slugs = boardSlugs(clean);
  if (!slugs.length) return { name: clean, employer: null, note: 'Name too short to look up. Try the full company name.' };

  let unsure = false;
  const gh = await probeCompanyBoard(clean, { http, searchTerms: [], titleLooksRelevant: () => true });
  if (gh) return { name: clean, employer: { name: clean, ats: 'greenhouse', board: gh.board! }, note: 'Found on Greenhouse (verified by name)' };
  if (gh === undefined) unsure = true;

  const joined = slugs[0]!;
  try {
    const jobs = await http.json<unknown[]>(`https://api.lever.co/v0/postings/${encodeURIComponent(joined)}?mode=json&limit=1`);
    if (Array.isArray(jobs) && jobs.length) return { name: clean, employer: { name: clean, ats: 'lever', board: joined }, note: `Found on Lever as "${joined}". Remove it if that's a different company.` };
  } catch (err) {
    if (!notFound(err)) unsure = true;
  }
  try {
    const board = await http.json<{ jobs?: unknown[] }>(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(joined)}`);
    if (Array.isArray(board.jobs) && board.jobs.length) return { name: clean, employer: { name: clean, ats: 'ashby', board: joined }, note: `Found on Ashby as "${joined}". Remove it if that's a different company.` };
  } catch (err) {
    if (!notFound(err)) unsure = true;
  }
  return {
    name: clean,
    employer: null,
    note: unsure
      ? "Couldn't check right now (network problem). Try again later."
      : 'No public job board found. Its jobs can still show up through Google Jobs.',
  };
}
