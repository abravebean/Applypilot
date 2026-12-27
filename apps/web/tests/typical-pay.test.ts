import { describe, expect, it } from 'vitest';
import { MIN_COMPANIES, typicalPay } from '../src/typical-pay.ts';
import { filtersFromQuery, FLAG, matches, moreLike, type Job } from '../src/shared.ts';

let n = 0;
const job = (company: string, min: number, max: number, over: Partial<Job> = {}): Job => ({ id: `j${n++}`, title: 'Registered Nurse - ICU', company, location: 'Dallas, TX', moreLocations: 0, states: ['TX'], country: 'us', workplace: 'onsite', field: 'healthcare', level: 'mid', pay: { min, max, period: 'hour' }, posted: '2026-12-10', skills: [], yearsMin: null, place: 'Dallas, TX', otherPlaces: [], ...over });
const five = [job('A', 30, 34), job('B', 34, 38), job('C', 38, 42), job('D', 42, 46), job('E', 46, 50)];
const ask = (over: Partial<Job> = {}) => job('New', 0, 0, { pay: null, title: 'Registered Nurse II', ...over });

describe('what similar jobs pay', () => {
  it('is the middle half of what companies state for the title and level, in the job’s own state', () => {
    expect(typicalPay(five)(ask())).toEqual({ min: 36, max: 44, period: 'hour', companies: 5, where: 'Texas' });
  });
  it("uses the job's own unit when it states pay", () => {
    const yearly = ask({ pay: { min: 70_000, max: 90_000, period: 'year' } as Job['pay'] });
    expect(typicalPay(five)(yearly)).toEqual({ min: 75_000, max: 92_000, period: 'year', companies: 5, where: 'Texas' });
    expect(typicalPay(five)(ask({ pay: { min: 34, max: 36, period: 'hour' } as Job['pay'] }))).toMatchObject({ min: 36, max: 44, period: 'hour' });
  });
  it('counts a company once, however many jobs it posts', () => {
    const flood = Array.from({ length: 50 }, () => job('A', 30, 34));
    expect(typicalPay([...five, ...flood])(ask())).toEqual(typicalPay(five)(ask()));
  });
  it('leaves out pay that is only the most someone might earn', () => {
    expect(typicalPay([...five, job('F', 100, 100, { flags: FLAG.payMost })])(ask())).toEqual(typicalPay(five)(ask()));
    // An amount with commission in it.
    expect(typicalPay([...five, job('F', 100, 100, { flags: FLAG.notAllBase })])(ask())).toEqual(typicalPay(five)(ask()));
  });
  it('says nothing with too few companies, another level or role, or a title that spreads too widely', () => {
    expect(five).toHaveLength(MIN_COMPANIES);
    expect(typicalPay(five.slice(1))(ask())).toBeNull();
    expect(typicalPay(five)(ask({ level: 'senior' }))).toBeNull();
    expect(typicalPay(five)(ask({ title: 'Dental Hygienist' }))).toBeNull();
    expect(typicalPay([job('A', 15, 15), job('B', 18, 18), job('C', 60, 60), job('D', 90, 90), job('E', 95, 95)])(ask())).toBeNull();
  });
  it('keeps apart jobs that only share a title: a nurse’s, another kind of work, part-time by the year, a contractor’s, or paid twice as much', () => {
    const managers = five.map((j) => ({ ...j, title: 'Case Manager' }));
    const typical = typicalPay(managers);
    expect(typical(ask({ title: 'Case Manager' }))?.companies).toBe(5);
    expect(typical(ask({ title: 'Case Manager, RN' }))).toBeNull();
    expect(typical(ask({ title: 'Case Manager', field: 'legal' }))).toBeNull();
    expect(typical(ask({ title: 'Case Manager (1099)' }))).toBeNull();
    expect(typical(ask({ title: 'Case Manager - Part Time', pay: { min: 40_000, max: 40_000, period: 'year' } }))).toBeNull();
    expect(typical(ask({ title: 'Case Manager - Part Time', pay: { min: 33, max: 35, period: 'hour' } }))?.companies).toBe(5);
    expect(typical(ask({ title: 'Case Manager', pay: { min: 95, max: 95, period: 'hour' } }))).toBeNull();
    expect(typical(ask({ title: 'Case Manager', pay: { min: 60, max: 60, period: 'hour' } }))?.companies).toBe(5);
  });
  it('does not hold a parts store’s delivery driver against truck drivers’ pay', () => {
    const typical = typicalPay(five.map((j) => ({ ...j, title: 'Commercial Driver - Class A CDL' })));
    expect(typical(ask({ title: 'Commercial Driver - CDL' }))?.companies).toBe(5);
    expect(typical(ask({ title: 'Commercial Driver – Part Time' }))).toBeNull();
  });
  it('says nothing for a rank with no kind of work in it', () => {
    for (const title of ['Director, Cyber Defense Center', 'Senior Vice President, People', 'Manager - Marketing', 'Associate Director, Statistics', 'Branch Manager', 'Sales - Part Time', 'Staff Engineer, Fluid Systems', 'Intern']) {
      expect(typicalPay(five.map((j) => ({ ...j, title })))(ask({ title })), title).toBeNull();
    }
    for (const title of ['Product Manager, Payments', 'Software Engineer', 'Director of Sales', 'Physical Therapist Assistant']) expect(typicalPay(five.map((j) => ({ ...j, title })))(ask({ title })), title).not.toBeNull();
  });
  it('uses the whole country for a state with too few, for remote jobs and for jobs in several states', () => {
    const typical = typicalPay(five);
    for (const over of [{ states: ['CO'] }, { workplace: 'remote' as const }, { states: ['TX', 'CO'] }]) expect(typical(ask(over))?.where).toBe('the US');
  });
  it('leaves out jobs abroad and jobs with no stated pay, and mixes hourly and yearly pay by the hours in a year', () => {
    expect(typicalPay([...five.slice(1), job('Z', 30, 34, { country: 'intl' }), job('Y', 0, 0, { pay: null })])(ask())).toBeNull();
    expect(typicalPay(five)(ask({ country: 'intl' }))).toBeNull();
    const yearly = five.map((j) => ({ ...j, pay: { min: j.pay!.min * 2080, max: j.pay!.max * 2080, period: 'year' as const } }));
    expect(typicalPay([...yearly.slice(0, 3), ...five.slice(3)])(ask())).toEqual({ min: 75_000, max: 92_000, period: 'year', companies: 5, where: 'Texas' });
  });
});

describe('more jobs like one', () => {
  it('names the title and the place, and the link’s filters find the job itself', () => {
    const cases: Array<[Partial<Job>, string]> = [
      [{}, 'More Registered Nurse jobs near Dallas, TX'],
      [{ workplace: 'remote', title: 'Senior Software Engineer II, Backend' }, 'More remote Software Engineer jobs'],
      [{ title: 'Director, Events', field: 'marketing' }, 'More Marketing & content jobs near Dallas, TX'],
      [{ title: 'Associate', field: 'other' }, 'More jobs near Dallas, TX'],
      [{ place: '', states: ['TX'] }, 'More Registered Nurse jobs in Texas'],
      [{ place: '', states: [], country: 'intl' }, 'More Registered Nurse jobs'],
    ];
    for (const [over, label] of cases) {
      const j = job('A', 30, 34, over);
      expect(moreLike(j).label).toBe(label);
      expect(matches(j, filtersFromQuery(moreLike(j).query), '2026-12-20'), label).toBe(true);
    }
  });
});
