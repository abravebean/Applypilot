/**
 * THROWAWAY (never merged): how Fill does on real, public application forms.
 *
 * For a few live jobs per job system (taken from the saved crawl state), it opens the public form in Chromium with the
 * built extension and a made-up person, cuts the page off from the network, presses "Fill with ApplyPilot" and writes
 * down what was filled, what was left and what the filler never saw. Rules it keeps:
 *   - robots.txt is asked first; a path it disallows is not opened.
 *   - From the moment the Fill button shows, every request of the page is refused, so nothing typed can reach anyone.
 *   - It never presses Submit, Next or Save, never signs in, never touches a CAPTCHA, attaches no file.
 *   - Native form submits are stopped in the page as a second guard.
 *   - One page at a time, a pause between pages, at most a few pages per site.
 *
 *   cd apps/extension && node scripts/live-forms.ts --state ../../.crawl-state --out /tmp/live [--per 2] [--systems a,b] [--urls u1,u2]
 */
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, type BrowserContext, type Frame, type Page } from 'playwright';
import { isAllowed, parseRobots } from '@applypilot/core/discovery/robots.ts';
import { formUrl } from '@applypilot/core/apply/form-url.ts';
import { FileStore, isLive } from '../../crawler/src/store.ts';
import { formLayout } from '../src/form-layout.ts';
import { nurseSetup } from '../tests/helpers.ts';

const args = process.argv.slice(2);
const flag = (name: string, fallback = '') => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? (args[i + 1] ?? fallback) : fallback;
};
const OUT = resolve(flag('out', '/tmp/live'));
const PER = Number(flag('per', '2'));
const SYSTEMS = flag('systems').split(',').filter(Boolean);
const EXTRA = flag('urls').split(',').filter(Boolean);
const SKIP = flag('skip').split(',').filter(Boolean);
const DEEP = flag('deep', 'first'); // first: the type/restore/auto checks on the first form of each system; all; none
const LAYOUT = flag('layout', 'missed'); // missed | all | none
const PICK = Number(flag('pick', '0')); // which boards of a system: changes the sample
const today = new Date().toISOString().slice(0, 10);
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
mkdirSync(OUT, { recursive: true });

const MOCK = process.env['MOCK_FORM'] ?? ''; // local try-out only: a fixture served at the address given
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- which forms
interface Target {
  system: string;
  url: string;
}

async function targets(): Promise<Target[]> {
  const out: Target[] = EXTRA.map((url) => ({ system: `extra:${new URL(url).hostname.split('.').slice(-2).join('.')}`, url }));
  const state = flag('state');
  if (!state) return out;
  const store = new FileStore(resolve(state));
  const bySystem = new Map<string, Target[]>();
  let n = 0;
  for await (const b of store.boards()) {
    n++;
    const ats = b.key.split(':')[0]!;
    if (SYSTEMS.length ? !SYSTEMS.includes(ats) : SKIP.includes(ats)) continue;
    const job = b.jobs.find((j) => j.country === 'us' && isLive(j, today) && /^https:/.test(j.url));
    if (!job) continue;
    const list = bySystem.get(ats) ?? [];
    list.push({ system: ats, url: job.url });
    bySystem.set(ats, list);
  }
  console.log(`crawl state: ${n} boards; systems with a live US job: ${[...bySystem].map(([k, v]) => `${k} ${v.length}`).join(', ')}`);
  for (const [, list] of bySystem) {
    // Spread over the list (boards are in name order), a different set for each --pick.
    const stepBy = Math.max(1, Math.floor(list.length / (PER + 1)));
    for (let i = 0; i < PER && i < list.length; i++) out.push(list[(stepBy * (i + 1) + PICK * 7) % list.length]!);
  }
  return out;
}

