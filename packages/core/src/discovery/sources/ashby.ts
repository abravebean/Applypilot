import type { Employer } from '../../config/schema.ts';
import { payFromField } from '../pay.ts';
import type { RawJob, SourceContext } from '../types.ts';

export interface AshbyResponse {
  jobs: Array<{
    id: string;
    title: string;
    location?: string;
    secondaryLocations?: Array<{ location?: string }>;
    isRemote?: boolean;
    /** "FullTime", "PartTime", "Contract", "Temporary" or "Intern". */
    employmentType?: string;
    workplaceType?: 'OnSite' | 'Remote' | 'Hybrid' | string;
    isListed?: boolean;
    address?: { postalAddress?: { addressRegion?: string; addressCountry?: string; addressLocality?: string } };
    jobUrl: string;
    applyUrl?: string;
    descriptionPlain?: string;
    publishedAt?: string;
    /** False when the company keeps pay off its public posting; then it is not read either. */
    shouldDisplayCompensationOnJobPostings?: boolean;
    compensation?: {
      summaryComponents?: Array<{ compensationType?: string; interval?: string; currencyCode?: string | null; minValue?: number | null; maxValue?: number | null }>;
    } | null;
  }>;
}

/** The salary Ashby shows on the posting. Two different salaries (one per place or level) are left to the text. */
function salaryOf(j: AshbyResponse['jobs'][number]) {
  if (j.shouldDisplayCompensationOnJobPostings === false) return null;
  const salaries = (j.compensation?.summaryComponents ?? []).filter((c) => c.compensationType === 'Salary');
  const c = salaries[0];
  return c && salaries.length === 1 ? payFromField({ min: c.minValue, max: c.maxValue, currency: c.currencyCode, interval: c.interval }) : null;
}

export function parseAshby(data: AshbyResponse, employer: Employer): RawJob[] {
  return data.jobs
    .filter((j) => j.isListed !== false)
    .map((j) => {
      const addr = j.address?.postalAddress;
      const primary = [j.location, addr?.addressRegion, addr?.addressCountry].filter(Boolean).join(', ');
      const locations = [primary, ...(j.secondaryLocations ?? []).map((s) => s.location ?? '')].filter(Boolean);
      // isRemote is true for hybrid roles too; only workplaceType=Remote means remote.
      if (j.workplaceType === 'Remote') locations.push(`Remote (${addr?.addressCountry ?? 'unspecified'})`);
      return {
        source: 'ashby',
        sourceJobId: j.id,
        company: employer.name,
        title: j.title,
        locations,
        descriptionText: j.descriptionPlain ?? '',
        listingUrl: j.jobUrl,
        applyUrl: j.applyUrl ?? `${j.jobUrl}/application`,
        ats: 'ashby',
        pay: salaryOf(j),
        workType: j.employmentType ?? null,
        ...(j.workplaceType === 'Hybrid' ? { told: 'hybrid' as const } : j.workplaceType === 'OnSite' ? { told: 'onsite' as const } : {}),
        postedAt: j.publishedAt ?? null,
      } satisfies RawJob;
    });
}

export async function fetchAshby(employer: Employer, ctx: SourceContext): Promise<RawJob[]> {
  const url = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(employer.board!)}`;
  return parseAshby(await ctx.http.json<AshbyResponse>(url), employer);
}
