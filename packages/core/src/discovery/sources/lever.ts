import type { Employer } from '../../config/schema.ts';
import { htmlToText } from '../normalize.ts';
import { payFromField } from '../pay.ts';
import type { RawJob, SourceContext } from '../types.ts';

export type LeverResponse = Array<{
  id: string;
  text: string;
  hostedUrl: string;
  applyUrl?: string;
  createdAt?: number;
  workplaceType?: 'remote' | 'hybrid' | 'onsite' | 'unspecified';
  country?: string;
  categories?: { location?: string; allLocations?: string[]; commitment?: string };
  descriptionPlain?: string;
  lists?: Array<{ text?: string; content?: string }>;
  additionalPlain?: string;
  salaryRange?: { currency?: string; interval?: string; min?: number; max?: number } | null;
  salaryDescriptionPlain?: string;
}>;

export function parseLever(data: LeverResponse, employer: Employer): RawJob[] {
  return data.map((p) => {
    const locations = [p.categories?.location, ...(p.categories?.allLocations ?? [])].filter(
      (l): l is string => Boolean(l),
    );
    if (p.workplaceType === 'remote') locations.push(`Remote (${p.country ?? 'unspecified'})`);
    const lists = (p.lists ?? []).map((l) => `${l.text ?? ''}\n${htmlToText(l.content ?? '')}`).join('\n');
    return {
      source: 'lever',
      sourceJobId: p.id,
      company: employer.name,
      title: p.text,
      locations: [...new Set(locations)],
      descriptionText: [p.descriptionPlain, lists, p.additionalPlain, p.salaryDescriptionPlain].filter(Boolean).join('\n\n').trim(),
      listingUrl: p.hostedUrl,
      applyUrl: p.applyUrl ?? `${p.hostedUrl}/apply`,
      ats: 'lever',
      pay: p.salaryRange ? payFromField(p.salaryRange) : null,
      workType: p.categories?.commitment ?? null,
      ...(p.workplaceType === 'hybrid' || p.workplaceType === 'onsite' ? { told: p.workplaceType } : {}),
      postedAt: p.createdAt ? new Date(p.createdAt).toISOString() : null,
    };
  });
}

export async function fetchLever(employer: Employer, ctx: SourceContext): Promise<RawJob[]> {
  const url = `https://api.lever.co/v0/postings/${encodeURIComponent(employer.board!)}?mode=json`;
  return parseLever(await ctx.http.json<LeverResponse>(url), employer);
}