const robots = new Map<string, ReturnType<typeof parseRobots> | 'unreadable'>();
async function allowed(url: string): Promise<boolean> {
  const u = new URL(url);
  if (MOCK) return true;
  if (!robots.has(u.origin)) {
    try {
      const res = await fetch(`${u.origin}/robots.txt`, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(15_000) });
      // No robots.txt (404) allows everything; a refusal or server error is taken as "no".
      robots.set(u.origin, res.status === 404 ? { allow: [], disallow: [] } : res.ok ? parseRobots(await res.text()) : 'unreadable');
    } catch {
      robots.set(u.origin, 'unreadable');
    }
  }
  const rules = robots.get(u.origin)!;
  return rules !== 'unreadable' && isAllowed(rules, u.pathname + u.search);
}

// ---------------------------------------------------------------- what the page holds (runs in the page)
interface Row {
  label: string;
  kind: string;
  req: boolean;
  val: string;
  scanned: boolean;
  mark: string;
  probe: number;
}

function survey(): Row[] {
  const deep = (root: Document | ShadowRoot, out: Element[] = []): Element[] => {
    for (const e of root.querySelectorAll('*')) {
      if (e.tagName === 'APPLYPILOT-FILLER') continue;
      out.push(e);
      if (e.shadowRoot) deep(e.shadowRoot, out);
    }
    return out;
  };
  const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const seen = (e: Element) => e.getClientRects().length > 0;
  const near = (e: Element) => {
    for (let up: Element | null = e, i = 0; up && i < 4; up = up.parentElement, i++) if (seen(up)) return true;
    return false;
  };
  const labelOf = (e: Element): string => {
    const by = e.getAttribute('aria-labelledby');
    if (by) {
      const root = e.getRootNode() as Document | ShadowRoot;
      const t = by.split(/\s+/).map((id) => text(root.getElementById?.(id))).join(' ').trim();
      if (t) return t;
    }
    const aria = e.getAttribute('aria-label');
    if (aria) return aria;
    const own = (e as HTMLInputElement).labels?.[0];
    if (own && text(own)) return text(own);
    const group = e.closest('fieldset');
    if (group?.querySelector('legend') && text(group.querySelector('legend'))) return text(group.querySelector('legend'));
    for (let up = e.parentElement, i = 0; up && i < 5; up = up.parentElement, i++) {
      const l = up.querySelector('label, legend, [class*="label" i], [class*="question" i], h3, h4');
      if (l && text(l) && !l.contains(e)) return text(l);
    }
    return (e as HTMLInputElement).placeholder || (e as HTMLInputElement).name || e.id || '';
  };
  const rows: Row[] = [];
  const groups = new Set<string>();
  let n = 0;
  for (const e of deep(document)) {
    if (!e.matches('input, select, textarea, [role="combobox"], [role="listbox"], [role="radiogroup"], [contenteditable="true"], button[aria-haspopup]')) continue;
    const input = e as HTMLInputElement;
    const type = e.tagName === 'INPUT' ? input.type : e.tagName === 'SELECT' ? 'select' : e.tagName === 'TEXTAREA' ? 'textarea' : (e.getAttribute('role') ?? e.tagName.toLowerCase());
    if (['hidden', 'submit', 'button', 'image', 'reset', 'search', 'password'].includes(type)) continue;
    if (e.closest('header, footer, nav')) continue;
    const loose = ['radio', 'checkbox', 'file'].includes(type);
    if (loose ? !near(e) : !seen(e)) continue;
    if (e.tagName !== 'INPUT' && e.querySelector('input:not([type="hidden"]), select, textarea')) continue; // a wrapper of a real box
    let label = labelOf(e);
    let val = '';
    if (type === 'radio' || type === 'checkbox') {
      const root = e.getRootNode() as Document | ShadowRoot;
      const same = input.name ? [...root.querySelectorAll<HTMLInputElement>(`input[type="${type}"]`)].filter((o) => o.name === input.name) : [input];
      const key = `${type}:${input.name || n}`;
      if (same.length > 1) {
        if (groups.has(key)) continue;
        groups.add(key);
        const legend = text(e.closest('fieldset')?.querySelector('legend')) || text(e.closest('[role="group"], [role="radiogroup"]')?.querySelector('label, legend, [class*="label" i]'));
        label = legend || label;
        val = same.filter((o) => o.checked).map((o) => text(o.labels?.[0]) || o.value).join(' | ');
      } else val = input.checked ? 'checked' : '';
    } else if (type === 'select') val = text((e as unknown as HTMLSelectElement).selectedOptions[0]).replace(/^(select|choose|please select|--+).*$/i, '');
    else if (type === 'file') val = input.files?.length ? 'file' : '';
    else if ('value' in e && typeof input.value === 'string') val = input.value;
    else val = text(e).slice(0, 60);
    const holder = e.closest('[data-aab-id]') ?? (e.hasAttribute('data-aab-id') ? e : null);
    const marked = e.closest('[data-applypilot-mark]') ?? e.parentElement?.querySelector('[data-applypilot-mark]');
    const reqNear = (() => {
      for (let up: Element | null = e, i = 0; up && i < 4; up = up.parentElement, i++) {
        if (up.matches('[aria-required="true"], [required], .required, [class*="required" i]')) return true;
      }
      return false;
    })();
    e.setAttribute('data-probe', String(n));
    rows.push({
      label: label.slice(0, 140),
      kind: type,
      req: input.required === true || e.getAttribute('aria-required') === 'true' || /\*\s*$|\(required\)/i.test(label) || reqNear,
      val: val.slice(0, 80),
      scanned: holder !== null || (type !== 'radio' && type !== 'checkbox' ? false : e.closest('fieldset, [role="radiogroup"], [role="group"]')?.querySelector('[data-aab-id]') != null),
      mark: marked?.getAttribute('data-applypilot-mark') ?? '',
      probe: n++,
    });
  }
  return rows;
}

