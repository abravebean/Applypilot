/**
 * Lists the titles whose words and skills are mostly seen in another kind of work: a "Health Technician" under engineering,
 * a grocery's "Order Writer" under marketing. Every title of the live list is scored against all the others (naive Bayes,
 * the title itself left out), and each kind of work prints the ones that fit it worst, oddest first. Many are right as they
 * are: read them, don't move them unread. Runs in Actions (reading-report.yml, check "odd-titles"); it only reads.
 *
 *   node apps/web/scripts/odd-titles.ts [--seed 2]    # the seed is the page: 1 is the oddest 120 of each kind, 2 the next
 */
import { writeSync } from 'node:fs';
import type { Field } from '../../crawler/src/types.ts';
import { decodeIndex, LIST_FILES, readList } from '../src/shared.ts';

const SITE = 'https://applypilot.kevinvtran.dev/';
const PAGE = 120;
/** Written at once: `console.log` loses the end of a long report when the script exits. */
const say = (line: string): void => void writeSync(1, `## ${line.replace(/\s+/g, ' ')}\n`);
const page = Math.max(1, Number(process.argv[process.argv.indexOf('--seed') + 1]) || 1);

interface Title { title: string; field: Field; signs: string[]; jobs: number }

const lists = await Promise.all(LIST_FILES.map((file) => readList(SITE, file)));
const titles = new Map<string, Title>();
for (const j of lists.flatMap((file) => decodeIndex(file))) {
  if (j.country === 'intl' || j.field === 'other') continue;
  const words = j.title.toLowerCase().replace(/[^a-z]+/g, ' ').trim();
  const seen = titles.get(words);
  if (seen) seen.jobs++;
  else titles.set(words, { title: j.title, field: j.field, jobs: 1, signs: [...new Set([...words.split(' ').filter((w) => w.length > 1), ...j.skills.map((s) => `#${s}`)])] });
}

const inField = new Map<Field, number>();
const withSign = new Map<string, Map<Field, number>>();
for (const { field, signs } of titles.values()) {
  inField.set(field, (inField.get(field) ?? 0) + 1);
  for (const sign of signs) {
    const by = withSign.get(sign) ?? new Map<Field, number>();
    withSign.set(sign, by.set(field, (by.get(field) ?? 0) + 1));
  }
}

/** How well a title fits a kind of work, counted without the title itself. */
function fit(t: Title, field: Field): number {
  const self = field === t.field ? 1 : 0;
  const all = (inField.get(field) ?? 0) - self;
  return t.signs.reduce((sum, sign) => sum + Math.log(((withSign.get(sign)?.get(field) ?? 0) - self + 0.3) / (all + 6)), Math.log((all + 1) / titles.size) / 2);
}

const odd = new Map<Field, Array<{ t: Title; better: Field; by: number }>>();
for (const t of titles.values()) {
  const own = fit(t, t.field);
  let [better, best] = [t.field, own];
  for (const field of inField.keys()) {
    const score = field === t.field ? own : fit(t, field);
    if (score > best) [better, best] = [field, score];
  }
  if (better !== t.field) odd.set(t.field, [...(odd.get(t.field) ?? []), { t, better, by: best - own }]);
}

say(`${titles.size} titles, page ${page}`);
for (const [field, found] of odd) {
  const shown = found.sort((a, b) => b.by - a.by).slice((page - 1) * PAGE, page * PAGE);
  say(`${field}, ${found.length} odd: ${shown.map(({ t, better }) => `${t.title.slice(0, 60)} (${better}${t.jobs > 1 ? `, ${t.jobs} jobs` : ''})`).join(' | ')}`);
}
process.exit(0);
