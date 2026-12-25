import { describe, expect, it } from 'vitest';
import { brandCopies, repostedElsewhere, sameRows } from '../src/same-row.ts';
import { FLAG, type Job } from '../src/shared.ts';

const TEXT = 'You will plan projects and keep clients informed. '.repeat(10);
const job = (id: string, over: Partial<Job> = {}): Job => ({ id, company: 'Acme', title: 'Project Manager', location: 'US', workplace: 'remote', pay: null, firstSeen: '2026-12-01', ...over }) as Job;
const pay = (min: number) => ({ min, max: min + 10, period: 'hour' as const });
const out = (jobs: Job[], texts: Record<string, string> = {}) => [...sameRows(jobs, (id) => texts[id] ?? TEXT)].sort();

describe('rows a visitor could not tell apart', () => {
  it('one job posted for each country is one row, the one seen first', () => {
    expect(out([job('b'), job('c', { firstSeen: '2026-11-20' }), job('a')])).toEqual(['a', 'b']);
  });
  it('the one that says its pay stays', () => expect(out([job('a'), job('b', { pay: pay(20), firstSeen: '2026-12-09' })])).toEqual(['a']));
  it('another pay, place, title, employer or text is another job', () => {
    expect(out([job('a', { pay: pay(20) }), job('b', { pay: pay(30) })])).toEqual([]);
    expect(out([job('a'), job('b', { location: 'Austin, TX' }), job('c', { title: 'Project Lead' }), job('d', { company: 'Bravo' })])).toEqual([]);
    expect(out([job('a'), job('b')], { b: `${TEXT} At the north clinic.` })).toEqual([]);
  });
  it('postings with little text are left alone', () => expect(out([job('a'), job('b')], { a: 'Come work.', b: 'Come work.' })).toEqual([]));
  it('one whose text was never read says nothing its twin doesn\u2019t: one row, until its text is here', () => {
    expect(out([job('a'), job('b'), job('c')], { a: '', b: '', c: '' })).toEqual(['b', 'c']);
    expect(out([job('a'), job('b')], { a: '' })).toEqual(['a']);
    expect(out([job('a'), job('b', { pay: pay(20) })], { a: '' })).toEqual(['a']);
    expect(out([job('a', { pay: pay(20) }), job('b', { pay: pay(30) })], { a: '', b: '' })).toEqual([]);
  });
  it('a comma apart is the same text', () => expect(out([job('a'), job('b')], { b: TEXT.replace('projects and', 'projects, and') })).toEqual(['b']));
  it('posted the same day with only the legal lines at the end apart is one job', () => {
    const long = 'You will plan projects and keep clients informed every week of the year. '.repeat(60);
    const [a, b] = [job('a', { posted: '2026-12-01' }), job('b', { posted: '2026-12-01' })];
    expect(out([a, b], { a: `${long} Pay: $154,800 to $210,000.`, b: `${long} We follow export rules.` })).toEqual(['b']);
    expect(out([a, job('b', { posted: '2026-12-09' })], { a: `${long} One.`, b: `${long} Two.` })).toEqual([]);
    const some = long.slice(0, 3000);
    expect(out([a, b], { a: `${some} at our Union Station office.`, b: `${some} at our Metro Center office.` })).toEqual([]);
    expect(out([a, b], { a: `${long} Clinic: 718 Cherokee St, 30060`, b: `${long} Clinic: 3460 Sandy Plains Rd, 30066` })).toEqual([]);
  });
  it('capitals make no other town', () => expect(out([job('a', { location: 'WACO, Texas' }), job('b', { location: 'Waco, Texas' })])).toEqual(['b']));
  it('one job on two boards of one employer is one row, whatever the wording', () => {
    const on = (jobs: Job[], texts: Record<string, string>, boards: Record<string, string>) => [...sameRows(jobs, (id) => texts[id] ?? TEXT, (id) => boards[id]!)].sort();
    expect(on([job('a'), job('b')], { b: `${TEXT} About us.` }, { a: 'ashby:acme', b: 'greenhouse:acme' })).toEqual(['a']);
    expect(on([job('a'), job('b')], { b: '' }, { a: 'ashby:acme', b: 'greenhouse:acme' })).toEqual(['b']);
    // Three openings on one board and one on the other: the three stay.
    expect(on([job('a'), job('b'), job('c'), job('d')], { a: `1 ${TEXT}`, b: `2 ${TEXT}`, c: `3 ${TEXT}`, d: `${TEXT} More.` }, { a: 'x', b: 'x', c: 'x', d: 'y' })).toEqual(['d']);
    // Another pay is another job.
    expect(on([job('a', { pay: pay(20) }), job('b', { pay: pay(30) })], {}, { a: 'x', b: 'y' })).toEqual([]);
  });
});

