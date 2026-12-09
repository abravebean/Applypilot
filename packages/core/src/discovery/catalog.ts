import type { Employer } from '../config/schema.ts';
import { normalizeCompany } from './dedupe.ts';
import { HttpError, type PoliteHttp } from './http.ts';

/**
 * Companies a person can pick by field instead of typing names. Each entry's public job board was checked
 * on 2026-12-09: Greenhouse boards by the company name the board itself reports (boardName), Lever and
 * Ashby boards by listing jobs. Apps re-check an entry live (verifyCatalogEntry) before using it, so a board
 * that moved or closed is skipped, never guessed.
 *
 * Only Greenhouse, Lever and Ashby have open job APIs, and mostly tech and startup employers use them.
 * Hospitals, schools and large retailers usually hire through Workday, iCIMS or Taleo, which need the
 * person's own account. Add entries here only after checking the board the same way.
 */
export const INDUSTRIES = [
  'Healthcare',
  'Finance',
  'Education',
  'Food & restaurants',
  'Retail & consumer',
  'Transportation & delivery',
  'Aerospace & defense',
  'Software & AI',
  'Travel & hospitality',
] as const;
export type Industry = (typeof INDUSTRIES)[number];

export interface CatalogEntry {
  name: string;
  ats: 'greenhouse' | 'lever' | 'ashby';
  board: string;
  /** Greenhouse only: the name the board reports, used to confirm the board still belongs to this company. */
  boardName?: string;
  industries: Industry[];
}

export const CATALOG_CHECKED = '2026-12-09';

export const CATALOG: readonly CatalogEntry[] = [
  { name: 'Oscar Health', ats: 'greenhouse', board: 'oscar', boardName: 'Oscar Health', industries: ['Healthcare'] },
  { name: 'Zocdoc', ats: 'greenhouse', board: 'zocdoc', boardName: 'Zocdoc', industries: ['Healthcare', 'Software & AI'] },
  { name: 'Stripe', ats: 'greenhouse', board: 'stripe', boardName: 'Stripe', industries: ['Finance', 'Software & AI'] },
  { name: 'Robinhood', ats: 'greenhouse', board: 'robinhood', boardName: 'Robinhood', industries: ['Finance'] },
  { name: 'Affirm', ats: 'greenhouse', board: 'affirm', boardName: 'Affirm', industries: ['Finance'] },
  { name: 'Gusto', ats: 'greenhouse', board: 'gusto', boardName: 'Gusto, Inc.', industries: ['Finance', 'Software & AI'] },
  { name: 'Ramp', ats: 'ashby', board: 'ramp', industries: ['Finance', 'Software & AI'] },
  { name: 'Duolingo', ats: 'greenhouse', board: 'duolingo', boardName: 'Duolingo', industries: ['Education', 'Software & AI'] },
  { name: 'Coursera', ats: 'greenhouse', board: 'coursera', boardName: 'Coursera', industries: ['Education', 'Software & AI'] },
  { name: 'sweetgreen', ats: 'greenhouse', board: 'sweetgreen', boardName: 'sweetgreen', industries: ['Food & restaurants', 'Retail & consumer'] },
  { name: 'Instacart', ats: 'greenhouse', board: 'instacart', boardName: 'Instacart', industries: ['Transportation & delivery', 'Retail & consumer'] },
  { name: 'DoorDash', ats: 'greenhouse', board: 'doordashusa', boardName: 'DoorDash USA', industries: ['Transportation & delivery', 'Food & restaurants'] },
  { name: 'Peloton', ats: 'greenhouse', board: 'peloton', boardName: 'Peloton', industries: ['Retail & consumer'] },
  { name: 'Lyft', ats: 'greenhouse', board: 'lyft', boardName: 'Lyft', industries: ['Transportation & delivery'] },
  { name: 'Zoox', ats: 'lever', board: 'zoox', industries: ['Transportation & delivery', 'Software & AI'] },
  { name: 'SpaceX', ats: 'greenhouse', board: 'spacex', boardName: 'SpaceX', industries: ['Aerospace & defense'] },
  { name: 'Anduril Industries', ats: 'greenhouse', board: 'andurilindustries', boardName: 'Anduril Industries', industries: ['Aerospace & defense'] },
  { name: 'Palantir', ats: 'lever', board: 'palantir', industries: ['Aerospace & defense', 'Software & AI'] },
  { name: 'Airbnb', ats: 'greenhouse', board: 'airbnb', boardName: 'Airbnb', industries: ['Travel & hospitality', 'Software & AI'] },
  { name: 'Figma', ats: 'greenhouse', board: 'figma', boardName: 'Figma', industries: ['Software & AI'] },
  { name: 'Notion', ats: 'ashby', board: 'notion', industries: ['Software & AI'] },
  { name: 'OpenAI', ats: 'ashby', board: 'openai', industries: ['Software & AI'] },
];

export const catalogFor = (industries: readonly string[]) => CATALOG.filter((c) => c.industries.some((i) => industries.includes(i)));

export const asEmployer = (c: CatalogEntry): Employer & { ats: CatalogEntry['ats']; board: string } => ({ name: c.name, ats: c.ats, board: c.board });

/**
 * Re-checks a catalog entry against its live board. true = it is still that company's board;
 * false = gone or now someone else's; null = couldn't tell right now (network), so try again later.
 */
export async function verifyCatalogEntry(c: CatalogEntry, http: PoliteHttp): Promise<boolean | null> {
  try {
    if (c.ats === 'greenhouse') {
      const b = await http.json<{ name?: string }>(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(c.board)}`);
      return normalizeCompany(b.name ?? '') === normalizeCompany(c.boardName ?? c.name);
    }
    if (c.ats === 'lever') {
      const jobs = await http.json<unknown[]>(`https://api.lever.co/v0/postings/${encodeURIComponent(c.board)}?mode=json&limit=1`);
      return Array.isArray(jobs) && jobs.length > 0;
    }
    const b = await http.json<{ jobs?: unknown[] }>(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(c.board)}`);
    return Array.isArray(b.jobs) && b.jobs.length > 0;
  } catch (err) {
    return err instanceof HttpError && (err.status === 404 || err.status === 400) ? false : null;
  }
}