/** What the filler's own panel says. */
function panelOf(): { title: string; status: string; rows: string[]; text: string; button: string } | null {
  const host = document.querySelector('applypilot-filler');
  const root = host?.shadowRoot;
  if (!root) return null;
  for (const d of root.querySelectorAll('details')) d.open = true;
  const t = (e: Element | null) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
  return {
    title: t(root.querySelector('.panel h2')),
    status: t(root.querySelector('[role="status"]')),
    rows: [...root.querySelectorAll('.check-list li')].map((li) => `${t(li.querySelector('.icon'))} ${t(li.querySelector('.jump'))}`),
    text: (root.querySelector<HTMLElement>('.panel')?.innerText ?? '').replace(/\n{2,}/g, '\n').slice(0, 6000),
    button: [...root.querySelectorAll('.ap > button, .ap .row > button')].map((b) => t(b)).join(' | '),
  };
}

// ---------------------------------------------------------------- one form
interface Result {
  system: string;
  url: string;
  form?: string;
  outcome: string;
  panel?: ReturnType<typeof panelOf>;
  rows?: Row[];
  ms?: number;
  frames?: number;
  inFrame?: boolean;
  captcha?: boolean;
  typed?: { label: string; remembered: boolean; place: boolean };
  restore?: string;
  auto?: string;
  tags?: number;
  errors: string[];
}

const FILL = /Fill with ApplyPilot|Put back my answers/;
const APPLY = /^\s*(apply( now| today| here| online)?( for (this|the) (job|position|role))?( to this (job|position))?|i'?m interested|start (your )?application|apply manually|apply with(out)? (resume|an account)?|application)\s*$/i;

let sealed = false;

async function fillFrame(page: Page, ms: number): Promise<Frame | null> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    for (const f of page.frames()) {
      if (await f.locator('applypilot-filler').count().catch(() => 0)) return f;
    }
    await sleep(400);
  }
  return null;
}

