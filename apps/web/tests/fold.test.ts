import { describe, expect, it } from 'vitest';
import { foldRepeats, type Job } from '../src/shared.ts';
import { moreHtml } from '../src/render.ts';

const job = (id: string, company: string, title: string) => ({ id, company, title }) as Job;

describe('one row for a job a company posts in many places', () => {
  it('keeps the first of each in order and holds the rest under it', () => {
    const { rows, more } = foldRepeats([job('a', 'Acme', 'Driver'), job('b', 'Bolt', 'Driver'), job('c', 'Acme', 'Driver'), job('d', 'Acme', 'Cook'), job('e', 'Acme', 'Driver')]);
    expect(rows.map((j) => j.id)).toEqual(['a', 'b', 'd']);
    expect([...more].map(([id, rest]) => [id, rest.map((j) => j.id)])).toEqual([['a', ['c', 'e']]]);
  });
  it('changes nothing when every job is different', () => {
    const list = [job('a', 'Acme', 'Driver'), job('b', 'Acme', 'Senior Driver')];
    expect(foldRepeats(list)).toEqual({ rows: list, more: new Map() });
  });
  it('says how many more, and escapes the title', () => {
    const at = (location: string, moreLocations = 0) => ({ ...job('a', 'Acme', '<b>Driver'), location, moreLocations }) as Job;
    const here = at('Boise, ID');
    expect(moreHtml(here, [at('Austin, TX')], 'text')).toBe('<li class="row-more">Same job in 1 more place</li>');
    const html = moreHtml(here, Array.from({ length: 1200 }, (_, i) => at(`Town ${i}, TX`)), 'shut');
    expect(html).toContain('Same job in 1,200 more places');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('<b>');
    // Posted again for the same town: more openings, not more places.
    expect(moreHtml(here, [at('Boise, ID'), at('Boise, ID')], 'text')).toContain('Same job here, 2 more openings');
    expect(moreHtml(here, [at('Boise, ID'), at('Austin, TX')], 'text')).toContain('Same job, 2 more openings, some in other places');
    expect(moreHtml(here, [at('Boise, ID', 3)], 'text')).toContain('Same job in 1 more place');
  });
});
