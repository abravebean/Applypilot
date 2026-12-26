import { describe, expect, it } from 'vitest';
import type { Field } from '@applypilot/crawler/src/types.ts';
import { fullMatch, profileFromDraft, quickMatch, titleFit, whyFits, type MatchProfile } from '../src/match.ts';
import type { Tracked } from '../src/client/local.ts';
import { trackedCsv } from '../src/export.ts';
import { rowHtml } from '../src/render.ts';
import {
  decodeIndex,
  idsIn,
  jobsIn,
  DEFAULT_FILTERS,
  encodeIndex,
  facetCounts,
  filtersFromQuery,
  filtersToQuery,
  formatPay,
  FLAG,
  jobType,
  noCounts,
  kindsOf,
  matches,
  placesFor,
  roleOf,
  termsOf,
  postedLabel,
  safeUrl,
  sortJobs,
  type Job,
  wpOf,
} from '../src/shared.ts';

const today = '2026-12-09';
const job = (over: Partial<Job>): Job => ({
  id: 'abc1234defg567',
  title: 'Registered Nurse',
  company: 'Hope Hospital',
  location: 'Dallas, TX',
  moreLocations: 0,
  states: ['TX'],
  country: 'us',
  workplace: 'onsite',
  field: 'healthcare',
  level: 'mid',
  pay: null,
  posted: today,
  skills: [],
  yearsMin: null,
  place: 'Dallas, TX',
  otherPlaces: [],
  ...over,
});

describe('index file', () => {
  it('round-trips every field', () => {
    const jobs = [
      job({}),
      job({ id: 'x2', company: 'Acme', pay: { min: 40, max: 55, period: 'hour' }, skills: ['sql', 'python'], yearsMin: 3, place: '', country: 'mixed', workplace: 'remote', moreLocations: 2, posted: '2026-11-30', otherPlaces: ['Austin, TX', 'Plano, TX'] }),
    ];
    const file = JSON.parse(JSON.stringify(encodeIndex(jobs, today)));
    expect(decodeIndex(file)).toEqual(jobs);
    expect(idsIn(file)).toEqual(jobs.map((j) => j.id));
    expect(jobsIn(file, new Set([jobs.at(-1)!.id, 'gone']))).toEqual([jobs.at(-1)]);
    expect(file.companies).toEqual(['Hope Hospital', 'Acme']);
  });

});

