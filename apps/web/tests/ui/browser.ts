/**
 * Shared browser helpers for the UI suite. Every page opened through `open` records page errors, console
 * errors and every request, so each test can end with `clean()`: no script error, nothing fetched from any
 * host but the site itself, and no job-board text ever ran as code.
 */
import { readFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
import { chromium, devices, firefox, webkit, type Browser, type BrowserContext, type BrowserContextOptions, type Page } from 'playwright';
import { afterEach, expect, inject } from 'vitest';

// Every context a test opens is closed after it, so long runs in Firefox/WebKit don't pile up pages.
const contexts = new Set<BrowserContext>();
afterEach(async () => {
  await Promise.all([...contexts].map((c) => c.close().catch(() => {})));
  contexts.clear();
});

/** The site under test: the live site when LIVE_URL is set (tests/live), else the fixture site. */
export const base = () => (process.env.LIVE_URL ?? inject('base')).replace(/\/$/, '');
export const engine = (process.env.UI_BROWSER ?? 'chromium') as 'chromium' | 'firefox' | 'webkit';

export function launch(): Promise<Browser> {
  if (engine === 'firefox') return firefox.launch();
  if (engine === 'webkit') return webkit.launch();
  return chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
}

/** Changes every job a page opens: `over` is laid on top of what the site has. */
export const changeJobs = (page: Page, over: () => Record<string, unknown>) =>
  page.route('**/d/*.gz', async (r) => {
    const res = await r.fetch();
    if (!res.ok()) return r.fulfill({ response: res });
    const pack = JSON.parse(gunzipSync(await res.body()).toString('utf8')) as Record<string, object>;
    await r.fulfill({ status: 200, contentType: 'application/gzip', body: gzipSync(JSON.stringify(Object.fromEntries(Object.entries(pack).map(([id, j]) => [id, { ...j, ...over() }])))) });
  });

/** Phone and desktop sizes the suite checks. Phone emulation is Chromium/WebKit only (Firefox has no isMobile). */
export const VIEWPORTS: Record<'desktop' | 'phone', BrowserContextOptions> = {
  desktop: { viewport: { width: 1280, height: 860 } },
  phone: engine === 'firefox' ? { viewport: { width: 390, height: 844 } } : { ...devices['iPhone 13'], defaultBrowserType: undefined } as BrowserContextOptions,
};

export interface Watched {
  page: Page;
  errors: string[];
  requests: string[];
  /** Asserts nothing went wrong on this page so far. */
  clean: () => Promise<void>;
}

/** Takes away what Safari got only in iOS 16.4: "(?<!…)" in patterns, and unpacking files (and some newer things). `UI_OLD=1` does so for every page of the suite. */
export const makeOld = (to: Page | BrowserContext, except = '') =>
  to.addInitScript((except) => {
    if (except && location.pathname.startsWith(except)) return;
    const Real = RegExp;
    const Old = function (p?: string | RegExp, f?: string) {
      if (typeof p === 'string' && /\(\?<[=!]/.test(p)) throw new SyntaxError('Invalid regular expression: invalid group specifier name');
      return new Real(p as string, f);
    };
    Old.prototype = Real.prototype;
    Object.setPrototypeOf(Old, Real);
    Object.assign(window, { RegExp: Old, DecompressionStream: undefined });
    // From Safari 18.4, 18 and 17.4: the PDF reader wants them.
    const steps = Object.getPrototypeOf(Object.getPrototypeOf([][Symbol.iterator]()));
    for (const k of Object.getOwnPropertyNames(steps)) if (k !== 'constructor') delete steps[k];
    for (const [from, k] of [[window, 'Iterator'], [URL, 'parse'], [ArrayBuffer.prototype, 'transferToFixedLength']] as const) delete (from as unknown as Record<string, unknown>)[k];
  }, except);

/** Opens a page in a fresh context (empty storage). `manualDialogs` leaves confirm/alert for the test to answer. */
export async function open(browser: Browser, path = '/', size: keyof typeof VIEWPORTS = 'desktop', opts: { manualDialogs?: boolean; openFilters?: boolean } = {}): Promise<Watched> {
  const context = await browser.newContext({ ...VIEWPORTS[size], acceptDownloads: true });
  contexts.add(context);
  // Filling forms on a phone needs a newer browser, and says so (ui/old-browser).
  if (process.env.UI_OLD) await makeOld(context, '/phone/');
  const page = await context.newPage();
  const errors: string[] = [];
  const requests: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    // Safari's words for a file of our own it was still loading when the test went to the next page: a file from the same
    // site has no access control to fail.
    if (/due to access control checks/.test(m.text()) && m.text().includes(base())) return;
    // The same in Firefox, reported by Playwright's own script (chrome://juggler), not by our page.
    if (/NS_BINDING_ABORTED/.test(m.text()) && m.text().includes('chrome://juggler/')) return;
    // A 404 for a closed job's file is expected; the page handles it.
    if (m.type() === 'error' && !/status of 404/.test(m.text())) errors.push(`console: ${m.text()}`);
  });
  page.on('request', (r) => requests.push(r.url()));
  if (!opts.manualDialogs) page.on('dialog', (d) => void d.accept());
  // The home page starts with the search box alone, and each filter is a menu that opens one at a time. Tests that only need
  // to reach a box get every menu open and laid out on the page; how the menus themselves work is in ui/filter-row.
  if (opts.openFilters !== false)
    await page.addInitScript(() =>
      document.addEventListener('DOMContentLoaded', () => {
        document.body.classList.remove('simple');
        const all = document.querySelectorAll<HTMLDetailsElement>('details.fgroup');
        const style = document.createElement('style');
        style.textContent = '.filters { flex-wrap: wrap !important; overflow: visible !important; margin: 12px 0 0 !important; } .fbtn { flex: 0 1 auto !important; max-width: 100%; } .fmenu { position: static !important; max-height: none !important; } .fshade { display: none !important; }';
        document.head.append(style);
        for (const d of all) {
          d.open = true;
          // The page closes menus on a press elsewhere, which would move everything below them mid-click.
          if (d.matches('.fbtn')) Object.defineProperty(d, 'open', { get: () => true, set: () => {} });
        }
      }),
    );
  if (path) await page.goto(base() + path);
  return {
    page,
    errors,
    requests,
    clean: async () => {
      expect(errors).toEqual([]);
      const site = base();
      expect(requests.filter((u) => !u.startsWith(site) && !u.startsWith('blob:') && !u.startsWith('data:'))).toEqual([]);
      expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
    },
  };
}

