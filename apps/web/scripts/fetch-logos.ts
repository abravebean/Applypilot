/**
 * Saves each company's logo as its own job board shows it, so the site can show real logos served from here: a
 * visitor's browser never asks a third party for them.
 *
 *   node apps/web/scripts/fetch-logos.ts --state .crawl-state [--minutes 30]
 *
 * Results live in <state>/logos/ (logos.json + image files) and are reused: a company is looked up once, and a
 * board with no logo is tried again after 30 days. Stops at the time budget; the next run carries on. The companies
 * with the most jobs go first.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { NO_NAME } from '@applypilot/crawler/src/company.ts';
import { CRAWL_RATE_GROUPS } from '@applypilot/crawler/src/rates.ts';
import { FileStore, isLive } from '@applypilot/crawler/src/store.ts';
import type { Seed } from '@applypilot/crawler/src/types.ts';
import { Robots } from '@applypilot/core/discovery/robots.ts';

export interface LogoEntry {
  /** File name under logos/, or null when the board shows none. */
  file: string | null;
  /** yyyy-mm-dd of the last look. */
  checked: string;
}

const MAX_DOWNLOAD = 5_000_000;
const RETRY_DAYS = 30;

/** Employers whose own logo place holds something else (a banner, a photo, a row of badges). They show their initials. */
const NOT_A_LOGO = new Set([
  'Aceable', 'Bfsaulhotels', 'Bridgewater Associates', 'Cloudinary', 'Garner Health', 'Neuron7', 'Oci', 'PagerDuty', 'Ramp', 'Skillcloud HCM Solutions',
  'Syska Hennessy Group', 'Tinder', 'Twilio', 'Zinovo',
]);
/** Taken from an employer's own page before December 28, 2026, when any picture there labelled "logo" would do: a Facebook sign, an award. */
const LOOK_AGAIN = new Set(['Aura', 'Axon', 'Neros Technologies', 'Orion Global Solutions', 'Relay', 'Ridgeline', 'SoFi', 'Toast', 'Trace3', 'Wheely']);

/** Drops the saved pictures that are known to be something else. Returns their files, to be removed. */
export function dropWrong(known: Record<string, LogoEntry>): string[] {
  const files: string[] = [];
  for (const [company, e] of Object.entries(known)) {
    const never = NOT_A_LOGO.has(company);
    if (!never && !(LOOK_AGAIN.has(company) && e.checked < '2026-12-28')) continue;
    if (e.file) files.push(e.file);
    if (never) e.file = null;
    else delete known[company];
  }
  return files;
}

const TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };

function convert(body: Buffer, args: string[]): Buffer | null {
  for (const tool of ['magick', 'convert']) {
    const r = spawnSync(tool, ['-[0]', '-background', 'white', '-flatten', ...args], { input: body, maxBuffer: 2_000_000, timeout: 20_000 });
    if (r.status === 0 && r.stdout.length) return r.stdout;
  }
  return null;
}

/**
 * A 64-pixel WebP of about 1 KB on white, without the empty edge around it; null when it can't be read, or when nothing
 * of it shows on white (a logo made for a dark header). ImageMagick does the work: the crawl installs it.
 */
export function shrink(body: Buffer): Buffer | null {
  const contrast = Number(convert(body, ['-resize', '64x64>', '-format', '%[fx:standard_deviation]', 'info:'])?.toString());
  if (!(contrast > 0.02)) return null;
  return convert(body, ['-fuzz', '3%', '-trim', '+repage', '-resize', '64x64>', '-strip', '-quality', '70', 'webp:-']);
}

/** Image type from the file's first bytes, for hosts that label every file application/octet-stream. */
export function sniff(b: Buffer): string | undefined {
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  if (b.subarray(0, 4).toString('latin1') === 'GIF8') return 'gif';
  return undefined;
}

export interface LogoBoard {
  board: string;
  seed: Seed;
  /** One of its jobs on the employer's own site: the page to read where the system has no page for the whole board. */
  job: string;
}

/**
 * One board with a logo page for each company with a job on the site, those with the most jobs in the US or remote first. A board at a
 * time: keeping every job's text at once took over 4 GB and ended the step.
 */
export async function boardOfCompany(store: FileStore, today: string): Promise<Map<string, LogoBoard>> {
  const boards = new Map<string, LogoBoard & { jobs: number }>();
  for await (const b of store.boards()) {
    for (const j of b.jobs) {
      if (!isLive(j, today) || j.company === NO_NAME) continue;
      const known = boards.get(j.company);
      const here = j.country === 'intl' ? 0 : 1;
      if (known) known.jobs += here;
      else if (boardPage(b.seed, j.url)) boards.set(j.company, { board: b.key, seed: b.seed, job: j.url, jobs: here });
    }
  }
  return new Map([...boards].sort((a, b) => b[1].jobs - a[1].jobs).map(([c, { board, seed, job }]) => [c, { board, seed, job }]));
}

