import { describe, expect, it } from 'vitest';
import { channelOf } from '../src/channels.ts';
import { openPosts, POSTS, type Post } from '../src/posts.ts';
import { filtersFromQuery, filtersToQuery, HOUR_STEPS, PAY_LISTED, PAY_STEPS, YEAR_HOURS, SITE_JOB_ID, type Job } from '../src/shared.ts';

const job = (id: string): Job => ({ id, title: `Job ${id}`, company: 'Acme', location: '', moreLocations: 0, states: [], country: 'us', workplace: 'remote', field: 'other', level: 'entry', pay: null, posted: '2026-12-20', skills: [], yearsMin: null, place: '', otherPlaces: [] });
const post = (jobs: string[]): Post => ({ title: 'x', day: '2026-12-28', jobs, more: { query: '?train=1', label: 'More' } });

describe('jobs from our posts', () => {
  it('shows what is still open, in the order of the post, and counts what has closed', () => {
    const jobs = new Map(['b', 'a'].map((id) => [id, job(id)]));
    const [shown] = openPosts(jobs, [post(['a', 'gone', 'b'])]);
    expect(shown!.open.map((j) => j.id)).toEqual(['a', 'b']);
    expect(shown!.closed).toBe(1);
  });

  it('names real job ids, and searches the site reads whole', () => {
    const pays = [undefined, String(PAY_LISTED), ...PAY_STEPS.map(String), ...HOUR_STEPS.map((h) => String(h * YEAR_HOURS))]; // the Pay menu's choices
    for (const p of POSTS) {
      expect(pays).toContain(new URLSearchParams(p.more.query).get('pay') ?? undefined);
      for (const id of p.jobs) expect(id).toMatch(SITE_JOB_ID);
      const wanted = new URLSearchParams(p.more.query);
      const read = new URLSearchParams(filtersToQuery(filtersFromQuery(p.more.query)));
      for (const [k, v] of wanted) expect(read.get(k), `${p.title}: ${k}`).toBe(v);
    }
  });

  it.each([['/ig/', 'ig'], ['/Applypilot/tt/', 'tt'], ['/ig/index.html', 'ig'], ['/', null], ['/jobs/', null], ['/constructor/', null]])('reads the place from %s', (path, channel) => {
    expect(channelOf(path)).toBe(channel);
  });
});
