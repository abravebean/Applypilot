/**
 * Federal government jobs, from the search API of USAJOBS, the government's own job site. It gives out keys for this use,
 * and its terms allow showing the announcements elsewhere (developer.usajobs.gov/guides/terms-of-service). The key's
 * holder is asked for with every request, in User-Agent. Neither ever gets into the saved state, the log or an error.
 */
import { HttpError, type PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { STATE_NAMES } from '@applypilot/core/config/states.ts';
import type { BoardRead, Posting } from '../types.ts';

export interface UsajobsKey {
  key: string;
  email: string;
}

const API = 'https://data.usajobs.gov/api/search';
/** 500 is the most it gives, about 10 MB; half of that is easier on both sides. */
const PER_PAGE = 250;
/** One question is answered with 10,000 jobs at most. */
const MAX_PAGES = 10_000 / PER_PAGE;
/** An announcement for every VA hospital names some 800 towns. */
const MAX_PLACES = 100;

interface Named {
  Name?: string;
  Code?: string;
}
export interface UsajobsItem {
  MatchedObjectId?: string | number;
  MatchedObjectDescriptor?: {
    PositionTitle?: string;
    PositionLocation?: Array<{ CityName?: string; LocationName?: string; CountryCode?: string; CountrySubDivisionCode?: string }>;
    OrganizationName?: string;
    SubAgency?: string;
    DepartmentName?: string;
    JobGrade?: Named[];
    JobCategory?: Named[];
    PositionSchedule?: Named[];
    PositionOfferingType?: Named[];
    QualificationSummary?: string;
    PositionRemuneration?: Array<{ MinimumRange?: string; MaximumRange?: string; RateIntervalCode?: string }>;
    PublicationStartDate?: string;
    ApplicationCloseDate?: string;
    UserArea?: {
      Details?: {
        JobSummary?: string;
        LowGrade?: string;
        HighGrade?: string;
        HiringPath?: string[];
        MajorDuties?: string[] | string;
        Education?: string;
        KeyRequirements?: string[];
        Requirements?: string;
        SecurityClearance?: string;
        TeleworkEligible?: boolean;
        RemoteIndicator?: boolean;
      };
    };
  };
}
interface UsajobsAnswer {
  SearchResult?: { SearchResultItems?: UsajobsItem[]; UserArea?: { NumberOfPages?: string } };
}

/** Offices nobody searches for by name ("Commander, Navy Installations Command") go by their department. */
const BY_DEPARTMENT = /^(?:Department of (?:Veterans Affairs|the (?:Army|Navy|Air Force))|National Aeronautics and Space Administration)$/;
/** An office inside a department, or its head office: "Office of the Secretary", "DHS Headquarters". */
const INSIDE = /headquarters$|^headquarters,|^offices?\b|^assistant secretary\b|, departmental offices$/i;
const KNOWN_OFFICES = /^Office of (?:Justice Programs|the Comptroller of the Currency)$/;
const CALLED: Record<string, string> = {
  'National Aeronautics and Space Administration': 'NASA',
  'Military Treatment Facilities under DHA': 'Defense Health Agency',
  'Bureau of Prisons/Federal Prison System': 'Federal Bureau of Prisons',
  'Executive Office for U.S. Attorneys and the Office of the U.S. Attorneys': 'Offices of the U.S. Attorneys',
  'Agriculture, Rural Development': 'USDA Rural Development',
  Senate: 'U.S. Senate',
  'House of Representatives': 'U.S. House of Representatives',
  'Geological Survey': 'U.S. Geological Survey',
  'Patent and Trademark Office': 'U.S. Patent and Trademark Office',
  'Customs and Border Protection': 'U.S. Customs and Border Protection',
  'Immigration and Customs Enforcement': 'U.S. Immigration and Customs Enforcement',
  'Citizenship and Immigration Services': 'U.S. Citizenship and Immigration Services',
};
function employerOf(office: string, department: string): string {
  const own = office === 'U.S. Marine Corps' || (office && !BY_DEPARTMENT.test(department) && !(/^Department\b/.test(department) && INSIDE.test(office) && !KNOWN_OFFICES.test(office)));
  const name = own ? office : department || office;
  return CALLED[name] ?? name.replace(/^(?:Interior|Treasury), /, '');
}

/** Codes of USAJOBS's own lists (positionscheduletypes, positionofferingtypes); the rest say nothing one job type would. */
const SCHEDULES: Record<string, string> = { 1: 'Full-time', 2: 'Part-time', 3: 'Shift work', 4: 'Intermittent', 5: 'Job sharing', 6: 'Multiple schedules' };
const HOURS = /^(?:Full|Part)-time$/;
const OFFERS: Record<string, string> = { 15318: 'Temporary', 15319: 'Temporary', 15322: 'Seasonal', 15323: 'Seasonal', 15328: 'Internship' };

/** Grades ("NF-04/RFT", "GS-2210-13 FPL GS-13"), hiring rules and bonuses written into a title; the text says each in its place. */
const GRADE = /[\s,–-]*\(?\b(?:GS|NF|NA|NL|NS|WG|WL|WS|CY|CC|GG|AD)-? ?\d{1,4}(?:[-/]\d{1,2})*(?:\/(?:RFT|RPT|FLEX|FT|PT)\b)?\*?\)?(?:\s+FPL\s+GS-\d{1,2})?/g;
const HIRING_RULE = /[\s,–-]*(?:\(DH\)|\(?\bdirect[- ]hire(?: authority)?\)?)\s*$/i;
const HIRING_BONUS = /[\s,/–-]*(?:\bw(?:ith\b|\/) ?)?\(?(?:\bEDRP\b|\b(?:recruitment|relocation)\b[^,]*\bincentives?\b|\bmay be eligible\b).*$/i;
/** The Marine Corps shops' own grades: "Housekeeper A03". */
const SHOP_GRADE = / [AL]0\d\b\*?/g;
const titleOf = (written: string): string => {
  const title = written.replace(GRADE, '').replace(SHOP_GRADE, '').replace(HIRING_BONUS, '').replace(HIRING_RULE, '').replace(/^FUL\b[ –-]*/, '').trim();
  return /\p{L}{3}/u.test(title) ? title : written;
};

/** Rules about paying back student loans, whose "one to five years" is nothing the job asks for. */
const LOAN_RULES = /\bProgram Approval, award amount\b[^.]*\.\s*/gi;
/** The same rules in thousands of announcements, about the application and not the job. Without them its duties fit in. */
const RULES_FOR_ALL = [
  /Acceptable form\(s\) of identification will be required[^()]*(?:\([^()]*\))?\.?/gi,
  /Effective May 7, 2025, driver['’]?s['’]? licenses? or state-issued i?dentification cards[^.]*\./gi,
  /Selected applicants will be required to complete an online onboarding process\.?/gi,
  /Applicants who refuse to be tested will be denied employment with VA\.?/gi,
  /Experience refers to paid and unpaid experience, including volunteer work[^()]*\([^()]*\)[^()]*\([^()]*\)\.?/gi,
  /Volunteer work helps build critical competencies[^.]*\./gi,
  /You will receive credit for all qualifying experience, including volunteer experience\.?/gi,
  /Your resume must clearly describe your relevant experience;[^.]*\./gi,
  /Additional information about transcripts is in this document\.?/gi,
  /Only education or degrees recognized by the U\.S\. Department of Education[^.]*\.(?: You can verify your education here: \S+)?/gi,
  /You must meet specific (?:individual )?eligibility requirements (?:per|in accordance with) VHA policy and submit your EDRP application[^.]*\./gi,
  /Former EDRP participants ineligible to apply(?: for incentive)?\.?/gi,
  /This is a Direct Hire Authority \(DHA\) solicitation utilizing[^.]*\./gi,
  /Reemployed annuitant: [^.]*\./gi,
  /VA offers a comprehensive total rewards package\.?(?: VHA Physician Total Rewards\.?)?/gi,
  /^\s*About the Position: /gi,
];
/** Announcements that anyone may open and next to nobody can get: a list for later, and posts for officers already serving. */
const NOT_OPEN = /\bmay or may not be (?:any )?(?:actual )?vacanc(?:y|ies)\b|\bonly open to (?:current )?(?:USPHS|U\.S\. Public Health Service|commissioned corps)\b/i;
/** The API sends each part as one line: its lists and headings get lines of their own again. */
const lines = (text: string): string =>
  RULES_FOR_ALL.reduce((t, rule) => t.replace(rule, ' '), text.replace(/\s+/g, ' '))
    .replace(LOAN_RULES, '')
    .replace(/\s+/g, ' ')
    .replace(/(?<=\p{L})¿/gu, '’')
    .replace(/(?:^| )(?:[•·▪●]|\*(?= ?\p{Lu})) ?/gu, '\n- ')
    .replace(/(?<=[.;:)\]]) (?=\p{Lu}[\w/&’' -]{2,45}: )/gu, '\n')
    .trim();
const bulleted = (items: string[]): string => (items.length > 1 ? items.map((x) => `• ${x}`).join(' ') : (items[0] ?? ''));
/** The first part of a long text, up to the end of a sentence. */
function shortened(text: string, most: number): string {
  if (text.length <= most) return text;
  const cut = text.slice(0, most);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('.\n'), cut.lastIndexOf('\n- '));
  return `${cut.slice(0, end > most / 2 ? end + 1 : cut.lastIndexOf(' ')).trim()} …`;
}

const codeOf = (state: string) => Object.keys(STATE_NAMES).find((c) => STATE_NAMES[c] === state);

/** "Naval Base, Norfolk, Virginia" is Norfolk, VA. */
function placeOf(p: { CityName?: string; LocationName?: string; CountryCode?: string; CountrySubDivisionCode?: string }): string {
  const said = (p.CityName ?? p.LocationName ?? '').trim();
  if (/\(remote job\)/i.test(said)) return 'Remote, United States';
  if (!said || /^(?:location negotiable|may be filled|multiple|many|negotiable|various)\b/i.test(said)) return p.CountryCode?.trim() || 'United States';
  const state = p.CountrySubDivisionCode?.trim() ?? '';
  const code = codeOf(state);
  if (code) {
    const town = said.replace(new RegExp(`,\\s*${state}$`), '').split(',').at(-1)!.trim();
    return `${town}, ${code}, United States`;
  }
  const country = p.CountryCode?.trim() ?? '';
  return !country || said.endsWith(country) ? said : `${said}, ${country}`;
}

const day = (d: string | undefined) => (/^\d{4}-\d{2}-\d{2}/.test(d ?? '') ? d!.slice(0, 10) : null);
const LONG_DAY = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });
const listed = (items: string[] | string | undefined) => [items ?? []].flat().map((x) => x.trim()).filter(Boolean);

