import type { Employer } from '../../config/schema.ts';
import { htmlToText } from '../normalize.ts';
import type { RawJob, SourceContext } from '../types.ts';

export interface GreenhouseResponse {
  jobs: Array<{
    id: number;
    /** The opening this is a posting of. A group and its brand post one opening on both their boards. */
    internal_job_id?: number | null;
    title: string;
    absolute_url: string;
    location?: { name?: string } | null;
    offices?: Array<{ name?: string; location?: string | null }>;
    content?: string;
    first_published?: string | null;
    /** Fields a company adds to its own board, such as "Employment Type". */
    metadata?: Array<{ name?: string | null; value?: unknown }> | null;
    updated_at?: string | null;
  }>;
}

const TYPE_FIELD = /^(job|employment|position|worker?|time) (type|status|commitment)$|^commitment$/i;
const workTypeOf = (fields: GreenhouseResponse['jobs'][number]['metadata']) => {
  const v = fields?.find((f) => TYPE_FIELD.test(f.name?.trim() ?? '') && f.value)?.value;
  return typeof v === 'string' ? v : null;
};

const PLACE_FIELD = /\b(?:work|remote|hybrid|location|status|on-?site)/i;
/**
 * Where the work is done, from such a field: "Workplace Type: Hybrid", "Work Environment: In-Person". A field that says "Remote" is
 * not read: on 330 boards in December 2026 it also stood on laborers' jobs and beside "an onsite role in Lorton, VA".
 */
const toldOf = (fields: GreenhouseResponse['jobs'][number]['metadata']): RawJob['told'] => {
  for (const { name, value } of fields ?? []) {
    if (!PLACE_FIELD.test(name ?? '') || /interview|travel|training/i.test(name ?? '')) continue;
    const said: unknown = Array.isArray(value) && value.length === 1 ? value[0] : value;
    if (typeof said !== 'string') continue;
    if (/^\s*hybrid\s*$/i.test(said)) return 'hybrid';
    if (/^\s*(?:on-?site(?: office| essential| 5 days)?|in[- ](?:office|person))\s*$/i.test(said)) return 'onsite';
  }
  return undefined;
};

/** "Experience Level: Entry-level". */
const starterIn = (fields: GreenhouseResponse['jobs'][number]['metadata']): boolean =>
  (fields ?? []).some(({ name, value }) => /^\s*(?:experience|career|seniority|job) level\s*$/i.test(name ?? '') && /^\s*entry(?:[- ]level)?\s*$/i.test([value].flat().join('|')));

export function parseGreenhouse(data: GreenhouseResponse, employer: Employer): RawJob[] {
  const board = employer.board!;
  return data.jobs.map((j) => {
    const told = toldOf(j.metadata);
    const locations = [j.location?.name, ...(j.offices ?? []).map((o) => o.name)].filter(
      (l): l is string => Boolean(l),
    );
    return {
      source: 'greenhouse',
      sourceJobId: String(j.id),
      company: employer.name,
      title: j.title,
      locations: [...new Set(locations)],
      descriptionText: htmlToText(j.content ?? ''),
      workType: workTypeOf(j.metadata),
      ...(told ? { told } : {}),
      ...(starterIn(j.metadata) ? { starter: true } : {}),
      opening: j.internal_job_id ? String(j.internal_job_id) : null,
      listingUrl: j.absolute_url,
      // Greenhouse's hosted application form, even when the company embeds it elsewhere.
      applyUrl: `https://job-boards.greenhouse.io/${board}/jobs/${j.id}`,
      ats: 'greenhouse',
      postedAt: j.first_published ?? j.updated_at ?? null,
    };
  });
}

export async function fetchGreenhouse(employer: Employer, ctx: SourceContext): Promise<RawJob[]> {
  const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(employer.board!)}/jobs?content=true`;
  return parseGreenhouse(await ctx.http.json<GreenhouseResponse>(url), employer);
}
