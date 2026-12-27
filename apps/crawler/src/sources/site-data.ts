import { decodeEntities } from '@applypilot/core/discovery/normalize.ts';

interface JobPlace {
  address?: { addressLocality?: string | null; addressRegion?: string | null; addressCountry?: string | { name?: string } | null } | null;
}

/** What schema.org's JobPosting says, as far as it is read here. */
export interface JobPostingData {
  '@type'?: string;
  title?: string;
  validThrough?: string;
  jobLocation?: JobPlace | JobPlace[];
  description?: string;
  datePosted?: string;
  employmentType?: string | string[];
  /** JazzHR writes a level here ("Entry Level", "Experienced"); others a sentence, or an object of their own. */
  experienceRequirements?: unknown;
  hiringOrganization?: { name?: string };
  baseSalary?: {
    currency?: string;
    value?: number | string | { value?: number | string; minValue?: number | string; maxValue?: number | string; unitText?: string };
  };
}

/** The inside of the first <div> whose opening tag matches, to its own closing tag. */
export function divInside(html: string, open: RegExp): string {
  const at = open.exec(html);
  if (!at) return '';
  const start = at.index + at[0].length;
  let depth = 1;
  for (const tag of html.slice(start).matchAll(/<(\/?)div\b/gi)) {
    depth += tag[1] ? -1 : 1;
    if (depth === 0) return html.slice(start, start + tag.index);
  }
  return '';
}

/**
 * Two careers sites whose job pages carry their facts in a form of their own instead of schema.org's. Each reader gives them as
 * schema.org would, so the rest goes the same way for every site.
 */

interface WalmartJob {
  title?: string;
  brand?: string;
  description?: string;
  jobPostingDescription?: string;
  minimumQualification?: string[] | null;
  preferredQualification?: string[] | null;
  jobPostingStartDate?: string;
  requisitionStatus?: { id?: string };
  employmentTypes?: Array<{ value?: string }>;
  payFrequency?: string;
  payRange?: Array<{ min?: string; max?: string }>;
  primaryLocation?: WalmartPlace;
  additionalLocations?: WalmartPlace[];
}
interface WalmartPlace {
  city?: string;
  stateCode?: string;
  country?: string;
}

/** "(USA) Personal Shopper - Sam's" at Sam's Club, "Area Manager | (USA) Supply Chain 06092 …". */
const walmartTitle = (title: string) =>
  title.replace(/^\((?:USA|PRI)\)\s*/, '').replace(/\s*\|\s*\(USA\).*$/, '').replace(/(\S)\s*[-–,]?\s+Sam['’]s(?: Club)?$/, '$1');
const NO_JOB = /you are not applying for a position of employment/i;

/** careers.walmart.com: the page's own data (`__NEXT_DATA__`). */
export function walmartJob(html: string): JobPostingData | undefined {
  const data = /<script[^>]*\bid="?__NEXT_DATA__\b[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
  if (!data) return undefined;
  let j: WalmartJob | undefined;
  try {
    j = (JSON.parse(data) as { props?: { pageProps?: { jobDetails?: WalmartJob } } }).props?.pageProps?.jobDetails;
  } catch {
    return undefined;
  }
  if (!j?.title || (j.requisitionStatus?.id && j.requisitionStatus.id !== 'OPEN')) return undefined;
  // The same words stand in both; the posting's own are laid out for people, and mostly end with what the job asks for.
  // Left in it by the program it was copied through: "x000B", and blanks that aren't spaces.
  const text = (j.jobPostingDescription || j.description || '').replace(/_?x000[BD]_?/g, ' ').replace(/[\u3164\u200e]/g, '');
  // Room in a store for an optometrist to rent, not a job.
  if (NO_JOB.test(text) || /^Independent Optometrist\b/i.test(j.title)) return undefined;
  const asks = (heading: string, list?: string[] | null) => (list?.length && !new RegExp(heading, 'i').test(text) ? [`<h3>${heading}</h3><ul>${list.map((x) => `<li>${x}</li>`).join('')}</ul>`] : []);
  const pay = j.payRange?.length === 1 ? j.payRange[0] : undefined;
  const unit = { hourly: 'HOUR', salaried: 'YEAR', annual: 'YEAR' }[j.payFrequency?.toLowerCase() ?? ''];
  return {
    title: walmartTitle(j.title),
    description: [text, ...asks('Minimum Qualifications', j.minimumQualification), ...asks('Preferred Qualifications', j.preferredQualification)].join('\n'),
    datePosted: j.jobPostingStartDate,
    employmentType: (j.employmentTypes ?? []).flatMap((t) => t.value ?? []),
    jobLocation: [j.primaryLocation, ...(j.additionalLocations ?? [])].flatMap((p) => (p?.city ? [{ address: { addressLocality: p.city, addressRegion: p.stateCode, addressCountry: p.country } }] : [])),
    ...(pay && unit ? { baseSalary: { currency: 'USD', value: { minValue: pay.min, maxValue: pay.max, unitText: unit } } } : {}),
    ...(j.brand ? { hiringOrganization: { name: j.brand } } : {}),
  };
}

/** www.disneycareers.com: attributes of the page's heading, and the text below it. */
export function disneyJob(html: string): JobPostingData | undefined {
  const tag = /<div[^>]*\bid="job-details-1"[^>]*>/.exec(html)?.[0] ?? '';
  const value = (name: string) => decodeEntities(new RegExp(`\\bdata-tm-job-${name}=(["'])(.*?)\\1`).exec(tag)?.[2] ?? '').trim();
  const [, month, day, year] = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value('date-posted')) ?? [];
  const description = divInside(html, /<div[^>]*\bclass="ats-description__content"[^>]*>/);
  if (!value('name') || !year || !description) return undefined;
  return {
    title: value('name'),
    description,
    datePosted: `${year}-${month!.padStart(2, '0')}-${day!.padStart(2, '0')}`,
    // "Bristol, Connecticut, United States / Burbank, California, United States"
    jobLocation: value('location').split(/\s*(?:[/;|])\s*/).flatMap((place) => {
      const parts = place.split(',').map((x) => x.trim()).filter(Boolean);
      return parts.length ? [{ address: { addressLocality: parts.length > 1 ? parts[0] : undefined, addressRegion: parts.length > 2 ? parts.at(-2) : undefined, addressCountry: parts.at(-1) } }] : [];
    }),
  };
}
