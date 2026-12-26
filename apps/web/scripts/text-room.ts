/**
 * What the job files' texts take, and what leaving a part of them out would save: GitHub Pages takes a site of about 1 GB
 * and the texts are three quarters of it. Reads one pack in thirty of a saved crawl and writes nothing.
 *
 *   node apps/web/scripts/text-room.ts --state <crawl-state>
 */
import { gzipSync } from 'node:zlib';
import { countryOf } from '@applypilot/core/config/places.ts';
import { classifyLines } from '@applypilot/core/ranking/sections.ts';
import { FileStore, isLive } from '@applypilot/crawler/src/store.ts';
import { packText } from '../src/pack-text.ts';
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
/** Said word for word in at least five of an employer's jobs. */
const OFTEN = 5;

const ways: Record<string, (text: string, abroad: boolean, often: (line: string) => boolean) => string> = {
  'as now': (t, abroad) => packText(t, abroad),
  'the whole text': (t) => t,
  'abroad 1,200 letters': (t, abroad) => (abroad ? packText(t, abroad).slice(0, 1200) : packText(t, abroad)),
  'no benefits or company parts': (t, abroad) => {
    const kept = packText(t, abroad);
    return classifyLines(kept).filter((l) => l.context !== 'ignore').map((l) => l.text).join('\n');
  },
  'no line an employer repeats': (t, abroad, often) => packText(t, abroad).split('\n').filter((l) => !often(l)).join('\n'),
  'no repeated line among benefits and company parts': (t, abroad, often) => {
    const kept = packText(t, abroad);
    const aside = new Set(classifyLines(kept).filter((l) => l.context === 'ignore').map((l) => l.text.trim()));
    return kept.split('\n').filter((l) => !(often(l) && aside.has(l.trim()))).join('\n');
  },
  'at most 12,000 letters': (t, abroad) => packText(t, abroad).slice(0, 12_000),
  'at most 8,000 letters': (t, abroad) => packText(t, abroad).slice(0, 8000),
};
const packs = new Map<string, Record<string, string[]>>();
const lengths = { us: [] as number[], abroad: [] as number[] };
const repeated = new Map<string, number>();
for await (const board of new FileStore(state).boards()) {
  const live = board.jobs.filter((j) => isLive(j, today) && j.description);
  const seen = new Map<string, number>();
  for (const j of live) for (const l of new Set(j.description.split('\n').map((x) => x.trim()))) if (l.length > 80) seen.set(l, (seen.get(l) ?? 0) + 1);
  const often = (line: string) => (seen.get(line.trim()) ?? 0) >= OFTEN;
  for (const j of live) {
    const file = packOf(j.id);
    if (order(file) % ONE_IN) continue;
    const abroad = countryOf(j.locations) === 'intl';
    lengths[abroad ? 'abroad' : 'us'].push(j.description.length);
    const pack = packs.get(file) ?? Object.fromEntries(Object.keys(ways).map((w) => [w, [] as string[]]));
    packs.set(file, pack);
    for (const [way, cut] of Object.entries(ways)) pack[way]!.push(JSON.stringify({ id: j.id, title: j.title, company: j.company, url: j.url, locations: j.locations, description: cut(j.description, abroad, often) }));
    for (const l of classifyLines(j.description)) if (l.context === 'ignore' && often(l.text)) repeated.set(l.text, (repeated.get(l.text) ?? 0) + l.text.length);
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
const lines = [...repeated].sort((a, b) => order(a[0]) - order(b[0]));
for (const [line, n] of lines.slice(0, 60)) console.log(`## repeated ${n} ~ ${line.slice(0, 260)}`);