describe('filters', () => {
  it('round-trip through the URL and ignore junk', () => {
    const f = filtersFromQuery('?q=nurse&field=healthcare,bogus&workplace=remote&posted=7&pay=80000&sort=new&region=any&place=Dallas%2C%20TX');
    expect(f).toMatchObject({ q: 'nurse', fields: ['healthcare'], workplaces: ['remote'], posted: '7', payMin: 80000, sort: 'new', region: 'any', places: ['Dallas, TX'] });
    expect(filtersFromQuery(filtersToQuery(f))).toEqual(f);
    expect(filtersFromQuery('?sort=evil&posted=9')).toMatchObject({ sort: 'rel', posted: '' });
  });

  it('match: words, region, pay, posted', () => {
    const f = { ...DEFAULT_FILTERS };
    expect(matches(job({}), { ...f, q: 'nurse dallas' }, today)).toBe(true);
    expect(matches(job({}), { ...f, q: 'nurse austin' }, today)).toBe(false);
    // Non-Latin or symbol-only searches are searched for, not ignored (they used to return every job).
    expect(matches(job({}), { ...f, q: '日本語' }, today)).toBe(false);
    expect(matches(job({}), { ...f, q: '🚀' }, today)).toBe(false);
    expect(matches(job({}), { ...f, q: '!!!' }, today)).toBe(false);
    expect(matches(job({ country: 'intl' }), f, today)).toBe(false);
    expect(matches(job({ country: 'intl' }), { ...f, region: 'any' }, today)).toBe(true);
    expect(matches(job({ pay: { min: 30, max: 45, period: 'hour' } }), { ...f, payMin: 80000 }, today)).toBe(true);
    expect(matches(job({ pay: null }), { ...f, payMin: 40000 }, today)).toBe(false);
    expect(matches(job({ posted: '2026-12-08' }), { ...f, posted: '1' }, today)).toBe(true);
    expect(matches(job({ posted: '2026-12-01' }), { ...f, posted: '7' }, today)).toBe(false);
  });

  it('facet counts ignore their own facet so other options show what they would give', () => {
    const jobs = [job({ id: '1' }), job({ id: '2', field: 'software', title: 'Engineer' }), job({ id: '3', workplace: 'remote' })];
    const c = facetCounts(jobs, { ...DEFAULT_FILTERS, fields: ['healthcare'] }, today);
    expect(c.fields.get('software')).toBe(1);
    expect(c.workplaces.get('remote')).toBe(1);
    expect(c.workplaces.get('unstated')).toBe(1);
    expect(c.posted.get('1')).toBe(2);
  });

  it('roles: titles lose seniority, level and specialty; a role matches titles that name it as whole words; in the URL', () => {
    expect(roleOf('Senior Software Engineer II, Backend (Remote)')).toBe('Software Engineer');
    expect(roleOf('Registered Nurse - ICU')).toBe('Registered Nurse');
    expect(roleOf('Sr. Data Analyst')).toBe('Data Analyst');
    expect(roleOf('Staff Engineer')).toBe('Staff Engineer');
    // The hours and the pay number are no part of the role, or "More like this" finds nothing.
    const same: Record<string, string> = {
      'Medication Technician 2pm-10pm': 'Medication Technician', 'Certified Medication Aide 6 A.M. to 2 P.M.': 'Certified Medication Aide', 'Part Time Caregiver': 'Caregiver', 'LPN-PRN': 'LPN',
      'Night Shift Registered Nurse': 'Registered Nurse', 'Physical Therapist PRN': 'Physical Therapist', '2027 Summer Intern - Finance': 'Summer Intern', 'Director Of Nursing': 'Director of Nursing',
      'Medical Assistant and Front Office Float - Manatee': 'Medical Assistant and Front Office Float', 'Financial Services Rep I or II': 'Financial Services Rep', 'PT Cook/Server': 'Cook/Server',
      'Full Time': '', 'Per Diem PT & PTA Oahu': 'PT & PTA Oahu', 'Night Auditor': 'Night Auditor', '911 Dispatcher': '911 Dispatcher', 'Warehouse Janitorial Cleaner BNI1': 'Warehouse Janitorial Cleaner', 'Front End Entry Level': 'Front End', '2nd Shift': '',
    };
    expect(Object.fromEntries(Object.keys(same).map((t) => [t, roleOf(t)]))).toEqual(same);
    expect(roleOf('RN')).toBe('');
    const f = { ...DEFAULT_FILTERS, roles: ['Nurse'] };
    expect(matches(job({}), f, today)).toBe(true);
    expect(matches(job({ title: 'Nursery Teacher' }), f, today)).toBe(false);
    expect(matches(job({ title: 'Software Engineering Manager' }), { ...f, roles: ['Software Engineer'] }, today)).toBe(false);
    const c = facetCounts([job({ id: '1' }), job({ id: '2', title: 'Senior Registered Nurse, ER' }), job({ id: '3', title: 'Engineer II' })], f, today);
    expect(c.roles.get('Registered Nurse')).toBe(2);
    expect(filtersFromQuery(filtersToQuery({ ...f, roles: ['Registered Nurse', 'C++ Developer'] })).roles).toEqual(['Registered Nurse', 'C++ Developer']);
  });

  it('exact title: whole phrase in the title only, closest titles first, in the URL', () => {
    const f = { ...DEFAULT_FILTERS, q: 'software engineer', exact: true };
    const same = job({ id: 's', title: 'Software Engineer', posted: '2026-11-01' });
    const starts = job({ id: 'b', title: 'Software Engineer II', posted: '2026-12-09' });
    const holds = job({ id: 'h', title: 'Senior Software Engineer, Payments', posted: '2026-12-09' });
    const loose = job({ id: 'l', title: 'Software Test Engineer', posted: '2026-12-09' });
    expect(matches(loose, f, today)).toBe(false);
    expect(matches(loose, { ...f, exact: false }, today)).toBe(true);
    expect(matches(job({ title: 'Engineer' }), f, today)).toBe(false);
    expect(sortJobs([holds, starts, same], f, today).map((j) => j.id)).toEqual(['s', 'b', 'h']);
    expect(filtersFromQuery(filtersToQuery(f))).toMatchObject({ exact: true });
  });

  it('"Best match" sorts by the resume match alone; without a resume it acts like relevance; in the URL', () => {
    const a = job({ id: 'a', posted: '2026-12-09' });
    const b = job({ id: 'b', posted: '2026-11-01' });
    const c = job({ id: 'c', posted: '2026-12-05' });
    const score: Record<string, number> = { a: 40, b: 90, c: 90 };
    expect(sortJobs([a, b, c], { ...DEFAULT_FILTERS, sort: 'match' }, today, (j) => score[j.id]).map((j) => j.id)).toEqual(['c', 'b', 'a']);
    expect(sortJobs([a, b, c], { ...DEFAULT_FILTERS, sort: 'match' }, today)[0]!.id).toBe('a');
    // With "exact title" on, Best match still goes strictly from the highest score down.
    const x = job({ id: 'x', title: 'QA Engineer' });
    const y = job({ id: 'y', title: 'Senior QA Engineer II' });
    const exact = { ...DEFAULT_FILTERS, sort: 'match' as const, q: 'QA Engineer', exact: true };
    expect(sortJobs([x, y], exact, today, (j) => ({ x: 40, y: 90 })[j.id]).map((j) => j.id)).toEqual(['y', 'x']);
    expect(filtersFromQuery('?sort=match').sort).toBe('match');
  });

  it('sorts newest, by pay, and by relevance (fresh first)', () => {
    const a = job({ id: 'a', posted: '2026-11-01' });
    const b = job({ id: 'b', posted: '2026-12-09', pay: { min: 50000, max: 60000, period: 'year' } });
    const c = job({ id: 'c', posted: '2026-12-05', pay: { min: 40, max: 50, period: 'hour' } });
    expect(sortJobs([a, b, c], { ...DEFAULT_FILTERS, sort: 'new' }, today).map((j) => j.id)).toEqual(['b', 'c', 'a']);
    expect(sortJobs([a, b, c], { ...DEFAULT_FILTERS, sort: 'pay' }, today).map((j) => j.id)).toEqual(['c', 'b', 'a']);
    expect(sortJobs([a, b, c], DEFAULT_FILTERS, today)[0]!.id).toBe('b');
  });
});

