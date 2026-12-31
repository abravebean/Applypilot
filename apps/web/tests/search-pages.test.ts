/** What search engines read: steady job pages, company pages, the sitemap files, and when a big download waits. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { addressesOf, breadcrumbs, companySlug, companySlugs, ldScript, SITEMAP_MOST, sitemapFiles, steadyPick } from '../src/search-pages.ts';
import { savesData } from '../src/saves-data.ts';
import { buildFixtureSite, EVIL } from './ui/fixture.ts';

const SITE = 'https://jobs.example.org';

describe('addresses and picks', () => {
  it('a company name becomes a plain address, and two names never share one', () => {
    expect(companySlug('Ledger & Co.')).toBe('ledger-and-co');
    expect(companySlug("Chili's & Maggiano's")).toBe('chilis-and-maggianos');
    expect(companySlug('Café Zoë — München')).toBe('cafe-zoe-munchen');
    expect(companySlug('株式会社')).toBe('');
    expect(companySlug(`Evil ${EVIL} Co`)).toMatch(/^[a-z0-9-]+$/);
    expect(companySlug('x'.repeat(90) + ' y')).toHaveLength(60);
    const slugs = companySlugs(['Acme, Inc.', 'ACME Inc', '!!!', 'Beta']);
    expect([...slugs]).toEqual([['Acme, Inc.', 'acme-inc'], ['Beta', 'beta']]);
  });

  it('a job keeps its page when newer jobs arrive (picking the newest dropped it a day later while still open)', () => {
    const jobs = Array.from({ length: 400 }, (_, i) => ({ id: `job${i}` }));
    const before = new Set(steadyPick(jobs, 100).map((j) => j.id));
    expect(before.size).toBe(100);
    // A tenth more jobs come in: no more than about a tenth of the pages may change hands.
    const after = new Set(steadyPick([...Array.from({ length: 40 }, (_, i) => ({ id: `new${i}` })), ...jobs], 100).map((j) => j.id));
    const kept = [...before].filter((id) => after.has(id)).length;
    expect(kept).toBeGreaterThanOrEqual(85);
    // The order the jobs come in makes no difference.
    expect(new Set(steadyPick([...jobs].reverse(), 100).map((j) => j.id))).toEqual(before);
  });

  it('sitemap.xml lists one file per kind of page, without search links or repeats, and splits a long one', () => {
    const files = sitemapFiles(SITE, { pages: [{ path: '/', lastmod: '2026-01-02' }, { path: '/?field=sales&sort=rel' }, { path: '/' }, { path: '/a&b/' }], jobs: Array.from({ length: SITEMAP_MOST + 1 }, (_, i) => ({ path: `/j/${i}/` })) }, '2026-01-02');
    expect([...files.keys()]).toEqual(['sitemap.xml', 'sitemap-pages.xml', 'sitemap-jobs.xml', 'sitemap-jobs-2.xml']);
    expect(files.get('sitemap.xml')).toContain(`<loc>${SITE}/sitemap-jobs-2.xml</loc><lastmod>2026-01-02</lastmod>`);
    const pages = files.get('sitemap-pages.xml')!;
    expect(pages.match(/<url>/g)).toHaveLength(2);
    expect(pages).toContain(`<url><loc>${SITE}/</loc><lastmod>2026-01-02</lastmod></url>`);
    expect(pages).toContain(`<loc>${SITE}/a&amp;b/</loc></url>`);
    expect(pages).not.toContain('sales');
    expect(files.get('sitemap-jobs-2.xml')!.match(/<url>/g)).toHaveLength(1);
  });

  it('a place with no town says its state or country, never a state as a town', () => {
    const us = { '@type': 'PostalAddress', addressCountry: 'US' };
    expect(addressesOf(['Austin, TX', 'Reno, NV'], ['Austin, Texas', 'Reno'], ['TX', 'NV'])).toEqual([{ ...us, addressLocality: 'Austin', addressRegion: 'TX' }, { ...us, addressLocality: 'Reno', addressRegion: 'NV' }]);
    expect(addressesOf([], ['Arizona, United States'], ['AZ'])).toEqual([{ ...us, addressRegion: 'AZ' }]);
    expect(addressesOf([], ['Arizona'], [])).toEqual([{ ...us, addressRegion: 'AZ' }]);
    expect(addressesOf([], ['United States', 'USA', 'Remote - US'], [])).toEqual([us]);
    expect(addressesOf([], ['LA'], ['CA'])).toEqual([{ ...us, addressLocality: 'LA', addressRegion: 'CA' }]);
    expect(addressesOf([], ['North Plant'], ['OH'])).toEqual([{ ...us, addressLocality: 'North Plant', addressRegion: 'OH' }]);
    expect(addressesOf([], ['United States', '02. Canada', 'Canada', 'Central Territory'], [])).toEqual([us]);
    expect(addressesOf([], ['Remote'], [])).toEqual([]);
    expect(addressesOf(Array.from({ length: 9 }, (_, i) => `Town ${i}, OH`), [], ['OH'])).toHaveLength(5);
  });

  it('breadcrumbs count from 1 with full addresses, and no text can end a data block', () => {
    expect(breadcrumbs(SITE, [['All jobs', '/'], ['Acme', '/companies/acme/']])).toMatchObject({ '@type': 'BreadcrumbList', itemListElement: [{ position: 1, item: `${SITE}/` }, { position: 2, name: 'Acme', item: `${SITE}/companies/acme/` }] });
    expect(ldScript({ name: '</script><script>alert(1)' })).not.toMatch(/<\/script><script>/);
  });

  it('a big download waits on data saving, a slow connection or a small phone, and on nothing else', () => {
    expect(savesData({})).toBe(false);
    expect(savesData({ connection: { effectiveType: '4g', saveData: false }, deviceMemory: 8 })).toBe(false);
    expect(savesData({ connection: { saveData: true } })).toBe(true);
    expect(savesData({ connection: { effectiveType: '3g' } })).toBe(true);
    expect(savesData({ connection: { effectiveType: 'slow-2g' } })).toBe(true);
    expect(savesData({ deviceMemory: 4 })).toBe(true);
  });
});

describe('the built site, as a search engine reads it', () => {
  let dir = '';
  const read = (path: string) => readFileSync(join(dir, path), 'utf8');
  const blocks = (html: string) => [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => JSON.parse(m[1]!) as Record<string, any>);
  beforeAll(async () => {
    dir = await buildFixtureSite('2026-12-24', { SITE_URL: SITE });
  });

  it('every address in the sitemap is a page that exists, says it is itself, and may be indexed', () => {
    const index = read('sitemap.xml');
    const files = [...index.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!.replace(`${SITE}/`, ''));
    // Job pages are not in it: Google hears of those another way, and reads the rest sooner (tell-google.ts).
    expect(files).toEqual(['sitemap-pages.xml', 'sitemap-companies.xml']);
    expect(read('sitemap-companies.xml')).toContain('/companies/hope-health/');
    expect(read('robots.txt')).toContain(`Sitemap: ${SITE}/sitemap.xml`);
    let n = 0;
    for (const f of [...files, 'sitemap-jobs.xml']) {
      for (const [, loc] of read(f).matchAll(/<loc>([^<]+)<\/loc>/g)) {
        n++;
        expect(loc).not.toContain('?');
        const html = read(join(new URL(loc!).pathname, 'index.html'));
        expect(html).toContain(`<link rel="canonical" href="${loc}">`);
        expect(html).not.toContain('noindex');
        expect(html).toMatch(/<h1[ >]/);
      }
    }
    expect(n).toBeGreaterThan(30);
    // A job's page says the day it was posted, never a day after today.
    for (const [, day] of read('sitemap-jobs.xml').matchAll(/<lastmod>([^<]+)<\/lastmod>/g)) expect(day! <= '2026-12-24').toBe(true);
  });

  it('a company with a few jobs has a page with its facts and newest jobs, linked from the companies list and its job pages', () => {
    const html = read('companies/hope-health/index.html');
    expect(html).toContain('<title>Hope Health jobs (72 open) · ApplyPilot</title>');
    expect(html).toMatch(/<meta name="description" content="72 open jobs at Hope Health in Dallas, TX and Denver, CO and more\. Usual pay [^"]+\. Read from its own job board on 2026-12-24; you apply on its site\.">/);
    expect(html).toContain('<h1>Hope Health</h1>');
    expect(html.match(/class="row-link"/g)!.length).toBeGreaterThan(3);
    expect(blocks(html)[0]).toMatchObject({ '@type': 'BreadcrumbList', itemListElement: [{ name: 'All jobs' }, { name: 'Companies', item: `${SITE}/companies/` }, { name: 'Hope Health', item: `${SITE}/companies/hope-health/` }] });
    expect(read('companies/index.html')).toContain('href="/companies/hope-health/"');
    // One job is too few for a page: that company keeps the page built in the browser, which stays out of search.
    const evil = companySlug(`Evil ${EVIL} Co`);
    expect(existsSync(join(dir, 'companies', evil))).toBe(false);
    expect(read('company/index.html')).toContain('noindex');
    const job = [...read('sitemap-jobs.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => read(join(new URL(m[1]!).pathname, 'index.html'))).find((h) => h.includes('<b>Hope Health</b>'))!;
    expect(job).toContain('<a href="/companies/hope-health/">Hope Health</a>');
    const [posting, crumbs] = blocks(job);
    expect(posting).toMatchObject({ '@type': 'JobPosting', hiringOrganization: { name: 'Hope Health' }, directApply: false });
    expect(crumbs!.itemListElement).toHaveLength(3);
    expect(job).toMatch(/<title>[^<]+ at Hope Health in (Dallas, TX|Denver, CO|Houston, TX) · ApplyPilot<\/title>/);
  });

  it('a job with a last day to apply tells it to search engines, and the others name none', () => {
    const postings = [...read('sitemap-jobs.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => blocks(read(join(new URL(m[1]!).pathname, 'index.html')))[0]!);
    expect(postings.filter((p) => p.validThrough).map((p) => [p.title, p.validThrough])).toEqual([['Director of Finance', '2027-01-23T23:59']]);
  });

  it('the home page names the site, city pages say where they sit, and a missing page explains a closed job', () => {
    expect(blocks(read('index.html'))).toContainEqual({ '@context': 'https://schema.org', '@type': 'WebSite', name: 'ApplyPilot', url: `${SITE}/` });
    expect(read('index.html')).toContain(`<meta property="og:url" content="${SITE}/">`);
    const city = blocks(read('jobs/registered-nurse/dallas-tx/index.html'))[0]!;
    expect(city.itemListElement.map((x: { item: string }) => x.item)).toEqual([`${SITE}/`, `${SITE}/jobs/registered-nurse/`, `${SITE}/jobs/registered-nurse/dallas-tx/`]);
    const gone = read('404.html');
    expect(gone).toContain('noindex');
    expect(gone).toContain('If it was a job, the company has taken it down or filled it.');
    expect(gone).not.toContain('og:url');
  });
});
