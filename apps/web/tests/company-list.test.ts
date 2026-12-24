/** The companies page with more companies than it shows at once: the names arrive when someone looks for one. */
import { execFile } from 'node:child_process';
import { mkdtemp, readFile } from 'node:fs/promises';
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
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml' };
let server: Server;
let browser: Browser;
let base = '';
let offline = false;
const asked: string[] = [];

beforeAll(async () => {
  const state = await mkdtemp(join(tmpdir(), 'companies-state-'));
  const out = await mkdtemp(join(tmpdir(), 'companies-out-'));
  const store = new FileStore(state);
  await store.init();
  const board = async (slug: string, name: string, jobsHere: number) => {
    const seed = { ats: 'greenhouse' as const, slug, name };
    const postings = Array.from({ length: jobsHere }, (_, i) => ({ sourceJobId: `${slug}${i}`, title: `Clerk ${'ABC'[i]}`, locations: ['Austin, TX'], description: 'Filing and typing.', url: `https://example.com/${slug}${i}`, postedAt: `${today}T00:00:00Z` }));
    const { company, jobs } = indexPostings(seed, { postings }, null, today);
    await store.writeBoard({ key: `greenhouse:${slug}`, seed, company, lastRead: today, since: today, lastError: null, jobs });
  };
  for (let i = 0; i < 430; i++) await board(`shop${i}`, `Corner Shop ${String(i).padStart(3, '0')}`, 1);
  await board('macys', 'Zoë & Macy’s', 1);
  await board('big', 'Big Store', 3);
  await promisify(execFile)(process.execPath, [join(import.meta.dirname, '../src/build.ts'), '--state', state, '--out', out, '--today', today]);
  server = createServer(async (req, res) => {
    let path = decodeURIComponent(new URL(req.url!, 'http://x').pathname);
    if (path.endsWith('/')) path += 'index.html';
    asked.push(req.url!);
    try {
      if (offline && path === '/data/companies.json') throw new Error('offline');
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

describe('the companies page', () => {
  it('shows the largest first, finds any of them, and never says which one was typed', async () => {
    const page = await browser.newPage();
    await page.goto(`${base}/companies/`);
    const rows = page.locator('#company-list a');
    expect(await rows.count()).toBe(200);
    expect(await rows.first().textContent()).toContain('Big Store');
    asked.length = 0;
    await page.fill('#cq', 'zoe macys');
    await expect.poll(() => rows.count()).toBe(1);
    expect(await rows.first().textContent()).toContain('Zoë & Macy’s');
    expect(await page.locator('#cq-said').textContent()).toBe('1 company');
    expect(asked.filter((u) => !u.includes('/data/companies.json'))).toEqual([]);
    await page.fill('#cq', 'shop 4');
    await expect.poll(() => rows.count()).toBe(30); // 400 to 429
    await page.fill('#cq', 'nobody at all');
    await expect.poll(() => page.locator('#cq-said').textContent()).toBe('No company called “nobody at all” has jobs here now.');
    await page.fill('#cq', '');
    await expect.poll(() => rows.count()).toBe(200);
    await page.close();
  });
  it('shows more, 200 at a time, until all are there', async () => {
    const page = await browser.newPage();
    await page.goto(`${base}/companies/`);
    const rows = page.locator('#company-list a');
    await page.click('#more-companies');
    await expect.poll(() => rows.count()).toBe(400);
    expect(await page.evaluate(() => [...document.querySelectorAll('#company-list a')].indexOf(document.activeElement!))).toBe(200);
    await page.click('#more-companies');
    await expect.poll(() => rows.count()).toBe(432);
    expect(await page.locator('#more-companies').isVisible()).toBe(false);
    await page.close();
  });
  it('says so when the names can’t be loaded, and tries again on the next key', async () => {
    const page = await browser.newPage();
    await page.goto(`${base}/companies/`);
    offline = true;
    await page.fill('#cq', 'big');
    await expect.poll(() => page.locator('#cq-said').textContent()).toContain('Couldn’t load the companies');
    offline = false;
    await page.fill('#cq', 'big store');
    await expect.poll(() => page.locator('#company-list a').count()).toBe(1);
    await page.close();
  });
});
