/**
 * node src/cli.ts crawl --state <dir> [--budget-min 40] [--seeds seeds/companies.json] [--only <ats>]
 * Reads public job boards politely and saves one file per board under <dir>/boards.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { networkErrorText, PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { crawl } from './crawl.ts';
import { CRAWL_RATE_GROUPS } from './rates.ts';
import { Robots, BOT_TOKEN } from './robots.ts';
import { FileStore, readExclusions } from './store.ts';
import type { Seed } from './types.ts';

const args = process.argv.slice(2);
const flag = (name: string, fallback?: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};

if (args[0] !== 'crawl') {
  console.error('usage: node src/cli.ts crawl --state <dir> [--budget-min 40] [--seeds <file>] [--only <ats>]');
  process.exit(2);
}

/** Where the bot page lives, so anyone seeing our requests can find out who we are and how to opt out. */
function siteUrl(): string {
  if (process.env.SITE_URL) return process.env.SITE_URL;
  const [owner, repo] = (process.env.GITHUB_REPOSITORY ?? 'abravebean/applypilot').split('/');
  // Pages paths are case-sensitive: the repository name keeps its case.
  return `https://${owner!.toLowerCase()}.github.io/${repo}`;
}
const userAgent = `Mozilla/5.0 (compatible; ApplyPilotBot/0.1; +${siteUrl().replace(/\/$/, '')}/bot/)`;
const stateDir = flag('state', 'data/state')!;
const budgetMin = Number(flag('budget-min', '40'));
const seedsFile = flag('seeds', new URL('../seeds/companies.json', import.meta.url).pathname)!;
const only = flag('only');

const store = new FileStore(stateDir);
await store.init();
let seeds = JSON.parse(await readFile(seedsFile, 'utf8')) as Seed[];
if (only) seeds = seeds.filter((s) => s.ats === only);
// SmartRecruiters' robots.txt allows only LinkedIn's crawler, so its boards are not read at all.
const NOT_READ = new Set(['smartrecruiters']);
seeds = seeds.filter((s) => !NOT_READ.has(s.ats));

// Request lanes per provider live in rates.ts (Workday shares one slow lane; Workable, Recruitee, BambooHR,
// Breezy and Personio go one request a second). BambooHR, Workable, Teamtailor, JazzHR, Gem, Hireology, Paylocity, Oracle and iSolved also rest 10 minutes once if they still say 429.
const groups = CRAWL_RATE_GROUPS;
const http = new PoliteHttp({
  userAgent,
  minIntervalMs: 350,
  groups,
  timeoutMs: 30_000,
  retries: 2,
  cooldown: { buckets: ['bamboohr.com', 'apply.workable.com', 'teamtailor.com', 'applytojob.com', 'api.gem.com', 'api.hireology.com', 'recruiting.paylocity.com', 'oraclecloud.com', 'isolvedhire.com', 'applicantpro.com'], waitMs: 10 * 60_000 },
});
const robotsHttp = new PoliteHttp({ userAgent, minIntervalMs: 350, groups, timeoutMs: 15_000, retries: 1 });
/** What robots.txt fetches returned, per provider, so a skipped provider says why in the log. */
const robotsOutcomes = new Map<string, Map<string, number>>();
const noteRobots = (url: string, outcome: string) => {
  const host = new URL(url).host;
  const key = /myworkday(jobs|site)\.com$/.test(host) ? 'myworkdayjobs.com' : host;
  const m = robotsOutcomes.get(key) ?? new Map<string, number>();
  m.set(outcome, (m.get(outcome) ?? 0) + 1);
  robotsOutcomes.set(key, m);
};
const robots = new Robots(await store.readRobots(), new Date().toISOString().slice(0, 10), async (url) => {
  try {
    const res = await robotsHttp.request(url, { headers: { Accept: 'text/plain' } });
    noteRobots(url, String(res.status));
    return { status: res.status, text: await res.text() };
  } catch (err) {
    const status = (err as { status?: number }).status;
    noteRobots(url, typeof status === 'number' ? String(status) : `network: ${networkErrorText(err).slice(0, 60)}`);
    if (typeof status === 'number') return { status, text: '' };
    throw err;
  }
});

console.log(`${seeds.length} boards; budget ${budgetMin} min; user agent token ${BOT_TOKEN}`);
const report = await crawl({
  seeds,
  store,
  http,
  robots,
  now: new Date(),
  budgetMs: budgetMin * 60_000,
  workersPerHost: { 'boards-api.greenhouse.io': 2, 'api.lever.co': 2, 'api.ashbyhq.com': 2 },
  log: (l) => console.log(l),
  exclusions: await readExclusions(new URL('../seeds/excluded.json', import.meta.url).pathname),
});
for (const [host, m] of robotsOutcomes) console.log(`robots.txt ${host}: ${[...m].map(([k, n]) => `${k} ×${n}`).join(', ')}`);
if (report.rateLimited.length) console.log(`rate-limited this run: ${report.rateLimited.join(', ')}`);
await store.writeRobots(robots.snapshot());
await writeFile(`${stateDir}/last-crawl.json`, JSON.stringify(report, null, 2));