/**
 * Waits until the jobs page has loaded the full index (the count and first rows are built ahead of time, so a
 * number on screen proves nothing) and returns the count line's number.
 */
export async function listReady(page: Page): Promise<number> {
  // The live site's index comes over the internet, so it gets longer than the local fixture.
  await page.waitForSelector('body[data-ready="1"]', { state: 'attached', timeout: process.env.LIVE_URL ? 60_000 : undefined });
  return Number((await page.locator('#count strong').textContent())!.replace(/\D/g, ''));
}

const require = createRequire(import.meta.url);
// Read axe's source and run it with page.evaluate (below) rather than addScriptTag: the site's
// Content-Security-Policy forbids inline scripts, which would block an injected <script> tag.
const AXE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

/** Serious and critical accessibility problems on the page (WCAG 2.1 A/AA rules), as short strings. */
export async function a11y(page: Page): Promise<string[]> {
  // Judge the page at rest: half way through a fade-in every color is pale. Two seconds at most, for a paused one.
  await page.evaluate(() => {
    const ending = document.getAnimations().filter((a) => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime));
    return Promise.race([Promise.allSettled(ending.map((a) => a.finished)), new Promise((r) => setTimeout(r, 2000))]).then(() => undefined);
  });
  await page.evaluate(`(()=>{${AXE}})()`);
  const result = await page.evaluate(async () => {
    const axe = (window as unknown as { axe: { run: (ctx: unknown, opts: unknown) => Promise<{ violations: Array<{ id: string; impact: string; help: string; nodes: Array<{ target: string[] }> }> }> } }).axe;
    return axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
  });
  return result.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id} (${v.impact}): ${v.help} → ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')}`);
}

/** True when the page scrolls sideways (content wider than the screen), a common phone layout bug. */
// clientWidth, not innerWidth: with phone emulation innerWidth grows to fit wide content and hides the bug.
export const overflowsX = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);

/** A resume, as pasted text. Long enough to need trimming to one page. */
export const RESUME_TEXT = (() => {
  // Each line starts with its own word: a tailored resume never shows two lines in one job that start the same way.
  const verbs = ['Led', 'Gave', 'Ran', 'Took', 'Did', 'Owned', 'Handled', 'Managed'];
  const b = (n: number, w: string) => Array.from({ length: n }, (_, i) => `- ${verbs[i]} ${w} ${i + 1}: cared for ${3 + i} patients a shift and kept accurate records in Epic for every visit`).join('\n');
  return `Maria Lopez
Dallas, TX | maria@example.com | 214-555-0100
SUMMARY
ICU nurse with six years of bedside care in busy hospitals.
EXPERIENCE
Registered Nurse, ICU
Hope Hospital, Dallas, TX | Jan 2019 - Present
${b(8, 'ICU care')}
- Kept BLS and ACLS current and charted in Epic
Barista
Bean Cafe, Austin, TX | 2015 - 2018
${b(5, 'Customer care')}
SKILLS
BLS, Epic, ACLS
EDUCATION
Associate Degree in Nursing, Dallas College`;
})();

/** Adds the resume through the paste box and saves it. */
export async function addResume(page: Page, text = RESUME_TEXT) {
  await page.goto(`${base()}/resume/`);
  await page.click('summary:has-text("Paste")');
  await page.fill('#paste', text);
  await page.click('#use-text');
  await page.waitForSelector('#review');
  await page.click('text=Save and see matches');
  await page.waitForURL(/\/\?sort=match#near$/);
  // Leaving while the list still asks for its files is no fault, but Safari reports it as one.
  await listReady(page);
}
