/**
 * Compares every job in the live list with its own title: "Remote" in the title of a job shown on-site, "Nights" without
 * the nights note, a season that is over. Runs in Actions (reading-report.yml, check "title-and-shown") in about a
 * minute; it only reads. A line found here is a question, not yet a mistake. See .claude/skills/read-as-visitor.
 *
 *   node apps/web/scripts/title-and-shown.ts [--seed 1] [--each 25] [--site https://applypilot.kevinvtran.dev/]
 */
import { decodeIndex, FLAG, formatPay, kindsOf, LIST_FILES, readList, shiftsIn, wpOf, type Job } from '../src/shared.ts';
import { parsePay } from '@applypilot/core/discovery/pay.ts';
import { statesIn } from '@applypilot/core/config/places.ts';

const args = process.argv.slice(2);
const flag = (name: string, fallback: string) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1]! : fallback);
const [seed, each] = [Number(flag('seed', '1')), Number(flag('each', '25'))];
const today = new Date();

const has = (j: Job, bit: number) => ((j.flags ?? 0) & bit) !== 0;
const SEASONS: Record<string, number> = { winter: 3, spring: 5, summer: 8, fall: 11, autumn: 11 };
/** "Summer 2026 Internship" once that summer is over; a range ("2026-2027") lasts to its end. */
function isOver(title: string): boolean {
  const m = /\b(winter|spring|summer|fall|autumn)\s+(20\d\d)\b(?!\s*[-–/&]\s*(?:20)?\d\d)|\b(20\d\d)\s+(winter|spring|summer|fall|autumn)\b/i.exec(title);
  return !!m && new Date(Date.UTC(Number(m[2] ?? m[3]), SEASONS[(m[1] ?? m[4])!.toLowerCase()]!, 1)) < today;
}
const paid = (j: Job) => parsePay(j.title);