/** Follows "Apply" to the form when the posting page has none. Only links and loose buttons: never a form's own button. */
async function toForm(ctx: BrowserContext, page: Page): Promise<{ page: Page; frame: Frame | null; hops: string[] }> {
  const hops: string[] = [];
  let frame = await fillFrame(page, 7000);
  for (let hop = 0; !frame && hop < 2; hop++) {
    const clicked = await (async () => {
      for (const f of page.frames()) {
        const els = f.locator('a, button, [role="button"], [role="tab"]').filter({ hasText: APPLY });
        const count = await els.count().catch(() => 0);
        for (let i = 0; i < Math.min(count, 12); i++) {
          const el = els.nth(i);
          if (!(await el.isVisible().catch(() => false))) continue;
          const safe = await el.evaluate((e) => {
            const inForm = e.closest('form');
            const fields = inForm ? inForm.querySelectorAll('input:not([type="hidden"]), select, textarea').length : 0;
            return fields < 2 && (e as HTMLButtonElement).type !== 'submit' ? (e.textContent ?? '').trim().slice(0, 40) : null;
          }).catch(() => null);
          if (!safe) continue;
          const popup = ctx.waitForEvent('page', { timeout: 4000 }).catch(() => null);
          await el.click({ timeout: 5000 }).catch(() => undefined);
          const opened = await popup;
          if (opened) {
            await opened.waitForLoadState('domcontentloaded').catch(() => undefined);
            page = opened;
          }
          return safe;
        }
      }
      return null;
    })();
    if (!clicked) break;
    hops.push(clicked);
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined);
    frame = await fillFrame(page, 7000);
  }
  return { page, frame, hops };
}

async function waitPanel(frame: Frame, ms: number): Promise<ReturnType<typeof panelOf>> {
  const until = Date.now() + ms;
  let last: ReturnType<typeof panelOf> = null;
  while (Date.now() < until) {
    last = await frame.evaluate(panelOf).catch(() => null);
    if (last?.title && !/^Filling/.test(last.title)) return last;
    await sleep(500);
  }
  return last;
}

const SENSITIVE = /ssn|social security|birth|salary|pay|compensation|password|linkedin|url|website|github|portfolio|phone|e-?mail|name|address|city|zip|postal|date|gender|race|veteran|disab/i;

async function open(ctx: BrowserContext, url: string): Promise<Page> {
  sealed = false;
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);
  return page;
}

