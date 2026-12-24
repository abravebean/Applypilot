import { describe, expect, it } from 'vitest';
import type { Tracked, TrackState } from '../src/client/local.ts';
import { appliedBefore, MIN_APPLIED, resultsOf } from '../src/history.ts';
import { linkedinPeopleUrl } from '../src/interview.ts';
import { decodeIndex, DEFAULT_FILTERS, encodeIndex, matches, skillsFoundBy, sortJobs, type Job } from '../src/shared.ts';

const t = (id: string, title: string, company: string, state: TrackState, day: string, extra: Partial<Tracked> = {}): [string, Tracked] => [id, { state, day, job: { id, title, company, location: '' }, ...extra }];

describe('applied before', () => {
  const list = Object.fromEntries([
    t('aaaaaa', 'QA Analyst', 'Acme, Inc.', 'applied', '2026-12-05'),
    t('bbbbbb', 'Sr. QA Analyst', 'ACME', 'closed', '2026-12-09', { applied: '2026-11-20' }),
    t('cccccc', 'QA Analyst', 'Acme', 'saved', '2026-12-10'),
    t('dddddd', 'QA Analyst', 'Globex', 'applied', '2026-12-11'),
  ]);
  const ids = (x: Tracked[]) => x.map((y) => y.job.id);

  it('finds the same title at the same company under another listing, however the company is written', () => {
    const r = appliedBefore(list, { id: 'zzzzzz', title: 'QA Analyst (R12345)', company: 'Acme' });
    expect(ids(r.same)).toEqual(['aaaaaa']); // only saved, or at another company, is not an application here
    expect(ids(r.others)).toEqual(['bbbbbb']);
  });

  it('a senior version is another job, a job never warns about itself, and a nameless company matches nothing', () => {
    expect(ids(appliedBefore(list, { id: 'zzzzzz', title: 'Senior QA Analyst', company: 'Acme' }).same)).toEqual(['bbbbbb']);
    expect(ids(appliedBefore(list, { id: 'aaaaaa', title: 'QA Analyst', company: 'Acme' }).same)).toEqual([]);
    expect(appliedBefore({ ...Object.fromEntries([t('eeeeee', 'Cook', 'Inc', 'applied', '2026-12-01')]) }, { id: 'zzzzzz', title: 'Cook', company: 'LLC' })).toEqual({ same: [], others: [] });
  });
});

describe('which applications led to an interview', () => {
  const many = (n: number, title: string, state: TrackState, extra: Partial<Tracked> = {}) => Array.from({ length: n }, (_, i) => t(`${title}${state}${i}`, title, `Co ${i}`, state, '2026-12-01', extra));

  it('says nothing until there are enough applications; saved jobs are not applications', () => {
    expect(resultsOf(Object.fromEntries([...many(MIN_APPLIED - 1, 'Line Cook', 'applied'), ...many(5, 'Baker', 'saved')]))).toBeNull();
  });

  it('counts interviews, offers and interviews that ended in a no, by role, best rate first', () => {
    const r = resultsOf(Object.fromEntries([...many(6, 'Line Cook', 'applied'), ...many(2, 'Senior Line Cook', 'interview'), ...many(3, 'Baker', 'applied'), ...many(1, 'Baker', 'offer'), ...many(1, 'Baker', 'closed', { interviewed: '2026-11-01' }), ...many(1, 'Baker II', 'closed'), ...many(1, 'Host', 'offer')]));
    expect(r).toEqual({ applied: 15, interviews: 5, roles: [{ role: 'Baker', applied: 6, interviews: 2 }, { role: 'Line Cook', applied: 8, interviews: 2 }] });
  });

  it('compares roles only when there are two with enough applications', () => {
    expect(resultsOf(Object.fromEntries([...many(12, 'Line Cook', 'applied'), ...many(1, 'Host', 'offer')]))).toEqual({ applied: 13, interviews: 1, roles: [] });
  });
});

describe('LinkedIn people link', () => {
  it('searches the company among the person’s connections and theirs, with the name safely in the address', () => {
    const u = new URL(linkedinPeopleUrl('Ledger & Co "x"'));
    expect(u.origin + u.pathname).toBe('https://www.linkedin.com/search/results/people/');
    expect(u.searchParams.get('keywords')).toBe('Ledger & Co "x"');
    expect(u.searchParams.get('network')).toBe('["F","S"]');
    expect(linkedinPeopleUrl('  ')).toBe('');
  });
});

describe('long job lists', () => {
  const job = (i: number, over: Partial<Job> = {}): Job => ({ id: `job${String(i).padStart(6, '0')}`, title: `Cook ${i}`, company: `Co ${i}`, location: '', moreLocations: 0, states: [], country: 'us', workplace: 'onsite', field: 'other', level: 'mid', pay: null, posted: '2026-12-10', skills: [], yearsMin: null, place: '', otherPlaces: [], ...over });

  it('read in steps, the list is the same as read at once', () => {
    const file = JSON.parse(JSON.stringify(encodeIndex(Array.from({ length: 25 }, (_, i) => job(i, { posted: i % 3 ? '2026-12-10' : '' })), '2026-12-20')));
    expect([...decodeIndex(file, 0, 10), ...decodeIndex(file, 10, 20), ...decodeIndex(file, 20, 30)]).toEqual(decodeIndex(file));
  });

  it('a job’s answer to one search is never given for another', () => {
    const jobs = [job(1, { skills: ['forklift'] }), job(2, { title: 'Forklift Operator' }), job(3)];
    const found = (q: string) => jobs.filter((j) => matches(j, { ...DEFAULT_FILTERS, q }, '2026-12-20')).map((j) => [j.id.at(-1), ...skillsFoundBy(j, q)]);
    for (let i = 0; i < 2; i++) {
      expect(found('forklift')).toEqual([['1', 'forklift'], ['2']]);
      expect(found('cook')).toEqual([['1'], ['3']]);
      expect(found('operator')).toEqual([['2']]);
      expect(found('cook operator')).toEqual([]);
    }
  });

  it('newest first puts undated jobs last and shuffles a day the same way each time, not A to Z; Relevant spreads a company’s jobs out', () => {
    const jobs = [job(1, { posted: '' }), job(4, { title: 'apprentice' }), job(3, { posted: '2026-12-15' }), job(2, { title: 'Baker' })];
    expect(sortJobs(jobs, { ...DEFAULT_FILTERS, sort: 'new' }, '2026-12-20').map((j) => j.id)).toEqual(['job000003', 'job000002', 'job000004', 'job000001']);
    const spread = [job(1, { company: 'A' }), job(2, { company: 'A' }), job(3, { company: 'B', posted: '2026-12-09' })];
    expect(sortJobs(spread, DEFAULT_FILTERS, '2026-12-20').map((j) => j.company)).toEqual(['A', 'B', 'A']);
    // Boards are read from A to Z: of equal jobs, the order in doesn't matter.
    const equal = [job(7, { company: 'Aaron' }), job(5, { company: 'Zeta' }), job(6, { company: 'Moe' })];
    for (const list of [equal, [...equal].reverse()]) expect(sortJobs(list, DEFAULT_FILTERS, '2026-12-20').map((j) => j.company)).toEqual(['Zeta', 'Moe', 'Aaron']);
  });
});