describe('cities, job types and internship terms', () => {
  const known = ['Dallas, TX', 'Dallas, GA', 'Austin, TX', 'New York, NY', 'Charleston, WV', 'Washington, DC'];
  it('reads a typed place as US city hubs, any spelling of the state', () => {
    expect(placesFor('Dallas, Texas', known)).toEqual(['Dallas, TX']);
    expect(placesFor('dallas tx', known)).toEqual(['Dallas, TX']);
    expect(placesFor('Dallas, TX, United States', known)).toEqual(['Dallas, TX']);
    expect(placesFor('dallas', known)).toEqual(['Dallas, GA', 'Dallas, TX']);
    expect(placesFor('New York', known)).toEqual(['New York, NY']);
    expect(placesFor('charleston, west virginia', known)).toEqual(['Charleston, WV']);
    // A real US city with no jobs listed yet still becomes a filter (it shows nothing, honestly).
    expect(placesFor('plano texas', known)).toEqual(['Plano, TX']);
    // Not in the US: nothing.
    expect(placesFor('Paris, France', known)).toEqual([]);
    expect(placesFor('London', known)).toEqual([]);
    expect(placesFor('  ', known)).toEqual([]);
  });

  it('a city filter finds jobs that list the city as a second location, and remote jobs when asked', () => {
    const multi = job({ place: 'Austin, TX', location: 'Austin, TX', otherPlaces: ['Dallas, TX'] });
    const remote = job({ place: '', location: 'Remote', workplace: 'remote' });
    const f = { ...DEFAULT_FILTERS, places: ['Dallas, TX'] };
    expect(matches(multi, f, today)).toBe(true);
    expect(matches(remote, f, today)).toBe(false);
    expect(matches(remote, { ...f, orRemote: true }, today)).toBe(true);
    expect(facetCounts([multi], DEFAULT_FILTERS, today).places).toEqual(new Map([['Austin, TX', 1], ['Dallas, TX', 1]]));
  });

  it('a search for "dallas texas" finds jobs in Dallas, TX', () => {
    expect(matches(job({}), { ...DEFAULT_FILTERS, q: 'nurse dallas texas' }, today)).toBe(true);
    expect(matches(job({}), { ...DEFAULT_FILTERS, q: 'dallas georgia' }, today)).toBe(false);
  });

  it('internship terms come from the title, only for internships', () => {
    expect(termsOf('Software Engineering Intern - Summer 2027')).toEqual(['summer']);
    expect(termsOf('Fall/Winter Co-op Intern')).toEqual(['fall', 'winter']);
    expect(termsOf('Autumn Internship')).toEqual(['fall']);
    expect(termsOf('Data Intern')).toEqual([]);
    const summer = job({ title: 'Data Intern, Summer 2027', level: 'intern' });
    const anyTerm = job({ title: 'Data Intern', level: 'intern' });
    const notIntern = job({ title: 'Summer Camp Counselor', level: 'entry' });
    const f = { ...DEFAULT_FILTERS, terms: ['summer'] as never };
    expect([summer, anyTerm, notIntern].map((j) => matches(j, f, today))).toEqual([true, false, false]);
    expect(facetCounts([summer, anyTerm, notIntern], DEFAULT_FILTERS, today).terms).toEqual(new Map([['summer', 1]]));
  });

  it('job type filter', () => {
    expect(kindsOf(job({ title: 'Contract Recruiter' }))).toEqual(['contract']);
    // Work on contracts is not work by contract, and a hot oven is no temp job.
    expect(kindsOf(job({ title: 'Contract Specialist' }))).toEqual(['full']);
    expect(kindsOf(job({ title: 'High-Temp Composites Engineer' }))).toEqual(['full']);
    expect(kindsOf(job({ title: 'Cashier - Evenings - FT' }))).toEqual(['full']);
    expect(jobType(job({ title: 'Seasonal Truck Driver' }))).toBe('Contract');
    expect(kindsOf(job({ title: 'Nurse PRN' }))).toEqual(['part']);
    expect(kindsOf(job({ level: 'intern' }))).toEqual(['intern']);
    expect(matches(job({}), { ...DEFAULT_FILTERS, kinds: ['part'] }, today)).toBe(false);
    expect(matches(job({}), { ...DEFAULT_FILTERS, kinds: ['full'] }, today)).toBe(true);
  });

  it('new filters round-trip through the URL', () => {
    const f = filtersFromQuery('?place=Dallas%2C%20TX&remote=1&type=intern,bogus&term=summer,spring,never');
    expect(f).toMatchObject({ places: ['Dallas, TX'], orRemote: true, kinds: ['intern'], terms: ['summer', 'spring'] });
    expect(filtersFromQuery(filtersToQuery(f))).toEqual(f);
  });
});

