/**
 * Site-wide checks on every page, at desktop and phone sizes: it loads without errors, has one h1 and a
 * title, every internal link works, nothing scrolls sideways on a phone, keyboard users can reach the main
 * controls, and there are no serious accessibility problems (axe-core, WCAG 2.1 AA rules).
 * Screenshots of every page go to $UI_SCREENS (CI uploads them) for a person to look over.
 */
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { a11y, addResume, base, engine, launch, listReady, open, overflowsX } from './browser.ts';

let browser: Browser;
beforeAll(async () => {
  browser = await launch();
});
afterAll(() => browser?.close());

const PAGES = ['/', '/job/?id=JOB', '/companies/', '/company/?name=Acme%20Software', '/resume/', '/saved/', '/answers/', '/lab/', '/about/', '/questions/', '/whats-new/', '/why/', '/extension/', '/claude/', '/feedback/', '/privacy/', '/terms/', '/bot/', '/browse/', '/es/', '/no-such-page/'];
const SCREENS = process.env.UI_SCREENS;

async function firstJobId(): Promise<string> {
  const { page } = await open(browser, '/?q=accountant');
  await listReady(page);
  const href = (await page.locator('.row-link').first().getAttribute('href'))!;
  await page.context().close();
  return new URL(href, base()).searchParams.get('id')!;
}

async function settle(page: import('playwright').Page, path: string) {
  if (path === '/') await listReady(page);
  if (path.startsWith('/job/')) await page.waitForSelector('.job-actions');
  if (path === '/resume/') await page.waitForSelector('#resume-root > *');
  // Its heading comes with the company's own file.
  if (path.startsWith('/company/')) await page.waitForSelector('#company h1');
}

