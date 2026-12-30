/** The helpful pages and the pictures shared links show, read from the built site and their sources. */
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { helpPages, questions, storeLink, type HelpContext } from '../src/help-pages.ts';
import { filtersFromQuery, filtersToQuery } from '../src/shared.ts';
import { WHATS_NEW } from '../src/whats-new.ts';
import { buildFixtureSite } from './ui/fixture.ts';

const ctx: HelpContext = { base: '/', name: 'ApplyPilot', jobs: '1,234', companies: '56', maxAgeDays: 60, repo: 'https://github.com/example/repo', ext: '' };
const words = (html: string) => html.replace(/<[^>]+>/g, ' ').trim().split(/\s+/).length;
const STORE = 'https://chromewebstore.google.com/detail/applypilot/abc';

describe('helpful pages', () => {
  it('every answer is short, and each question has its own address', () => {
    const all = questions(ctx).flatMap((g) => g.items);
    expect(new Set(all.map((i) => i.id)).size).toBe(all.length);
    for (const i of all) expect(words(i.a), i.q).toBeLessThanOrEqual(45);
  });

  it('the page of complaints is short, names its survey, and every search on it is one the list knows', () => {
    const { body } = helpPages({ ...ctx, withPay: '777' }).find((p) => p.path === '/job-board-complaints/')!;
    expect(words(body)).toBeLessThanOrEqual(260);
    expect(body).toContain('777 today');
    expect(body).toContain('https://www.ihire.com/');
    const searches = [...body.matchAll(/href="\/(\?[^"]+)"/g)].map((m) => m[1]!);
    expect(searches).toHaveLength(3);
    for (const q of searches) expect(filtersToQuery(filtersFromQuery(q))).toContain(q.slice(1));
  });

  it("What's new runs from the newest day back, in short lines", () => {
    const days = WHATS_NEW.map((d) => d.day);
    expect(days).toEqual([...new Set(days)].sort().reverse());
    for (const t of WHATS_NEW.flatMap((d) => d.things)) {
      expect(words(t.text), t.title).toBeLessThanOrEqual(20);
      if (t.link) expect(t.link).not.toMatch(/^\/|:/);
    }
  });

  it('offers the extension only with a real store address, and says so plainly without one', () => {
    const page = (ext: string) => helpPages({ ...ctx, ext }).find((p) => p.path === '/extension/')!.body;
    expect(page('')).toContain('Not ready to download yet');
    expect(page('')).not.toContain('Add to Chrome');
    expect(page(STORE)).toContain(`href="${STORE}"`);
    expect(page(STORE)).not.toContain('Not ready');
    expect(storeLink(STORE)).toBe(STORE);
    for (const bad of ['', 'javascript:alert(1)', 'https://chromewebstore.google.com.evil.example/x']) expect(storeLink(bad)).toBe('');
  });
});

describe('what a shared link shows', () => {
  let dir = '';
  const SITE = 'https://jobs.example.org';
  beforeAll(async () => {
    dir = await buildFixtureSite('2026-12-25', { SITE_URL: SITE, EXTENSION_URL: STORE });
  });
  const read = (path: string) => readFileSync(join(dir, path, 'index.html'), 'utf8');
  const og = (html: string, p: string) => html.match(new RegExp(`<meta property="og:${p}" content="([^"]*)">`))?.[1];

  it('each page names a picture that is there, 1200 by 630 and under 300 KB', () => {
    const used = new Set<string>();
    for (const path of ['', 'why', 'questions', 'whats-new', 'extension', 'resume', 'lab', 'job', 'es', 'companies', 'states']) {
      const html = read(path);
      const url = new URL(og(html, 'image')!);
      expect(url.origin).toBe(SITE);
      expect(url.search).toMatch(/^\?v=[0-9a-f]{8}$/);
      const file = join(dir, url.pathname);
      const png = readFileSync(file);
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
      expect(statSync(file).size).toBeLessThan(300_000);
      expect(og(html, 'image:alt')!.length).toBeGreaterThan(20);
      used.add(url.pathname);
    }
    expect([...used].sort()).toEqual(['/share-es.png', '/share-extension.png', '/share-job.png', '/share-resume.png', '/share.png']);
    // The one file behind every job says what the link is, not "Job".
    expect(og(read('job'), 'title')).toBe('See this job on ApplyPilot');
  });

  it('a store address turns on the button', () => {
    expect(read('extension')).toContain(`<a class="btn solid" href="${STORE}"`);
  });
});
