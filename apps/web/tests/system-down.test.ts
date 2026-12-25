/**
 * A job system that is offline (Gem, Dec 24, 2026): its jobs leave every list, their own pages say why Apply doesn't
 * work, and a saved one is not called closed. Builds a small site with one such job.
 */
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { promisify } from 'node:util';
import { indexPostings } from '@applypilot/crawler/src/crawl.ts';
import { FileStore } from '@applypilot/crawler/src/store.ts';
import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { launch } from './ui/browser.ts';

const today = new Date().toISOString().slice(0, 10);
let server: Server;
let browser: Browser;
let base = '';
let out = '';
let gemJob = '';
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml' };

beforeAll(async () => {
  const state = await mkdtemp(join(tmpdir(), 'down-state-'));
  out = await mkdtemp(join(tmpdir(), 'down-out-'));
  const store = new FileStore(state);
  await store.init();
  for (const [ats, slug, name, host] of [['greenhouse', 'upco', 'Up Co', 'example.com'], ['gem', 'downco', 'Down Co', 'jobs.gem.com/downco']] as const) {
    const seed = { ats, slug, name };
    const { company, jobs } = indexPostings(seed, { postings: [{ sourceJobId: 'j1', title: 'QA Engineer', locations: ['Austin, TX'], description: `You test the ${name} app with Playwright and SQL, and write up what you find for the team.`, url: `https://${host}/j1`, postedAt: `${today}T00:00:00Z` }] }, null, today);
    if (ats === 'gem') gemJob = jobs[0]!.id;
    await store.writeBoard({ key: `${ats}:${slug}`, seed, company, lastRead: today, since: today, lastError: null, jobs });
  }
  await writeFile(join(state, 'down.json'), '["gem"]');
  await promisify(execFile)(process.execPath, [join(import.meta.dirname, '../src/build.ts'), '--state', state, '--out', out, '--today', today]);
  server = createServer(async (req, res) => {
    let path = decodeURIComponent(new URL(req.url!, 'http://x').pathname);
    if (path.endsWith('/')) path += 'index.html';
    try {
      res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(await readFile(join(out, path)));
    } catch {
      res.writeHead(404).end('not found');
    }
  });
  await new Promise<void>((r) => server.listen(0, r));
  base = `http://localhost:${(server.address() as { port: number }).port}`;
  browser = await launch();
}, 60_000);

afterAll(async () => {
  await browser?.close();
  server?.close();
});

describe('jobs on a system that is offline', () => {
  it('are in no list', async () => {
    expect(JSON.parse(await readFile(join(out, 'data/index.json'), 'utf8')).companies).toEqual(['Up Co']);
    expect(JSON.parse(await readFile(join(out, 'data/stats.json'), 'utf8')).jobs).toBe(1);
  });

  it('keep their page, which says why Apply does not work', async () => {
    const page = await browser.newPage();
    await page.goto(`${base}/job/?id=${gemJob}`);
    await page.waitForSelector('#apply');
    expect(await page.locator('#down').textContent()).toMatch(/^Apply may not open right now\. The system Down Co takes applications on is offline/);
    await page.close();
  });

  it('are not called closed in My jobs', async () => {
    const page = await browser.newPage();
    await page.goto(`${base}/saved/`);
    await page.evaluate(([id, day]) => localStorage.setItem('ap.tracked.v1', JSON.stringify({ [id!]: { state: 'saved', day, job: { id, title: 'QA Engineer', company: 'Down Co', location: 'Austin, TX', url: 'https://jobs.gem.com/downco/j1' } } })), [gemJob, today]);
    await page.reload();
    expect(await page.locator('.gone').textContent()).toBe('Its application site is offline right now. Try again in a few days.');
    await page.close();
  });
});
