import { describe, expect, it } from 'vitest';
import { sameRows } from '../src/same-row.ts';
import type { Job } from '../src/shared.ts';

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
  it('postings with little or no text are left alone', () => expect(out([job('a'), job('b')], { a: '', b: '' })).toEqual([]));
});