describe('display', () => {
  it('pay, posted, type', () => {
    expect(formatPay({ min: 90000, max: 120000, period: 'year' })).toBe('$90k - $120k');
    expect(formatPay({ min: 85000, max: 85280, period: 'year' })).toBe('$85k');
    expect(formatPay({ min: 400000, max: 1000000, period: 'year' })).toBe('$400k - $1M');
    expect(formatPay({ min: 85, max: 100, period: 'hour' })).toBe('$85 - $100/hr');
    expect(formatPay({ min: 1400, max: 1800, period: 'week' })).toBe('$1,400 - $1,800/wk');
    expect(formatPay({ min: 900, max: 900, period: 'day' }, FLAG.payMost)).toBe('Up to $900/day');
    expect(formatPay({ min: 100, max: 100, period: 'hour' }, FLAG.payMost | FLAG.onsite)).toBe('Up to $100/hr');
    expect(formatPay({ min: 60000, max: 60000, period: 'year' }, FLAG.payLeast)).toBe('From $60k');
    expect(postedLabel(today, today)).toBe('today');
    expect(postedLabel('2026-11-25', today)).toBe('2w ago');
    expect(jobType({ title: 'RN - PRN', level: 'mid' })).toBe('Part-time');
    expect(jobType({ title: 'Data Intern', level: 'intern' })).toBe('Internship');
  });

  it('job type: what the title, the posting or the board says, and nothing when none does', () => {
    const type = (title: string, flags = 0) => [jobType({ title, level: 'mid', flags }), kindsOf({ title, level: 'mid', flags }).join()];
    const { partTime, fullTime, contract } = FLAG;
    expect(type('Dental Assistant')).toEqual(['', 'full']);
    expect(type('Dental Assistant', fullTime)).toEqual(['Full-time', 'full']);
    expect(type('Dental Assistant', partTime)).toEqual(['Part-time', 'part']);
    expect(type('Behavior Technician', partTime | fullTime)).toEqual(['Full-time or part-time', 'full,part']);
    expect(type('Part-time Behavior Technician', partTime | fullTime)).toEqual(['Part-time', 'part']);
    expect(type('Data Engineer', fullTime | contract)).toEqual(['Full-time contract', 'contract']);
    expect(type('Therapist', partTime | contract)).toEqual(['Part-time contract', 'part,contract']);
    expect(type('Seasonal Sales Associate')).toEqual(['Contract', 'contract']);
    const both = job({ title: 'Behavior Technician', flags: partTime | fullTime });
    expect(matches(both, { ...DEFAULT_FILTERS, kinds: ['part'] }, today)).toBe(true);
    expect(rowHtml(job({ title: 'Cook' }), today, '/')).not.toContain('c-type');
  });

  it('escapes everything from job boards', () => {
    const html = rowHtml(job({ title: '<img src=x onerror=alert(1)>', company: 'A & "B"' }), today, '/');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
    expect(html).toContain('A &amp; &quot;B&quot;');
  });
});

