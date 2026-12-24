/**
 * What search engines read: which jobs and companies get a page of their own, the addresses of those pages,
 * the sitemap files and the small data blocks that say where a page sits in the site. Pure: no files, no clock.
 * Nothing here invents a fact; a page exists only for a job or company the crawl holds today.
 */

/** "Ledger & Co." → "ledger-and-co". Empty when the name has no letter or digit to make an address from. */
export function companySlug(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .toLowerCase()
    .replace(/['’.]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
}

/** One address per company, in the order given (biggest first): a later company whose name makes the same address gets none. */
export function companySlugs(names: Iterable<string>): Map<string, string> {
  const taken = new Set<string>();
  const out = new Map<string, string>();
  for (const name of names) {
    const slug = companySlug(name);
    if (!slug || taken.has(slug)) continue;
    taken.add(slug);
    out.set(name, slug);
  }
  return out;
}

/** A number from a job's id that never changes (FNV-1a), so the same jobs keep their page from one build to the next. */
export function steadyNumber(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/**
 * The jobs that get a page, at most `most`. Picked by `steadyNumber`, not by date: with the newest first, a job lost
 * its page a day later while still open, and a search engine found a dead link to a live job.
 */
export function steadyPick<T extends { id: string }>(jobs: readonly T[], most: number): T[] {
  return jobs
    .map((j) => ({ j, n: steadyNumber(j.id) }))
    .sort((a, b) => a.n - b.n || a.j.id.localeCompare(b.j.id))
    .slice(0, most)
    .map((x) => x.j);
}

/** schema.org BreadcrumbList: the path from the home page to this one. Paths start with "/". */
export function breadcrumbs(siteUrl: string, items: ReadonlyArray<readonly [name: string, path: string]>): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: siteUrl + path })),
  };
}

/** A data block for search engines. "<" is written so that no text in it can end the block. */
export const ldScript = (data: unknown): string => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;

export interface SitemapUrl {
  path: string;
  /** The day the page last changed, yyyy-mm-dd. Left out when not known. */
  lastmod?: string;
}

/** The limit is 50,000 addresses a file; stay under it. */
export const SITEMAP_MOST = 45_000;

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

/**
 * sitemap.xml as an index of one file per kind of page ("sitemap-jobs.xml"), so Search Console shows how many
 * pages of each kind are indexed. Addresses with a "?" are left out: they are views of the home page, not pages.
 */
export function sitemapFiles(siteUrl: string, groups: Readonly<Record<string, readonly SitemapUrl[]>>, today: string): Map<string, string> {
  const files = new Map<string, string>();
  for (const [group, all] of Object.entries(groups)) {
    const seen = new Set<string>();
    const urls = all.filter((u) => !u.path.includes('?') && !seen.has(u.path) && seen.add(u.path));
    for (let i = 0; i * SITEMAP_MOST < urls.length; i++) {
      const part = urls.slice(i * SITEMAP_MOST, (i + 1) * SITEMAP_MOST);
      files.set(
        `sitemap-${group}${i ? `-${i + 1}` : ''}.xml`,
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${part.map((u) => `<url><loc>${xml(siteUrl + u.path)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}</url>`).join('')}</urlset>\n`,
      );
    }
  }
  const index = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${[...files.keys()].map((f) => `<sitemap><loc>${xml(`${siteUrl}/${f}`)}</loc><lastmod>${today}</lastmod></sitemap>`).join('')}</sitemapindex>\n`;
  return new Map([['sitemap.xml', index], ...files]);
}
