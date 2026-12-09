import type { Employer } from '../config/schema.ts';
import { COMPANY_SUFFIXES, normalizeCompany } from './dedupe.ts';
import { HttpError, type PoliteHttp } from './http.ts';

/**
 * Finds a company's public job board from its name, so a person can type "Denver Health" instead of knowing
 * which applicant tracking system the company uses. Only the three boards with open JSON APIs are tried.
 *
 * Greenhouse boards report their company name, so a Greenhouse match is verified by name. Lever and Ashby
 * boards don't, so they are only tried with the exact joined name ("denverhealth") and must list at least one
 * job; the app shows what it found so the person can remove a wrong match.
 */
export interface EmployerLookup {
  name: string;
  /** The board to add, or null when none was found. */
  employer: (Employer & { ats: 'greenhouse' | 'lever' | 'ashby'; board: string }) | null;
  /** Shown to the person under the company name. */
  note: string;
}

/** "Keeper Security, Inc." → ["keepersecurity", "keeper-security"]. Empty when the name is too short to trust. */
export function boardSlugs(company: string): string[] {
  const joined = normalizeCompany(company);
  const words = company
    .toLowerCase()
    .replace(/&/g, ' ')
    .replace(COMPANY_SUFFIXES, ' ')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  if (joined.length < 4) return [];
  return [...new Set([joined, words.join('-')])];
}

const notFound = (err: unknown) => err instanceof HttpError && (err.status === 404 || err.status === 400);

export async function findEmployerBoard(name: string, http: PoliteHttp): Promise<EmployerLookup> {
  const clean = name.trim().replace(/\s+/g, ' ').slice(0, 120);
  const slugs = boardSlugs(clean);
  if (!slugs.length) return { name: clean, employer: null, note: 'Name too short to look up. Try the full company name.' };
  const want = normalizeCompany(clean);
  let unsure = false;

  for (const slug of slugs) {
    try {
      const board = await http.json<{ name?: string }>(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}`);
      if (normalizeCompany(board.name ?? '') === want) {
        return { name: clean, employer: { name: clean, ats: 'greenhouse', board: slug }, note: 'Found on Greenhouse (verified by name)' };
      }
    } catch (err) {
      if (!notFound(err)) unsure = true;
    }
  }
  const joined = slugs[0]!;
  try {
    const jobs = await http.json<unknown[]>(`https://api.lever.co/v0/postings/${encodeURIComponent(joined)}?mode=json&limit=1`);
    if (Array.isArray(jobs) && jobs.length) {
      return { name: clean, employer: { name: clean, ats: 'lever', board: joined }, note: `Found on Lever as "${joined}". Remove it if that's a different company.` };
    }
  } catch (err) {
    if (!notFound(err)) unsure = true;
  }
  try {
    const board = await http.json<{ jobs?: unknown[] }>(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(joined)}`);
    if (Array.isArray(board.jobs) && board.jobs.length) {
      return { name: clean, employer: { name: clean, ats: 'ashby', board: joined }, note: `Found on Ashby as "${joined}". Remove it if that's a different company.` };
    }
  } catch (err) {
    if (!notFound(err)) unsure = true;
  }
  return {
    name: clean,
    employer: null,
    note: unsure ? "Couldn't check right now (network problem). Try again later." : 'No public Greenhouse, Lever or Ashby job board found.',
  };
}