describe('matching', () => {
  const nurse: MatchProfile = { v: 1, titles: ['Registered Nurse, Telemetry'], skillItems: ['Epic EHR', 'BLS'], skills: ['bls', 'epic ehr'], years: 5, states: ['TX'], remoteOk: true };

  it('titles: shared words, level words ignored, field fallback', () => {
    expect(titleFit('Senior Registered Nurse - ICU', nurse.titles, new Set(['healthcare']), 'healthcare')).toBe(1);
    expect(titleFit('Clinical Pharmacist', nurse.titles, new Set(['healthcare']), 'healthcare')).toBe(0.35);
    // Marketing is one kind of work, healthcare many: being in the same field says more there. (Finance was here until the
    // real list gave a claims adjuster controllers and appraisers, Dec 24 2026: it holds accounting, insurance and lending.)
    expect(titleFit('Brand Strategist', ['Content Writer'], new Set(['marketing']), 'marketing')).toBe(0.6);
    expect(titleFit('Controller', ['Claims Adjuster'], new Set(['finance']), 'finance')).toBe(0.35);
    // The title held now counts most; a narrower job, a client's name and another line of work count less.
    const ops = (t: string, field: Field = 'operations') => titleFit(t, ['Operations Manager'], new Set(['operations']), field);
    expect(ops('Operations Manager')).toBe(1);
    expect(ops('Regional Operations Manager')).toBeGreaterThan(ops('Recruiting Operations Manager', 'people'));
    expect(ops('Manager, Benefits | Operations', 'people')).toBeLessThan(0.7);
    expect(titleFit('Line Cook', ['Warehouse Associate', 'Line Cook'], new Set(['trades', 'hospitality']), 'hospitality')).toBeLessThan(1);
    expect(titleFit('Human Resources Generalist', ['HR Generalist'], new Set(['people']), 'people')).toBe(1);
    expect(titleFit('ICU RN', ['Registered Nurse'], new Set(['healthcare']), 'healthcare')).toBeGreaterThan(0.6);
    expect(titleFit('Software Engineer', nurse.titles, new Set(['healthcare']), 'software')).toBe(0);
  });

  it('why a job fits, in one line of true facts', () => {
    const p: MatchProfile = { ...nurse, titles: ['Data Analyst'], skillItems: ['Excel', 'PostgreSQL'], skills: ['excel', 'postgresql'], years: 3 };
    expect(whyFits(job({ title: 'Senior Data Analyst', field: 'data', skills: ['excel', 'sql', 'tableau'], yearsMin: 5 }), p)).toBe('Your kind of job · 1 of 3 skills: excel · wants 5+ years');
    expect(whyFits(job({ title: 'Line Cook', field: 'hospitality', skills: ['cooking'], yearsMin: 1 }), p)).toBe('0 of 1 skill');
    expect(whyFits(job({ title: 'Data Analyst', field: 'data', skills: [], yearsMin: null }), p)).toBe('Your kind of job');
  });

  it('sharing only "technician" or "worker" is not the same work; another name for the job is', () => {
    const fit = (title: string, mine: string, field: Field, my: Field) => titleFit(title, [mine], new Set([my]), field);
    expect(fit('Nail Technician', 'Pharmacy Technician', 'hospitality', 'healthcare')).toBeLessThan(0.3);
    expect(fit('Cafeteria Worker', 'Social Worker', 'other', 'healthcare')).toBeLessThan(0.3);
    expect(fit('Engineer III, Quality-Manufacturing', 'Civil Engineer', 'engineering', 'engineering')).toBeLessThan(0.5);
    expect(fit('Senior Civil Engineer', 'Civil Engineer', 'engineering', 'engineering')).toBe(1);
    expect(fit('General Manager', 'General Manager', 'operations', 'operations')).toBe(1);
    expect(fit('Day Porter', 'Custodian', 'trades', 'trades')).toBe(0.9);
    expect(fit('Desktop Support Technician', 'Help Desk Technician', 'it', 'it')).toBeGreaterThanOrEqual(0.9);
    expect(fit('Store Director', 'Store Manager', 'hospitality', 'hospitality')).toBeGreaterThanOrEqual(0.9);
    // "Server" at a restaurant is not a computer's, and "Portering" is not a porter.
    expect(fit('Server Administrator', 'Waiter', 'it', 'hospitality')).toBe(0);
  });

  it('a home health aide sees aide jobs first, and jobs that need a license they lack far below', () => {
    const aide: MatchProfile = { v: 1, titles: ['Home Health Aide', 'Housekeeper'], skillItems: [], skills: ['cpr', 'home health aide', 'patient care', 'spanish'], years: 5, states: ['TX'], remoteOk: true };
    const score = (title: string, skills: string[], p = aide) => quickMatch(job({ title, skills, level: 'mid', yearsMin: null }), p).score;
    expect(score('Home Health Aide', ['cpr', 'home health aide'])).toBeGreaterThan(75);
    for (const t of ['Registered Nurse - Recovery', 'Physical Therapist (Bilingual: Spanish)', 'Staff Physician', 'Clinical Pharmacist']) expect(score(t, ['cpr', 'spanish'])).toBeLessThan(45);
    // The title names a license, but the job is for someone without it.
    expect(score('Caregiver / CNA / LPN', ['cpr'])).toBeGreaterThan(50);
    // A nursing assistant in nursing school is on the way to it.
    expect(score('Registered Nurse - Recovery', ['cpr', 'patient care'], { ...aide, study: ['healthcare'] })).toBeGreaterThan(55);
    // Someone who has the license isn't marked down for it.
    expect(score('Registered Nurse - Recovery', ['cpr', 'patient care'], { ...aide, titles: ['RN'] })).toBeGreaterThan(75);
  });

  it('a cook: a kitchen job that names one skill they have beats an unrelated hotel job that names none', () => {
    const cook: MatchProfile = { v: 1, titles: ['Line Cook'], skillItems: [], skills: ['cooking', 'food safety'], years: 5, states: ['TX'], remoteOk: true };
    const score = (title: string, skills: string[]) => quickMatch(job({ title, skills, field: 'hospitality', level: 'mid', yearsMin: null }), cook).score;
    expect(score('Line Cook, Prime Steak', ['cooking'])).toBeGreaterThan(score('Line Cook, Prime Steak', []));
    expect(score('Line Cook, Prime Steak', ['cooking']) - score('Beauty Advisor', [])).toBeGreaterThan(20);
  });

  it('a nurse ranks nursing jobs far above engineering jobs', () => {
    const rn = quickMatch(job({}), nurse).score;
    const eng = quickMatch(job({ title: 'Engineer 1 - Manipulation', field: 'engineering', level: 'entry', place: 'Houston, TX' }), nurse).score;
    expect(rn).toBeGreaterThanOrEqual(70);
    expect(eng).toBeLessThan(30);
  });

  it('full text: resume-only skills count, requirements outweigh nice-to-haves', () => {
    const m = fullMatch(job({}), 'Requirements:\n- Epic EHR charting\n- BLS certification\nNice to have:\n- ACLS', nurse);
    expect(m.full).toBe(true);
    // `nurse` is a profile saved before the dictionary knew Epic, when "epic ehr" was only this person's own
    // skill. It still matches, under the dictionary's name for it.
    expect(m.matched).toEqual(expect.arrayContaining(['epic', 'bls']));
    expect(m.score).toBeGreaterThan(quickMatch(job({}), nurse).score - 1);
  });

  it('out-of-state onsite jobs score lower than in-state ones', () => {
    expect(quickMatch(job({ states: ['NY'], location: 'Albany, NY' }), nurse).score).toBeLessThan(quickMatch(job({}), nurse).score);
  });
});

