/**
 * Compares jobs as the site shows them with the lines their own text labels ("Location:", "Pay:", "Work type:"), and
 * prints where the two differ. It reads a saved crawl (public postings) and writes nothing. See .claude/skills/read-as-visitor.
 *
 *   node apps/web/scripts/said-and-shown.ts --state <crawl-state> [--seed 1] [--minutes 7] [--each 40]
 *
 * About half of what it prints is a mistake of ours; the rest is an employer contradicting itself.
 */
import { countryOf } from '@applypilot/core/config/places.ts';
import { FileStore, isLive } from '@applypilot/crawler/src/store.ts';
import type { IndexedJob } from '@applypilot/crawler/src/types.ts';
import { homeStates } from '../src/home-state.ts';
import { citiesIn } from '../src/place.ts';
import { placesIn } from '../src/place-words.ts';
import { FLAG, type Job } from '../src/shared.ts';
import { toJobs } from '../src/to-job.ts';

const args = process.argv.slice(2);
const flag = (name: string, fallback: string) => (args.includes(`--${name}`) ? (args[args.indexOf(`--${name}`) + 1] ?? fallback) : fallback);
const [state, seed, minutes, each] = [flag('state', ''), Number(flag('seed', '1')), Number(flag('minutes', '7')), Number(flag('each', '40'))];
if (!state) {
  console.error('usage: node said-and-shown.ts --state <crawl-state> [--seed 1] [--minutes 7] [--each 40]');
  process.exit(2);
}
const today = new Date().toISOString().slice(0, 10);
const order = (key: string) => [...key].reduce((x, c) => (Math.imul(x, 31) + c.charCodeAt(0)) >>> 0, seed * 7919);

/** A line that starts with one of these words and a colon: what follows it. */
const label = (names: string) => new RegExp(String.raw`^[^\p{L}\n]{0,6}(?:${names})\s*:\s*([^\n]{3,140})$`, 'imu');
const PLACE = label(String.raw`(?:(?:job|work|office|position|primary) )?locations?(?:\(s\))?`);
const MODE = label(String.raw`work(?:place)? (?:model|type|arrangement|mode|setting|environment|location)|location`);
const TITLE = label(String.raw`(?:job|position|working|role)[ -]title|position|role`);
const PAY = label(String.raw`(?:(?:base|annual|hourly|target|starting|expected) )*(?:salary|pay|compensation|wages?)(?: (?:range|rate|scale))?`);
const HOURS = label(String.raw`(?:employment|job|position|work) (?:type|status|classification)|status|schedule|hours`);
const LEVEL = label(String.raw`(?:seniority|experience|career|job) level`);
const PLAIN_WORDS = new Set('the and for with senior junior lead manager specialist associate assistant full part time shift day night remote'.split(' '));
const words = (s: string) => s.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2 && !PLAIN_WORDS.has(w)).map((w) => w.slice(0, 5));

const found = new Map<string, Array<{ rank: number; line: string }>>();
const counts: Record<string, number> = { compared: 0 };
const perEmployer = new Map<string, number>();
/** Two of an employer are enough: its postings share their mistakes. */
function differ(kind: string, job: Job, raw: IndexedJob, said: string) {
  counts[kind] = (counts[kind] ?? 0) + 1;
  const key = `${kind}|${job.company}`;
  perEmployer.set(key, (perEmployer.get(key) ?? 0) + 1);
  if (perEmployer.get(key)! > 2) return;
  const line = `${raw.title.slice(0, 70)} [${raw.locations.slice(0, 3).join('; ').slice(0, 80)}] ${job.workplace}, ${job.level} @ ${job.company.slice(0, 24)} :: ${said.slice(0, 200)}`;
  found.set(kind, [...(found.get(kind) ?? []), { rank: order(job.id), line }]);
}

function compare(job: Job, raw: IndexedJob) {
  counts.compared!++;
  const line = (re: RegExp) => re.exec(raw.description)?.[1]?.trim() ?? '';
  const [place, mode, title, pay, hours, level] = [PLACE, MODE, TITLE, PAY, HOURS, LEVEL].map(line) as [string, string, string, string, string, string];
  if (place && job.workplace !== 'remote') {
    const towns = placesIn(place).flatMap(citiesIn);
    const mine = [job.place, ...job.otherPlaces].filter(Boolean);
    if (towns.length && job.states.length && !towns.some((t) => job.states.includes(t.slice(-2)))) differ('another state', job, raw, place);
    else if (towns.length && !mine.length) differ('a town we miss', job, raw, place);
    else if (towns.length && !towns.some((t) => mine.includes(t))) differ('another town', job, raw, place);
  }
  const says = /\bhybrid\b/i.test(mode) ? 'hybrid' : /\bremote\b/i.test(mode) ? 'remote' : /\b(?:on-?site|in[- ](?:office|person))\b/i.test(mode) ? 'onsite' : '';
  if (says && says !== job.workplace) differ(`says ${says}, shown ${job.workplace}`, job, raw, mode);
  if (words(title).length && words(raw.title).length && !words(title).some((w) => words(raw.title).includes(w))) differ('another title', job, raw, title);
  if (/\$\s?\d/.test(pay) && !job.pay) differ('pay we miss', job, raw, pay);
  const [part, full] = [/\bpart[- ]?time\b/i.test(hours), /\bfull[- ]?time\b/i.test(hours)];
  const flags = job.flags ?? 0;
  if (part && !full && flags & FLAG.fullTime && !(flags & FLAG.partTime)) differ('says part-time', job, raw, hours);
  if (full && !part && flags & FLAG.partTime && !(flags & FLAG.fullTime)) differ('says full-time', job, raw, hours);
  const rung = /\bentry\b/i.test(level) ? 'entry' : /\bsenior\b/i.test(level) && !/\bmid\b/i.test(level) ? 'senior' : '';
  if (rung && rung !== job.level && !/[,/&]|\b(?:to|or)\b/.test(level)) differ(`says ${rung}`, job, raw, level);
}

const started = Date.now();
const store = new FileStore(state);
let batch: IndexedJob[] = [];
async function readBatch() {
  const byId = new Map(batch.map((j) => [j.id, j]));
  for (const job of await toJobs(homeStates(batch), today, 0)) {
    const raw = byId.get(job.id);
    if (raw?.description) compare(job, raw);
  }
  batch = [];
}
for await (const board of store.boards()) {
  if (order(board.key) % 3) continue;
  batch.push(...board.jobs.filter((j) => isLive(j, today) && countryOf(j.locations) !== 'intl'));
  if (batch.length > 3000) await readBatch();
  if (Date.now() - started > minutes * 60_000) break;
}
await readBatch();

console.log(`## ${JSON.stringify(counts)}`);
for (const [kind, all] of found) for (const { line } of all.sort((a, b) => a.rank - b.rank).slice(0, each)) console.log(`## ${kind} ~ ${line.replace(/\s+/g, ' ')}`);