async function one(ctx: BrowserContext, ext: Page, t: Target, deep: boolean, n: number): Promise<Result> {
  const r: Result = { system: t.system, url: t.url, outcome: 'error', errors: [] };
  const start = formUrl(t.url);
  if (!(await allowed(start))) return { ...r, outcome: 'robots say no' };
  await ext.evaluate(() => chrome.storage.local.remove(['remembered', 'places']));
  await ext.evaluate(() => chrome.storage.local.set({ prefs: { industries: [], dailyAlert: false, rememberAnswers: true, autoFillSites: [] } }));
  let page = await open(ctx, start);
  try {
    page.on('pageerror', (e) => r.errors.push(e.message.slice(0, 200)));
    const found = await toForm(ctx, page);
    page = found.page;
    r.form = page.url();
    if (found.hops.length) r.errors.push(`pressed: ${found.hops.join(' > ')}`);
    r.frames = page.frames().length;
    if (!found.frame) {
      const wall = await page.locator('input[type="password"]').count().catch(() => 0);
      r.outcome = wall ? 'no button (sign-in page)' : 'no button';
      r.rows = (await Promise.all(page.frames().map((f) => f.evaluate(survey).catch(() => [] as Row[])))).flat();
      writeFileSync(join(OUT, `${n}-layout.txt`), (await Promise.all(page.frames().map((f) => f.evaluate(formLayout).catch(() => '')))).join('\n----frame----\n'));
      await page.screenshot({ path: join(OUT, `${n}-nobutton.jpg`), type: 'jpeg', quality: 50, fullPage: true }).catch(() => undefined);
      return r;
    }
    const frame = found.frame;
    r.inFrame = frame !== page.mainFrame();
    sealed = true; // from here on the page reaches no one
    const began = Date.now();
    await frame.getByRole('button', { name: FILL }).first().click({ timeout: 10_000 });
    r.panel = await waitPanel(frame, 90_000);
    r.ms = Date.now() - began;
    await sleep(800);
    r.panel = (await frame.evaluate(panelOf).catch(() => null)) ?? r.panel;
    r.outcome = r.panel?.title || 'no panel';
    r.rows = await frame.evaluate(survey);
    r.tags = await frame.evaluate(() => document.querySelector('applypilot-filler')?.shadowRoot?.querySelectorAll('.tags > *').length ?? 0);
    r.captcha = (await page.locator('iframe[src*="recaptcha"], iframe[src*="hcaptcha"], .g-recaptcha, .h-captcha, .cf-turnstile').count()) > 0;
    writeFileSync(join(OUT, `${n}-layout.txt`), await frame.evaluate(formLayout).catch(() => ''));
    await page.screenshot({ path: join(OUT, `${n}-filled.jpg`), type: 'jpeg', quality: 55, fullPage: true }).catch(() => undefined);
    await page.screenshot({ path: join(OUT, `${n}-view.jpg`), type: 'jpeg', quality: 60 }).catch(() => undefined);
    if (!deep || !/^Ready for your review/.test(r.outcome)) return r;

    // Typed answers: are they remembered, and put back after the page closes?
    const target = r.rows.find((row) => row.mark === 'you' && ['text', 'textarea'].includes(row.kind) && !SENSITIVE.test(row.label));
    const formAt = page.url();
    if (!target) r.restore = 'no free-text question left for the person to try with';
    else {
      const words = 'Seven years on a busy unit.';
      const box = frame.locator(`[data-probe="${target.probe}"]`).first();
      await box.click({ timeout: 5000 }).catch(() => undefined);
      await box.pressSequentially(words, { delay: 15 }).catch((e: Error) => r.errors.push(`typing: ${e.message.slice(0, 120)}`));
      await page.keyboard.press('Tab');
      await sleep(2500);
      const kept = JSON.stringify(await ext.evaluate(() => chrome.storage.local.get(['remembered', 'places'])));
      const stored = (await ext.evaluate(() => chrome.storage.local.get(['remembered', 'places']))) as { remembered?: unknown; places?: unknown };
      r.typed = { label: target.label, remembered: JSON.stringify(stored.remembered ?? '').includes(words), place: JSON.stringify(stored.places ?? '').includes(words) };
      const after = await frame.evaluate(panelOf).catch(() => null);
      r.errors.push(`after typing: ${after?.status ?? ''} | mark now: ${(await frame.evaluate(survey)).find((x) => x.label === target.label)?.mark ?? '?'} | stored ${kept.length} bytes`);
      await page.close();
      await sleep(3000);
      // Open it again: "Put back my answers", with remembered answers out of the way.
      await ext.evaluate(() => chrome.storage.local.remove(['remembered']));
      page = await open(ctx, formAt);
      const again = await toForm(ctx, page);
      page = again.page;
      if (!again.frame) r.restore = 'no button on reopening';
      else {
        const label = (await again.frame.evaluate(panelOf))?.button ?? '';
        sealed = true;
        await again.frame.getByRole('button', { name: FILL }).first().click({ timeout: 10_000 });
        const p2 = await waitPanel(again.frame, 90_000);
        const back = (await again.frame.evaluate(survey)).find((x) => x.label === target.label);
        r.restore = `button "${label}"; value back: ${back?.val === words ? 'yes' : `no ("${back?.val ?? 'gone'}")`}; panel says put back: ${/Put back what you typed/.test(p2?.text ?? '') ? 'yes' : 'no'}`;
      }
    }
    await page.close();
    await sleep(3000);
    // Fill as soon as the form opens, on a site turned on.
    await ext.evaluate(() => chrome.storage.local.remove(['remembered', 'places']));
    const host = new URL(formAt).hostname;
    const sites = ['greenhouse.io', 'lever.co', 'ashbyhq.com', ...JSON.parse(readFileSync(resolve('dist/manifest.json'), 'utf8')).optional_host_permissions.map((o: string) => o.replace(/^https:\/\/(\*\.)?|\/\*$/g, ''))] as string[];
    const mine = sites.find((s) => host === s || host.endsWith(`.${s}`));
    if (!mine) r.auto = `not a site it can be turned on for (${host})`;
    else {
      await ext.evaluate((s) => chrome.storage.local.set({ prefs: { industries: [], dailyAlert: false, rememberAnswers: true, autoFillSites: [s] } }), mine);
      page = await open(ctx, formAt);
      const auto = await toForm(ctx, page);
      page = auto.page;
      if (!auto.frame) r.auto = 'no button';
      else {
        sealed = true;
        const first = await waitPanel(auto.frame, 6000);
        if (first?.title && /^Ready/.test(first.title)) r.auto = `filled without scrolling: ${first.status}`;
        else {
          await auto.frame.locator('[data-aab-id]').first().scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => undefined);
          const p3 = await waitPanel(auto.frame, 60_000);
          r.auto = p3?.title && /^Ready/.test(p3.title) ? `filled once seen: ${p3.status}` : `not filled (panel "${p3?.title ?? ''}", button "${p3?.button ?? ''}")`;
        }
      }
    }
    return r;
  } catch (e) {
    r.errors.push(`${(e as Error).message.slice(0, 300)}`);
    await page.screenshot({ path: join(OUT, `${n}-error.jpg`), type: 'jpeg', quality: 50 }).catch(() => undefined);
    return r;
  } finally {
    await page.close().catch(() => undefined);
    for (const p of ctx.pages()) if (p !== ext) await p.close().catch(() => undefined);
  }
}

