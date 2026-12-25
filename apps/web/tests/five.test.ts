import { describe, expect, it } from 'vitest';
import { fiveOn, pickFive, withFive } from '../src/five.ts';
import { FLAG, type Job } from '../src/shared.ts';

const today = '2026-12-25';
const job = (id: string, company: string, over: Partial<Job> = {}): Job => ({ id, title: 'Cashier', company, posted: '2026-12-20', flags: 0, ...over }) as Job;
const ids = (jobs: Job[]) => jobs.map((j) => j.id);
const pick = (rows: Job[], over: Partial<Parameters<typeof pickFive>[1]> = {}) => ids(pickFive(rows, { today, shown: [], ...over }));

describe('my 5 best jobs today', () => {
  it('takes different companies first and keeps the best first', () => {
    expect(pick([job('a', 'A'), job('a2', 'A'), job('b', 'B'), job('c', 'C'), job('d', 'D'), job('e', 'E'), job('f', 'F')])).toEqual(['a', 'b', 'c', 'd', 'e']);
    // One company is all there is: its jobs still fill the five.
    expect(pick([job('a', 'A'), job('a2', 'A'), job('b', 'B')])).toEqual(['a', 'a2', 'b']);
  });
  it('prefers jobs posted in the last month', () => {
    const old = { posted: '2026-09-01' };
    expect(pick([job('a', 'A', old), job('b', 'B'), job('c', 'C'), job('d', 'D'), job('e', 'E'), job('f', 'F')])).toEqual(['b', 'c', 'd', 'e', 'f']);
    expect(pick([job('a', 'A', old), job('b', 'B')])).toEqual(['a', 'b']);
  });
  it('leaves out jobs to check first, and with a resume anything that is no good match', () => {
    const score = (j: Job) => ({ a: 90, b: 49, c: 50 })[j.id] ?? 0;
    expect(pick([job('a', 'A'), job('c', 'C'), job('b', 'B')], { score })).toEqual(['a', 'c']);
    expect(pick([job('a', 'A', { flags: FLAG.checkFirst }), job('b', 'B', { flags: FLAG.ifWon }), job('c', 'C')])).toEqual(['c']);
  });
  it('shows other jobs than on earlier days, unless there are no others', () => {
    const rows = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((x) => job(x, x));
    expect(pick(rows, { shown: ['a', 'b'] })).toEqual(['c', 'd', 'e', 'f', 'g']);
    expect(pick(rows, { shown: ['a', 'b', 'c'] })).toEqual(['a', 'd', 'e', 'f', 'g']);
  });
  it('tops up around the ones still there', () => {
    expect(pick([job('a', 'A'), job('a2', 'A'), job('b', 'B')], { n: 1, not: [job('a', 'A')] })).toEqual(['b']);
  });
  it('keeps a day’s picks for that day, and remembers them after', () => {
    const one = withFive(fiveOn(null, today), 'nurse', ['a', 'b']);
    expect(fiveOn(one, today)).toEqual(one);
    expect(fiveOn(one, '2026-12-26')).toEqual({ day: '2026-12-26', lists: [], shown: ['a', 'b'] });
    expect(fiveOn({ day: 3, lists: 'x', shown: [1, 'c'] }, today)).toEqual({ day: today, lists: [], shown: ['c'] });
  });
});