describe('review fixes', () => {
  it('undated jobs: never "today", never in posted filters, no freshness boost, last when newest', () => {
    const undated = job({ id: 'u', posted: '' });
    const dated = job({ id: 'd', posted: '2026-11-01' });
    expect(postedLabel('', today)).toBe('date not listed');
    expect(matches(undated, { ...DEFAULT_FILTERS, posted: '30' }, today)).toBe(false);
    expect(sortJobs([undated, dated], { ...DEFAULT_FILTERS, sort: 'new' }, today).map((j) => j.id)).toEqual(['d', 'u']);
    const file = JSON.parse(JSON.stringify(encodeIndex([undated], today)));
    expect(decodeIndex(file)[0]!.posted).toBe('');
  });

  it('"Past 3 days" keeps jobs posted within 3 days, counts them, and round-trips in the URL', () => {
    const day = (n: number) => new Date(Date.parse(`${today}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
    const jobs = [0, 2, 3, 4, 10].map((n) => job({ id: `p${n}`, posted: day(n) })).concat(job({ id: 'u', posted: '' }));
    const f = { ...DEFAULT_FILTERS, posted: '3' as const };
    expect(jobs.filter((j) => matches(j, f, today)).map((j) => j.id)).toEqual(['p0', 'p2', 'p3']);
    const c = facetCounts(jobs, DEFAULT_FILTERS, today).posted;
    expect([c.get('1'), c.get('3'), c.get('7'), c.get('30')]).toEqual([1, 3, 4, 5]);
    expect(filtersFromQuery(filtersToQuery(f)).posted).toBe('3');
  });

  it('one-pass facet counts equal counting with the slow per-facet filter', () => {
    const fields = ['healthcare', 'software', 'data'] as const;
    const jobs = Array.from({ length: 300 }, (_, i) =>
      job({ id: `j${i}`, otherPlaces: i % 5 ? [] : ['Plano, TX'], field: fields[i % 3]!, workplace: (['remote', 'hybrid', 'onsite'] as const)[i % 5 % 3]!, level: (['entry', 'mid', 'senior'] as const)[i % 7 % 3]!, place: i % 4 ? 'Dallas, TX' : 'Austin, TX', posted: i % 6 ? `2026-12-0${(i % 9) + 1}` : '', pay: i % 2 ? { min: 50000, max: 50000 + i * 500, period: 'year' } : null, title: i % 3 ? 'Nurse' : 'Engineer' }),
    );
    const filters = [
      DEFAULT_FILTERS,
      { ...DEFAULT_FILTERS, fields: ['healthcare'] as never, posted: '7' as const },
      { ...DEFAULT_FILTERS, workplaces: ['remote'] as never, levels: ['mid'] as never, places: ['Dallas, TX'], q: 'nurse', payMin: 100000 },
      { ...DEFAULT_FILTERS, places: ['Plano, TX'], orRemote: true, kinds: ['full'] as never },
    ];
    jobs.forEach((j, i) => i % 11 === 0 && (j.flags = FLAG.partTime | FLAG.fullTime));
    for (const f of filters) {
      const fast = facetCounts(jobs, f, today);
      const slow = (facet: 'fields' | 'workplaces' | 'levels' | 'places', key: (j: Job) => string | string[]) => {
        const m = new Map<string, number>();
        for (const j of jobs) if (matches(j, f, today, facet)) for (const k of facet === 'places' ? [j.place, ...j.otherPlaces].filter(Boolean) : [key(j)].flat()) m.set(k, (m.get(k) ?? 0) + 1);
        return m;
      };
      // Counted in parts, as the page does with a long list, it comes to the same.
      const inParts = noCounts();
      for (let from = 0; from < jobs.length; from += 70) facetCounts(jobs.slice(from, from + 70), f, today, inParts);
      expect(inParts).toEqual(fast);
      expect(fast.fields).toEqual(slow('fields', (j) => j.field));
      expect(fast.workplaces).toEqual(slow('workplaces', (j) => wpOf(j)));
      expect(fast.levels).toEqual(slow('levels', (j) => j.level));
      expect(fast.places).toEqual(slow('places', (j) => j.place));
      expect(fast.kinds).toEqual(slow('kinds' as never, (j) => kindsOf(j)));
    }
  });

  it('only https links are followed', () => {
    expect(safeUrl('https://boards.greenhouse.io/x')).toBe('https://boards.greenhouse.io/x');
    expect(safeUrl('javascript:alert(1)')).toBe('#');
    expect(safeUrl(' JAVASCRIPT:alert(1)')).toBe('#');
    expect(safeUrl('http://x')).toBe('#');
  });

  it('implied skills score but are never listed as on the resume', () => {
    const draft = {
      name: 'x', email: '', phone: '', location: '', linkedin: '', github: '', experienceYears: 3, warnings: [],
      master: { contact: { name: 'x', email: '', phone: '', location: '' }, summaries: [], skills: [{ category: 'Tools', items: ['PostgreSQL'] }], experience: [{ title: 'Data Analyst', company: 'A', location: '', start: '2023-01', end: 'present', bullets: [] }], projects: [], certifications: [], education: [] },
    } as never;
    const p = profileFromDraft(draft);
    expect(p.skills).toContain('postgresql');
    expect(p.skills).not.toContain('sql');
    expect(quickMatch(job({ title: 'Data Analyst', field: 'data', skills: ['sql'] }), p).matched).toEqual(['sql']);
  });
});

describe('relevant sort mixes companies', () => {
  it('one company with many fresh jobs does not fill the top', () => {
    const big = Array.from({ length: 20 }, (_, i) => job({ id: `b${i}`, company: 'Big Co', posted: today }));
    const others = Array.from({ length: 5 }, (_, i) => job({ id: `o${i}`, company: `Other ${i}`, posted: '2026-12-07' }));
    const top10 = sortJobs([...big, ...others], DEFAULT_FILTERS, today).slice(0, 10);
    expect(new Set(top10.map((j) => j.company)).size).toBeGreaterThanOrEqual(5);
  });
});

describe('saved jobs export', () => {
  const site = 'https://applypilot.kevinvtran.dev/';
  const tracked: Record<string, Tracked> = {
    s1: { state: 'saved', day: '2026-12-01', job: { id: 's1', title: 'Registered Nurse', company: 'Hope Hospital', location: 'Dallas, TX', url: 'https://boards.example.com/1' } },
    a1: { state: 'applied', day: '2026-12-03', job: { id: 'a1', title: 'Data Analyst, "Senior"', company: 'Acme, Inc.', location: 'Austin, TX\nRemote' } },
    s2: { state: 'saved', day: '2026-12-05', job: { id: 's2', title: '=HYPERLINK("https://evil.example","click")', company: '+Evil', location: '@home', url: 'javascript:alert(1)' } },
  };
  const rows = (csv: string) => csv.replace(/^﻿/, '').split('\r\n');

  it('starts with a byte-order mark and a header so Excel reads it as UTF-8 columns', () => {
    const csv = trackedCsv(tracked, site);
    expect(csv.startsWith('﻿')).toBe(true);
    expect(rows(csv)[0]).toBe('Status,Date,Title,Company,Location,Apply link,ApplyPilot page,Applied on');
  });

  it('lists applied jobs first, then saved, newest first, like the saved page', () => {
    const r = rows(trackedCsv(tracked, site));
    expect(r.slice(1).map((l) => l.split(',')[0])).toEqual(['Applied', 'Saved', 'Saved']);
    expect(r[2]).toContain('2026-12-05');
    expect(r[3]).toBe('Saved,2026-12-01,Registered Nurse,Hope Hospital,"Dallas, TX",https://boards.example.com/1,https://applypilot.kevinvtran.dev/job/?id=s1,');
  });

  it('quotes commas, quotes and line breaks', () => {
    expect(trackedCsv(tracked, site)).toContain('Applied,2026-12-03,"Data Analyst, ""Senior""","Acme, Inc.","Austin, TX\nRemote",,https://applypilot.kevinvtran.dev/job/?id=a1,2026-12-03');
  });

  it('job-board text never becomes a spreadsheet formula, and only https links are kept', () => {
    const line = rows(trackedCsv(tracked, site))[2]!;
    expect(line).toBe(`Saved,2026-12-05,"'=HYPERLINK(""https://evil.example"",""click"")",'+Evil,'@home,,https://applypilot.kevinvtran.dev/job/?id=s2,`);
  });

  it('a leading minus, tab or carriage return is neutralized too', () => {
    const t: Record<string, Tracked> = { x: { state: 'saved', day: '2026-12-02', job: { id: 'x', title: '\t=1', company: '-1+2', location: '\r=3' } } };
    expect(rows(trackedCsv(t, site))[1]).toBe(`Saved,2026-12-02,'\t=1,'-1+2,"'\r=3",,https://applypilot.kevinvtran.dev/job/?id=x,`);
  });

  it('is just the header when nothing is tracked', () => {
    expect(rows(trackedCsv({}, site))).toEqual(['Status,Date,Title,Company,Location,Apply link,ApplyPilot page,Applied on']);
  });

  it('puts offers and interviews first and "Not selected" last, and keeps the day they applied', () => {
    const job = (id: string) => ({ id, title: 'Cook', company: 'Diner', location: '' });
    const t: Record<string, Tracked> = {
      c: { state: 'closed', day: '2026-12-09', applied: '2026-12-01', job: job('c') },
      s: { state: 'saved', day: '2026-12-10', job: job('s') },
      i: { state: 'interview', day: '2026-12-08', applied: '2026-12-02', job: job('i') },
      o: { state: 'offer', day: '2026-12-07', applied: '2026-11-20', job: job('o') },
      // Moved to Interview before the applied day was kept: the day isn't known, so the cell stays empty.
      old: { state: 'interview', day: '2026-12-03', job: job('old') },
    };
    const cells = rows(trackedCsv(t, site)).slice(1).map((l) => l.split(','));
    expect(cells.map((c) => [c[0], c[1], c[7]])).toEqual([
      ['Offer', '2026-12-07', '2026-11-20'],
      ['Interview', '2026-12-08', '2026-12-02'],
      ['Interview', '2026-12-03', ''],
      ['Saved', '2026-12-10', ''],
      ['Not selected', '2026-12-09', '2026-12-01'],
    ]);
  });
});
