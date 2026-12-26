import { mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { writePacks, zipsHarder, type Pack } from '../src/zip-packs.ts';

const text = (i: number) => JSON.stringify({ [`id${i}`]: { title: `Line Cook ${i}`, description: `You cook at our café no. ${i}. `.repeat(40) } });
const packs: Pack[] = Array.from({ length: 450 }, (_, i) => [`d/${i.toString(36).padStart(3, '0')}.gz`, () => text(i)]);

describe('the packs of job texts', () => {
  // Without the tool (a laptop, most sandboxes) the second run says it failed and zips with Node, which must give the same.
  it.each([['by Node', false], ['by libdeflate, or by Node when it is missing', true]])('are written %s and read back whole', async (_, hard) => {
    const out = mkdtempSync(join(tmpdir(), 'packs-'));
    mkdirSync(join(out, 'd'));
    const bytes = await writePacks(out, packs, hard);
    const names = readdirSync(join(out, 'd'));
    expect(names).toHaveLength(packs.length);
    expect(names.every((n) => n.endsWith('.gz'))).toBe(true);
    packs.forEach(([file], i) => expect(gunzipSync(readFileSync(join(out, file))).toString()).toBe(text(i)));
    expect(bytes).toBe(names.reduce((n, f) => n + statSync(join(out, 'd', f)).size, 0));
  });

  it.runIf(zipsHarder())('have the plain ten-byte head every reader knows', async () => {
    const out = mkdtempSync(join(tmpdir(), 'packs-'));
    mkdirSync(join(out, 'd'));
    await writePacks(out, packs.slice(0, 1), true);
    expect([...readFileSync(join(out, 'd/000.gz')).subarray(0, 4)]).toEqual([0x1f, 0x8b, 8, 0]);
  });
});
