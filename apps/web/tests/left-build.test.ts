/** The whole build, with a job that closed and one past the age this site lists. Two mistakes that every other test passed stopped the site from publishing. */
import { execFile } from 'node:child_process';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { gunzipSync } from 'node:zlib';
import { indexPostings } from '@applypilot/crawler/src/crawl.ts';
import { FileStore } from '@applypilot/crawler/src/store.ts';
import type { BoardState } from '@applypilot/crawler/src/types.ts';
import { expect, it } from 'vitest';
import type { LeftJob } from '../src/left-jobs.ts';
import { leftPackOf } from '../src/packs.ts';

it('the site is built with what is left of a closed and an old job, in towns with no other', async () => {
  const day = (back: number) => new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10);
  const [today, yesterday] = [day(0), day(1)];
  const state = await mkdtemp(join(tmpdir(), 'left-state-'));
  const out = await mkdtemp(join(tmpdir(), 'left-out-'));
  const store = new FileStore(state);
  await store.init();
  const seed = { ats: 'greenhouse' as const, slug: 'marlow', name: 'Marlow Foods' };
  const posting = (id: string, title: string, place: string, posted: string) => ({ sourceJobId: id, title, locations: [place], description: 'Count the money. Pay: $20 per hour.', url: `https://example.com/${id}`, postedAt: `${posted}T00:00:00Z` });
  const open = posting('open', 'Accountant', 'Austin, TX', yesterday);
  const old = posting('old', 'Payroll Clerk', 'Bangor, ME', day(65));
  const first = indexPostings(seed, { postings: [open, old, posting('closed', 'Bookkeeper', 'Boise, ID', yesterday)] }, null, yesterday);
  const before: BoardState = { key: 'greenhouse:marlow', seed, company: first.company, lastRead: yesterday, since: day(90), lastError: null, jobs: first.jobs };
  const { company, jobs, closed } = indexPostings(seed, { postings: [open, old] }, before, today);
  await store.writeBoard({ ...before, company, lastRead: today, jobs, closed });

  await promisify(execFile)(process.execPath, [join(import.meta.dirname, '../src/build.ts'), '--state', state, '--out', out, '--today', today]);

  const idOf = (title: string) => first.jobs.find((j) => j.title === title)!.id;
  const left = async (id: string) => (JSON.parse(gunzipSync(await readFile(join(out, leftPackOf(id)))).toString()) as Record<string, LeftJob>)[id];
  expect(await left(idOf('Bookkeeper'))).toMatchObject({ title: 'Bookkeeper', company: 'Marlow Foods', place: 'Boise, ID', hiring: true });
  expect(await left(idOf('Payroll Clerk'))).toMatchObject({ title: 'Payroll Clerk', old: 'https://job-boards.greenhouse.io/marlow/jobs/old' });
}, 60_000);