/** One announcement, or null when it isn't a paid job that anyone may apply for today. */
export function parseUsajob(item: UsajobsItem, today: string): Posting | null {
  const d = item.MatchedObjectDescriptor;
  const id = String(item.MatchedObjectId ?? '');
  const title = titleOf(d?.PositionTitle?.trim() ?? '');
  if (!d || !/^\d+$/.test(id) || !title) return null;
  const more = d.UserArea?.Details ?? {};
  // Without "public" it is for people who already work for the government, veterans or a military spouse.
  if (!more.HiringPath?.includes('public')) return null;
  const closes = day(d.ApplicationCloseDate);
  if (closes && closes < today) return null;
  const wage = d.PositionRemuneration?.[0];
  if (wage?.RateIntervalCode === 'WC') return null; // "Without Compensation"
  const [min, max] = [Number(wage?.MinimumRange), Number(wage?.MaximumRange)];
  // "$34.71 to $42.63 per year" for an electrician: the office ticked the wrong box.
  const period = wage?.RateIntervalCode === 'PH' || (wage?.RateIntervalCode === 'PA' && max < 200) ? 'hour' : wage?.RateIntervalCode === 'PA' ? 'year' : null;
  const pay = period && min > 0 && max >= min ? ({ min, max, period, currency: 'USD' } as const) : null;

  const office = d.OrganizationName?.trim() ?? '';
  const company = employerOf(office, d.DepartmentName?.trim() ?? '');
  const where = [...new Set([d.SubAgency?.trim(), office])].filter((x) => x && x !== company).join(', ');
  const [grade, schedule, offer, series] = [d.JobGrade?.[0]?.Code, d.PositionSchedule?.[0], d.PositionOfferingType?.[0], d.JobCategory?.[0]];
  const grades = [...new Set([more.LowGrade, more.HighGrade].map((g) => g?.trim().replace(/^0(?=\d)/, '')).filter((g) => g && !/^0*$/.test(g)))].join(' to ');
  // "Full-time: An intermittent job requires you to work from time to time"
  const [hours, term] = [/\bintermittent\b/i.test(`${schedule?.Name} ${title}`) ? 'Intermittent' : SCHEDULES[schedule?.Code ?? ''], OFFERS[offer?.Code ?? '']];
  const said = (kind: string | undefined, note: string | undefined) => [kind, note?.trim().slice(0, 300)].filter(Boolean).join(': ');
  const facts = [
    ['Office', where],
    ['Job series', series?.Code && series.Name ? `${series.Code} ${series.Name.trim()}` : ''],
    ['Grade', grade && grades ? `${grade} ${grades}` : ''],
    ['Schedule', said(hours, schedule?.Name)],
    ['Appointment', term ? said(term, offer?.Name) : ''],
    ['Security clearance', /secret|sensitive|confidential|access/i.test(more.SecurityClearance ?? '') ? more.SecurityClearance! : ''],
    ['Telework', more.TeleworkEligible && !more.RemoteIndicator ? 'some, if the agency allows it' : ''],
    ['Application deadline', closes ? LONG_DAY.format(new Date(closes)) : ''],
  ].flatMap(([name, value]) => (value ? [`${name}: ${value}`] : []));
  if (NOT_OPEN.test([more.JobSummary, d.QualificationSummary, more.Requirements, ...listed(more.MajorDuties), ...listed(more.KeyRequirements)].join(' '))) return null;
  const requirements = [more.Requirements?.trim() ?? '', listed(more.KeyRequirements).join(' ')].find((x) => x && !/^\w+:$/.test(x)) ?? '';
  const parts: Array<[heading: string, body: string, most: number]> = [
    ['Summary', more.JobSummary ?? '', 1000],
    ['Duties', bulleted(listed(more.MajorDuties)), 2600],
    ['Requirements', requirements, 900],
    ['Qualifications', d.QualificationSummary ?? '', 2600],
    ['Education', more.Education ?? '', 500],
  ];
  const description = [facts.join('\n'), ...parts.map(([heading, body, most]) => [heading, shortened(lines(body), most)]).filter(([, body]) => body).map((x) => x.join('\n'))].join('\n\n');
  const workType = [HOURS.test(hours ?? '') ? hours : '', term].filter(Boolean).join(', ');
  const locations = [...new Set((d.PositionLocation ?? []).map(placeOf))].slice(0, MAX_PLACES);
  return {
    sourceJobId: id,
    title,
    locations: locations.length ? locations : ['United States'],
    description,
    url: `https://www.usajobs.gov/job/${id}`,
    postedAt: day(d.PublicationStartDate),
    company,
    ...(pay ? { pay } : {}),
    ...(workType ? { workType } : {}),
    ...(more.RemoteIndicator === true ? { remote: true } : {}),
  };
}

