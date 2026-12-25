/**
 * Refreshes seeds/companies.json from the public job lists in SEED_LISTS plus the core catalog.
 * Boards only ever get added here: a board that closes is backed off by the crawler, not deleted.
 * Usage: node scripts/update-seeds.ts [--from-dir <folder of already-downloaded lists>] [--out <file>] [--commoncrawl <n>]
 * With --out, the committed list plus everything new is written there (CI keeps it in the crawler state).
 * --commoncrawl <n> also reads the boards in Common Crawl's newest n crawls (default 1; 0 skips it; never with
 * --from-dir). seeds/commoncrawl.json holds the boards from the crawls read once by hand:
 *   node scripts/update-seeds.ts --commoncrawl 24 --commoncrawl-only --out seeds/commoncrawl.json
 * --backfill-missing <n> --marker <file> (CI, nightly): when a system Common Crawl covers has no boards in --out
 * and the committed lists, read the newest n crawls once for it and add them to --out. The marker file records the
 * systems already looked for, so one with nothing in the index is not searched again. Otherwise it does nothing.
 */
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CATALOG } from '@applypilot/core/discovery/catalog.ts';
import { gunzipSync } from 'node:zlib';
import { blocksFor, CC_DATA, ccPrefixes, CC_PREFIXES, missingCcSystems, seedsFromCdx } from '../src/commoncrawl.ts';
import { EMPLOYER_SITES } from '../src/employer-sites.ts';
import { mergeSeeds, SEED_LISTS, hireologySeeds, seedsFromListings, seedsFromText } from '../src/seeds.ts';
import { seedKey, type Seed } from '../src/types.ts';
import { readExclusions } from '../src/store.ts';

const outArg = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : undefined;
const OUT = outArg ?? new URL('../seeds/companies.json', import.meta.url).pathname;
const BASE_SEEDS = new URL('../seeds/companies.json', import.meta.url).pathname;

function parse(name: string, text: string): Seed[] {
  if (name.endsWith('.json')) {
    try {
      return seedsFromListings(JSON.parse(text));
    } catch {
      return seedsFromText(text);
    }
  }
  return seedsFromText(text);
}

const fromDir = process.argv.includes('--from-dir') ? process.argv[process.argv.indexOf('--from-dir') + 1] : undefined;
const argAfter = (flag: string) => (process.argv.includes(flag) ? process.argv[process.argv.indexOf(flag) + 1] : undefined);
const backfillCrawls = Number(argAfter('--backfill-missing') ?? '0');
const markerFile = argAfter('--marker');
const ccOnly = process.argv.includes('--commoncrawl-only') || backfillCrawls > 0;
const lists: Seed[][] = [];
if (ccOnly) {
  // Only Common Crawl's boards, added to the --out file: how seeds/commoncrawl.json is made.
} else if (fromDir) {
  for (const f of await readdir(fromDir)) lists.push(parse(f, await readFile(join(fromDir, f), 'utf8')));
} else {
  for (const url of SEED_LISTS) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      lists.push(parse(url, await res.text()));
    } catch (err) {
      console.warn(`skipped ${url}: ${(err as Error).message}`);
    }
  }
}
if (!ccOnly && !fromDir) lists.push(await jazzHrSeeds(), await hireologySitemap(), await isolvedSitemap());

/**
 * JazzHR publishes its own sitemap of every open job (linked from the robots.txt of app.jazz.co and of each
 * <company>.applytojob.com careers site, which only disallows /cb). The companies' addresses come from it.
 */
