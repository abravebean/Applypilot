/**
 * Refreshes seeds/companies.json from the public job lists in SEED_LISTS plus the core catalog.
 * Boards only ever get added here: a board that closes is backed off by the crawler, not deleted.
 * Usage: node scripts/update-seeds.ts [--from-dir <folder of already-downloaded lists>] [--out <file>]
 * With --out, the committed list plus everything new is written there (CI keeps it in the crawler state).
 */
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CATALOG } from '@applypilot/core/discovery/catalog.ts';
import { mergeSeeds, SEED_LISTS, seedsFromListings, seedsFromText } from '../src/seeds.ts';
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
const lists: Seed[][] = [];
if (fromDir) {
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
let existing: Seed[] = [];
for (const f of new Set([BASE_SEEDS, OUT])) {
  try {
    existing.push(...(JSON.parse(await readFile(f, 'utf8')) as Seed[]));
  } catch {}
}
const catalog: Seed[] = CATALOG.map((c) => ({ ats: c.ats, slug: c.board, name: c.name }));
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
