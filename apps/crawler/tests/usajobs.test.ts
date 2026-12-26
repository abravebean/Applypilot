import { describe, expect, it } from 'vitest';
import { HttpError } from '@applypilot/core/discovery/http.ts';
import { crawl, type StateStore } from '../src/crawl.ts';
import { parseUsajob, readUsajobs, type UsajobsItem } from '../src/sources/usajobs.ts';
import type { BoardState } from '../src/types.ts';

type Descriptor = NonNullable<UsajobsItem['MatchedObjectDescriptor']>;
type Details = NonNullable<NonNullable<Descriptor['UserArea']>['Details']>;
const TODAY = '2026-12-26';
const item = (id: number, over: Partial<Descriptor> = {}, details: Partial<Details> = {}): UsajobsItem => ({
  MatchedObjectId: id,
  MatchedObjectDescriptor: {
    PositionTitle: 'Store Worker',
    PositionLocation: [{ CityName: 'Key West, Florida', LocationName: 'Key West, Florida', CountryCode: 'United States', CountrySubDivisionCode: 'Florida' }],
    OrganizationName: 'Defense Commissary Agency',
    DepartmentName: 'Department of Defense',
    JobGrade: [{ Code: 'WG' }],
    JobCategory: [{ Name: 'Store Working', Code: '6914' }],
    PositionSchedule: [{ Name: '20 Hours', Code: '2' }],
    PositionOfferingType: [{ Name: '', Code: '15317' }],
    QualificationSummary: 'You must show the potential to do the work.',
    PositionRemuneration: [{ MinimumRange: '20.77', MaximumRange: '26.5', RateIntervalCode: 'PH' }],
    PublicationStartDate: '2026-12-01T00:00:00.0000',
    ApplicationCloseDate: '2027-01-31T23:59:59.9970',
    UserArea: { Details: { JobSummary: 'Stock the shelves.', LowGrade: '4', HighGrade: '4', HiringPath: ['mspouse', 'public'], MajorDuties: ['Receive goods.', 'Mark prices.'], KeyRequirements: ['Be a U.S. citizen'], RemoteIndicator: false, ...details } },
    ...over,
  },
});
const places = (...p: Array<[city: string, state: string, country?: string]>) => ({ PositionLocation: p.map(([CityName, CountrySubDivisionCode, CountryCode = 'United States']) => ({ CityName, CountrySubDivisionCode, CountryCode })) });

