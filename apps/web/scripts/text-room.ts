/**
 * What the job files' texts take, and what leaving a part of them out would save: GitHub Pages takes a site of about 1 GB
 * and the texts are three quarters of it. Reads one pack in thirty of a saved crawl and writes nothing.
 *
 *   node apps/web/scripts/text-room.ts --state <crawl-state>
 */
import { gzipSync } from 'node:zlib';
import { countryOf } from '@applypilot/core/config/places.ts';
import { FileStore, isLive } from '@applypilot/crawler/src/store.ts';
import { packText, saidUnderAll, withoutStock } from '../src/pack-text.ts';
import { packOf } from '../src/packs.ts';

const args = process.argv.slice(2);
const state = args[args.indexOf('--state') + 1];
if (!args.includes('--state') || !state) {
  console.error('usage: node text-room.ts --state <crawl-state>');
  process.exit(2);
}
const ONE_IN = 30;
const order = (key: string) => [...key].reduce((x, c) => (Math.imul(x, 31) + c.charCodeAt(0)) >>> 0, 7919);
const today = new Date().toISOString().slice(0, 10);
/** Said word for word under at least this many of an employer's titles. */
const OFTEN = 5;

type Job = { id: string; board: string; title: string; description: string };
type Way = (text: string, abroad: boolean, under: (titles: number) => ReadonlySet<string> | undefined) => string;
const ways: Record<string, Way> = {
  'as now': (t, abroad, under) => packText(t, abroad, under(OFTEN)),
  'the whole text': (t) => t,
  'benefits and notices under 3 titles': (t, abroad, under) => packText(t, abroad, under(3)),
  'under 2 titles': (t, abroad, under) => packText(t, abroad, under(2)),
  'under any title': (t, abroad, under) => packText(t, abroad, under(1)),
  'under 2 titles, no stock sentences': (t, abroad, under) => withoutStock(packText(t, abroad, under(2))),
  'no text at all': () => '',
};
const packs = new Map<string, Record<string, string[]>>();
const lengths = { us: [] as number[], abroad: [] as number[] };
/** What goes when 2 titles are enough, to read by eye. */
const gone = new Map<string, number>();
for await (const board of new FileStore(state).boards()) {
  const live = board.jobs.filter((j) => isLive(j, today) && j.description);
  if (!live.some((j) => order(packOf(j.id)) % ONE_IN === 0)) continue;
  const list: Job[] = live.map((j) => ({ id: j.id, board: 'b', title: j.title, description: j.description }));
  const said = new Map([1, 2, 3, OFTEN].map((n) => [n, saidUnderAll(list, n).get('b')]));
  for (const j of live) {
    const file = packOf(j.id);
    if (order(file) % ONE_IN) continue;
    const abroad = countryOf(j.locations) === 'intl';
    lengths[abroad ? 'abroad' : 'us'].push(j.description.length);
    const pack = packs.get(file) ?? Object.fromEntries(Object.keys(ways).map((w) => [w, [] as string[]]));
    packs.set(file, pack);
    for (const [way, cut] of Object.entries(ways)) pack[way]!.push(JSON.stringify({ id: j.id, title: j.title, company: j.company, url: j.url, locations: j.locations, description: cut(j.description, abroad, (n) => said.get(n)) }));
    if (!abroad) {
      const now = packText(j.description, false, said.get(OFTEN));
      const left = new Set(withoutStock(packText(j.description, false, said.get(2))).split('\n'));
      for (const l of now.split('\n')) if (l && !left.has(l)) gone.set(l, (gone.get(l) ?? 0) + 1);
    }
  }
}
const mb = (n: number) => `${((n * ONE_IN) / 1e6).toFixed(0)} MB`;
const share = (all: number[], p: number) => all.sort((a, b) => a - b)[Math.floor(all.length * p)] ?? 0;
for (const [who, all] of Object.entries(lengths)) console.log(`## ${who}: ${all.length * ONE_IN} jobs, letters at 25, 50, 75, 90, 99%: ${[0.25, 0.5, 0.75, 0.9, 0.99].map((p) => share(all, p)).join(', ')}`);
for (const way of Object.keys(ways)) {
  let [level6, level9] = [0, 0];
  for (const pack of packs.values()) {
    const text = `{${pack[way]!.join(',')}}`;
    level6 += gzipSync(text).length;
    if (way === 'as now') level9 += gzipSync(text, { level: 9 }).length;
  }
  console.log(`## ${way}: ${mb(level6)}${level9 ? `, zipped hardest ${mb(level9)}` : ''}`);
}
const lines = [...gone].sort((a, b) => order(a[0]) - order(b[0]));
for (const [line, n] of lines.slice(0, 200)) console.log(`## gone from ${n} ~ ${line.slice(0, 330)}`);
