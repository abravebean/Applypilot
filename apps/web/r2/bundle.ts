/**
 * The job files (`d/<three characters>.gz`, some 46,000) put together for Cloudflare R2: one bundle for every two first
 * characters. R2 gives a million saves a month away; file by file, two crawls a day would be 2.8 million.
 *
 * A bundle: 36 lengths of four bytes (0 where there is no such file), in the order of `THIRD`, then the files one after another.
 *
 * node apps/web/r2/bundle.ts --from apps/web/dist/d --out bundles
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { HEAD_BYTES, THIRD } from './where.ts';

export function bundleOf(files: ReadonlyMap<string, Uint8Array>): Uint8Array {
  const head = new DataView(new ArrayBuffer(HEAD_BYTES));
  [...THIRD].forEach((c, i) => head.setUint32(i * 4, files.get(c)?.length ?? 0));
  return Buffer.concat([new Uint8Array(head.buffer), ...[...THIRD].flatMap((c) => files.get(c) ?? [])]);
}

/** Writes the bundles and says how many files went in. */
export function writeBundles(from: string, out: string): { files: number; bundles: number; bytes: number } {
  const names = readdirSync(from).filter((n) => /^[0-9a-z]{3}\.gz$/.test(n));
  const groups = Map.groupBy(names, (n) => n.slice(0, 2));
  mkdirSync(out, { recursive: true });
  let bytes = 0;
  for (const [key, group] of groups) {
    const bundle = bundleOf(new Map(group.map((n) => [n[2]!, readFileSync(join(from, n))])));
    bytes += bundle.length;
    writeFileSync(join(out, `${key}.bin`), bundle);
  }
  return { files: names.length, bundles: groups.size, bytes };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (name: string) => process.argv[process.argv.indexOf(name) + 1]!;
  const { files, bundles, bytes } = writeBundles(arg('--from'), arg('--out'));
  if (!files) throw new Error('No job files to bundle.');
  console.log(`job files for R2: ${files} in ${bundles} bundles, ${Math.round(bytes / 1e6)} MB`);
}