describe('every page', () => {
  for (const size of ['desktop', 'phone'] as const) {
    it('the home page, the menu and the Companies page give the same number of companies', async () => {
    const { page, clean } = await open(browser, '/');
    const home = await page.locator('.lede strong').nth(1).textContent();
    expect(await page.locator('.top nav a[href$="companies/"] .n').textContent()).toBe(home);
    await page.goto(`${base()}/companies/`);
    expect((await page.locator('.lede').textContent())!.startsWith(`${home} companies`)).toBe(true);
    expect((await page.title()).startsWith(`${home} companies`)).toBe(true);
    await clean();
  });

  it(`loads cleanly at ${size} size, with one h1, a title, and no sideways scrolling`, async () => {
      const id = await firstJobId();
      if (SCREENS) await mkdir(SCREENS, { recursive: true });
      for (const p of PAGES) {
        const path = p.replace('JOB', id);
        const w = await open(browser, path, size);
        await settle(w.page, path);
        expect(await w.page.locator('h1').count(), path).toBe(1);
        expect((await w.page.title()).length, path).toBeGreaterThan(5);
        expect(await w.page.locator('html').getAttribute('lang'), path).toBe(path === '/es/' ? 'es' : 'en');
        expect(await overflowsX(w.page), `${path} scrolls sideways at ${size} size`).toBe(false);
        // One picture pixel per page pixel: WebKit refuses a picture over 32,767 pixels tall, which a phone's triple density reaches.
        if (SCREENS) await w.page.screenshot({ scale: 'css', path: join(SCREENS, `${engine}-${size}${p.replace('/job/?id=JOB', '/job').replace(/[^a-z0-9]+/gi, '-').replace(/-$/, '') || '-home'}.png`), fullPage: true });
        await w.clean();
        await w.page.context().close();
      }
    });
  }

  // One test per page, so a slow engine never runs into one long timeout.
  for (const p of PAGES) {
    it(`has no serious accessibility problems on ${p.replace('JOB', '<a job>')}, with and without a resume`, async () => {
      const path = p.replace('JOB', await firstJobId());
      const problems: string[] = [];
      const w = await open(browser, '');
      for (const withResume of [false, true]) {
        if (withResume) await addResume(w.page);
        await w.page.goto(base() + path);
        await settle(w.page, path);
        for (const v of await a11y(w.page)) problems.push(`${withResume ? 'with resume: ' : ''}${v}`);
      }
      expect(problems).toEqual([]);
    });
  }

  it('How it works: five steps first, long answers folded, the demo and case study last', async () => {
    const { page, clean } = await open(browser, '/about/');
    const img = page.locator('.demo img');
    await img.scrollIntoViewIfNeeded();
    // It loads only once it is near the screen.
    await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth), { timeout: 10_000 }).toBe(800);
    expect(await page.locator('.flow li').count()).toBe(5);
    // The long answers open one at a time.
    const matching = page.locator('details.more', { hasText: 'How matching works' });
    expect(await matching.locator('p').isVisible()).toBe(false);
    await matching.locator('summary').click();
    expect(await matching.locator('p').isVisible()).toBe(true);
    const caseStudy = page.locator('#case-study');
    for (const part of ['Problem.', 'Architecture.', 'Results.']) expect(await caseStudy.textContent()).toContain(part);
    // How we keep scams out: honest (no filter is perfect) and says how to report.
    expect(await page.locator('#scams').textContent()).toBe('How we keep scams out');
    expect(await page.locator('#scams ~ p').first().textContent()).toContain('We work hard to keep fake jobs off');
    expect(await page.locator('article').textContent()).toContain('No filter is perfect');
    await clean();
  });

  it('the jobs list says jobs are checked for scams and links to how', async () => {
    const { page, clean } = await open(browser, '/');
    const line = page.locator('.hero .trust-line');
    expect(await line.textContent()).toMatch(/Checked for scams\. Never pay to apply\./);
    expect(await line.locator('a[href$="about/#scams"]').count()).toBe(1);
    await clean();
  });

  it('the Help me search dialog has no serious accessibility problems', async () => {
    const { page } = await open(browser, '/');
    await listReady(page);
    await page.click('#guide-open');
    await page.waitForSelector('dialog#guide[open]');
    expect(await a11y(page)).toEqual([]);
  });

  it('every internal link on every page leads somewhere real', async () => {
    const id = await firstJobId();
    const w = await open(browser, '');
    const links = new Set<string>();
    for (const p of PAGES.slice(0, -1)) {
      const path = p.replace('JOB', id);
      await w.page.goto(base() + path);
      await settle(w.page, path);
      for (const href of await w.page.locator('a[href]').evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href))) {
        const u = new URL(href);
        if (u.origin === new URL(base()).origin) links.add(u.pathname);
      }
    }
    const broken: string[] = [];
    for (const path of links) {
      const res = await w.page.request.get(base() + path);
      if (res.status() !== 200) broken.push(`${path} → ${res.status()}`);
    }
    expect(links.size).toBeGreaterThan(8);
    expect(broken).toEqual([]);
  });

  it('a keyboard user can search, filter, open a job and save it without a mouse', async () => {
    const { page, clean } = await open(browser, '/');
    await listReady(page);
    await page.focus('#q');
    await page.keyboard.type('accountant');
    await page.keyboard.press('Enter');
    await expect.poll(() => page.locator('.row-link .title').allTextContents()).toEqual(['Staff Accountant']);
    // Tab from the search box reaches a job row eventually, and Enter opens it.
    // WebKit tabs to links only with Option held (a Safari setting); Chromium and Firefox with Tab alone.
    const TAB = engine === 'webkit' ? 'Alt+Tab' : 'Tab';
    let onRow = false;
    // (80 before the State group added its 51 boxes to the Tab order of the open groups.)
    for (let i = 0; i < 160 && !onRow; i++) {
      await page.keyboard.press(TAB);
      onRow = await page.evaluate(() => document.activeElement?.classList.contains('row-link') ?? false);
    }
    expect(onRow).toBe(true);
    await page.keyboard.press('Enter');
    await page.waitForSelector('.job-actions');
    await page.focus('[data-track=saved]');
    await page.keyboard.press('Enter');
    await expect.poll(() => page.locator('[data-track=saved]').getAttribute('aria-pressed')).toBe('true');
    // Focus is visible: the focused control draws an outline or ring.
    const ring = await page.evaluate(() => {
      const s = getComputedStyle(document.activeElement!);
      return s.outlineStyle !== 'none' || s.boxShadow !== 'none';
    });
    expect(ring).toBe(true);
    await clean();
  });

  it('on a phone, the main menu fits on screen at the top, the job fit report as a plain link', async () => {
    const { page, clean } = await open(browser, '/', 'phone');
    await listReady(page);
    const width = 360; // a small Android phone
    await page.setViewportSize({ width, height: 844 });
    for (const name of ['Jobs', 'Companies', 'My jobs', 'Job fit report', 'Feedback']) {
      const box = (await page.locator('header.top nav a', { hasText: name }).first().boundingBox())!;
      expect(box.y, name).toBeLessThan(140);
      expect(box.x, name).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, name).toBeLessThanOrEqual(width);
    }
    const lab = page.locator('header.top nav a.nav-lab');
    expect(await lab.evaluate((el) => getComputedStyle(el).backgroundImage)).toBe('none');
    // Search, then quick filters in one row to swipe, and the first job is still on the first screen.
    const tops = await page.locator('.qchip').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
    expect(tops.length).toBeGreaterThan(3); // five on purpose: the others are in the filter panel
    expect(new Set(tops).size).toBe(1);
    expect(await overflowsX(page)).toBe(false);
    expect((await page.locator('.row-link').first().boundingBox())!.y).toBeLessThan(page.viewportSize()!.height);
    await lab.click();
    await page.waitForURL(/\/lab\//);
    await clean();
  });

  it('on a phone, filters fold behind a button that opens and closes them', async () => {
    const { page, clean } = await open(browser, '/', 'phone');
    await listReady(page);
    const toggle = page.locator('#toggle-filters');
    expect(await toggle.isVisible()).toBe(true);
    expect(await page.locator('#filters').isVisible()).toBe(false);
    await toggle.click();
    expect(await toggle.getAttribute('aria-expanded')).toBe('true');
    expect(await page.locator('#filters').isVisible()).toBe(true);
    await page.locator('input[name="workplace"][value="remote"]').check();
    expect(await listReady(page)).toBeGreaterThan(0);
    // The sheet covers the list; "Show jobs" closes it.
    await page.click('#filters-done');
    expect(await page.locator('#filters').isVisible()).toBe(false);
    expect(await toggle.getAttribute('aria-expanded')).toBe('false');
    await clean();
  });

  it('the site works with no saved data allowed (private windows, storage turned off)', async () => {
    const w = await open(browser, '');
    await w.page.addInitScript(() => {
      const fail = () => {
        throw new DOMException('denied', 'SecurityError');
      };
      Object.defineProperty(window, 'localStorage', { get: fail });
    });
    await w.page.goto(`${base()}/`);
    expect(await listReady(w.page)).toBe(110);
    await w.page.goto(`${base()}/saved/`);
    await w.page.goto(`${base()}/resume/`);
    await w.page.waitForSelector('#pdf', { state: 'attached' });
    expect(w.errors).toEqual([]);
  });
});

