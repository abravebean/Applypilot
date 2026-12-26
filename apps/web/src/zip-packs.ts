/**
 * Writes the packs of job texts, zipped. They are three quarters of the site, and GitHub Pages takes a site of about 1 GB:
 * `libdeflate-gzip` (installed by jobs-site.yml) makes the same kind of file 4% smaller than Node does, 29 MB in December
 * 2026. Without it, or when it fails, Node zips them.
 */
import { execFile, spawnSync } from 'node:child_process';
import { rmSync, statSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

const TOOL = 'libdeflate-gzip';
export const zipsHarder = (): boolean => spawnSync(TOOL, ['-V']).status === 0;

/** A file under `out` ("d/abc.gz") and what goes in it, asked for when its turn comes. */
export type Pack = [file: string, text: () => string];

const byNode = async (out: string, packs: readonly Pack[]) => {
  for (const [file, text] of packs) writeFileSync(join(out, file), await promisify(gzip)(text()));
};

const byTool = async (out: string, packs: readonly Pack[]) => {
  const plain = packs.map(([file]) => join(out, file.replace(/\.gz$/, '')));
  try {
    packs.forEach(([, text], i) => writeFileSync(plain[i]!, text()));
    await promisify(execFile)(TOOL, ['-12', '-f', ...plain]);
  } catch (e) {
    console.log(`::warning::${TOOL} failed, zipped without it: ${String(e).slice(0, 200)}`);
    for (const f of plain) rmSync(f, { force: true });
    await byNode(out, packs);
  }
};

/** The bytes they take. */
export async function writePacks(out: string, packs: readonly Pack[], hard = zipsHarder()): Promise<number> {
  const at = hard ? 200 : 4;
  const zip = hard ? byTool : byNode;
  let next = 0;
  const work = async () => {
    while (next < packs.length) {
      const mine = packs.slice(next, (next += at));
      await zip(out, mine);
    }
  };
  await Promise.all(Array.from({ length: Math.max(4, availableParallelism()) }, work));
  return packs.reduce((n, [file]) => n + statSync(join(out, file)).size, 0);
}