describe('a copy of an employer\u2019s own posting on a job site that hides its name', () => {
  const range = { min: 96000, max: 120000, period: 'year' as const };
  it('goes when title and pay range are the same, and stays when the employer\u2019s own is not here', () => {
    const jobs = [
      job('own', { company: 'Acme', title: 'Business Systems Analyst III', pay: range }),
      job('copy', { company: 'Jobsite', title: 'Business Systems Analyst III', pay: range, flags: FLAG.unnamed }),
      job('other-pay', { company: 'Jobsite', title: 'Business Systems Analyst III', pay: { ...range, max: 130000 }, flags: FLAG.unnamed }),
      job('no-pay', { company: 'Jobsite', title: 'Business Systems Analyst III', pay: null, flags: FLAG.unnamed }),
      job('named', { company: 'Beta', title: 'Business Systems Analyst III', pay: range }),
    ];
    expect([...repostedElsewhere(jobs, () => '')]).toEqual(['copy']);
  });
  // Eighty made-up words a posting: `from` says where in the list they start, so two texts share as many as wanted.
  const text = (from: number, n = 80) => Array.from({ length: n }, (_, i) => `duty${String.fromCharCode(97 + ((from + i) % 26))}${String.fromCharCode(97 + Math.floor((from + i) / 26))}x`).join(' ');
  const others = Array.from({ length: 40 }, (_, i) => job(`z${i}`, { company: `Other ${i}`, title: `Clerk ${i}` }));
  const out = (jobs: ReturnType<typeof job>[], texts: Record<string, string>) => [...repostedElsewhere([...jobs, ...others], (id) => texts[id] ?? `${text(600)} ${id}`)];
  const remote = { workplace: 'remote' as const, location: 'Remote (United States)', pay: null, title: 'Director, Content Licensing' };
  it('goes when much of the employer\u2019s text is in it, in other words', () => {
    expect(out([job('own', { ...remote, company: 'Acme' }), job('copy', { ...remote, company: 'Jobsite', flags: FLAG.unnamed })], { own: text(0), copy: text(30) })).toEqual(['copy']);
  });
  it('stays when little is alike, when two employers fit as well, when the title differs or when the job is in another town', () => {
    const copy = job('copy', { ...remote, company: 'Jobsite', flags: FLAG.unnamed });
    expect(out([job('own', { ...remote, company: 'Acme' }), copy], { own: text(0), copy: text(60) })).toEqual([]);
    expect(out([job('own', { ...remote, company: 'Acme' }), job('two', { ...remote, company: 'Beta' }), copy], { own: text(0), two: text(1), copy: text(30) })).toEqual([]);
    expect(out([job('own', { ...remote, company: 'Acme', title: 'Director, Sales' }), copy], { own: text(0), copy: text(0) })).toEqual([]);
    expect(out([job('own', { company: 'Acme', location: 'Reno, NV', title: remote.title, pay: null, workplace: 'onsite' }), job('copy', { company: 'Jobsite', location: 'Austin, TX', title: remote.title, pay: null, workplace: 'onsite', flags: FLAG.unnamed })], { own: text(0), copy: text(0) })).toEqual([]);
  });
  it('one remote job repeated under several cities by the job site is one row', () => {
    const at = (id: string, location: string) => job(id, { ...remote, company: 'Jobsite', location, flags: FLAG.unnamed });
    expect(out([at('a', 'Atlanta, GA'), at('b', 'New York, NY'), at('c', 'Remote (United States)')], { a: text(0), b: text(4), c: text(300) })).toEqual(['b']);
  });
});

describe('a brand\u2019s job on its group\u2019s board too', () => {
  const words = 'Install and repair overhead doors for homeowners across the valley, keep the truck stocked, explain each repair before starting, and leave every garage cleaner than you found it. We provide training, tools, uniforms, paid holidays, health insurance after sixty days and a schedule posted two weeks ahead so evenings stay yours.';
  const out = (texts: Record<string, string>, companies: Record<string, string>, more: Partial<Job> = {}, boards = (id: string) => id) =>
    [...brandCopies(Object.keys(texts).map((id) => job(id, { company: companies[id]!, title: 'Garage Door Technician', ...(id === 'b' ? more : {}) })), (id) => texts[id]!, boards)];
  const both = { a: `Valley Doors is part of Door Group. ${words}`, b: `Valley Doors is part of Door Group. ${words}` };
  it('keeps the employer both texts name first', () => {
    expect(out(both, { a: 'Door Group', b: 'Valley Doors' })).toEqual(['a']);
    expect(out(both, { a: 'Valley Doors', b: 'Door Group' })).toEqual(['b']);
  });
  it('"Norm" and "Norm Law" in one spot: the longer name is meant', () => {
    const t = `Norm Law is a new firm. ${words}`;
    expect(out({ a: t, b: t }, { a: 'Norm', b: 'Norm Law' })).toEqual(['a']);
  });
  it('two employers that share a text, another pay, another text or one board keep a job each', () => {
    expect(out({ a: `At Casey BMW you learn. ${words}`, b: `At Casey Kia you learn. ${words}` }, { a: 'Casey BMW', b: 'Casey Kia' })).toEqual([]);
    expect(out({ a: words, b: words }, { a: 'Oak Care Center', b: 'Elm Care Center' })).toEqual([]);
    expect(out(both, { a: 'Door Group', b: 'Valley Doors' }, { pay: { min: 20, max: 25, period: 'hour' } })).toEqual([]);
    expect(out(both, { a: 'Door Group', b: 'Valley Doors' }, { location: 'Reno, NV' })).toEqual([]);
    expect(out({ ...both, b: `Valley Doors is part of Door Group. ${words.split(' ').reverse().slice(0, 20).join(' ')} ${'Answer phones, book visits, greet walk-in customers, handle invoices, order parts and close the register nightly. '.repeat(3)}` }, { a: 'Door Group', b: 'Valley Doors' })).toEqual([]);
    expect(out(both, { a: 'Door Group', b: 'Valley Doors' }, {}, () => 'one')).toEqual([]);
  });
});