describe('Spanish page', () => {
  it('its links and search lead to the jobs they name, with the count they promise', async () => {
    const w = await open(browser, '/');
    await w.page.click('footer a[hreflang=es]');
    expect(await w.page.locator('h1').textContent()).toBe('Busca trabajo en español');
    const links = await w.page.locator('.browse a').evaluateAll((as) => as.map((a) => [(a as HTMLAnchorElement).href, a.querySelector('.n')!.textContent!]));
    expect(links.length).toBeGreaterThan(3);
    for (const [href, n] of links.slice(0, 4)) {
      await w.page.goto(href!);
      expect(await listReady(w.page), href).toBe(Number(n!.replace(/,/g, '')));
    }
    await w.page.goto(`${base()}/es/`);
    // What English forms ask, folded by topic, in both languages.
    const topic = w.page.locator('details', { hasText: 'Preguntas legales' });
    await topic.locator('summary').click();
    await topic.getByText('Revisión de antecedentes').waitFor();
    expect(await topic.locator('dt').first().getAttribute('lang')).toBe('en');
    await w.page.fill('#es-q', 'almacén');
    await w.page.click('main button[type=submit]');
    await w.page.waitForURL(/q=almac/);
    expect(await listReady(w.page)).toBeGreaterThan(0);
    await w.clean();
  });
});