/** The page that shows the company's logo, or null for systems without one. `job` is one of its jobs' pages. */
export function boardPage(seed: Seed, job = ''): string | null {
  if (!seed.slug) return null;
  const s = encodeURIComponent(seed.slug);
  switch (seed.ats) {
    case 'greenhouse':
      return `https://job-boards.greenhouse.io/${s}`;
    case 'lever':
      return `https://jobs.lever.co/${s}`;
    case 'ashby':
      return `https://jobs.ashbyhq.com/${s}`;
    case 'bamboohr':
      return `https://${s}.bamboohr.com/careers/company-info`;
    case 'paylocity':
      return `https://recruiting.paylocity.com/recruiting/jobs/All/${s}`;
    case 'hireology':
      return `https://careers.hireology.com/${s}`;
    case 'recruitee':
      return `https://${s}.recruitee.com/`;
    case 'teamtailor':
      return `https://${s}.teamtailor.com/`;
    case 'personio':
      return `https://${seed.host ?? `${s}.jobs.personio.de`}/`;
    case 'breezy':
      return `https://${s}.breezy.hr/`;
    case 'jazzhr':
      return `https://${s}.applytojob.com/apply`;
    // One big employer each: any job's page has the logo.
    case 'oracle':
    case 'site':
      return job.startsWith('https://') ? job : null;
    default:
      return null;
  }
}

/** Where each system puts the employer's logo in its page. The first group is the address, as written there. */
const MARKS: Partial<Record<Seed['ats'], RegExp>> = {
  ashby: /"logoSquareImageUrl"\s*:\s*("[^"]+")/,
  bamboohr: /"logoUrl"\s*:\s*("[^"]+\/logos\\?\/[^"]+")/,
  paylocity: /"LogoUrl"\s*:\s*("[^"]*GetLogoFileById[^"]*")/,
  hireology: /<img\b[^>]*\bsrc="([^"]*\/api\/branding-logo\/[^"]+)"/i,
  recruitee: /<img\b[^>]*navigation-logo-image[^>]*\bsrc="([^"]+)"/i,
  teamtailor: /<img\b[^>]*\bsrc="([^"]*\/logotype-v\d+\/[^"]+)"/i,
  personio: /<img\b[^>]*\bsrc="([^"]+)"[^>]*Header_logoImage/i,
  oracle: /<meta\b[^>]*property="og:image"[^>]*content="([^"]*logo[^"]*)"/i,
};

/** On an employer's own page: the sign of a social network, an award, or a partner's or customer's logo. */
const SOMEBODY_ELSES = /(?<![a-z])(?:facebook|twitter|linked-?in|instagram|you-?tube|tik-?tok|glassdoor|indeed|app[ _-]?store|google[ _-]?play|awards?|badges?|best[ _-](?:places?|compan(?:y|ies)|employers?)|great[ _-]place|top[ _-](?:\d+|workplaces?)|certified|partners?[ _-]logos?|(?:customer|client)s?[ _-]logos?)(?![a-z])/i;

/** The logo's address in a page, or null. A system without a mark of its own: the first <img> labelled as a logo. */
export function logoUrl(html: string, page: string, ats?: Seed['ats']): string | null {
  const full = (src: string): string | null => {
    try {
      const u = new URL(src.replace(/&amp;/g, '&'), page);
      return u.protocol === 'https:' ? u.href : null;
    } catch {
      return null;
    }
  };
  const mark = ats && MARKS[ats];
  if (mark) {
    const found = mark.exec(html)?.[1];
    if (!found) return null;
    try {
      return full(found.startsWith('"') ? (JSON.parse(found) as string) : found);
    } catch {
      return null;
    }
  }
  const images = html.match(/<img\b[^>]*>/gi) ?? [];
  // Breezy: the company's picture is the first of the page, named after it. A page without one starts with none.
  if (ats === 'breezy') {
    const src = /\bsrc="(https:\/\/breezy-gallery[^"]+)"/i.exec(images[0] ?? '')?.[1];
    return src ? full(src) : null;
  }
  for (const tag of images) {
    const alt = /\balt="([^"]*)"/i.exec(tag)?.[1] ?? '';
    const src = /\bsrc="([^"]+)"/i.exec(tag)?.[1];
    if (!src || !/logo/i.test(alt) || /^(lever|greenhouse|ashby|jazzhr)\b/i.test(alt)) continue;
    if (ats === 'site' && SOMEBODY_ELSES.test(`${alt} ${/\bclass="([^"]*)"/i.exec(tag)?.[1] ?? ''} ${src.split('/').at(-1)}`)) continue;
    const at = full(src);
    if (at) return at;
  }
  return null;
}

const daysBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;

async function main() {
  const args = process.argv.slice(2);
  const flag = (n: string, d: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1]! : d);
  const stateDir = flag('state', '.crawl-state');
  const today = new Date().toISOString().slice(0, 10);
  const dir = join(stateDir, 'logos');
  mkdirSync(dir, { recursive: true });
  const indexPath = join(dir, 'logos.json');
  const known: Record<string, LogoEntry> = existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, 'utf8')) : {};

  const wrong = dropWrong(known);
  if (wrong.length) writeFileSync(indexPath, JSON.stringify(known));
  for (const file of wrong) rmSync(join(dir, file), { force: true });
  // Logos kept as PNG before December 27, 2026: the same picture in a quarter of the room.
  let remade = 0;
  for (const e of Object.values(known)) {
    if (!e.file || e.file.endsWith('.webp') || !existsSync(join(dir, e.file))) continue;
    const small = shrink(readFileSync(join(dir, e.file)));
    rmSync(join(dir, e.file));
    if (small) writeFileSync(join(dir, e.file.replace(/\w+$/, 'webp')), small);
    e.file = small ? e.file.replace(/\w+$/, 'webp') : null;
    remade++;
  }
  if (remade) writeFileSync(indexPath, JSON.stringify(known));
  console.log(`logos: ${remade} made smaller`);

  const store = new FileStore(stateDir);
  const boards = await boardOfCompany(store, today);
  const todo = [...boards].filter(([c]) => !NOT_A_LOGO.has(c) && (!known[c] || (!known[c]!.file && daysBetween(known[c]!.checked, today) >= RETRY_DAYS)));
  console.log(`logos: ${Object.values(known).filter((e) => e.file).length} saved, ${todo.length} to look up`);

  // From here: reading every board first takes minutes of its own.
  const deadline = Date.now() + Number(flag('minutes', '30')) * 60_000;
  const site = (process.env.SITE_URL ?? '').replace(/\/$/, '');
  const http = new PoliteHttp({ userAgent: `Mozilla/5.0 (compatible; ApplyPilotBot/0.1; +${site}/bot/)`, minIntervalMs: 350, timeoutMs: 15_000, retries: 1, groups: [{ hostSuffix: 'job-boards.greenhouse.io', minIntervalMs: 10_000 }, { hostSuffix: 'careers.hireology.com', minIntervalMs: 1000 }, ...CRAWL_RATE_GROUPS] });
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
  // Each board system is its own lane, so they run side by side.
  const lanes = new Map<string, Array<[string, LogoBoard]>>();
  for (const t of todo) {
    const { ats } = t[1].seed;
    lanes.set(ats, [...(lanes.get(ats) ?? []), t]);
  }
  let saved = 0;
  await Promise.all(
    [...lanes.values()].map(async (lane) => {
      for (const [company, board] of lane) {
        if (Date.now() > deadline) return;
        const page = boardPage(board.seed, board.job)!;
        try {
          if (!(await robots.allows(page))) continue;
          const answer = await http.request(page, { headers: { Accept: '*/*' } });
          // A board that sends visitors on to the employer's own site: "logo" there may be a customer's.
          const moved = board.seed.ats !== 'site' && !MARKS[board.seed.ats] && new URL(answer.url || page).host !== new URL(page).host;
          const src = moved ? null : logoUrl(await answer.text(), answer.url || page, board.seed.ats);
          let file: string | null = null;
          if (src && (await robots.allows(src))) {
            const res = await http.request(src, { headers: { Accept: 'image/*' } });
            const raw = Buffer.from(await res.arrayBuffer());
            const type = TYPES[(res.headers.get('content-type') ?? '').split(';')[0]!.trim()] ?? sniff(raw);
            // SVG is skipped on purpose: it can carry script.
            const small = type && raw.length <= MAX_DOWNLOAD ? shrink(raw) : null;
            if (small) {
              file = `${createHash('sha256').update(company).digest('hex').slice(0, 16)}.webp`;
              writeFileSync(join(dir, file), small);
              saved++;
            }
          }
          known[company] = { file, checked: today };
        } catch (err) {
          console.log(`logos: ${board.board}: ${(err as Error).message}`);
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