// ---------------------------------------------------------------- report
function print(r: Result, n: number): void {
  const rows = r.rows ?? [];
  const req = rows.filter((x) => x.req);
  const got = (x: Row) => x.val !== '';
  console.log(`\n=== ${n} [${r.system}] ${r.url}${r.form && r.form !== r.url ? `\n    form: ${r.form}` : ''}`);
  console.log(`outcome: ${r.outcome}${r.ms ? ` in ${r.ms} ms` : ''}${r.inFrame ? ' (form in a frame)' : ''}${r.captcha ? ' (captcha on page)' : ''}`);
  if (r.panel) console.log(`panel: ${r.panel.status} | tags drawn: ${r.tags}`);
  console.log(`boxes: ${rows.length}, required ${req.length}: answered ${req.filter(got).length}, empty ${req.filter((x) => !got(x)).length}; never read by Fill: ${rows.filter((x) => !x.scanned).length}`);
  const line = (x: Row) => `  - [${x.kind}${x.req ? ' *' : ''}${x.mark ? ` ${x.mark}` : ''}] ${x.label}${x.val ? ` = ${x.val}` : ''}`;
  const unread = rows.filter((x) => !x.scanned);
  if (unread.length) console.log(`NEVER READ:\n${unread.map(line).join('\n')}`);
  const read = rows.filter((x) => x.scanned);
  if (read.length) console.log(`READ:\n${read.map(line).join('\n')}`);
  if (r.panel) console.log(`PANEL TEXT:\n${r.panel.text.split('\n').map((l) => `  | ${l}`).join('\n')}`);
  if (r.typed) console.log(`typed into "${r.typed.label}": remembered ${r.typed.remembered}, saved for putting back ${r.typed.place}`);
  if (r.restore) console.log(`restore: ${r.restore}`);
  if (r.auto) console.log(`auto: ${r.auto}`);
  if (r.errors.length) console.log(`notes: ${r.errors.join(' || ')}`);
  const missed = unread.length > 0 || r.outcome.startsWith('no button') || req.some((x) => !got(x));
  if (LAYOUT === 'all' || (LAYOUT === 'missed' && missed)) {
    try {
      const layout = readFileSync(join(OUT, `${n}-layout.txt`), 'utf8').split('\n');
      console.log(`LAYOUT (${layout.length} lines, first 260):\n${layout.slice(0, 260).join('\n')}`);
    } catch {
      // none saved
    }
  }
}

// ---------------------------------------------------------------- run
const list = await targets();
console.log(`forms to try: ${list.length}`);
// The built extension, with the filler on every https page (in the store build that takes the person's "Show the Fill button on job sites").
const DIST = join(mkdtempSync(join(tmpdir(), 'ap-live-')), 'dist');
cpSync(resolve('dist'), DIST, { recursive: true });
const manifest = JSON.parse(readFileSync(join(DIST, 'manifest.json'), 'utf8'));
manifest.content_scripts[0].matches = ['https://*/*'];
manifest.content_scripts[0].exclude_matches = ['https://applypilot.kevinvtran.dev/*'];
writeFileSync(join(DIST, 'manifest.json'), JSON.stringify(manifest));

