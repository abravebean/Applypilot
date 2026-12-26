import { joinSites, seedsFromText } from './seeds.ts';
import { seedKey, type Seed } from './types.ts';

/**
 * More company boards from Common Crawl's free public web index: every address it saw on the job systems the crawler
 * reads. Only the board's address is taken, as with the GitHub lists; jobs are still read from the board itself, and
 * a board that doesn't exist is backed off by the crawler. The index is read from its own files (cluster.idx says
 * which compressed block holds which addresses), not the busy query server.
 */
export const CC_DATA = 'https://data.commoncrawl.org';

/** Index keys are hosts written backwards (SURT): "io,greenhouse,job-boards)/acme/jobs/1". Per board system, as the crawler names it. */
const PREFIXES_OF = {
  greenhouse: ['io,greenhouse,'],
  lever: ['co,lever,'],
  ashby: ['com,ashbyhq,'],
  workable: ['com,workable,'],
  recruitee: ['com,recruitee,'],
  bamboohr: ['com,bamboohr,'],
  breezy: ['hr,breezy,'],
  personio: ['de,personio,jobs,', 'com,personio,jobs,'],
  gem: ['com,gem,jobs)'],
  teamtailor: ['com,teamtailor,'],
  jazzhr: ['com,applytojob,'],
  paylocity: ['com,paylocity,recruiting)'],
  oracle: ['com,oraclecloud,'],
  isolved: ['com,isolvedhire,', 'com,applicantpro,'],
  applitrack: ['com,applitrack)'],
};
export const CC_SYSTEMS = Object.keys(PREFIXES_OF) as Array<keyof typeof PREFIXES_OF>;
export const ccPrefixes = (systems: readonly string[]): string[] => CC_SYSTEMS.filter((s) => systems.includes(s)).flatMap((s) => PREFIXES_OF[s]);
export const CC_PREFIXES = ccPrefixes(CC_SYSTEMS);

/**
 * Systems Common Crawl covers that have no board in the list yet and were not already looked for (`tried`), so a
 * newly added reader is backfilled once, and a system with nothing in the index is not searched again every night.
 */
export function missingCcSystems(seeds: readonly Seed[], tried: readonly string[]): string[] {
  const have = new Set(seeds.map((s) => s.ats as string));
  return CC_SYSTEMS.filter((a) => !have.has(a) && !tried.includes(a));
}

export interface CcBlock {
  file: string;
  offset: number;
  length: number;
}

/**
 * The blocks of a cluster.idx that can hold keys starting with one of the prefixes. Each line names the first key of
 * its block, so a block is needed when it starts before the prefix range ends and the next block starts after the
 * prefix begins.
 */
export function blocksFor(clusterIdx: string, prefixes: readonly string[] = CC_PREFIXES): CcBlock[] {
  const rows = clusterIdx
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [key, file, offset, length] = line.split('\t');
      return { key: key!.split(' ')[0]!, file: file!, offset: Number(offset), length: Number(length) };
    });
  const out: CcBlock[] = [];
  for (let i = 0; i < rows.length; i++) {
    const start = rows[i]!.key;
    const next = rows[i + 1]?.key;
    const needed = prefixes.some((p) => start < `${p}￿` && (next === undefined || next > p));
    if (needed) out.push({ file: rows[i]!.file, offset: rows[i]!.offset, length: rows[i]!.length });
  }
  return out;
}

/** "io,greenhouse,job-boards)/acme/jobs/1 2026…" → "https://job-boards.greenhouse.io/acme/jobs/1". */
export function urlFromKey(line: string): string | null {
  const key = line.split(' ')[0] ?? '';
  const close = key.indexOf(')');
  if (close < 1) return null;
  const host = key
    .slice(0, close)
    .replace(/:\d+$/, '')
    .split(',')
    .reverse()
    .join('.');
  const path = key.slice(close + 1);
  // robots.txt, sitemap.xml, favicon.ico: files, not boards.
  if (/^\/[^/?#]+\.(txt|xml|ico|png|jpe?g|svg|css|js|json)\b/i.test(path)) return null;
  return `https://${host}${path}`;
}

/** Each board in a block of index lines, once (no names: the crawler takes the name from the board). */
export function seedsFromCdx(text: string): Seed[] {
  const out = new Map<string, Seed>();
  for (const line of text.split('\n')) {
    if (!CC_PREFIXES.some((p) => line.startsWith(p))) continue;
    const url = urlFromKey(line);
    for (const s of url ? seedsFromText(url) : []) {
      const had = out.get(seedKey(s));
      if (!had) out.set(seedKey(s), s);
      else if (s.sites) had.sites = joinSites(had.sites, s.sites);
    }
  }
  return [...out.values()];
}
