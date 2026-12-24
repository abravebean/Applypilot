/**
 * Jobs whose board list has no description (BambooHR, Workday): the list and the job page must say so,
 * and matching must not claim to have read text it never had. Builds a small site with one such job.
 */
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
import { fitReport } from '../src/fit.ts';
import type { MatchProfile } from '../src/match.ts';
import { rowHtml } from '../src/render.ts';
import { decodeIndex, encodeIndex, FLAG, lacksText, type Job } from '../src/shared.ts';
import { launch } from './ui/browser.ts';

const today = new Date().toISOString().slice(0, 10);
let server: Server;
let browser: Browser;
let base = '';
let out = '';
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml' };

beforeAll(async () => {
  const state = await mkdtemp(join(tmpdir(), 'notext-state-'));
  out = await mkdtemp(join(tmpdir(), 'notext-out-'));
  const store = new FileStore(state);
  await store.init();
  const seed = { ats: 'greenhouse' as const, slug: 'bare', name: 'Bare Co Careers' };
  const mk = (id: string, title: string, description: string) => ({ sourceJobId: id, title, locations: ['Austin, TX'], description, url: `https://example.com/${id}`, postedAt: `${today}T00:00:00Z` });
  const postings = [mk('t1', 'QA Engineer', 'Requirements:\n- Playwright and SQL\n- 2+ years testing'), mk('t2', 'Test Engineer Python', '')];
  const { company, jobs } = indexPostings(seed, { postings }, null, today);
  await store.writeBoard({ key: 'greenhouse:bare', seed, company, lastRead: today, since: today, lastError: null, jobs });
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

const job = (over: Partial<Job> = {}): Job => ({
  id: 'abc1234defg567', title: 'Python Test Engineer', company: 'Acme', location: 'Dallas, TX', moreLocations: 0, states: ['TX'], country: 'us', workplace: 'onsite',
  field: 'engineering', level: 'mid', pay: null, posted: today, skills: ['python'], yearsMin: null, place: 'Dallas, TX', otherPlaces: [], ...over,
});
const profile: MatchProfile = { v: 1, titles: ['QA Engineer'], skillItems: ['Python', 'SQL'], skills: ['python', 'sql'], years: 2, states: [], remoteOk: true };

describe('jobs without a description', () => {
  it('the site shows the employer’s own name, not its job board’s', async () => {
    expect(JSON.parse(await readFile(join(out, 'data/index.json'), 'utf8')).companies).toEqual(['Bare Co']);
  });

  it('the flag survives the index and marks only description-less jobs', () => {
    const back = decodeIndex(JSON.parse(JSON.stringify(encodeIndex([job({ flags: FLAG.noText }), job({ id: 'other0000000000' })], today))));
    expect(lacksText(back[0]!)).toBe(true);
    expect(lacksText(back[1]!)).toBe(false);
  });

  it('the list row says the details are on the company page, only for such jobs', () => {
    expect(rowHtml(job({ flags: FLAG.noText }), today, '/')).toContain('Details on company page');
    expect(rowHtml(job(), today, '/')).not.toContain('Details on company page');
    const both = rowHtml(job({ flags: FLAG.ifWon | FLAG.commission }), today, '/');
    expect(both).toContain('Starts if a contract is won');
    expect(both).toContain('Commission only');
    expect(rowHtml(job({ flags: FLAG.unnamed }), today, '/')).toContain('Employer not named');
    expect(rowHtml(job({ flags: FLAG.notAllBase }), today, '/')).toContain('Not all base pay');
    expect(rowHtml(job({ flags: FLAG.checkFirst }), today, '/')).toContain('Worth checking first');
    expect(rowHtml(job(), today, '/')).not.toMatch(/contract is won|Commission only|not named|base pay/);
  });

  it('the fit report says only the title was checked, and does not say the posting asks for skills', () => {
    const r = fitReport(job(), null, profile);
    expect(r.gaps.join(' ')).toMatch(/haven’t read the posting/);
    expect(r.reasons.join(' ')).toContain('skills in the job title');
    expect(r.reasons.join(' ')).not.toMatch(/it asks for/);
    const read = fitReport(job(), 'Requirements: Python and SQL', profile);
    expect(read.gaps.join(' ')).not.toMatch(/haven’t read/);
  });

  it('the built index flags the empty job and not the one with text', async () => {
    const jobs = decodeIndex(JSON.parse(await readFile(join(out, 'data', 'index.json'), 'utf8')));
    expect(lacksText(jobs.find((j) => j.title === 'Test Engineer Python')!)).toBe(true);
    expect(lacksText(jobs.find((j) => j.title === 'QA Engineer')!)).toBe(false);
  });

  it('the list shows the note on that row only; its page is honest about it, with a resume added', async () => {
    const page = await browser.newPage();
    await page.addInitScript(() => {
      localStorage.setItem('ap.profile.v1', JSON.stringify({ v: 1, titles: ['QA Engineer'], skillItems: ['Python', 'SQL'], skills: ['python', 'sql'], years: 2, states: [], remoteOk: true }));
    });
    await page.goto(`${base}/?q=engineer`);
    await page.waitForSelector('body[data-ready="1"]');
    expect(await page.locator('.row-link', { hasText: 'Details on company page' }).count()).toBe(1);
    await page.locator('.row-link', { hasText: 'Test Engineer Python' }).click();
    await page.waitForSelector('.job-actions');
    const about = await page.locator('.job-body').textContent();
    expect(about).toContain('Full description on Bare Co’s page');
    expect(about).toContain('haven’t read the posting');
    expect(await page.locator('.job-body a', { hasText: 'Read the full posting' }).count()).toBe(1);
    expect(await page.locator('.desc').count()).toBe(0);
    // With a profile saved, the score is labelled as a title-only estimate.
    expect(await page.locator('.match-box').first().textContent()).toContain('Estimated from the job title alone');
    await page.close();
  }, 30_000);

  it('a job with text keeps its description and has no such note', async () => {
    const page = await browser.newPage();
    await page.goto(`${base}/?q=playwright`);
    await page.waitForSelector('body[data-ready="1"]');
    await page.locator('.row-link', { hasText: 'QA Engineer' }).first().click();
    await page.waitForSelector('.job-actions');
    expect(await page.locator('.desc').textContent()).toContain('Playwright');
    expect(await page.locator('.no-text').count()).toBe(0);
    await page.close();
  }, 30_000);
});
