/** "Which kind?" under a broad search and "Why not?" after hiding a job: which answers are offered, and what each does. */
import { describe, expect, it } from 'vitest';
import { levelsWithout, narrowers, whyNot } from '../src/narrow.ts';
import { fieldsOf, quickMatch, titlesWanted, whyFits, type MatchProfile } from '../src/match.ts';
import { DEFAULT_FILTERS, type Filters, type Job } from '../src/shared.ts';

let n = 0;
const job = (title: string, over: Partial<Job> = {}): Job => ({
  id: `job${n++}`, title, company: 'Northside Supply', location: 'Reno, NV', moreLocations: 0, states: ['NV'], country: 'us', workplace: 'onsite',
  field: 'operations', level: 'mid', pay: null, posted: '2026-12-09', skills: [], yearsMin: null, place: 'Reno, NV', otherPlaces: [], ...over,
});
const many = (k: number, title: string, over: Partial<Job> = {}) => Array.from({ length: k }, () => job(title, over));
const f = (over: Partial<Filters> = {}): Filters => ({ ...DEFAULT_FILTERS, ...over });
const labels = (list: Job[], g: Filters) => narrowers(list, g).map((x) => x.label);

describe('which kind?', () => {
  const drivers = [...many(10, 'Driver'), ...many(40, 'Delivery Driver'), ...many(5, 'Delivery driver'), ...many(30, 'CDL Truck Driver - Reno'), ...many(20, 'Senior Bus Driver'), ...many(2, 'Golf Cart Driver')];
  it('offers the most common kinds of a broad search, each as a search of its own', () => {
    expect(labels(drivers, f({ q: 'driver' }))).toEqual(['Delivery Driver', 'CDL Truck Driver', 'Bus Driver']);
    expect(narrowers(drivers, f({ q: 'driver' }))[0]!.set).toEqual({ q: 'Delivery Driver' });
  });
  it('offers a kind from exactly 3% of the jobs up, and not one job under', () => {
    const kinds = (buses: number) => labels([...many(188, 'Driver'), ...many(6, 'Truck Driver'), ...many(buses, 'Bus Driver'), ...many(6 - buses, 'Driver')], f({ q: 'driver' }));
    expect(kinds(6)).toEqual(['Truck Driver', 'Bus Driver']);
    expect(kinds(5)).toEqual([]);
  });
  it('asks nothing when the list is short, the search is one job, or a filter already says it', () => {
    expect(labels(drivers.slice(0, 50), f({ q: 'driver' }))).toEqual([]);
    expect(labels(many(200, 'Delivery Driver'), f({ q: 'delivery drivers' }))).toEqual([]);
    expect(labels(drivers, f())).toEqual([]);
    for (const over of [{ exact: true }, { company: 'Northside Supply' }, { roles: ['Bus Driver'] }]) expect(labels(drivers, f({ q: 'driver', ...over }))).toEqual([]);
  });
  it('never offers a kind that forgets the search, the search under another name, or one kind twice', () => {
    const python = [...many(60, 'Software Engineer, Python'), ...many(40, 'Python Developer'), ...many(30, 'Python Data Engineer')];
    expect(labels(python, f({ q: 'python' }))).toEqual(['Python Developer', 'Python Data Engineer']);
    const aides = [...many(60, 'Certified Nursing Assistant'), ...many(40, 'CNA'), ...many(20, 'Nursing Assistant')];
    expect(labels(aides, f({ q: 'nurse assistant' }))).toEqual([]);
    const people = [...many(50, 'HR Generalist'), ...many(40, 'Human Resources Generalist'), ...many(60, 'HR Business Partner')];
    expect(labels(people, f({ q: 'hr' }))).toEqual(['HR Business Partner', 'HR Generalist']);
  });
  it('a kind has every word searched for: “office manager” never offers Product Manager', () => {
    const offices = [...many(60, 'Business Office Manager'), ...many(50, 'Product Manager, Office Apps'), ...many(40, 'Front Office Manager')];
    expect(labels(offices, f({ q: 'office manager' }))).toEqual(['Business Office Manager', 'Front Office Manager']);
  });
  it('asks for the field when the search is only a rank', () => {
    const managers = [...many(60, 'Store Manager', { field: 'sales' }), ...many(40, 'Nurse Manager', { field: 'healthcare' }), ...many(30, 'Manager', { field: 'other' })];
    expect(narrowers(managers, f({ q: 'manager' })).map((x) => x.set)).toEqual([{ fields: ['sales'] }, { fields: ['healthcare'] }]);
    expect(labels(managers, f({ q: 'manager', fields: ['sales'] }))).toEqual([]);
  });
  it('doesn’t count jobs that only ask for the search as a skill', () => {
    expect(labels([...many(50, 'Data Analyst', { skills: ['python'] }), ...many(50, 'Web Developer', { skills: ['python'] })], f({ q: 'python' }))).toEqual([]);
  });
});

describe('why not?', () => {
  const ids = (j: Job, g = f()) => whyNot(j, g).map((x) => x.id);
  it('offers only reasons that could be true', () => {
    expect(ids(job('Bus Driver'))).toEqual(['role', 'far', 'company']);
    expect(ids(job('Senior Data Analyst', { level: 'senior', workplace: 'remote' }))).toEqual(['role', 'senior', 'company']);
    expect(ids(job('Data Intern', { level: 'intern' }), f({ states: ['NV'] }))).toEqual(['role', 'intern', 'company']);
    // "Manager" says no kind of job; one company's list can't lose the company.
    expect(ids(job('Manager', { level: 'lead' }), f({ company: 'Northside Supply' }))).toEqual(['senior']);
  });
  it('leaves the levels on the other side, within those already picked', () => {
    expect(levelsWithout(job('x', { level: 'senior' }), 'senior', [])).toEqual(['intern', 'entry', 'mid']);
    expect(levelsWithout(job('x', { level: 'entry' }), 'junior', [])).toEqual(['mid', 'senior', 'lead']);
    expect(levelsWithout(job('x', { level: 'lead' }), 'senior', ['senior', 'lead'])).toEqual(['senior']);
    expect(ids(job('x y', { level: 'senior' }), f({ levels: ['senior'] }))).not.toContain('senior');
  });
});

describe('which of my job titles', () => {
  const me: MatchProfile = { v: 1, titles: ['Data Analyst', 'Cashier'], skillItems: [], skills: ['excel'], years: 3, states: [], remoteOk: true };
  const till = job('Cashier', { field: 'sales' });
  const score = (skip?: string[]) => quickMatch(till, skip ? { ...me, skip } : me).score;
  it('a title turned off no longer pulls its jobs up, and nothing else changes', () => {
    expect(score(['Cashier'])).toBeLessThan(score() - 20);
    expect(score(['Data Analyst'])).toBeGreaterThanOrEqual(score());
    const p = { ...me, skip: ['Cashier'] };
    expect(whyFits(till, p)).not.toContain('Your kind of job');
    expect([...fieldsOf(p)]).not.toContain(fieldsOf({ ...me, titles: ['Cashier'] }).values().next().value);
  });
  it('with every title off, all of them count', () => {
    expect(titlesWanted({ ...me, skip: [...me.titles] })).toEqual(me.titles);
  });
});
