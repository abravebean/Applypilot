/**
 * Compares every live job with the others of the same title, and prints the ones that stand out: pay far from what others
 * list, another kind of work, another level. A lone "$34.71 a year" for an electrician hides in a list of 359,000 jobs;
 * beside 80 other electricians it doesn't. Runs in Actions (reading-report.yml, check "one-title"); it only reads.
 *
 *   node apps/web/scripts/one-title.ts
 */
import { writeSync } from 'node:fs';
import { decodeIndex, LIST_FILES, readList, type Job } from '../src/shared.ts';

const SITE = 'https://applypilot.kevinvtran.dev/';
/** Written at once: `console.log` loses the end of a long report when the script exits. */
const say = (line: string): void => void writeSync(1, `## ${line.replace(/\s+/g, ' ')}\n`);

const RANK_AND_HOURS = /\b(?:sr|senior|jr|junior|lead|ii+|iv|i|\d+|part[- ]time|full[- ]time|prn|per diem|remote|hybrid|the|a|days?|nights?|evenings?|weekends?|shift|ft|pt)\b\.?/g;
const plain = (title: string): string => title.toLowerCase().replace(/\(.*?\)|\[.*?\]/g, ' ').replace(RANK_AND_HOURS, ' ').replace(/[^a-z]+/g, ' ').trim();
/** To compare an hour's pay with a year's; pay by the visit or class is left out. */
const A_YEAR: Partial<Record<string, number>> = { hour: 2080, week: 50, day: 250, month: 12, year: 1 };
const yearly = ({ pay }: Job): number => (pay ? ((pay.min + pay.max) / 2) * (A_YEAR[pay.period] ?? 0) : 0);
const counted = (xs: string[]): Array<[string, number]> => [...xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
const example = (j: Job): string => `${j.company}: ${j.title.slice(0, 80)} (${j.id})`;

const lists = await Promise.all(LIST_FILES.map((file) => readList(SITE, file)));
const jobs = lists.flatMap((file) => decodeIndex(file)).filter((j) => j.country !== 'intl');
const byTitle = new Map<string, Job[]>();
for (const j of jobs) {
  const title = plain(j.title);
  if (title) byTitle.set(title, [...(byTitle.get(title) ?? []), j]);
}

const found: Record<'PAY' | 'KIND' | 'LEVEL', Array<[weight: number, line: string]>> = { PAY: [], KIND: [], LEVEL: [] };
for (const [title, same] of byTitle) {
  const paid = same.map((job) => ({ job, year: yearly(job) })).filter((x) => x.year > 0).sort((a, b) => a.year - b.year);
  if (new Set(paid.map((x) => x.job.company)).size >= 5) {
    const usual = paid[paid.length >> 1]!.year;
    const seen = new Set<string>();
    for (const { job, year } of paid) {
      const times = year / usual;
      if ((times > 0.4 && times < 2.5) || seen.has(job.company)) continue;
      seen.add(job.company);
      found.PAY.push([Math.max(times, 1 / times), `${example(job)}: ${job.pay!.min}-${job.pay!.max} a ${job.pay!.period}, ${times.toFixed(2)} times the usual of ${paid.length}`]);
    }
  }
  if (new Set(same.map((j) => j.company)).size < 4) continue;
  const [most, ...others] = counted(same.map((j) => j.field));
  for (const [field, n] of others) found.KIND.push([n, `${title}: ${most![0]} ${most![1]}, but ${field} ${n}: ${same.filter((j) => j.field === field).slice(0, 2).map(example).join(' ¶ ')}`]);
  const [usual, ...rest] = counted(same.map((j) => String(j.level)));
  if (same.length >= 8 && usual![1] / same.length > 0.75) for (const [level, n] of rest) found.LEVEL.push([n, `${title}: ${usual![0]} ${usual![1]}, but ${level} ${n}: ${same.filter((j) => String(j.level) === level).slice(0, 2).map((j) => `${example(j)} years ${j.yearsMin}`).join(' ¶ ')}`]);
}
say(`${jobs.length} jobs, ${byTitle.size} titles`);
for (const [kind, lines] of Object.entries(found)) {
  say(`${kind}: ${lines.length} stand out`);
  for (const [, line] of lines.sort((a, b) => b[0] - a[0]).slice(0, 250)) say(`${kind} ${line}`);
}
process.exit(0);
