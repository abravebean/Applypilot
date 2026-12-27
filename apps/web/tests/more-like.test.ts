import { describe, expect, it } from 'vitest';
import { moreLikes } from '../src/more-like.ts';
import { townSpot } from '../src/place.ts';
import { filtersFromQuery, matches, moreLinks, type Job } from '../src/shared.ts';

let n = 0;
const job = (title: string, place: string, over: Partial<Job> = {}): Job => ({ id: `m${n++}`, title, company: `Employer ${n}`, location: place, place, otherPlaces: [], states: [place.slice(-2)], country: 'us', field: 'healthcare', level: 'mid', workplace: 'onsite', posted: '2026-12-20', pay: null, skills: [], tags: [], ...over } as unknown as Job);
const many = (title: string, place: string, count: number, over: Partial<Job> = {}) => Array.from({ length: count }, () => job(title, place, over));
const labels = (j: Job, others: Job[]) => moreLinks({ ...j, more: moreLikes([j, ...others], townSpot)(j) }).map((l) => l.label);

describe('more jobs like this one', () => {
  it('asks for the title itself when other employers near have it', () => {
    const j = job('Registered Nurse - ICU', 'Dallas, TX');
    const near = many('Registered Nurse', 'Plano, TX', 2);
    expect(moreLikes([j, ...near], townSpot)(j)).toBeUndefined();
    expect(labels(j, near)).toEqual(['More Registered Nurse jobs near Dallas, TX']);
  });
  it('asks for the usual name inside a title nobody else uses', () => {
    const j = job('Phlebotomist III Territory', 'Valdosta, GA');
    expect(labels(j, many('Phlebotomist', 'Valdosta, GA', 5))).toEqual(['More Phlebotomist jobs near Valdosta, GA']);
    // "Associate" says nothing about the work, and a recruiter of nurses is no nurse.
    expect(labels(job('TMF Associate', 'Valdosta, GA'), many('Associate', 'Valdosta, GA', 6))).toEqual(['More Healthcare jobs near Valdosta, GA']);
    expect(labels(job('Registered Nurse Recruiter', 'Valdosta, GA'), many('Registered Nurse', 'Valdosta, GA', 6))).toEqual(['More Healthcare jobs near Valdosta, GA']);
  });
  it('a name that is mostly another kind of work is not the usual one', () => {
    const j = job('Business Development Coordinator', 'McComb, MS', { field: 'sales' });
    expect(labels(j, [...many('Development Coordinator', 'McComb, MS', 6, { field: 'marketing' }), ...many('Seller', 'McComb, MS', 2, { field: 'sales' })])).toEqual(['More Sales jobs near McComb, MS']);
  });
  it('offers the kind of work near and the title in the whole state', () => {
    const j = job('Registered Behavior Technician', 'Evansville, IN');
    expect(labels(j, [...many('Registered Behavior Technician', 'Gary, IN', 2), ...many('Cook', 'Evansville, IN', 3, { field: 'hospitality' }), ...many('Dentist', 'Evansville, IN', 2)])).toEqual(['More Healthcare jobs near Evansville, IN', 'More Registered Behavior Technician jobs in Indiana']);
  });
  it("one employer's many copies are not other jobs", () => {
    const j = job('Courtesy Clerk', 'Dallas, TX', { company: 'Grocer', field: 'hospitality' });
    expect(labels(j, [...many('Courtesy Clerk', 'Plano, TX', 9, { company: 'Grocer', field: 'hospitality' }), ...many('Baker', 'Plano, TX', 2, { field: 'hospitality' })])).toEqual([expect.stringMatching(/^More .*near Dallas, TX$/)]);
  });
  it('remote jobs look among remote jobs', () => {
    const remote = { workplace: 'remote', place: '', states: [] } as unknown as Partial<Job>;
    const j = job('E-Billing Analyst', '', { ...remote, field: 'finance' });
    expect(labels(j, [...many('Accountant', '', 3, { ...remote, field: 'finance' }), ...many('E-Billing Analyst', 'Dallas, TX', 5, { field: 'finance' })])).toEqual([expect.stringMatching(/^More remote (?!E-Billing).* jobs$/)]);
  });
  it('every search it offers finds the jobs it counted', () => {
    const j = job('Floral/Clerk II', 'Albany, OR', { field: 'hospitality' });
    const others = many('Floral/Clerk', 'Salem, OR', 3, { field: 'hospitality' });
    for (const l of moreLinks({ ...j, more: moreLikes([j, ...others], townSpot)(j) })) expect(matches(j, filtersFromQuery(l.query), '2026-12-21'), l.label).toBe(true);
  });
  it('looks in the whole state when a small town has nothing else', () => {
    expect(labels(job('Nuclear Training Manager', 'Orangeville, UT'), many('Dentist', 'Salt Lake City, UT', 2))).toEqual(['More Healthcare jobs in Utah']);
    // A title that is only a rank asks for the kind of work already.
    expect(labels(job('General Manager - Jacksboro #13', 'Jacksboro, TX', { field: 'operations' }), many('Dispatcher', 'Houston, TX', 2, { field: 'operations' }))).toEqual(['More Operations jobs in Texas']);
  });
  it('answers for a job that is not on the list, alone in its town', () => {
    const near = many('Registered Nurse', 'Plano, TX', 3);
    const more = moreLikes(near, townSpot);
    expect(moreLinks({ ...job('Registered Nurse', 'Dallas, TX'), more: more(job('Registered Nurse', 'Dallas, TX')) }).map((l) => l.label)).toEqual(['More Registered Nurse jobs near Dallas, TX']);
    expect(() => more(job('Phlebotomist', 'Nowhereville, GA'))).not.toThrow();
  });
  it('says nothing when there is nothing to offer, or the job is abroad', () => {
    expect(moreLikes([job('Phlebotomist', 'Valdosta, GA')], townSpot)(job('Phlebotomist', 'Valdosta, GA'))).toBeUndefined();
    const abroad = job('Phlebotomist', '', { country: 'intl', states: [] });
    expect(moreLikes([abroad, ...many('Phlebotomist', 'Valdosta, GA', 5)], townSpot)(abroad)).toBeUndefined();
  });
});