describe('one federal announcement', () => {
  it('gives the job as a posting', () => {
    const p = parseUsajob(item(871), TODAY)!;
    expect(p).toMatchObject({ sourceJobId: '871', title: 'Store Worker', company: 'Defense Commissary Agency', locations: ['Key West, FL, United States'], url: 'https://www.usajobs.gov/job/871', postedAt: '2026-12-01', pay: { min: 20.77, max: 26.5, period: 'hour' }, workType: 'Part-time' });
    expect(p.description).toBe('Job series: 6914 Store Working\nGrade: WG 4\nSchedule: Part-time: 20 Hours\nApplication deadline: January 31, 2027\n\nSummary\nStock the shelves.\n\nDuties\n- Receive goods.\n- Mark prices.\n\nRequirements\nBe a U.S. citizen\n\nQualifications\nYou must show the potential to do the work.');
  });

  it.each([
    ['only for people inside the government', item(1, {}, { HiringPath: ['fed-competitive', 'vet'] })],
    ['closed yesterday', item(1, { ApplicationCloseDate: '2026-12-25T23:59:59.9970' })],
    ['without pay', item(1, { PositionRemuneration: [{ MinimumRange: '0', MaximumRange: '0', RateIntervalCode: 'WC' }] })],
    ['with no opening behind it', item(1, {}, { JobSummary: 'This is a public notice flyer. There may or may not be actual vacancies filled from this flyer.' })],
    ['only for officers already serving', item(1, {}, { JobSummary: 'Reviews records. This position is only open to current USPHS officers.' })],
    ['nothing in it', { MatchedObjectId: 1 }],
  ])('leaves out a job %s', (_, it) => expect(parseUsajob(it, TODAY)).toBeNull());

  it('names the employer people search for', () => {
    const company = (OrganizationName: string, DepartmentName: string) => parseUsajob(item(1, { OrganizationName, DepartmentName }), TODAY)!.company;
    expect(company('Commander, Navy Installations Command', 'Department of the Navy')).toBe('Department of the Navy');
    expect(company('U.S. Marine Corps', 'Department of the Navy')).toBe('U.S. Marine Corps');
    expect(company('Veterans Health Administration', 'Department of Veterans Affairs')).toBe('Department of Veterans Affairs');
    expect(company('Transportation Security Administration', 'Department of Homeland Security')).toBe('Transportation Security Administration');
    expect(company('Office of the General Counsel', 'Department of Agriculture')).toBe('Department of Agriculture');
    expect(company('DHS Headquarters', 'Department of Homeland Security')).toBe('Department of Homeland Security');
    expect(company('Office of Personnel Management', 'Other Agencies and Independent Organizations')).toBe('Office of Personnel Management');
    expect(company('Treasury, Financial Crimes Enforcement Network', 'Department of the Treasury')).toBe('Financial Crimes Enforcement Network');
    expect(company('Ames Research Center', 'National Aeronautics and Space Administration')).toBe('NASA');
    expect(company('Bureau of Prisons/Federal Prison System', 'Department of Justice')).toBe('Federal Bureau of Prisons');
    expect(parseUsajob(item(1, { OrganizationName: 'Veterans Health Administration', DepartmentName: 'Department of Veterans Affairs', SubAgency: 'Fargo VA Medical Center' }), TODAY)!.description).toMatch(/^Office: Fargo VA Medical Center, Veterans Health Administration\n/);
  });

  it.each([
    ['CUSTODIAL WORKER, NA-3566-01', 'CUSTODIAL WORKER'],
    ['Recreation Assistant NF2', 'Recreation Assistant'],
    ['PERFORMANCE COACH, NF-02/03/RFT, HEALTH PROMOTION, CAMP HANSEN', 'PERFORMANCE COACH, HEALTH PROMOTION, CAMP HANSEN'],
    ['General Attorney (Grants), GS-0905-14 FPL GS-14 (Excepted Service)', 'General Attorney (Grants) (Excepted Service)'],
    ['Supervisory IT Specialist (INFOSEC), GS-2210-13 Direct Hire', 'Supervisory IT Specialist (INFOSEC)'],
    ['IT Specialist (SYSADMIN)-Direct Hire Authority', 'IT Specialist (SYSADMIN)'],
    ['Physician-Hematology/Oncology - EDRP and Recruitment/Relocation Incentive May be Offered', 'Physician-Hematology/Oncology'],
    ['Physician - Chief of Neurosurgery - Recruitment/Relocation Incentive Authorized', 'Physician - Chief of Neurosurgery'],
    ['Physician-Urologist with Recruitment/Relocation Incentive', 'Physician-Urologist'],
    ['Child and Youth Program Assistant - may be eligible for 1000.00 at 6 months', 'Child and Youth Program Assistant'],
    ['Recreation Assistant (Lead Lifeguard) NF- 02', 'Recreation Assistant (Lead Lifeguard)'],
    ['Housekeeper A03', 'Housekeeper'],
    ['FUL Biologist (Temporary)', 'Biologist (Temporary)'],
    ['FUL - Maintenance Worker', 'Maintenance Worker'],
    ['Heavy Mobile Equipment Repairer (T32)', 'Heavy Mobile Equipment Repairer (T32)'],
    ['Nurse (COVID-19 Unit)', 'Nurse (COVID-19 Unit)'],
    ['Relocation Specialist', 'Relocation Specialist'],
  ])('%s is a %s', (PositionTitle, title) => expect(parseUsajob(item(1, { PositionTitle }), TODAY)!.title).toBe(title));

  it('says the hours, the end and the clearance, and leaves loan rules out', () => {
    const p = parseUsajob(item(1, { PositionSchedule: [{ Code: '4', Name: 'No guaranteed hours' }], PositionOfferingType: [{ Code: '15319', Name: 'Not to exceed 2 years' }] }, { SecurityClearance: 'Top Secret', TeleworkEligible: true, JobSummary: 'Learn More. Program Approval, award amount (up to $200,000) & eligibility period (one to five years) are determined by the VHA Education Loan Repayment Services program office after review. Care for people.' }), TODAY)!;
    expect(p.description).toContain('Schedule: Intermittent: No guaranteed hours\nAppointment: Temporary: Not to exceed 2 years\nSecurity clearance: Top Secret\nTelework: some, if the agency allows it\n');
    expect(p.description).toContain('Summary\nLearn More. Care for people.\n');
    expect(p.workType).toBe('Temporary');
  });

  it('leaves out what every announcement says about applying, and keeps the rest', () => {
    const text = parseUsajob(item(1, {}, {
      JobSummary: 'You must meet specific eligibility requirements per VHA policy and submit your EDRP application within four months of appointment. Former EDRP participants ineligible to apply.',
      Requirements: 'You must be a U.S. Citizen. Subject to a drug test. Applicants who refuse to be tested will be denied employment with VA. Acceptable form(s) of identification will be required to complete pre-employment requirements (https://www.uscis.gov/i-9). Effective May 7, 2025, driver\'s licenses or state-issued dentification cards that are not REAL ID compliant cannot be utilized as an acceptable form of identification for employment. Able to lift 50 pounds.',
    }), TODAY)!.description;
    expect(text).toContain('Requirements\nYou must be a U.S. Citizen. Subject to a drug test. Able to lift 50 pounds.');
    expect(text).not.toMatch(/EDRP|REAL ID|Summary/);
    const paid = parseUsajob(item(1, { QualificationSummary: 'One year of retail work. Experience refers to paid and unpaid experience, including volunteer work done through National Service programs (e.g., Peace Corps, AmeriCorps) and other organizations (e.g., professional; student; social). You will receive credit for all qualifying experience, including volunteer experience.' }), TODAY)!.description;
    expect(paid).toMatch(/Qualifications\nOne year of retail work\.$/m);
  });

  it('an on-call job is not full-time, whatever its code says', () => {
    const p = parseUsajob(item(1, { PositionSchedule: [{ Name: 'An intermittent job requires you to work from time to time', Code: '1' }] }), TODAY)!;
    expect(p.workType).toBeUndefined();
    expect(p.description).toContain('Schedule: Intermittent: An intermittent job');
  });

  it('gives a long text its lines again, and ends it at a sentence', () => {
    const p = parseUsajob(item(1, { QualificationSummary: `Read all of this. Basic Requirements: Be careful. Education: A diploma. ${'You must be able to lift boxes all day long. '.repeat(100)}` }), TODAY)!;
    expect(p.description).toContain('Qualifications\nRead all of this.\nBasic Requirements: Be careful.\nEducation: A diploma. You must');
    expect(p.description).toMatch(/all day long\. …$/);
    expect(p.description.length).toBeLessThan(3200);
  });

  it('writes its places the way the list reads them', () => {
    const at = (over: Partial<Descriptor>) => parseUsajob(item(1, over), TODAY)!.locations;
    expect(at(places(['Naval Base, Norfolk, Virginia', 'Virginia'], ['MacDill AFB, Florida', 'Florida']))).toEqual(['Norfolk, VA, United States', 'MacDill AFB, FL, United States']);
    expect(at(places(['Washington, District of Columbia', 'District of Columbia']))).toEqual(['Washington, DC, United States']);
    expect(at(places(['Anywhere in the U.S. (remote job)', '']))).toEqual(['Remote, United States']);
    expect(at(places(['Location Negotiable After Selection', '']))).toEqual(['United States']);
    expect(at(places(['Naha, Okinawa, Japan', 'Okinawa', 'Japan'], ['Ramstein', '', 'Germany']))).toEqual(['Naha, Okinawa, Japan', 'Ramstein, Germany']);
    expect(at({ PositionLocation: Array.from({ length: 300 }, (_, i) => ({ CityName: `Town ${i}, Ohio`, CountrySubDivisionCode: 'Ohio', CountryCode: 'United States' })) })).toHaveLength(100);
  });

  it('gives no pay for a day rate or a zero', () => {
    expect(parseUsajob(item(1, { PositionRemuneration: [{ MinimumRange: '300', MaximumRange: '400', RateIntervalCode: 'PD' }] }), TODAY)!.pay).toBeUndefined();
    expect(parseUsajob(item(1, { PositionRemuneration: [{ MinimumRange: '34.71', MaximumRange: '42.63', RateIntervalCode: 'PA' }] }), TODAY)!.pay).toMatchObject({ min: 34.71, max: 42.63, period: 'hour' });
    expect(parseUsajob(item(1, { PositionRemuneration: [{ MinimumRange: '0', MaximumRange: '90000', RateIntervalCode: 'PA' }] }), TODAY)!.pay).toBeUndefined();
  });
});