async function jazzHrSeeds(): Promise<Seed[]> {
  const out: Seed[] = [];
  for (let n = 0; n < 10; n++) {
    try {
      const res = await fetch(`https://app.jazz.co/feeds/google/xml/${n}`, { signal: AbortSignal.timeout(120_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const found = seedsFromText(await res.text());
      // The last page of the sitemap is an empty urlset.
      if (found.length === 0) break;
      out.push(...found);
    } catch (err) {
      console.warn(`skipped JazzHR sitemap ${n}: ${(err as Error).message}`);
      break;
    }
  }
  console.log(`JazzHR sitemap: ${new Set(out.map(seedKey)).size} boards`);
  return out;
}

/** iSolved lists every employer's careers site in the sitemap their robots.txt files name. */
async function isolvedSitemap(): Promise<Seed[]> {
  let out: Seed[] = [];
  try {
    const res = await fetch('https://feeds.isolvedhire.com/site_map_index.xml', { signal: AbortSignal.timeout(120_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    out = seedsFromText(await res.text());
  } catch (err) {
    console.warn(`skipped iSolved sitemap: ${(err as Error).message}`);
  }
  console.log(`iSolved sitemap: ${out.length} boards`);
  return out;
}

/** Hireology's careers site lists every open job in the sitemap its robots.txt names. */
async function hireologySitemap(): Promise<Seed[]> {
  const out: Seed[] = [];
  try {
    const read = async (url: string) => {
      const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.text();
    };
    for (const m of (await read('https://careers.hireology.com/sitemap_index.xml')).matchAll(/<loc>(https:\/\/careers\.hireology\.com\/[^<]+)<\/loc>/g)) out.push(...hireologySeeds(await read(m[1]!)));
  } catch (err) {
    console.warn(`skipped Hireology sitemap: ${(err as Error).message}`);
  }
  console.log(`Hireology sitemap: ${new Set(out.map(seedKey)).size} boards with a recent job`);
  return out;
}

let ccCrawls = Number(process.argv.includes('--commoncrawl') ? process.argv[process.argv.indexOf('--commoncrawl') + 1] : '1');
let backfilled: string[] = [];
if (backfillCrawls > 0) {
  const known: Seed[] = [];
  for (const f of new Set([BASE_SEEDS, new URL('../seeds/commoncrawl.json', import.meta.url).pathname, OUT])) {
    try {
      known.push(...(JSON.parse(await readFile(f, 'utf8')) as Seed[]));
    } catch {}
  }
  let tried: string[] = [];
  try {
    tried = JSON.parse(await readFile(markerFile ?? '', 'utf8')) as string[];
  } catch {}
  // Its boards come from its sitemap, not Common Crawl: read right away when there are none, not only on Mondays.
  if (!known.some((k) => k.ats === 'hireology')) lists.push(await hireologySitemap());
  if (!known.some((k) => k.ats === 'isolved')) lists.push(await isolvedSitemap());
  backfilled = missingCcSystems(known, tried);
  if (backfilled.length === 0 && lists.length === 0) {
    console.log('Common Crawl backfill: every system already has boards or was looked for; nothing to do.');
    process.exit(0);
  }
  if (backfilled.length > 0) console.log(`Common Crawl backfill for: ${backfilled.join(', ')} (${backfillCrawls} crawls)`);
  ccCrawls = backfilled.length > 0 ? backfillCrawls : 0;
}
if (!fromDir && ccCrawls > 0) lists.push(await commonCrawlSeeds(ccCrawls));

/** Boards seen in Common Crawl's newest crawls. A crawl that can't be read is skipped with a warning. */
async function commonCrawlSeeds(n: number): Promise<Seed[]> {
  const out: Seed[] = [];
  let crawls: string[] = [];
  try {
    const res = await fetch('https://index.commoncrawl.org/collinfo.json', { signal: AbortSignal.timeout(60_000) });
    crawls = ((await res.json()) as Array<{ id: string }>).map((c) => c.id).slice(0, n);
  } catch (err) {
    console.warn(`skipped Common Crawl: ${(err as Error).message}`);
  }
  for (const crawl of crawls) {
    const base = `${CC_DATA}/cc-index/collections/${crawl}/indexes`;
    try {
      const idx = await fetch(`${base}/cluster.idx`, { signal: AbortSignal.timeout(600_000) });
      if (!idx.ok) throw new Error(`cluster.idx HTTP ${idx.status}`);
      const blocks = blocksFor(await idx.text(), backfilled.length > 0 ? ccPrefixes(backfilled) : CC_PREFIXES);
      const before = out.length;
      for (const b of blocks) {
        const res = await fetch(`${base}/${b.file}`, { headers: { Range: `bytes=${b.offset}-${b.offset + b.length - 1}` }, signal: AbortSignal.timeout(120_000) });
        if (res.status !== 206) throw new Error(`${b.file} HTTP ${res.status}`);
        out.push(...seedsFromCdx(gunzipSync(Buffer.from(await res.arrayBuffer())).toString('utf8')));
      }
      console.log(`${crawl}: ${blocks.length} index blocks, ${out.length - before} board links`);
    } catch (err) {
      console.warn(`skipped ${crawl}: ${(err as Error).message}`);
    }
  }
  return out;
}

let existing: Seed[] = [];
const CC_SEEDS = new URL('../seeds/commoncrawl.json', import.meta.url).pathname;
for (const f of new Set(ccOnly ? [OUT] : [BASE_SEEDS, CC_SEEDS, OUT])) {
  try {
    existing.push(...(JSON.parse(await readFile(f, 'utf8')) as Seed[]));
  } catch {}
}
const catalog: Seed[] = ccOnly ? [] : [...CATALOG.map((c) => ({ ats: c.ats, slug: c.board, name: c.name })), ...Object.entries(EMPLOYER_SITES).map(([slug, s]) => ({ ats: 'site' as const, slug, name: s.name }))];
// Catalog names are checked by hand, so they go last and are counted many times to win any name vote.
const excluded = await readExclusions(new URL('../seeds/excluded.json', import.meta.url).pathname);
const gone = new Set(excluded.boards.map((b) => b.toLowerCase()));
const goneCompanies = new Set(excluded.companies.map((c) => c.toLowerCase()));
const merged = mergeSeeds(existing, ...lists, ...Array(5).fill(catalog)).filter(
  (s) => !gone.has(seedKey(s)) && !(s.name && goneCompanies.has(s.name.toLowerCase())),
);
await writeFile(OUT, `${JSON.stringify(merged, null, 0).replace(/\},\{/g, '},\n{')}\n`);
const counts: Record<string, number> = {};
for (const s of merged) counts[s.ats] = (counts[s.ats] ?? 0) + 1;
console.log(`${merged.length} boards:`, counts);
// Only when the index was actually read: a network failure must not count as "looked for".
if (backfilled.length > 0 && markerFile && (lists.at(-1)?.length ?? 0) > 0) {
  const tried: string[] = [];
  try {
    tried.push(...(JSON.parse(await readFile(markerFile, 'utf8')) as string[]));
  } catch {}
  await writeFile(markerFile, JSON.stringify([...new Set([...tried, ...backfilled])]));
}
