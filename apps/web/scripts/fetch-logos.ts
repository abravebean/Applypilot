/**
 * Saves each company's logo as its own job board shows it (Greenhouse, Lever, Ashby), so the jobs list can show
 * real logos served from this site: a visitor's browser never asks a third party for them.
 *
 *   node apps/web/scripts/fetch-logos.ts --state .crawl-state [--minutes 10]
 *
 * Results live in <state>/logos/ (logos.json + image files) and are reused: a company is looked up once, and a
 * board with no logo is tried again after 30 days. Stops at the time budget; the next run carries on.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { FileStore, isLive } from '@applypilot/crawler/src/store.ts';
import { smallLogo } from '../src/logo-pack.ts';
import { Robots } from '@applypilot/core/discovery/robots.ts';

export interface LogoEntry {
  /** File name under logos/, or null when the board shows none. */
  file: string | null;
  /** yyyy-mm-dd of the last look. */
  checked: string;
}

/** Largest logo kept as is when it can't be shrunk; larger downloads are refused outright. */
const MAX_BYTES = 300_000;
const MAX_DOWNLOAD = 5_000_000;
const RETRY_DAYS = 30;
const TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };

/** A 64-pixel PNG thumbnail via ImageMagick when it is installed (the deploy installs it), else null. */
export function shrink(body: Buffer): Buffer | null {
  for (const tool of ['magick', 'convert']) {
    const r = spawnSync(tool, ['-', '-resize', '64x64>', '-strip', 'png:-'], { input: body, maxBuffer: 2_000_000 });
    if (r.status === 0 && r.stdout.length) return r.stdout;
  }
  return null;
}

/** A 48-pixel copy of a saved logo for the one file that holds them all, unless there is one. */
export function saveSmall(dir: string, file: string): boolean {
  const to = join(dir, smallLogo(file));
  if (existsSync(to)) return true;
  if (!existsSync(join(dir, file))) return false;
  for (const tool of ['magick', 'convert']) {
    const r = spawnSync(tool, ['-', '-resize', '48x48>', '-strip', '-quality', '75', 'webp:-'], { input: readFileSync(join(dir, file)), maxBuffer: 2_000_000 });
    if (r.status === 0 && r.stdout.length) {
      writeFileSync(to, r.stdout);
      return true;
    }
  }
  return false;
}

/** Image type from the file's first bytes, for hosts that label every file application/octet-stream. */
export function sniff(b: Buffer): string | undefined {
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  if (b.subarray(0, 4).toString('latin1') === 'GIF8') return 'gif';
  return undefined;
}

/**
 * One board with a logo page for each company with a job on the site. A board at a time: keeping every job's text at
 * once took over 4 GB and ended the step.
 */
export async function boardOfCompany(store: FileStore, today: string): Promise<Map<string, string>> {
  const boards = new Map<string, string>();
  for await (const b of store.boards()) {
    if (!boardPage(b.key)) continue;
    for (const j of b.jobs) if (!boards.has(j.company) && isLive(j, today)) boards.set(j.company, j.board);
  }
  return boards;
}

/** The board page that shows the company's logo, or null for systems without one. */
export function boardPage(board: string): string | null {
  const [ats, slug] = board.split(':');
  if (!slug) return null;
  const s = encodeURIComponent(slug);
  if (ats === 'greenhouse') return `https://job-boards.greenhouse.io/${s}`;
  if (ats === 'lever') return `https://jobs.lever.co/${s}`;
  if (ats === 'ashby') return `https://jobs.ashbyhq.com/${s}`;
  return null;
}

/** The logo address in a board page: Ashby's square logo, else the first <img> labelled as a logo (not the ATS's own). */
export function logoUrl(html: string, page: string): string | null {
  const ashby = /"logoSquareImageUrl"\s*:\s*"([^"]+)"/.exec(html);
  if (ashby) return ashby[1]!.replace(/\\u002F/g, '/');
  for (const tag of html.match(/<img\b[^>]*>/gi) ?? []) {
    const alt = /\balt="([^"]*)"/i.exec(tag)?.[1] ?? '';
    const src = /\bsrc="([^"]+)"/i.exec(tag)?.[1];
    if (!src || !/logo/i.test(alt) || /^(lever|greenhouse|ashby)\b/i.test(alt)) continue;
    try {
      const u = new URL(src.replace(/&amp;/g, '&'), page);
      if (u.protocol === 'https:') return u.href;
    } catch {
      // not a usable address: try the next image
    }
  }
  return null;
}

const daysBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;

async function main() {
  const args = process.argv.slice(2);
  const flag = (n: string, d: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1]! : d);
  const stateDir = flag('state', '.crawl-state');
  const deadline = Date.now() + Number(flag('minutes', '10')) * 60_000;
  const today = new Date().toISOString().slice(0, 10);
  const dir = join(stateDir, 'logos');
  mkdirSync(dir, { recursive: true });
  const indexPath = join(dir, 'logos.json');
  const known: Record<string, LogoEntry> = existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, 'utf8')) : {};

  let smaller = 0;
  for (const e of Object.values(known)) if (e.file && saveSmall(dir, e.file)) smaller++;
  console.log(`logos: ${smaller} with a small copy`);

  const store = new FileStore(stateDir);
  const boards = await boardOfCompany(store, today);
  const todo = [...boards].filter(([c]) => !known[c] || (!known[c]!.file && daysBetween(known[c]!.checked, today) >= RETRY_DAYS));
  console.log(`logos: ${Object.values(known).filter((e) => e.file).length} saved, ${todo.length} to look up`);

  const site = (process.env.SITE_URL ?? '').replace(/\/$/, '');
  const http = new PoliteHttp({ userAgent: `Mozilla/5.0 (compatible; ApplyPilotBot/0.1; +${site}/bot/)`, minIntervalMs: 350, timeoutMs: 15_000, retries: 1, groups: [{ hostSuffix: 'job-boards.greenhouse.io', minIntervalMs: 10_000 }] });
  // The same robots.txt rules as the crawler, from the same saved answers.
  const robots = new Robots(await store.readRobots(), today, async (url) => {
    try {
      const res = await http.request(url, { headers: { Accept: 'text/plain' } });
      return { status: res.status, text: await res.text() };
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (typeof status === 'number') return { status, text: '' };
      throw err;
    }
  });
  // Each board system is its own lane, so the three run side by side.
  const lanes = new Map<string, Array<[string, string]>>();
  for (const t of todo) {
    const ats = t[1].split(':')[0]!;
    lanes.set(ats, [...(lanes.get(ats) ?? []), t]);
  }
  let saved = 0;
  await Promise.all(
    [...lanes.values()].map(async (lane) => {
      for (const [company, board] of lane) {
        if (Date.now() > deadline) return;
        const page = boardPage(board)!;
        try {
          if (!(await robots.allows(page))) continue;
          const src = logoUrl(await (await http.request(page, { headers: { Accept: 'text/html' } })).text(), page);
          let file: string | null = null;
          if (src && (await robots.allows(src))) {
            const res = await http.request(src, { headers: { Accept: 'image/*' } });
            const raw = Buffer.from(await res.arrayBuffer());
            const type = TYPES[(res.headers.get('content-type') ?? '').split(';')[0]!.trim()] ?? sniff(raw);
            const small = type && raw.length <= MAX_DOWNLOAD ? shrink(raw) : null;
            const body = small ?? raw;
            const ext = small ? 'png' : type;
            // SVG is skipped on purpose: it can carry script.
            if (ext && body.length > 0 && body.length <= MAX_BYTES) {
              file = `${createHash('sha256').update(company).digest('hex').slice(0, 16)}.${ext}`;
              writeFileSync(join(dir, file), body);
              rmSync(join(dir, smallLogo(file)), { force: true });
              saveSmall(dir, file);
              saved++;
            }
          }
          known[company] = { file, checked: today };
        } catch (err) {
          console.log(`logos: ${company}: ${(err as Error).message}`);
          const status = (err as { status?: number }).status;
          // Asked to slow down: the rest of this system waits for the next run.
          if (status === 429) return;
          // No page there, or not for us: look again in a month. Any other failure says nothing about the logo.
          if (status === 404 || status === 403 || status === 410) known[company] = { file: null, checked: today };
        }
      }
    }),
  );
  writeFileSync(indexPath, JSON.stringify(known));
  console.log(`logos: ${saved} new, ${Object.values(known).filter((e) => e.file).length} in all`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