const CHECKS: Record<string, (j: Job) => boolean> = {
  'title says remote, shown otherwise': (j) => /\bremote\b(?! (?:sens|monitor|pilot|site|area|patient|location|start|terminal))|\bwork from home\b|\bWFH\b/i.test(j.title) && !/\b(?:not|non)[- ]remote|hybrid|remote control/i.test(j.title) && j.workplace !== 'remote',
  'title says hybrid, shown otherwise': (j) => /\bhybrid\b/i.test(j.title) && !/hybrid (?:vehicle|cloud|rice|power|electric)|\bor remote\b|remote/i.test(j.title) && j.workplace !== 'hybrid',
  'title says on-site, shown remote or hybrid': (j) => /\b(?:on-?site|in[- ](?:office|person))\b/i.test(j.title) && !/remote|hybrid/i.test(j.title) && (j.workplace === 'remote' || j.workplace === 'hybrid'),
  'title says part-time, shown otherwise': (j) => /\bpart[- ]?time\b/i.test(j.title) && !kindsOf(j).includes('part') && j.level !== 'intern',
  'title says full-time, shown otherwise': (j) => /\bfull[- ]?time\b/i.test(j.title) && !kindsOf(j).includes('full') && j.level !== 'intern',
  'title says temporary or seasonal, shown otherwise': (j) => /\b(?:temporary|seasonal|contract position|\d+[- ]month contract)\b/i.test(j.title) && !kindsOf(j).includes('contract') && j.level !== 'intern',
  'title says nights, no nights note': (j) => /\b(?:nights?|overnights?|3rd shift|third shift|graveyard|NOC)\b/i.test(j.title) && !/\b(?:good ?night|night ?club|day\w* (?:and|&|or|\/) night|night auditor|no nights)/i.test(j.title) && !has(j, FLAG.noText) && !shiftsIn(j).includes('night'),
  'title says weekends, no weekends note': (j) => /\bweekends?\b/i.test(j.title) && !/\bno weekends?\b/i.test(j.title) && !has(j, FLAG.noText) && !shiftsIn(j).includes('weekend'),
  'title names pay, another or none shown': (j) => /\$\s?\d/.test(j.title) && !!paid(j) && (!j.pay || Math.abs(j.pay.min - paid(j)!.min) > 1 || j.pay.period !== paid(j)!.period),
  'title names a state the job isn’t in': (j) => /,\s?[A-Z]{2}\b/.test(j.title) && j.states.length > 0 && (([one, ...more]) => !!one && !more.length && !j.states.includes(one))(statesIn(/[^,(–—|-]*,\s?[A-Z]{2}\b/.exec(j.title)?.[0].trim() ?? '')),
  'title says intern, shown otherwise': (j) => /\b(?:internship|intern)\b/i.test(j.title) && !/\b(?:coordinator|manager|recruit|supervis|director|program lead)/i.test(j.title) && j.level !== 'intern',
  'title says entry level, shown otherwise': (j) => /\bentry[- ]level\b|\bno experience\b/i.test(j.title) && j.level !== 'entry' && j.level !== 'intern',
  'title says senior, shown lower': (j) => /^(?:senior|sr\.?)\s/i.test(j.title) && !['senior', 'lead'].includes(j.level),
  'entry level, yet 3 or more years asked': (j) => j.level === 'entry' && (j.yearsMin ?? 0) >= 3,
  'intern, yet 2 or more years asked': (j) => j.level === 'intern' && (j.yearsMin ?? 0) >= 2,
  'no experience required, yet years asked': (j) => has(j, FLAG.noExperience) && (j.yearsMin ?? 0) >= 1,
  'senior or lead for under $15 an hour or $35,000 a year': (j) => ['senior', 'lead'].includes(j.level) && !!j.pay && (j.pay.period === 'hour' ? j.pay.max < 15 : j.pay.period === 'year' && j.pay.max < 35_000),
  'entry level for over $80 an hour or $180,000 a year': (j) => j.level === 'entry' && !!j.pay && (j.pay.period === 'hour' ? j.pay.min > 80 : j.pay.period === 'year' && j.pay.min > 180_000),
  'a season that is over': (j) => isOver(j.title),
  'title sounds closed or not a job': (j) => /\b(?:closed|filled|on hold|do not (?:apply|post)|test (?:job|req|posting|requisition)|dummy|cancell?ed|expired|duplicate|draft|copy of|internal only|internal (?:posting|candidates?|applicants?)|not hiring|sample job)\b/i.test(j.title),
  'title with marks nobody reads': (j) => /&[a-z]{2,6};|&#|<\/?[a-z]|\\u|Ã|â€|\uFFFD|\{\{|\[\[|%20|_{2,}|\?\?/i.test(j.title),
  'place with marks nobody reads': (j) => /&[a-z]{2,6};|&#|<\/?[a-z]|\\|Ã|â€|\uFFFD|_|\?\?|^\d+$/i.test(j.place || j.location),
  'the title is the company or a place': (j) => !!j.title && (j.title.toLowerCase() === j.company.toLowerCase() || /^[A-Z][a-z]+(?: [A-Z][a-z]+)?, [A-Z]{2}$/.test(j.title)),
};

const lists = await Promise.all(LIST_FILES.map((file) => readList(flag('site', 'https://applypilot.kevinvtran.dev/'), file)));
const jobs = lists.flatMap((file) => decodeIndex(file)).filter((j) => j.country !== 'intl');
/** The same jobs for the same seed, others for another. */
const order = (id: string) => [...id].reduce((x, c) => (Math.imul(x, 31) + c.charCodeAt(0)) >>> 0, seed * 7919);
console.log(`## ${jobs.length} jobs`);
for (const [name, wrong] of Object.entries(CHECKS)) {
  const found = jobs.filter(wrong).sort((a, b) => order(a.id) - order(b.id));
  console.log(`## ${found.length} ${name}`);
  for (const j of found.slice(0, each))
    console.log(`##    ${j.title.slice(0, 90)} | ${j.company.slice(0, 30)} | ${wpOf(j)} ${kindsOf(j).join('+')} ${j.level} ${j.yearsMin ?? '-'}y | ${j.pay ? formatPay(j.pay, j.flags) : 'no pay'} | ${j.place || j.location} ${j.states.join(',')} | ${j.posted} ${j.id}`);
}
