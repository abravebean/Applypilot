/**
 * Builds a small site from crawler state that includes hostile job-board text, serves it, and drives it in
 * Chrome: no script or handler from a job board may ever run, and the main flows must work.
 */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, mkdtemp } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { promisify } from 'node:util';
import { indexPostings } from '@applypilot/crawler/src/crawl.ts';
import { FileStore } from '@applypilot/crawler/src/store.ts';
import type { Browser } from 'playwright';
import { launch } from './ui/browser.ts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const today = new Date().toISOString().slice(0, 10);
const EVIL = `<img src=x onerror="window.__pwned=1"><script>window.__pwned=1</script>`;
let server: Server;
let browser: Browser;
let base = '';
/** Every file asked of the server, as the server saw it: engines differ in what they report as a request. */
const served: string[] = [];
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml' };

beforeAll(async () => {
  const state = await mkdtemp(join(tmpdir(), 'web-state-'));
  const out = await mkdtemp(join(tmpdir(), 'web-out-'));
  const store = new FileStore(state);
  await store.init();
  const seed = { ats: 'greenhouse' as const, slug: 'evil', name: `Evil ${EVIL} Co` };
  const postings = [
    { sourceJobId: '1', title: `Registered Nurse ${EVIL}`, locations: [`Dallas, TX ${EVIL}`], description: `Requirements:\n- BLS ${EVIL}\nPay: $40 - $55 per hour`, url: 'javascript:window.__pwned=1', postedAt: `${today}T00:00:00Z` },
    { sourceJobId: 'c1', title: 'Registered Nurse, Cleared Unit', locations: ['Austin, TX'], description: `Requirements:\n- BLS, Epic and Python\n- Active Secret clearance required ${EVIL}\n- We are unable to sponsor visas for this role.`, url: 'https://example.com/c1', postedAt: `${today}T00:00:00Z` },
    ...Array.from({ length: 120 }, (_, i) => ({ sourceJobId: `n${i}`, title: i % 2 ? `Registered Nurse - ICU ${i}` : `Software Engineer ${i}`, locations: ['Austin, TX'], description: 'Requirements: BLS, Epic', url: `https://example.com/${i}`, postedAt: `${today}T00:00:00Z` })),
  ];
  const { company, jobs } = indexPostings(seed, { postings }, null, today);
  // The crawler now replaces off-board links; state written before that (or edited by hand) can still hold one, and the site must neutralize it.
  jobs[0]!.url = 'javascript:window.__pwned=1';
  await store.writeBoard({ key: 'greenhouse:evil', seed, company, lastRead: today, since: today, lastError: null, jobs });
  await promisify(execFile)(process.execPath, [join(import.meta.dirname, '../src/build.ts'), '--state', state, '--out', out, '--today', today]);
  server = createServer(async (req, res) => {
    let path = decodeURIComponent(new URL(req.url!, 'http://x').pathname);
    served.push(path);
    if (path.endsWith('/')) path += 'index.html';
    try {
      const body = await readFile(join(out, path));
      res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body);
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

describe('jobs site in a browser', () => {
  it('job-board text never runs as code on any page', async () => {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(`${base}/?q=nurse`);
    await page.waitForFunction(() => document.querySelector('#count')?.textContent?.includes('jobs'));
    const evilRow = page.locator('.row-link', { hasText: 'onerror' }).first();
    expect(await evilRow.count()).toBe(1);
    await evilRow.click();
    await page.waitForSelector('.job-actions');
    expect(await page.locator('.job-actions a.btn.solid').getAttribute('href')).toBe('#');
    await page.click('[data-track=saved]');
    await page.goto(`${base}/saved/`);
    await page.goto(`${base}/companies/`);
    expect(await page.evaluate(() => (window as { __pwned?: number }).__pwned)).toBeUndefined();
    expect(await page.locator('img[src=x], body script:not([src]):not([type])').count()).toBeLessThanOrEqual(1); // the companies page's own filter script
    expect(errors).toEqual([]);
  }, 30_000);

  it('role and city landing pages are static, listed on the browse page and link back to the filters', async () => {
    const res = await fetch(`${base}/jobs/registered-nurse/austin-tx/`);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('<h1>Registered Nurse jobs in Austin, TX</h1>');
    expect(html).toContain('href="/?role=Registered+Nurse&amp;place=Austin%2C+TX&amp;sort=new"');
    expect(html).not.toContain('__pwned=1"');
    const role = await (await fetch(`${base}/jobs/registered-nurse/`)).text();
    expect(role).toContain('href="/jobs/registered-nurse/austin-tx/"');
    expect(await (await fetch(`${base}/browse/`)).text()).toContain('href="/jobs/registered-nurse/"');
  });

  it('a page names every script file it starts with, so they load together and not one after another', async () => {
    for (const path of ['/', '/saved/', '/company/', '/job/']) {
      const html = await (await fetch(`${base}${path}`)).text();
      const named = [...html.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((m) => m[1]!).sort();
      const needed = new Set<string>();
      const follow = async (url: string) => {
        const js = await (await fetch(new URL(url, base))).text();
        for (const m of js.matchAll(/(?:^|[;}\n])(?:import|export)\s*(?:[^;"'()]*?from\s*)?"(\.\/[^"]+)"/g)) {
          const file = `/assets/${m[1]!.slice(2)}`;
          if (needed.has(file)) continue;
          needed.add(file);
          await follow(file);
        }
      };
      for (const m of html.matchAll(/<script type="module" src="([^"]+)"/g)) await follow(m[1]!);
      expect(needed.size).toBeGreaterThan(1);
      expect(named).toEqual([...needed].sort());
    }
  });

  it('a job page asks for its facts first, and only once', async () => {
    const page = await browser.newPage();
    await page.goto(`${base}/?q=icu`);
    const href = (await page.locator('.row-link').first().getAttribute('href'))!;
    served.length = 0;
    await page.goto(new URL(href, base).href);
    await page.waitForSelector('.job-actions');
    expect(served.filter((p) => p.startsWith('/d/'))).toHaveLength(1);
    await page.goto(`${base}/company/?name=${encodeURIComponent(`Evil ${EVIL} Co`)}`);
    await page.waitForLoadState('networkidle');
    expect(served.filter((p) => p.startsWith('/c/'))).toHaveLength(1);
    await page.close();
  });

  it('the home page asks for the newest jobs once', async () => {
    const page = await browser.newPage();
    served.length = 0;
    await page.goto(`${base}/`);
    await page.waitForSelector('body[data-ready="1"]');
    await page.waitForLoadState('networkidle');
    expect(served.filter((p) => p === '/data/list.js')).toHaveLength(1);
    // Its three inline scripts (light or dark, the list, which parts to show), all named by its security policy: any other would not run.
    const html = await (await fetch(`${base}/`)).text();
    const inline = [...html.matchAll(/<script>([^<]*)<\/script>/g)].map((m) => m[1]!);
    expect(inline).toHaveLength(3);
    for (const script of inline) expect(html).toContain(`'sha256-${createHash('sha256').update(script).digest('base64')}'`);
    await page.close();
  });

  it('saved jobs download as a CSV that opens in Excel', async () => {
    const page = await browser.newPage();
    await page.goto(`${base}/?q=icu`);
    await page.locator('.row-link').first().click();
    await page.waitForSelector('.job-actions');
    const title = (await page.locator('h1').first().textContent())!.trim();
    await page.click('[data-track=applied]');
    await page.goto(`${base}/saved/`);
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-export]')]);
    expect(download.suggestedFilename()).toMatch(/^applypilot-jobs-\d{4}-\d{2}-\d{2}\.csv$/);
    const csv = await readFile((await download.path())!, 'utf8');
    const [header, row] = csv.split('\r\n');
    expect(header).toBe('\uFEFFStatus,Date,Title,Company,Location,Apply link,ApplyPilot page,Applied on');
    expect(row!.startsWith(`Applied,${today},${title},`)).toBe(true); // fixture titles have no comma or quote
    expect(row).toContain(`${base}/job/?id=`);
    // The day they applied has its own column, so it stays when the job moves on to an interview.
    expect(row!.endsWith(`,${today}`)).toBe(true);
  }, 30_000);

  it('search, filters and sort live in the URL', async () => {
    const page = await browser.newPage();
    await page.goto(`${base}/`);
    await page.waitForFunction(() => document.querySelector('#count')?.textContent?.includes('jobs'));
    await page.getByLabel('Search jobs').fill('icu');
    await page.getByRole('button', { name: 'Search', exact: true }).click(); // the filters come with the search
    await page.locator('details[data-group=more] > summary').click();
    await page.locator('details[data-group=field] > summary').click();
    await page.locator('#filters input[name=field][value=healthcare]').check();
    await page.selectOption('#sort', 'new');
    await page.waitForFunction(() => location.search.includes('sort=new'));
    expect(page.url()).toContain('q=icu');
    expect(page.url()).toContain('field=healthcare');
    expect(await page.locator('#count').textContent()).toContain('60');
    await page.reload();
    await page.waitForFunction(() => document.querySelector('#count')?.textContent?.includes('60'));
    expect(await page.locator('#q').inputValue()).toBe('icu');
  }, 30_000);

  it('resume matching stays in the browser and ranks the right jobs first', async () => {
    const page = await browser.newPage();
    const requests: string[] = [];
    page.on('request', (r) => requests.push(r.url()));
    await page.goto(`${base}/resume/`);
    await page.click('summary');
    await page.fill('#paste', 'Maria Lopez\nmaria@example.com\nEXPERIENCE\nRegistered Nurse, ICU\nHope Hospital, Dallas, TX | Jan 2019 - Present\n- Cared for 4-6 ICU patients per shift\nSKILLS\nBLS, Epic, ACLS');
    await page.click('#use-text');
    await page.waitForSelector('#review');
    await page.click('text=Save and see matches');
    await page.goto(`${base}/?sort=rel`);
    await page.waitForFunction(() => document.querySelector('.row-link .match'));
    expect(await page.locator('.row-link .title').first().textContent()).toContain('Nurse');
    const stored = await page.evaluate(() => localStorage.getItem('ap.profile.v1') ?? '');
    expect(stored).not.toMatch(/maria|example\.com/i);
    // Nothing left the page except the site's own files.
    expect(requests.every((u) => u.startsWith(base))).toBe(true);
    // The list made no per-job requests that would reveal which jobs fit this resume.
    expect(requests.filter((u) => u.includes('/d/'))).toEqual([]);
  }, 30_000);

  it('tailors a one-page resume on a job page, in the browser, from the resume\'s own lines', async () => {
    const page = await browser.newPage({ acceptDownloads: true });
    const requests: string[] = [];
    page.on('request', (r) => requests.push(r.url()));
    await page.goto(`${base}/resume/`);
    await page.click('summary');
    await page.fill(
      '#paste',
      'Maria Lopez\nDallas, TX | maria@example.com | 214-555-0100\nSUMMARY\nICU nurse with six years of bedside care.\nEXPERIENCE\nRegistered Nurse, ICU\nHope Hospital, Dallas, TX | Jan 2019 - Present\n- Cared for 4-6 ICU patients per shift\n- Kept BLS and ACLS current and charted in Epic\nBarista\nBean Cafe, Austin, TX\n- Opened the store at 5am\nSKILLS\nBLS, Epic, ACLS',
    );
    await page.click('#use-text');
    await page.waitForSelector('#review');
    // The barista role had no dates: the page asks for them instead of inventing any.
    await page.fill('input[name="start-1"]', '2015-06');
    await page.fill('input[name="end-1"]', '2018-12');
    await page.click('text=Save and see matches');
    await page.waitForURL(/\/\?sort=match#near$/);
    await page.goto(`${base}/?sort=rel`);
    await page.waitForFunction(() => document.querySelector('.row-link .match'));
    await page.locator('.row-link').first().click();
    await page.waitForSelector('#tailor');
    await page.click('#tailor');
    const link = page.locator('#resume-pdf');
    await link.waitFor();
    expect(await link.getAttribute('download')).toMatch(/^Maria_Lopez_Resume\.pdf$/);
    const [download] = await Promise.all([page.waitForEvent('download'), link.click()]);
    const pdf = await readFile((await download.path())!);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    const shown = await page.locator('.tailored').textContent();
    // Fit reasons and gaps, worked out in this browser.
    expect(await page.locator('.fit-lines').textContent()).toMatch(/\d+ of \d+ skills match/);
    // A posting with a clearance and no sponsorship: quoted, and compared with the resume.
    await page.goto(`${base}/?q=cleared`);
    await page.locator('.row-link').first().click();
    await page.waitForSelector('#checks-h');
    const checks = (await page.locator('.checks').textContent())!;
    expect(checks).toContain('Asks for a security clearance');
    expect(checks).toContain('Active Secret clearance required');
    expect(checks).toContain('Your resume doesn’t mention one.');
    expect(checks).toContain('won’t sponsor a work visa');
    expect(await page.locator('.fit-lines').textContent()).toContain('python');
    expect(shown).toContain('Kept BLS and ACLS current and charted in Epic');
    expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
    expect(requests.every((u) => u.startsWith(base))).toBe(true);
    // "Delete my data" removes the stored resume too.
    page.on('dialog', (d) => void d.accept());
    await page.goto(`${base}/resume/`);
    await page.click('#delete');
    expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('ap.')))).toEqual([]);
  }, 45_000);
});
