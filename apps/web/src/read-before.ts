/**
 * What earlier builds read from each posting. Reading 400,000 postings is 15 minutes of processor time, and most builds
 * publish a change to a page, not to how postings are read. A posting is read again when anything of it changed;
 * all of them are when the code that reads them did (or Node.js).
 *
 *   node src/read-before.ts     prints the code's hash, which names the saved file in CI (jobs-site.yml)
 */
import { createHash } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';

/** One posting's line: its id, a hash of the posting, and the job read from it (JSON). */
export type Line = readonly [hash: string, job: string];

/** A hash of all the code `toJob` runs, its imports included. Comments and layout don't count. */
export async function readerHash(): Promise<string> {
  const { outputFiles } = await build({
    entryPoints: [join(import.meta.dirname, 'to-job.worker.ts')],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'esm',
    minify: true,
    legalComments: 'none',
    logLevel: 'error',
  });
  return createHash('sha256').update(process.version).update(outputFiles[0]!.contents).digest('hex').slice(0, 20);
}

/** Jobs in one file: a string can't hold them all once the crawl doubles. */
const PER_FILE = 50_000;

/** The lines saved under this hash; none when there is no such file, or it can't be read. */
export function loadLines(dir: string, reader: string): Map<string, Line> {
  const lines = new Map<string, Line>();
  const from = join(dir, reader);
  if (!existsSync(from)) return lines;
  try {
    for (const f of readdirSync(from))
      for (const line of readFileSync(join(from, f), 'utf8').split('\n')) {
        const [id, hash, job] = line.split('\t', 3);
        if (id && hash && job?.endsWith('}')) lines.set(id, [hash, job]);
      }
  } catch {
    lines.clear();
  }
  return lines;
}

/** Keeps these lines, and nothing saved before them. JSON has no raw tab or line break, so neither needs escaping. */
export function saveLines(dir: string, reader: string, lines: ReadonlyMap<string, Line>): void {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, reader), { recursive: true });
  const all = [...lines];
  for (let i = 0; i < all.length; i += PER_FILE) {
    const file = openSync(join(dir, reader, `${i / PER_FILE}.txt`), 'w');
    writeSync(file, all.slice(i, i + PER_FILE).map(([id, [hash, job]]) => `${id}\t${hash}\t${job}`).join('\n'));
    closeSync(file);
  }
}

if (import.meta.main) console.log(await readerHash());
