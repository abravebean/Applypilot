import { describe, expect, it } from 'vitest';
import { contactAnswers, readAnswers, withAnswer } from '../src/answers.ts';
import { appliedIn, newApplyList, readApplyList, restOf, stepOf } from '../src/apply-list.ts';
import { rowHtml } from '../src/render.ts';
import { decodeIndex, encodeIndex, filtersFromQuery, filtersToQuery, FLAG, minutesToApply, sortJobs } from '../src/shared.ts';
import { toJob } from '../src/to-job.ts';

describe('saved answers', () => {
  it('drops what is broken, empty or asked twice', () => {
    expect(readAnswers([{ q: 'Car?', a: ' Yes ' }, { q: 'car', a: 'No' }, { q: 'Empty', a: ' ' }, { q: 3, a: 'x' }, null, 'x'])).toEqual([{ q: 'Car?', a: 'Yes' }]);
    expect(readAnswers('nope')).toEqual([]);
  });
  it('changes one answer in place, and an emptied one goes', () => {
    const list = [{ q: 'A', a: '1' }, { q: 'B', a: '2' }];
    expect(withAnswer(list, 'a', '9')).toEqual([{ q: 'A', a: '9' }, { q: 'B', a: '2' }]);
    expect(withAnswer(list, 'A', '')).toEqual([{ q: 'B', a: '2' }]);
    expect(withAnswer(list, 'C', '3')).toHaveLength(3);
  });
  it('lists only the contact lines the resume has', () => {
    expect(contactAnswers({ name: 'Ana Diaz', email: 'ana@example.com', phone: '', location: '' })).toEqual([{ q: 'Name', a: 'Ana Diaz' }, { q: 'Email', a: 'ana@example.com' }]);
    expect(contactAnswers(undefined)).toEqual([]);
  });
});

describe('apply list', () => {
  it('knows where a job is and which is next', () => {
    const list = newApplyList(['aaaaaaaaaa', 'bbbbbbbbbb', 'aaaaaaaaaa', '../x']);
    expect(list.ids).toEqual(['aaaaaaaaaa', 'bbbbbbbbbb']);
    expect(stepOf(list, 'aaaaaaaaaa')).toEqual({ at: 1, of: 2, next: 'bbbbbbbbbb' });
    expect(stepOf(list, 'bbbbbbbbbb')!.next).toBeNull();
    expect(stepOf(list, 'cccccccccc')).toBeNull();
    // What the extension is told comes next: only what is left to apply to.
    expect(restOf(newApplyList(['aaaaaaaaaa', 'bbbbbbbbbb', 'cccccccccc']), 'aaaaaaaaaa')).toEqual(['bbbbbbbbbb', 'cccccccccc']);
    expect(restOf(appliedIn(newApplyList(['aaaaaaaaaa', 'bbbbbbbbbb', 'cccccccccc']), 'bbbbbbbbbb'), 'aaaaaaaaaa')).toEqual(['cccccccccc']);
    expect(restOf(list, 'cccccccccc')).toEqual([]);
    expect(restOf(null, 'aaaaaaaaaa')).toEqual([]);
    expect(appliedIn(appliedIn(list, 'aaaaaaaaaa'), 'aaaaaaaaaa').applied).toEqual(['aaaaaaaaaa']);
  });
  it('reads back nothing from junk', () => {
    expect(readApplyList(null)).toBeNull();
    expect(readApplyList({ ids: 'x' })).toBeNull();
    expect(readApplyList({ ids: [1, '<b>'] })).toBeNull();
  });
});

describe('quick apply', () => {
  const raw = (ats: string) => ({ id: 'aaaaaaaaaa', ats, company: 'Acme', title: 'Cashier', locations: ['Dallas, TX'], states: ['TX'], country: 'us', workplace: 'onsite', description: 'Help customers.', yearsMin: null, pay: null, posted: '2026-12-01', firstSeen: '2026-12-01', url: 'https://example.com' }) as unknown as Parameters<typeof toJob>[0];
  it('marks systems with no account to make, and only those', () => {
    const quick = (ats: string) => ((toJob(raw(ats), '2026-12-02').flags ?? 0) & FLAG.quickApply) !== 0;
    expect(['greenhouse', 'lever', 'ashby', 'workable', 'jazzhr'].every(quick)).toBe(true);
    expect(['workday', 'oracle', 'isolved', 'paylocity', 'hireology'].some(quick)).toBe(false);
  });
  it('goes in the link and comes back', () => {
    expect(filtersToQuery({ ...filtersFromQuery(''), quickApply: true })).toContain('quick=1');
    expect(filtersFromQuery('?quick=1').quickApply).toBe(true);
  });
});

describe('time to apply', () => {
  const none = { contact: 0, choice: 0, typed: 0, written: 0, files: 0 };
  const job = (id: string, form?: typeof none, more = {}) => toJob({ id, ats: 'greenhouse', company: `Company ${id}`, title: 'Cashier', locations: ['Dallas, TX'], states: ['TX'], country: 'us', workplace: 'onsite', description: 'Help customers. No degree required.', yearsMin: null, pay: null, postedAt: '2026-12-01', firstSeen: '2026-12-01', url: 'https://example.com', ...(form ? { form } : {}), ...more } as unknown as Parameters<typeof toJob>[0], '2026-12-02');
  const short = job('aaaaaaaaaa', { ...none, contact: 4 });
  const long = job('bbbbbbbbbb', { ...none, contact: 4, written: 20 });
  const unknown = job('cccccccccc');
  it('comes only from the form, survives the index and leaves the other facts alone', () => {
    const back = decodeIndex(encodeIndex([short, long, unknown], '2026-12-02'));
    expect(back.map(minutesToApply)).toEqual([2, 31, 0]);
    expect((back[1]!.flags ?? 0) & (FLAG.quickApply | FLAG.noDegree)).toBe(FLAG.quickApply | FLAG.noDegree);
    expect((back[1]!.flags ?? 0) & FLAG.notAllBase).toBe(0);
  });
  it('shows on the row, and nothing when the length is not known', () => {
    expect(rowHtml(short, '2026-12-02', '/')).toContain('About 2 min to apply');
    expect(rowHtml(long, '2026-12-02', '/')).toContain('30+ min to apply');
    expect(rowHtml(unknown, '2026-12-02', '/')).not.toContain('to apply');
  });
  it('sorts the quickest first and the unknown last, also under a search', () => {
    const f = filtersFromQuery('?sort=fast');
    expect(filtersToQuery(f)).toContain('sort=fast');
    for (const g of [f, { ...f, q: 'cashier' }]) expect(sortJobs([unknown, long, short], g, '2026-12-02').map((j) => j.id)).toEqual([short.id, long.id, unknown.id]);
  });
});
