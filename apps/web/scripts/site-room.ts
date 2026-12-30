/**
 * What takes the room in a built site, and what a change to the job files would save. GitHub Pages takes a site of about
 * 1 GB. Reads one pack in twenty and writes only to a scratch folder.
 *
 *   node apps/web/scripts/site-room.ts --dist <built site>
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { writePacks } from '../src/zip-packs.ts';

const args = process.argv.slice(2);
const dist = args[args.indexOf('--dist') + 1];
if (!args.includes('--dist') || !dist) {
  console.error('usage: node site-room.ts --dist <built site>');
  process.exit(2);
}
const mb = (n: number) => `${(n / 1e6).toFixed(1)} MB`;
/** As the upload does it: one tar, zipped. */
const uploaded = (path: string) => Number(execFileSync('bash', ['-c', 'tar -C "$1" -cf - "$2" | gzip -6 | wc -c', '-', dist, path], { encoding: 'utf8' }));
const sizes = (paths: string[]) => paths.map((p) => [p, uploaded(p)] as const).sort((a, b) => b[1] - a[1]);
for (const [p, n] of sizes(readdirSync(dist)).slice(0, 25)) console.log(`## ${p}: ${mb(n)} of the upload`);
for (const [p, n] of sizes(readdirSync(join(dist, 'data')).map((f) => `data/${f}`)).slice(0, 25)) console.log(`## ${p}: ${mb(n)}, ${mb(statSync(join(dist, p)).size)} on disk`);

const ONE_IN = 20;
type Job = Record<string, unknown> & { id: string; company: string; ats: string; country: string; description: string };
const files = readdirSync(join(dist, 'd')).filter((f) => f.endsWith('.gz')).filter((_, i) => i % ONE_IN === 0);
const packs = files.map((f) => Object.values(JSON.parse(gunzipSync(readFileSync(join(dist, 'd', f))).toString()) as Record<string, Job>));
const scratch = mkdtempSync(join(tmpdir(), 'room-'));
const size = (change: (jobs: Job[]) => Job[]) => writePacks(scratch, packs.map((jobs, i) => [`${i}.gz`, () => `{${change(jobs).map((j) => `${JSON.stringify(j.id)}:${JSON.stringify(j)}`).join(',')}}`]));
const each = (f: (j: Job) => Job) => (jobs: Job[]) => jobs.map(f);
const abroad = (n: number) => each((j) => (j.country === 'intl' ? { ...j, description: j.description.slice(0, n) } : j));
const order = (jobs: Job[]) => [...jobs].sort((a, b) => a.ats.localeCompare(b.ats) || a.company.localeCompare(b.company));
const now = await size((j) => j);
console.log(`## packs now: ${mb(now * ONE_IN)}, ${packs.flat().length * ONE_IN} jobs`);
const says = async (what: string, change: (jobs: Job[]) => Job[]) => console.log(`## ${what}: saves ${mb((now - (await size(change))) * ONE_IN)}`);
await says('sorted by job system and employer', order);
for (const n of [1000, 800, 600, 400, 0]) await says(`abroad cut at ${n}`, abroad(n));
await says('no empty lines', each((j) => ({ ...j, description: j.description.replace(/\n{2,}/g, '\n') })));
await says('plain marks', each((j) => ({ ...j, description: j.description.replace(/[•●▪◦·‣]/g, '-').replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/ /g, ' ').replace(/[–—]/g, '-') })));
await says('single spaces', each((j) => ({ ...j, description: j.description.replace(/[ \t ]{2,}/g, ' ').replace(/ +$/gm, '') })));
await says('logo names of 8', each((j) => (typeof j.logo === 'string' ? { ...j, logo: j.logo.slice(8) } : j)));
for (const key of new Set(packs.flat().flatMap((j) => Object.keys(j)))) if (key !== 'id' && key !== 'description') await says(`without ${key}`, each(({ [key]: _, ...j }) => j as Job));

// The same text under several jobs of one employer, and what those copies weigh.
const seen = new Map<string, number>();
const texts = packs.flat().map((j) => j.description);
console.log(`## the text by itself: ${texts.reduce((n, t) => n + t.length, 0) * ONE_IN / 1e6} million letters`);
for (const t of texts) seen.set(t, (seen.get(t) ?? 0) + 1);
console.log(`## copies in this part alone: ${texts.length - seen.size} of ${texts.length}`);
// Stronger zip programs on 60 packs.
const some = packs.slice(0, 60);
await writePacks(scratch, some.map((jobs, i) => [`z${i}.gz`, () => JSON.stringify(Object.fromEntries(jobs.map((j) => [j.id, j])))]));
const ours = some.reduce((n, _, i) => n + statSync(join(scratch, `z${i}.gz`)).size, 0);
for (const [tool, ...how] of [['zopfli', '--i1'], ['zopfli', '--i5'], ['zopfli', '--i15'], ['advdef', '-z', '-2'], ['advdef', '-z', '-3']] as const) {
  if (spawnSync(tool, ['--version']).error) continue;
  const began = Date.now();
  let theirs = 0;
  for (let i = 0; i < some.length; i++) {
    const plain = join(scratch, `y${i}`);
    execFileSync('bash', ['-c', 'gunzip -c "$1" > "$2"', '-', join(scratch, `z${i}.gz`), plain]);
    if (tool === 'zopfli') spawnSync(tool, [...how, plain]);
    else execFileSync('bash', ['-c', 'cp "$1" "$2.gz"; advdef "${@:3}" "$2.gz"', '-', join(scratch, `z${i}.gz`), plain, ...how], { stdio: 'ignore' });
    theirs += statSync(`${plain}.gz`).size;
  }
  console.log(`## ${tool} ${how.join(' ')}: ${((1 - theirs / ours) * 100).toFixed(2)}% smaller, ${(((Date.now() - began) / some.length) * 46656 / 4 / 60000).toFixed(1)} minutes for all packs on 4 cores`);
}
rmSync(scratch, { recursive: true });
