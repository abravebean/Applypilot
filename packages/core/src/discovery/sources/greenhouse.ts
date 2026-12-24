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

export function parseGreenhouse(data: GreenhouseResponse, employer: Employer): RawJob[] {
  const board = employer.board!;
  return data.jobs.map((j) => {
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