const who = { key: 'made-up-key', email: 'someone@example.com' };
const answer = (items: UsajobsItem[], pages = 1) => new Response(JSON.stringify({ SearchResult: { SearchResultItems: items, UserArea: { NumberOfPages: String(pages) } } }));

describe('all of them', () => {
  it('reads page after page with the key, and stops at jobs too old to list', async () => {
    const asked: Array<{ url: string; init: RequestInit }> = [];
    const old = { PublicationStartDate: '2026-06-01T00:00:00.0000' };
    const http = {
      request: async (url: string, init: RequestInit = {}) => {
        asked.push({ url, init });
        return [answer([item(1), item(2)], 9), answer([item(3), item(4, old)], 9), answer([item(5, old)], 9)][asked.length - 1]!;
      },
    };
    const read = await readUsajobs(http, who, TODAY, '2026-10-27');
    expect(read.postings.map((p) => p.sourceJobId)).toEqual(['1', '2', '3']);
    expect(asked).toHaveLength(3);
    expect(asked[0]!.init).toMatchObject({ redirect: 'manual', headers: { 'Authorization-Key': who.key, 'User-Agent': who.email } });
    expect(asked.map((a) => a.url).join()).not.toMatch(/made-up-key|example\.com/);
  });

  it('an empty answer is an outage, and no error repeats the key or the email', async () => {
    await expect(readUsajobs({ request: async () => answer([]) }, who, TODAY, '2026-10-27')).rejects.toThrow('no jobs in its answer');
    const refused = async (err: Error) => readUsajobs({ request: async () => Promise.reject(err) }, who, TODAY, '2026-10-27').catch((e: Error) => `${e.message} ${String(e.cause)}`);
    expect(await refused(new HttpError(401, 'https://data.usajobs.gov/api/search', `no access for ${who.email} ${who.key}`))).not.toMatch(/made-up-key|example\.com/);
    expect(await refused(new Error(`socket ${who.key}`))).not.toMatch(/made-up-key/);
  });
});

describe('the crawl', () => {
  const run = async (usajobsKey?: typeof who) => {
    const saved = new Map<string, BoardState>();
    const store: StateStore = { readBoard: async (k) => saved.get(k) ?? null, writeBoard: async (b) => void saved.set(b.key, b) };
    let asked = 0;
    const http = { request: async () => (asked++, answer([item(1)])) };
    await crawl({ seeds: [{ ats: 'usajobs', slug: 'federal' }], store, http: { ...http, requestCount: 0, rateLimitedGroups: () => [] } as never, robots: { check: async () => 'disallowed' } as never, now: new Date(`${TODAY}T12:00:00Z`), budgetMs: 60_000, ...(usajobsKey ? { usajobsKey } : {}) });
    return { asked, board: saved.get('usajobs:federal') };
  };

  it('reads the API only with a key: its robots.txt keeps out everyone without one', async () => {
    expect(await run()).toMatchObject({ asked: 0, board: { jobs: [] } });
    const { board } = await run(who);
    expect(board!.jobs).toMatchObject([{ company: 'Defense Commissary Agency', url: 'https://www.usajobs.gov/job/1', states: ['FL'], country: 'us' }]);
    expect(JSON.stringify(board)).not.toMatch(/made-up-key|example\.com/);
  });
});
