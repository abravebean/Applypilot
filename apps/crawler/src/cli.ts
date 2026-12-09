/**
 * node src/cli.ts crawl --state <dir> [--budget-min 40] [--seeds seeds/companies.json] [--only <ats>]
 * Reads public job boards politely and saves one file per board under <dir>/boards.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { crawl } from './crawl.ts';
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
  return `https://${owner!.toLowerCase()}.github.io/${repo!.toLowerCase()}`;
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

// Shared public APIs: at most ~3 requests a second each; every Workday career site shares one edge,
// so all of Workday together (robots.txt included) gets one request a second.
const groups = [
  { hostSuffix: 'myworkdayjobs.com', minIntervalMs: 1000 },
  { hostSuffix: 'myworkdaysite.com', minIntervalMs: 1000 },
];
const http = new PoliteHttp({
  userAgent,
  minIntervalMs: 350,
  groups,
  timeoutMs: 30_000,
  retries: 2,
});
const robotsHttp = new PoliteHttp({ userAgent, minIntervalMs: 350, groups, timeoutMs: 15_000, retries: 1 });
const robots = new Robots(await store.readRobots(), new Date().toISOString().slice(0, 10), async (url) => {
  try {
    const res = await robotsHttp.request(url, { headers: { Accept: 'text/plain' } });
    return { status: res.status, text: await res.text() };
  } catch (err) {
    const status = (err as { status?: number }).status;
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
await store.writeRobots(robots.snapshot());
await writeFile(`${stateDir}/last-crawl.json`, JSON.stringify(report, null, 2));