/** Every open announcement anyone may apply for, newest first, back to `oldest`: older ones are never listed. */
export async function readUsajobs(http: Pick<PoliteHttp, 'request'>, who: UsajobsKey, today: string, oldest: string): Promise<BoardRead> {
  const postings = new Map<string, Posting>();
  let old = false;
  for (let page = 1, pages = 1; page <= Math.min(pages, MAX_PAGES) && !old; page++) {
    const url = `${API}?HiringPath=public&WhoMayApply=Public&Fields=Full&SortField=opendate&SortDirection=Desc&ResultsPerPage=${PER_PAGE}&Page=${page}`;
    let answer: UsajobsAnswer;
    try {
      // Never followed elsewhere: the key would go along.
      answer = (await (await http.request(url, { headers: { 'User-Agent': who.email, 'Authorization-Key': who.key }, redirect: 'manual' })).json()) as UsajobsAnswer;
    } catch (err) {
      // Its own error page could repeat what was sent.
      if (err instanceof HttpError) throw new HttpError(err.status, url, '');
      throw new Error('USAJOBS could not be read');
    }
    const items = answer.SearchResult?.SearchResultItems ?? [];
    // The government always has openings: an empty first page is an outage, and must not close every job.
    if (!items.length && page === 1) throw new HttpError(500, url, 'no jobs in its answer');
    pages = Number(answer.SearchResult?.UserArea?.NumberOfPages) || 1;
    for (const item of items) {
      const p = parseUsajob(item, today);
      if (p) postings.set(p.sourceJobId, p);
    }
    old = items.length > 0 && items.every((i) => (day(i.MatchedObjectDescriptor?.PublicationStartDate) ?? today) < oldest);
  }
  return { company: 'U.S. federal government', postings: [...postings.values()].filter((p) => (p.postedAt ?? today) >= oldest) };
}