describe('site icon', () => {
  it('every page links one icon set, and the header shows the same one', async () => {
    const w = await open(browser, '');
    for (const p of PAGES.filter((x) => !x.includes('JOB'))) {
      await w.page.goto(base() + p);
      const hrefs = await w.page.locator('link[rel="icon"], link[rel="apple-touch-icon"]').evaluateAll((els) => els.map((e) => (e as HTMLLinkElement).href));
      expect(hrefs.map((h) => new URL(h).pathname.split('/').pop()), p).toEqual(['favicon.svg', 'favicon.ico', 'apple-touch-icon.png']);
    }
    // The header shows the tab icon's own file, so the two can never differ.
    const mark = w.page.locator('header .brand-mark');
    expect(await mark.evaluate((e) => (e as HTMLImageElement).src)).toBe(await w.page.locator('link[rel="icon"][type="image/svg+xml"]').evaluate((e) => (e as HTMLLinkElement).href));
    await expect.poll(() => mark.evaluate((e) => (e as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    // On a phone's home screen: a name, a start page and icons that exist.
    const manifest = await (await w.page.request.get(new URL((await w.page.locator('link[rel="manifest"]').getAttribute('href'))!, base()).href)).json();
    expect(manifest).toMatchObject({ short_name: 'ApplyPilot', display: 'standalone', start_url: './' });
    for (const i of manifest.icons) expect((await w.page.request.get(`${base()}/${i.src}`)).status(), i.src).toBe(200);
    for (const s of manifest.shortcuts) expect((await w.page.request.get(`${base()}/${s.url}`)).status(), s.url).toBe(200);
    for (const [f, type] of [['favicon.ico', /icon/], ['apple-touch-icon.png', /png/]] as const) {
      const res = await w.page.request.get(`${base()}/${f}`);
      expect(res.status(), f).toBe(200);
      expect(res.headers()['content-type'], f).toMatch(type);
    }
    await w.clean();
  });

  it('the privacy page names both companies that see requests', async () => {
    const { page, clean } = await open(browser, '/privacy/');
    const text = await page.locator('main, article').first().textContent();
    expect(text).toContain('Cloudflare');
    expect(text).toContain('GitHub Pages');
    await clean();
  });

  it('the privacy page says what the extension stores, every place it sends requests, and what a job page learns', async () => {
    const { page, clean } = await open(browser, '/privacy/');
    const text = (await page.locator('#extension + p').textContent()) ?? '';
    for (const words of ['on your computer only', 'reads no company', 'tells the page it is installed', 'only a status message', 'Delete all my data', 'that job\'s own page on the same site', 'swaps in your own file', 'saves a copy of the answers', 'each copy has a Delete button']) {
      expect(text).toContain(words);
    }
    await clean();
  });

  it('a shared link has a title and a description for its preview card', async () => {
    const { page, clean } = await open(browser, '/');
    const og = (p: string) => page.locator(`meta[property="og:${p}"]`).getAttribute('content');
    expect(await og('title')).toBe(await page.title());
    expect(await og('description')).toBe(await page.locator('meta[name=description]').getAttribute('content'));
    await clean();
  });

  it('the feedback form is linked from the header and posts by email, with no outside script, and the privacy page says so', async () => {
    const { page, clean } = await open(browser, '/');
    await page.locator('header nav a', { hasText: 'Feedback' }).click();
    await page.waitForURL(/\/feedback\/$/);
    const form = page.locator('form.feedback');
    expect(await form.getAttribute('action')).toMatch(/^https:\/\/formsubmit\.co\/[0-9a-f]{32}$/); // the alias, never an email address
    expect(await form.getAttribute('method')).toBe('POST');
    expect(await page.locator('#fb-msg').getAttribute('required')).not.toBeNull();
    expect(await page.locator('script[src*="formsubmit"]').count()).toBe(0);
    await page.goto(`${base()}/privacy/`);
    expect((await page.locator('#feedback + p').textContent()) ?? '').toContain('FormSubmit');
    await clean();
  });

  it('feedback thanks you at once, says "Sent" only when it is, and falls back to the plain form post', async () => {
    for (const works of [true, false]) {
      const { page } = await open(browser, '/feedback/', 'phone');
      let answer = () => {};
      const held = new Promise<void>((r) => (answer = r));
      let sent: Record<string, string> = {};
      let posts = 0;
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
      await page.route('https://formsubmit.co/**', async (route) => {
        const q = route.request();
        if (q.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
        if (!q.url().includes('/ajax/')) {
          posts++;
          return route.fulfill({ contentType: 'text/html', body: 'plain post' });
        }
        sent = q.postDataJSON() as Record<string, string>;
        await held;
        return route.fulfill({ headers: cors, contentType: 'application/json', body: JSON.stringify({ success: String(works) }) });
      });
      await page.fill('#fb-msg', 'The menu is great');
      await page.click('form.feedback button');
      expect(await page.locator('#fb-done').isVisible()).toBe(true); // before the service has answered
      expect(await page.locator('#fb-status').textContent()).not.toContain('Sent');
      answer();
      if (works) await expect.poll(() => page.locator('#fb-status').textContent()).toContain('Sent');
      else await expect.poll(() => page.locator('body').textContent()).toBe('plain post');
      expect(sent['message']).toBe('The menu is great');
      expect(posts).toBe(works ? 0 : 1);
    }
  });
});
