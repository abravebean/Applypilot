/** A job taken down and put up again as a new posting is noticed; a second opening or a moved board is not. */
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { indexPostings } from '../src/crawl.ts';
import { FileStore, readJobs } from '../src/store.ts';
import type { BoardState, Posting, Seed } from '../src/types.ts';

const seed: Seed = { ats: 'greenhouse', slug: 'acme', name: 'Acme' };
const post = (id: string, title = 'Cook', place = 'Austin, TX', postedAt: string | null = null): Posting => ({ sourceJobId: id, title, locations: [place], description: '', url: `https://x/${id}`, postedAt });
const read = (prev: BoardState | null, day: string, postings: Posting[], truncated = false): BoardState => {
  const { company, jobs, closed } = indexPostings(seed, { postings, truncated }, prev, day);
  return { key: 'greenhouse:acme', seed, company, lastRead: day, since: prev?.since ?? day, lastError: null, jobs, closed };
};
const times = (b: BoardState) => b.jobs.map((j) => j.reposted ?? 0);
const other = post('o', 'Host');

describe('reposted jobs', () => {
  it('counts each time the same job goes up again, and keeps the count', () => {
    let b = read(null, '2026-12-01', [post('1'), other]);
    b = read(b, '2026-12-02', [post('2'), other]);
    expect(times(b)).toEqual([1, 0]);
    b = read(b, '2026-12-03', [post('2'), other]);
    expect(times(b)).toEqual([1, 0]);
    b = read(b, '2026-12-04', [other]);
    b = read(b, '2026-12-20', [post('3'), other]);
    expect(times(b)).toEqual([2, 0]);
  });
  it('a job that left is remembered by name and place, for whoever still has a link to it', async () => {
    let b = read(null, '2026-12-01', [post('1'), post('2', 'Cook', 'Toronto, Canada'), other]);
    const id = b.jobs[0]!.id;
    b = read(b, '2026-12-02', [other]);
    expect(b.closed!.map((c) => c.was?.title)).toEqual(['Cook', undefined]);
    b = read(b, '2026-12-03', [other]);
    const store = new FileStore(await mkdtemp(join(tmpdir(), 'ap-gone-')));
    await store.init();
    await store.writeBoard(b);
    expect((await readJobs(store, '2026-12-03')).gone).toEqual([expect.objectContaining({ id, board: 'greenhouse:acme', company: 'Acme', title: 'Cook', locations: ['Austin, TX'], day: '2026-12-01' })]);
  });
  it('not a second opening, another place, the same posting back, or one closed long ago', () => {
    const first = read(null, '2026-10-01', [post('1'), other]);
    expect(times(read(first, '2026-10-02', [post('1'), post('2'), other]))).toEqual([0, 0, 0]);
    expect(times(read(first, '2026-10-02', [post('2', 'Cook', 'Dallas, TX'), other]))).toEqual([0, 0]);
    const down = read(first, '2026-10-02', [other]);
    expect(times(read(down, '2026-10-03', [post('1'), other]))).toEqual([0, 0]);
    expect(times(read(down, '2026-12-03', [post('2'), other]))).toEqual([0, 0]);
  });
  it('not a whole board put up again at once, nor a read that stopped early', () => {
    const titles = ['Cook', 'Host', 'Server', 'Baker', 'Driver', 'Cashier'];
    const b = read(null, '2026-12-01', titles.map((t, i) => post(`a${i}`, t)));
    expect(times(read(b, '2026-12-02', titles.map((t, i) => post(`b${i}`, t))))).toEqual([0, 0, 0, 0, 0, 0]);
    expect(times(read(b, '2026-12-02', [post('b0')], true))[0]).toBe(0);
  });
  it('a job the site leaves out for its age is still counted as old', async () => {
    const store = new FileStore(await mkdtemp(join(tmpdir(), 'old-')));
    await store.init();
    await store.writeBoard(read(null, '2026-12-01', [post('1', 'Cook', 'Austin, TX', '2026-08-01'), post('2', 'Host', 'Austin, TX', '2026-11-25'), post('3', 'Baker')]));
    const { live, old } = await readJobs(store, '2026-12-02');
    expect([live.map((j) => j.title), old.map((j) => j.title)]).toEqual([['Host', 'Baker'], ['Cook']]);
  });
  it('threads that share the boards read the same jobs in the same order, with texts cleaned', async () => {
    const store = new FileStore(await mkdtemp(join(tmpdir(), 'many-')));
    await store.init();
    for (let i = 0; i < 230; i++) {
      const board = read(null, '2026-12-01', [{ ...post(`a${i}`, `Cook ${i}`), description: 'We cook &amp; serve lunch for people who work here.' }, post(`b${i}`, 'Host', 'Austin, TX', '2026-08-01')]);
      const jobs = board.jobs.map((j) => ({ ...j, id: `${j.id}${i}`, ...(i % 50 === 7 ? { numbered: { n: i, written: '2026-11-30' } } : {}) }));
      await store.writeBoard({ ...board, key: `greenhouse:acme${i}`, jobs });
    }
    const alone = await readJobs(store, '2026-12-02', 0);
    expect([alone.live.length, alone.old.length]).toEqual([235, 225]);
    expect(alone.live[0]!.description).toContain('cook & serve');
    expect(await readJobs(store, '2026-12-02', 2)).toEqual(alone);
  });
});