const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'ap-live-profile-')), {
  ...(process.env['CHROME_PATH'] ? { executablePath: process.env['CHROME_PATH'] } : { channel: 'chromium' }),
  headless: true,
  viewport: { width: 1280, height: 900 },
  userAgent: UA,
  args: [`--disable-extensions-except=${DIST}`, `--load-extension=${DIST}`, ...(MOCK ? ['--no-proxy-server'] : [])],
});
await ctx.addInitScript(() => {
  // Second guard: a native form submit never leaves the page.
  window.addEventListener('submit', (e) => { e.preventDefault(); e.stopImmediatePropagation(); }, true);
  HTMLFormElement.prototype.submit = () => undefined;
  HTMLFormElement.prototype.requestSubmit = () => undefined;
});
await ctx.route('**/*', (route) => {
  const u = route.request().url();
  if (u.startsWith('chrome-extension://')) return route.continue();
  if (sealed || /^https:\/\/applypilot\.kevinvtran\.dev\//.test(u)) return route.abort();
  return route.continue();
});
if (MOCK) await ctx.route(EXTRA[0]!, (r) => r.fulfill({ contentType: 'text/html', body: readFileSync(MOCK, 'utf8').replace('<script src="_guard.js"></script>', '') }));
let [sw] = ctx.serviceWorkers();
sw ??= await ctx.waitForEvent('serviceworker');
const extId = new URL(sw.url()).host;
const ext = await ctx.newPage();
await ext.goto(`chrome-extension://${extId}/app.html`);
const base = await nurseSetup([]);
const setup = {
  ...base,
  contact: { ...base.contact, linkedin: 'https://www.linkedin.com/in/maria-lopez-rn-example' },
  location: { city: 'Denver', state: 'CO', street: '1200 Example St', zip: '80203' },
  answers: { ...base.answers, salaryUsd: 82000, hourlyUsd: 40, howDidYouHear: 'Company website', relativeAtCompany: false, drugScreenOk: true, boundByNonCompete: false, driversLicense: true, activeClearance: false, willingToTravel: true, textsOk: false, workedForThemBefore: false, essentialDutiesOk: true, reliableTransportation: true },
};
await ext.evaluate((s) => chrome.storage.local.set({ setup: s }), setup);
await ext.reload();
for (const p of ctx.pages()) if (p !== ext) await p.close().catch(() => undefined);

const results: Result[] = [];
const done = new Map<string, number>();
const lastAt = new Map<string, number>();
for (const [i, t] of list.entries()) {
  const host = new URL(t.url).hostname.split('.').slice(-2).join('.');
  const wait = (lastAt.get(host) ?? 0) + 8000 - Date.now();
  if (wait > 0) await sleep(wait);
  const nth = done.get(t.system) ?? 0;
  done.set(t.system, nth + 1);
  const r = await Promise.race([
    one(ctx, ext, t, DEEP === 'all' || (DEEP === 'first' && nth === 0), i),
    sleep(300_000).then((): Result => ({ system: t.system, url: t.url, outcome: 'took over 5 minutes', errors: [] })),
  ]);
  lastAt.set(host, Date.now());
  results.push(r);
  print(r, i);
}
writeFileSync(join(OUT, 'results.json'), JSON.stringify(results, null, 1));
console.log('\n=== SUMMARY');
for (const [i, r] of results.entries()) {
  const rows = r.rows ?? [];
  const req = rows.filter((x) => x.req);
  console.log(`${i} [${r.system}] ${r.outcome} | ${r.panel?.status ?? ''} | required ${req.filter((x) => x.val).length}/${req.length} | unread ${rows.filter((x) => !x.scanned).length} | ${new URL(r.url).hostname}`);
}
await ctx.close();
