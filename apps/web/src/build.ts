/**
 * Builds the static jobs site from the crawler's saved boards.
 *
 *   node src/build.ts --state <crawler state dir> --out dist
 *
 * Env: SITE_URL (public address, for the sitemap and canonical links), BASE_PATH ("/" or "/repo/" on
 * GitHub Pages project sites), CONTACT_EMAIL (for removal requests and questions), REPO_URL.
 */
import { gzipSync } from 'node:zlib';
import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { MINILM_INT8_SHA256, MINILM_VOCAB_SHA256, NLI_SHA256, type ModelCard, type NliCard } from './lab/embed/card.ts';
import { reminderFile } from './alerts.ts';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as esbuild, transform } from 'esbuild';
import { FileStore, readJobs, MAX_AGE_DAYS, readExclusions } from '@applypilot/crawler/src/store.ts';
import type { IndexedJob } from '@applypilot/crawler/src/types.ts';
import { isPlaceholder } from '@applypilot/crawler/src/classify.ts';
import { nameCompanies, NO_NAME, notPublic } from '@applypilot/crawler/src/company.ts';
import { dedupeJobs } from '@applypilot/crawler/src/dedupe.ts';
import { sameTexts, startOf } from './same-text.ts';
import { LOGO_PACK_BYTES, packLogos } from './logo-pack.ts';
import { COMPANIES_AT_ONCE, companyRowHtml, type CompanyRow, moreHtml, rowHtml } from './render.ts';
import { packAddOn } from './mcp/pack.ts';
import { companyFacts, manyOld, manyReposted, timesAgain, TEXTS_READ, type CompanyFacts } from './company.ts';
import { FORM_WORDS } from './spanish.ts';
import { CHANNELS, openPosts } from './posts.ts';
import { PAST_NAMES, ROWS, starterFile, starterKeys, starterLists, starterRows, type StarterKey } from './starters.ts';
import { deadlineOf } from '@applypilot/core/discovery/deadline.ts';
import { PASTS } from '@applypilot/core/discovery/starters.ts';
import { isPlainSearch, landingQuery, landings, landingTitle, THEME_SLUGS, themePages } from './landing.ts';
import { remoteUsWide, STATE_SLUGS, statePages } from './states.ts';
import { STATE_NAMES } from '@applypilot/core/config/states.ts';
import { MILES } from './near.ts';
import { oneRole } from './one-role.ts';
import { HOME_SHAPE } from './home-shape.ts';
import { homeStates } from './home-state.ts';
import { withWorkingLink } from '@applypilot/crawler/src/links.ts';
import { workingUrl } from '@applypilot/core/discovery/working-url.ts';
import { packText, saidUnderAll } from './pack-text.ts';
import { oneSpelling } from './one-spelling.ts';
import { ownWords } from './own-words.ts';
import { loadLines, readerHash, saveLines } from './read-before.ts';
import { toJobs } from './to-job.ts';
import { fieldByEmployer, fieldBySkills } from './field-by-text.ts';
import { typicalPay } from './typical-pay.ts';
import { moreLikes } from './more-like.ts';
import { LEFT_DAYS, leftPacks } from './left-jobs.ts';
import { townSpot } from './place.ts';
import { downHosts } from './down-hosts.ts';
import { writePacks } from './zip-packs.ts';
import {
  filtersFromQuery,
  jobsMatching,
  DEFAULT_FILTERS,
  encodeIndex,
  packedText,
  packIndex,
  esc,
  facetCounts,
  FIELD_LABELS,
  FLAG,
  FIELDS,
  jobType,
  KIND_LABELS,
  OFFER_LABELS,
  SHIFT_LABELS,
  SHORT_FORM,
  kindsOf,
  knowFederal,
  LEVEL_LABELS,
  siteOf,
  TERM_LABELS,
  moreLinks,
  roleOf,
  DEGREE_KEYS,
  DEGREE_LABELS,
  plainPay,
  type Job,
  foldRepeats,
  sortJobs,
  WORKPLACE_LABELS,
  formatPay,
  safeUrl, packOf,
  isNewest,
  newestDays,
  LIST_FILES,
  OLDER_PARTS,
  PART_DAYS,
  companyPackOf,
  companyUrl,
  PAY_LISTED,
  HOUR_STEPS, PAY_STEPS, YEAR_HOURS,
} from './shared.ts';
import { postingHtml } from './posting-text.ts';
import { companyHtml } from './company-html.ts';
import { helpPages, STORE_LINK, storeLink } from './help-pages.ts';
import { addressesOf, breadcrumbs, companySlugs, ldScript, sitemapFiles, steadyPick } from './search-pages.ts';
import { KINDS } from './kinds.ts';
import { brandCopies, repostedElsewhere, sameRows } from './same-row.ts';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (n: string, d: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1]! : d);
const stateDir = flag('state', join(here, '../../crawler/data/state'));
const out = flag('out', join(here, '../dist'));
const today = flag('today', new Date().toISOString().slice(0, 10));
const SITE_URL = (process.env.SITE_URL ?? '').replace(/\/$/, '');
const BASE = process.env.BASE_PATH ?? '/';
const BUILD_ID = (process.env.GITHUB_SHA ?? 'local').slice(0, 40).replace(/[^a-z0-9]/gi, '');
const CONTACT = process.env.CONTACT_EMAIL ?? '';
const REPO = process.env.REPO_URL ?? '';
const NAME = 'ApplyPilot';
// Feedback goes by email through FormSubmit (client/feedback.ts sends it in the background; without scripts, a plain form post). After the first message
// activated it, FormSubmit gave this alias for the owner's inbox: use it, never the address, which spam bots would read
// off the page. FEEDBACK_ID replaces it.
const FEEDBACK_ACTION = `https://formsubmit.co/${process.env.FEEDBACK_ID || '7482f4b73e53f73eed977befd6855980'}`;
/** Optional "Continue with Google" on Add my resume: a Google OAuth web client ID. Unset = no Google anywhere. */
const GOOGLE_CLIENT_ID = /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(process.env.GOOGLE_CLIENT_ID ?? '') ? process.env.GOOGLE_CLIENT_ID! : '';
// The Chrome Web Store address: STORE_LINK in help-pages.ts, or the EXTENSION_URL variable.
const EXTENSION_URL = storeLink(process.env.EXTENSION_URL || STORE_LINK);

// ------------------------------------------------------------------ data

/** Says in the log how long each part took: a publish waits for this build. */
let lapped = performance.now();
const lap = (part: string) => {
  const now = performance.now();
  console.log(`  ${((now - lapped) / 1000).toFixed(1)}s ${part}`);
  lapped = now;
};
const store = new FileStore(stateDir);
const exclusions = await readExclusions(join(here, '../../crawler/seeds/excluded.json'));
const hiddenCompanies = new Set(exclusions.companies.map((c) => c.toLowerCase()));
const hiddenBoards = new Set(exclusions.boards.map((b) => b.toLowerCase()));
const hiddenJobs = new Set(exclusions.jobs);
// Removal requests take effect at the next build even before the crawler has re-read the board.
const { live: asSaved, old: oldJobs, gone: goneJobs } = await readJobs(store, today);
// Where an employer's own links open nothing, the page that does.
const links = await store.readLinks();
const live = asSaved.map((j) => withWorkingLink(j, links));
lap('reading the crawl');
// So do boards for a company's own staff ("Internal Job Board") and systems being tried out.
const forEveryone = (j: { company: string; board: string }) => !notPublic(j.company, j.board.split(':').at(-1)!.split('/')[0]!);
const all = live.filter((j) => forEveryone(j) && !hiddenJobs.has(j.id) && !hiddenBoards.has(j.board) && !hiddenCompanies.has(j.company.toLowerCase()));
// Board placeholders ("Default Job Template", "General Application") are not jobs.
// One listing per job across all boards (same company, title and places), keeping the fullest copy.
// Employers get their own name first ("Mayo Career Site US"), and a removal request by that name counts too.
const boardName = new Map(all.map((j) => [j.id, j.company])); // logos are saved under it
const named = nameCompanies(all.filter((j) => !isPlaceholder(j.title))).filter((j) => !hiddenCompanies.has(j.company.toLowerCase()));
/** A company as this site names it, by its board and the name there. */
const shownName = new Map(named.map((j) => [`${j.board}|${boardName.get(j.id)}`, j.company]));
const postings = dedupeJobs(oneRole(oneSpelling(homeStates(named))));
lap('employer names, copies across boards');
// With --before <folder>: what the last build read from each posting, so only new and changed ones are read again.
const beforeDir = flag('before', '');
const reader = beforeDir ? await readerHash() : '';
const before = beforeDir ? loadLines(beforeDir, reader) : undefined;
const knew = new Map(before);
const places = new Map<string, string[]>();
const asShown = await toJobs(postings, today, undefined, { before, places });
knowFederal(asShown);
if (before) {
  const again = [...before].filter(([id, line]) => knew.get(id) !== line).length;
  console.log(`postings read: ${again} of ${postings.length}, the rest as the last build read them`);
  // Worth saving (and sending to the cache) only once a fair number changed.
  const save = again > postings.length / 50;
  if (save) saveLines(beforeDir, reader, before);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `reread=${save}\n`);
  before.clear();
  knew.clear();
}
lap('reading each posting');
const postingOf = new Map(postings.map((j) => [j.id, j]));
const textOf = (id: string) => postingOf.get(id)!.description;
const boardOf = (id: string) => postingOf.get(id)!.board;
const twice = new Set([...sameRows(asShown, textOf, boardOf), ...repostedElsewhere(asShown, textOf)]);
for (const id of brandCopies(asShown.filter((j) => !twice.has(j.id)), textOf, boardOf)) twice.add(id);
lap('repeated rows');
const indexed = postings.filter((j) => !twice.has(j.id));
const read = asShown.filter((j) => !twice.has(j.id));
for (const [j, field] of fieldByEmployer(read.filter((x) => x.company !== NO_NAME), FLAG.unnamed)) j.field = field;
for (const [j, field] of fieldBySkills(read)) j.field = field;
// Jobs on a job system that is down right now can't be applied to: they leave every list, and their own pages say so.
const down = new Set(await store.readDown());
const isDown = (id: string) => down.has(boardOf(id).split(':')[0]!);
const open = down.size ? read.filter((j) => !isDown(j.id)) : read;
const offline = down.size ? downHosts(read.filter((j) => isDown(j.id)).map((j) => postingOf.get(j.id)!.url)) : [];
if (down.size) console.log(`down right now: ${[...down].join(', ')}; ${read.length - open.length} jobs left out of the lists`);
// The site's list comes in two files, newest jobs first: every list keeps that order, so the rows built here stay put when the page's script takes over.
const newest = newestDays(open.filter((j) => j.country !== 'intl'), today);
const jobs = [...open.filter((j) => isNewest(j, today, newest)), ...open.filter((j) => !isNewest(j, today, newest))];
const jobOf = new Map(read.map((j) => [j.id, j]));
const usedLogos = new Set<string>();
// Company logos saved by scripts/fetch-logos.ts from each company's own job board, served from this site.
{
  const logoDir = join(stateDir, 'logos');
  const logoIndex = join(logoDir, 'logos.json');
  const known: Record<string, { file: string | null }> = existsSync(logoIndex) ? JSON.parse(readFileSync(logoIndex, 'utf8')) : {};
  const used = usedLogos;
  for (const j of jobs) {
    const file = (known[j.company] ?? known[boardName.get(j.id) ?? ''])?.file;
    if (file && /^[0-9a-f]{16}\.(png|jpg|webp|gif)$/.test(file) && existsSync(join(logoDir, file))) {
      j.logo = file;
      used.add(file);
    }
  }
  console.log(`logos: ${used.size} companies`);
}
/** Companies with a job in the US or remote: the ones the job list counts. */
const usCompanies = new Set(jobs.filter((j) => j.country !== 'intl').map((j) => j.company)).size;
const companies = new Map<string, number>();
for (const j of jobs) companies.set(j.company, (companies.get(j.company) ?? 0) + 1);
// "New this week": posted (or first appeared on a board already being read) within the last 7 days.
const newThisWeek = jobs.filter((j) => j.posted && (Date.parse(today) - Date.parse(j.posted)) / 86_400_000 < 7).length;
const usJobs = jobs.filter((j) => j.country !== 'intl').length;
const pages = [...landings(jobs, { reserved: [...STATE_SLUGS, ...THEME_SLUGS] }), ...themePages(jobs, today)];
const statePgs = statePages(jobs, today);
const remoteWide = remoteUsWide(jobs);
lap('logos, cities and states');

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'data'), { recursive: true });
mkdirSync(join(out, 'd'), { recursive: true });
// Jobs only outside the US go in their own file, loaded only when someone picks "Everywhere": the default
// list (US + remote) downloads about a fifth less.
// This file's readers (the bot, the extension in the store) know pay by the year and the hour only.
const usIndex = encodeIndex(jobs.filter((j) => j.country !== 'intl').map(plainPay), today);
writeFileSync(join(out, 'data', 'index.json'), JSON.stringify(usIndex)); // read by Auto-Apply-Bot
// The same jobs, smaller, for the site's pages: the newest, then the rest.
const dataHash = createHash('sha256');
const writeData = (file: string, text: string | Buffer) => {
  dataHash.update(text);
  writeFileSync(join(out, file), text);
};
for (const [i, file] of LIST_FILES.entries()) writeData(file, packedText(packIndex(encodeIndex(jobs.filter((j) => j.country !== 'intl' && isNewest(j, today, newest) === (i === 0)), today))));
for (const [i, file] of OLDER_PARTS.entries()) writeData(file, packedText(packIndex(encodeIndex(jobs.filter((j) => j.country !== 'intl' && !isNewest(j, today, newest) && isNewest(j, today, PART_DAYS) === (i === 0)), today))));
writeData('data/zips.js', readFileSync(join(here, '../data/us-zips.json'))); // read when someone types a ZIP code
writeData('data/cities.js', readFileSync(join(here, '../data/us-cities.json'))); // read when someone asks for a distance around a city
writeData('data/index-intl.js', JSON.stringify(encodeIndex(jobs.filter((j) => j.country === 'intl'), today)));
const starters = starterLists(jobs, textOf);
lap('lists for people starting out');
for (const [key, list] of starters) writeData(starterFile(key), JSON.stringify({ list: packIndex(encodeIndex(list.map((e) => e.job), today)), said: list.map((e) => e.said), ...(key === 'teens' ? { ages: list.map((e) => e.age) } : {}) }));
console.log(`people starting out: ${[...starters].map(([key, list]) => `${key} ${list.length}`).join(', ')}`);
/** Where these lists are linked from: under the job list and on /browse/. */
const START_LINKS: Array<[key: StarterKey, label: string]> = [['new-grads', 'New graduates'], ['teens', 'Jobs for teens'], ['career-change', 'Change careers']];
/** This data's version, on every page and in each data file's address (`dataUrl`). */
const DATA_V = dataHash.digest('hex').slice(0, 12);
// Asked for once by each new browser and once a day by each one in use, and counted by Cloudflare (client/count.ts).
mkdirSync(join(out, 'count'), { recursive: true });
for (const f of ['new', 'day', 'search', 'job', 'apply', ...Object.keys(CHANNELS).map((c) => `new-${c}`)]) writeFileSync(join(out, 'count', `${f}.js`), '// Counts a visit, or how far it got. See /privacy/#count\n');
writeFileSync(
  join(out, 'data', 'stats.json'),
  // `build` lets the post-deploy check wait until Pages serves this build's files; `run` tells a newer build from an older one.
  JSON.stringify({ day: today, jobs: jobs.length, usJobs, companies: companies.size, newThisWeek, data: DATA_V, build: BUILD_ID, run: Number(process.env.GITHUB_RUN_NUMBER ?? 0) }),
);
const typicalOf = typicalPay(jobs);
const moreOf = moreLikes(jobs, townSpot);
lap('what to offer beside each job');
const OLD_EXTENSION_FILLS: ReadonlySet<string> = new Set(['greenhouse', 'lever', 'ashby']);
const packs = new Map<string, IndexedJob[]>();
for (const j of indexed) {
  const file = packOf(j.id);
  const pack = packs.get(file);
  if (pack) pack.push(j);
  else packs.set(file, [j]);
}
lap('the lists');
const underAll = saidUnderAll(indexed);
lap(`what ${underAll.size} employers say under all their jobs`);
const textIn = sameTexts(indexed, (id) => jobOf.get(id)!.country === 'intl');
lap(`texts kept once: ${textIn.size} jobs share another's`);
const jobFile = (j: IndexedJob, known = (job: Job) => job, whole = false): string => {
  const job = known(jobOf.get(j.id)!);
  const typical = typicalOf(job);
  const more = moreOf(job);
  // Some employers' own pages list their jobs without opening the one asked for: the form itself is one tap away.
  const form = j.ats === 'greenhouse' ? workingUrl(j.board, j.url) : null;
  return JSON.stringify({ ...job, locations: places.get(j.id), ...startOf(packText(j.description, job.country === 'intl', underAll.get(j.board)), whole ? undefined : textIn.get(j.id)), url: j.url, ...(form ? { form } : {}), ...(isDown(j.id) ? { down: true } : {}), ats: j.ats, lastSeen: j.lastSeen, ...(timesAgain(j) ? { again: timesAgain(j) } : {}), ...(typical ? { typical } : {}), ...(more ? { more } : {}) });
};
const packBytes = await writePacks(out, [...packs].map(([file, pack]) => [file, () => `{${pack.map((j) => `${JSON.stringify(j.id)}:${jobFile(j)}`).join(',')}}`]));
lap('job packs');
/** They share the room kept for the job files. */
let leftBytes = 0;
{
  const left = leftPacks(goneJobs, oldJobs, {
    today,
    listed: (id) => jobOf.has(id),
    nameOf: (j) => {
      const name = shownName.get(`${j.board}|${j.company}`) ?? j.company;
      return forEveryone(j) && !hiddenJobs.has(j.id) && !hiddenBoards.has(j.board) && ![j.company, name].some((n) => hiddenCompanies.has(n.toLowerCase())) ? name : null;
    },
    hiring: (company) => companies.has(company),
    moreOf,
  });
  mkdirSync(join(out, 'data', 'left'), { recursive: true });
  leftBytes = await writePacks(out, [...left].map(([file, pack]) => [file, () => JSON.stringify(pack)]));
  console.log(`jobs that left: ${[...left.values()].reduce((n, pack) => n + Object.keys(pack).length, 0)}, ${(leftBytes / 1e6).toFixed(1)} MB`);
  lap('jobs that left');
}
// Only the extension in the Chrome store (0.3.1) still reads one file per US job: for its own list, newest first, and to
// fill a form on the three systems it knows. All of these go once a newer version is in the store. Until then the oldest
// give way when the crawl grows: GitHub Pages took uploads of 1.05 GB (the rest of the site is some 250 MB of one), and a site that can't be published helps nobody.
/** The job files are in Cloudflare R2 (apps/web/r2), so GitHub Pages' room says nothing about them. */
const IN_R2 = process.env.JOB_FILES_HOME === 'r2';
const JOB_FILES_LIMIT = Number(process.env.JOB_FILES_MB ?? 730) * 1_000_000;
/** How much smaller the upload makes one of these files. */
const UPLOAD_SHRINKS = 2.2;
let ownBytes = 0;
let own = 0;
const wantOwn = indexed
  .filter((j) => jobOf.get(j.id)!.country !== 'intl' && (OLD_EXTENSION_FILLS.has(j.ats) || isNewest(jobOf.get(j.id)!, today, newest)))
  .sort((a, b) => jobOf.get(b.id)!.posted.localeCompare(jobOf.get(a.id)!.posted));
if (!IN_R2 && packBytes > JOB_FILES_LIMIT) console.log(`::warning::The job files take ${Math.round(packBytes / 1e6)} MB, over the ${JOB_FILES_LIMIT / 1e6} MB kept for them: GitHub Pages may refuse the site. Shorten the texts (pack-text.ts).`);
for (const j of wantOwn) {
  const text = jobFile(j, plainPay, true);
  if (packBytes + leftBytes + (ownBytes + text.length) / UPLOAD_SHRINKS > JOB_FILES_LIMIT) break;
  ownBytes += text.length;
  own++;
  writeFileSync(join(out, 'd', `${j.id}.json`), text);
}
lap('files for the old extension');
// One small file for every few dozen companies, read when someone opens a company's page.
let allFacts: CompanyFacts[] = [];
{
  const textsOf = new Map<string, string[]>();
  for (const j of indexed) {
    if (!j.description) continue;
    const texts = textsOf.get(j.company);
    if (!texts) textsOf.set(j.company, [j.description]);
    else if (texts.length < TEXTS_READ) texts.push(j.description);
  }
  const old = oldJobs.filter((j) => forEveryone(j) && !isPlaceholder(j.title)).map((j) => ({ ...j, company: shownName.get(`${j.board}|${j.company}`) ?? j.company }));
  const facts = companyFacts(jobs, textsOf, old, new Set(indexed.filter((j) => j.reposted).map((j) => j.id)), today, await ownWords(textsOf));
  allFacts = facts;
  const byFile = new Map<string, Record<string, CompanyFacts>>();
  for (const c of facts) {
    const file = companyPackOf(c.name);
    if (!byFile.has(file)) byFile.set(file, Object.create(null) as Record<string, CompanyFacts>);
    byFile.get(file)![c.name] = c;
  }
  mkdirSync(join(out, 'c'), { recursive: true });
  let bytes = 0;
  for (const [file, pack] of byFile) {
    const gz = gzipSync(JSON.stringify(pack));
    bytes += gz.length;
    writeFileSync(join(out, file), gz);
  }
  const count = (f: (c: CompanyFacts) => unknown) => facts.filter(f).length;
  console.log(`company pages: ${facts.length}, ${(bytes / 1e6).toFixed(1)} MB; ${count((c) => c.about)} say what they do, ${count((c) => c.people)} their size, ${count((c) => c.pay)} usual pay, ${count((c) => c.similar.length)} similar, ${count(manyOld)} many old, ${count(manyReposted)} many reposted`);
}
lap('company facts');
const mb = (n: number) => `${Math.round(n / 1_000_000)} MB`;
console.log(`job files: ${packs.size} packs of ${indexed.length} jobs, ${mb(packBytes)}; ${own} of ${wantOwn.length} files for the old extension, ${mb(ownBytes)}`);

// ------------------------------------------------------------------ pages

// On-device sentence model for Mission control: copied only when scripts/fetch-model.py has produced it (CI does).
// Its card and the SHA-256 of every file it needs are written into lab.js, which checks each file before use.
const modelDir = join(here, '../.model');
let labModel: ModelCard | null = null;
if (existsSync(join(modelDir, 'model.json'))) {
  const sha256: Record<string, string> = {};
  // Cloudflare keeps copies of .bin files, not of .onnx or .wasm (see `dataUrl`): the big ones end in .bin.
  const served = (f: string) => (/\.(onnx|wasm)$/.test(f) ? `${f}.bin` : f);
  const put = (from: string, to: string) => {
    mkdirSync(dirname(join(out, to)), { recursive: true });
    cpSync(from, join(out, to));
    sha256[to] = createHash('sha256').update(readFileSync(from)).digest('hex');
  };
  for (const f of ['minilm-int8.onnx', 'vocab.txt']) put(join(modelDir, f), `models/minilm/${served(f)}`);
  // The model file must be the one pinned in the repository (fetch-model.py is deterministic), or no model ships.
  if (sha256['models/minilm/minilm-int8.onnx.bin'] !== MINILM_INT8_SHA256) throw new Error(`apps/web/.model/minilm-int8.onnx is not the pinned model (${sha256['models/minilm/minilm-int8.onnx.bin']})`);
  if (sha256['models/minilm/vocab.txt'] !== MINILM_VOCAB_SHA256) throw new Error(`apps/web/.model/vocab.txt is not the pinned vocabulary (${sha256['models/minilm/vocab.txt']})`);
  const ortDist = dirname(createRequire(import.meta.url).resolve('onnxruntime-web'));
  let runtimeBytes = 0;
  for (const f of ['ort.wasm.min.mjs', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) {
    put(join(ortDist, f), `ort/${served(f)}`);
    runtimeBytes += statSync(join(ortDist, f)).size;
  }
  const meta = JSON.parse(readFileSync(join(modelDir, 'model.json'), 'utf8')) as { name: string; license: string; source: string; bytes: number; worstCosineVsFp32: number };
  // The entailment model (optional): 172 MB, so served in 48 MB parts; the worker joins them and checks the whole.
  let nli: NliCard | undefined;
  const nliDir = join(here, '../.model-nli');
  if (existsSync(join(nliDir, 'nli.json'))) {
    const whole = readFileSync(join(nliDir, 'model-int8.onnx'));
    const got = createHash('sha256').update(whole).digest('hex');
    if (got !== NLI_SHA256) throw new Error(`apps/web/.model/nli/model-int8.onnx is not the pinned model (${got})`);
    const parts: string[] = [];
    const PART = 48 * 1024 * 1024;
    mkdirSync(join(out, 'models/nli'), { recursive: true });
    for (let at = 0, k = 0; at < whole.length; at += PART, k++) {
      const to = `models/nli/model-int8.${k}.bin`;
      const chunk = whole.subarray(at, Math.min(whole.length, at + PART));
      writeFileSync(join(out, to), chunk);
      sha256[to] = createHash('sha256').update(chunk).digest('hex');
      parts.push(to);
    }
    for (const f of ['unigram.json', 'eval-scores.json']) put(join(nliDir, f), `models/nli/${f}`);
    const m = JSON.parse(readFileSync(join(nliDir, 'nli.json'), 'utf8')) as { name: string; license: string; source: string; bytes: number; entailment: number };
    nli = { name: m.name, license: m.license, source: m.source, bytes: m.bytes, parts, sha256: got, entailment: m.entailment };
  }
  labModel = { name: meta.name, license: meta.license, source: meta.source, bytes: meta.bytes, runtimeBytes, worstCosineVsFp32: meta.worstCosineVsFp32, sha256, ...(nli ? { nli } : {}) } satisfies ModelCard;
}

const scripts = await esbuild({
  entryPoints: { jobs: join(here, 'client/jobs.ts'), job: join(here, 'client/job.ts'), resume: join(here, 'client/resume.ts'), saved: join(here, 'client/saved.ts'), companies: join(here, 'client/companies.ts'), starters: join(here, 'client/starters.ts'), company: join(here, 'client/company.ts'), early: join(here, 'client/early.ts'), 'not-found': join(here, 'client/not-found.ts'), theme: join(here, 'client/theme.ts'), lab: join(here, 'client/lab.ts'), feedback: join(here, 'client/feedback.ts'), answers: join(here, 'client/answers.ts'), phone: join(here, 'client/phone.ts'), app: join(here, 'client/app.ts'), 'lab-worker': join(here, 'client/lab-worker.ts') },
  outdir: join(out, 'assets'),
  bundle: true,
  splitting: true,
  format: 'esm',
  platform: 'browser',
  target: ['chrome110', 'firefox115', 'safari16'],
  minify: true,
  sourcemap: false,
  metafile: true,
  legalComments: 'none',
  logLevel: 'warning',
  define: { __LAB_MODEL__: JSON.stringify(labModel) },
});
// The phone's Fill bookmark runs on a company's page, so it is one plain script with nothing to load (client/phone.ts puts the person's answers in front of it).
await esbuild({
  entryPoints: { 'phone-fill': join(here, 'phone/fill.ts') },
  outdir: join(out, 'assets'),
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['chrome110', 'firefox115', 'safari16'],
  minify: true,
  charset: 'ascii',
  legalComments: 'none',
  logLevel: 'warning',
});
// One plain file too, for browsers from before 2023 only (`oldNow` below).
await esbuild({ entryPoints: { old: join(here, 'client/old.ts') }, outdir: join(out, 'assets'), bundle: true, format: 'iife', platform: 'browser', target: ['safari15'], minify: true, legalComments: 'none', logLevel: 'warning' });
/** Every file a page's script starts with, by its name: the browser would otherwise learn of them only once the first has arrived. */
const startsWith = new Map<string, string[]>();
for (const [file, made] of Object.entries(scripts.metafile.outputs)) {
  if (!made.entryPoint) continue;
  const files = new Set<string>();
  const add = (f: string) => {
    for (const i of scripts.metafile.outputs[f]?.imports ?? []) {
      if (i.external || i.kind !== 'import-statement' || files.has(i.path)) continue;
      files.add(i.path);
      add(i.path);
    }
  };
  add(file);
  startsWith.set(basename(file), [...files].map((f) => `assets/${basename(f)}`));
}

lap('models and scripts');
const fmt = (n: number) => n.toLocaleString('en-US');
const jobsN = (n: number) => `${fmt(n)} ${n === 1 ? 'job' : 'jobs'}`;
const mailto = CONTACT ? `<a href="mailto:${esc(CONTACT)}">${esc(CONTACT)}</a>` : REPO ? `<a href="${esc(REPO)}/issues">an issue on GitHub</a>` : 'the contact address on this page once it is set';

/** Light or dark, set before the page is drawn so it never flashes: the visitor's own pick (client/theme.ts), else the device's. */
const THEME_NOW = `(function(d,t){try{t=JSON.parse(localStorage.getItem('ap.theme.v1'))}catch(e){}if(t?t==='dark':matchMedia('(prefers-color-scheme:dark)').matches)d.dataset.theme='dark'})(document.documentElement)`;
/** Someone with a resume, a saved search or an earlier visit here is not shown the quick tour; known before the page is drawn, so nothing jumps. */
const BEEN_HERE = `(function(s,v){try{s=localStorage;v=JSON.parse(s.getItem('ap.visit.v1'));if(s.getItem('ap.profile.v1')||(s.getItem('ap.searches.v1')||'[]')!=='[]'||v&&(v.prev||Date.now()-v.seen>108e5))document.documentElement.className+=' been'}catch(e){}})()`;
/** The home page asks for its list before any script arrives (read by `askedEarly`). A preload link made Safari download it twice. */
const ASK_LIST = `(function(u){var a=fetch(u);a.catch(function(){});window.askedEarly={url:u,answer:a}})(${JSON.stringify(`${BASE}data/list.js?v=${DATA_V}`)})`;
/** Names an inline script in the page's security policy. A policy with one of these ignores 'unsafe-inline', so /phone/try/ gets none. */
const sha = (script: string) => ` 'sha256-${createHash('sha256').update(script).digest('base64')}'`;
const HOME_NOW = `${BEEN_HERE};${ASK_LIST}`;

/** Changes with the icon, so a browser that kept the old one fetches the new one. */
const ICON = createHash('sha256').update(readFileSync(join(here, '../static/favicon.svg'))).digest('hex').slice(0, 8);
/** Pictures a shared link shows, 1200 by 630, made by scripts/share-images.ts. The number after "?v=" changes with the picture, so apps that keep a copy fetch the new one. */
const SHARE_IMAGES = {
  share: 'ApplyPilot: find a job. Free, no account. Your resume stays with you.',
  'share-job': 'ApplyPilot: see this job. Pay, place and what they ask for, then apply on the company’s own site.',
  'share-resume': 'ApplyPilot: see the jobs that fit your resume first. It stays in your browser.',
  'share-extension': 'ApplyPilot for Chrome: forms filled for you to check.',
  'share-es': 'ApplyPilot: busca trabajo en español. Gratis y sin cuenta.',
} as const;
const shareTags = (name: keyof typeof SHARE_IMAGES) => {
  const v = createHash('sha256').update(readFileSync(join(here, '../static', `${name}.png`))).digest('hex').slice(0, 8);
  return `<meta property="og:image" content="${SITE_URL}/${name}.png?v=${v}"><meta property="og:image:type" content="image/png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="${esc(SHARE_IMAGES[name])}"><meta name="twitter:card" content="summary_large_image">`;
};
const shareCache = new Map<string, string>();
const shareImage = (name: keyof typeof SHARE_IMAGES) => shareCache.get(name) ?? shareCache.set(name, shareTags(name)).get(name)!;

/**
 * A browser that can't run the site's scripts as they are (Safari before iOS 16.4: no "(?<!…)" in patterns, nothing to unpack
 * a job with) is marked, so the page says it is too old. Then, if it is from iOS 15.4 or newer, it alone gets client/old.ts,
 * which adds what is missing and takes the mark off. Not on the phone Fill pages: the bookmark runs on employers' pages, without that file.
 */
const oldNow = (help: boolean) =>
  `try{new RegExp('(?<!a)b');if(!window.DecompressionStream)throw 0}catch(e){document.documentElement.className+=' old'${help ? `;if([].at&&Object.hasOwn)document.write('<script src="${BASE}assets/old.js?v=${BUILD_ID}"><\\/script>')` : ''}}`;

function page(opts: { /** What a shared link says and shows, where the page's own title is only a stand-in. */ share?: { title: string; description: string }; image?: keyof typeof SHARE_IMAGES; title: string; description: string; path: string; body: string; scripts?: string[]; noindex?: boolean; google?: boolean; lang?: 'es'; bodyClass?: string; start?: string }): string {
  // Google's sign-in origins are allowed only on the page that offers it, and only when it's configured.
  const g = opts.google && GOOGLE_CLIENT_ID;
  // The practice form lets a bookmark's script run, as most companies' forms do. It has no scripts and shows nothing typed elsewhere.
  const canonical = SITE_URL ? `<link rel="canonical" href="${SITE_URL}${opts.path}">` : '';
  return `<!doctype html>
<html lang="${opts.lang ?? 'en'}" data-v="${DATA_V}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; base-uri 'self'; object-src 'none'; img-src 'self' data: blob:; font-src 'self'; style-src 'self' 'unsafe-inline'${g ? ' https://accounts.google.com/gsi/style' : ''}; script-src 'self'${g ? ' https://accounts.google.com/gsi/client' : ''}${opts.path === '/phone/try/' ? " 'unsafe-inline'" : sha(THEME_NOW) + sha(oldNow(!opts.path.startsWith('/phone/')))}${opts.path === '/' ? sha(HOME_NOW) + sha(HOME_SHAPE) : ''} blob: 'wasm-unsafe-eval' 'unsafe-eval'; connect-src 'self'${opts.path === '/feedback/' || opts.path === '/job/' ? ' https://formsubmit.co' : ''}${g ? ' https://accounts.google.com/gsi/' : ''};${g ? ' frame-src https://accounts.google.com/gsi/;' : ''} worker-src 'self' blob:; form-action 'self' https://formsubmit.co">
<meta name="referrer" content="strict-origin-when-cross-origin"><script>${THEME_NOW}</script><script>${oldNow(!opts.path.startsWith('/phone/'))}</script>
<title>${esc(opts.title)}</title><meta name="description" content="${esc(opts.description)}">${canonical}${SITE_URL && ['/', '/es/'].includes(opts.path) ? `<link rel="alternate" hreflang="en" href="${SITE_URL}/"><link rel="alternate" hreflang="es" href="${SITE_URL}/es/">` : ''}
${opts.noindex ? '<meta name="robots" content="noindex">' : ''}
${opts.path === '/' ? `<script>${HOME_NOW}</script>${SITE_URL ? ldScript({ '@context': 'https://schema.org', '@type': 'WebSite', name: NAME, url: `${SITE_URL}/` }) : ''}` : ''}<link rel="preload" href="${BASE}gabarito.woff2" as="font" type="font/woff2" crossorigin><link rel="icon" href="${BASE}favicon.svg?v=${ICON}" type="image/svg+xml"><link rel="icon" href="${BASE}favicon.ico?v=${ICON}" sizes="32x32"><link rel="apple-touch-icon" href="${BASE}apple-touch-icon.png?v=${ICON}"><meta name="apple-mobile-web-app-title" content="${NAME}"><link rel="manifest" href="${BASE}manifest.webmanifest"><meta property="og:type" content="website"><meta property="og:site_name" content="${NAME}"><meta property="og:title" content="${esc(opts.share?.title ?? opts.title)}">${SITE_URL && !opts.noindex ? `<meta property="og:url" content="${SITE_URL}${opts.path}">` : ''}<meta property="og:description" content="${esc(opts.share?.description ?? opts.description)}">${opts.lang === 'es' ? '<meta property="og:locale" content="es_US">' : ''}${SITE_URL ? shareImage(opts.image ?? 'share') : ''}<link rel="stylesheet" href="${BASE}style.css?v=${BUILD_ID}">${['assets/theme.js', ...(opts.scripts ?? [])].flatMap((x) => startsWith.get(basename(x)) ?? []).filter((x, i, all) => all.indexOf(x) === i).map((x) => `<link rel="modulepreload" href="${BASE}${x}">`).join('')}
</head><body${opts.bodyClass ? ` class="${opts.bodyClass}"` : ''}${opts.start ? ` data-start="${opts.start}"` : ''}>${opts.path === '/' ? `<script>${HOME_SHAPE}</script>` : ''}
<a class="skip" href="#main">Skip to content</a>
<header class="top"${opts.lang ? ' lang="en"' : ''}><div class="wrap top-in">
<a class="brand" href="${BASE}"><img class="brand-mark" src="${BASE}favicon.svg?v=${ICON}" alt="" width="26" height="26"> applypilot</a>
<nav aria-label="Main"><a href="${BASE}">Jobs <span class="n">${fmt(usJobs)}</span></a><a href="${BASE}companies/">Companies <span class="n">${fmt(usCompanies)}</span></a><a href="${BASE}saved/">My jobs</a><a class="nav-lab" href="${BASE}lab/">Job fit report</a><a class="nav-fb" href="${BASE}feedback/">Feedback</a></nav>
<div class="top-actions"><a class="btn ghost" href="${BASE}about/">How it works</a><a class="btn solid" href="${BASE}resume/">Add my resume</a><button type="button" class="theme" id="theme" aria-pressed="false" aria-label="Dark mode" title="Dark mode"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.500 10.500z"/></svg></button></div>
</div></header>
<p class="old-note">${opts.lang === 'es' ? '<b>Este navegador es muy antiguo para ApplyPilot.</b> Actualízalo, o usa una computadora.' : '<b>This browser is too old for ApplyPilot.</b> Update it, or use a computer.'}</p>
<main id="main">${opts.body}</main>
<footer class="foot"${opts.lang ? ' lang="en"' : ''}><div class="wrap foot-in">
<a class="brand" href="${BASE}"><img class="brand-mark" src="${BASE}favicon.svg?v=${ICON}" alt="" width="26" height="26"> applypilot</a>
<nav aria-label="Help"><a href="${BASE}about/">How it works</a><a href="${BASE}questions/">Common questions</a><a href="${BASE}whats-new/">What’s new</a><a href="${BASE}why/">About</a><a href="${BASE}job-board-complaints/">Job board complaints</a><a href="${BASE}browse/">Browse jobs</a><a href="${BASE}extension/">Chrome extension</a>${SITE_URL ? `<a href="${BASE}claude/">Use in Claude</a>` : ''}<a href="${BASE}phone/">Fill on a phone</a><a href="${BASE}app/">Add to home screen</a></nav>
</div><div class="wrap foot-end"><span>© ${today.slice(0, 4)} ${NAME} · Updated ${esc(new Date(`${today}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }))}</span>
<nav aria-label="Legal"><a href="${BASE}es/" lang="es" hreflang="es">En español</a><a href="${BASE}privacy/">Privacy</a><a href="${BASE}terms/">Terms</a><a href="${BASE}bot/">For employers</a><a href="${BASE}bot/#removal">Report a problem</a></nav></div></footer>
${['assets/theme.js', ...(opts.scripts ?? [])].map((s) => `<script type="module" src="${BASE}${s}?v=${BUILD_ID}"></script>`).join('')}
</body></html>`;
}

function write(path: string, html: string) {
  const dir = join(out, path);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), html);
}

// Jobs page: the first 50 rows and the filter counts are rendered now, so the page works and is indexable
// before any script runs; the script then takes over with the full index.
const f = DEFAULT_FILTERS;
const counts = facetCounts(jobs, f, today);
/** The first 50 rows of a sorted list, a job posted in many places on one row, as the list page draws them. */
const rowsHtml = (sorted: Job[], buttons?: 'wait') => {
  const { rows, more } = foldRepeats(sorted);
  return rows
    .slice(0, 50)
    .map((j) => `${rowHtml(j, today, BASE, undefined, undefined, [], buttons)}${more.has(j.id) ? moreHtml(j, more.get(j.id)!, buttons ?? 'text') : ''}`)
    .join('');
};
const firstList = sortJobs(jobs.filter((j) => j.country !== 'intl'), f, today);
const firstRows = rowsHtml(firstList, 'wait');
const different = foldRepeats(firstList).rows.length;
const topPlaces = [...counts.places.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
const opt = (name: string, value: string, label: string, n: number | undefined) =>
  `<label class="opt"><input type="checkbox" name="${name}" value="${esc(value)}"><span>${esc(label)}</span><span class="n">${fmt(n ?? 0)}</span></label>`;
// A filter that folds open and shut inside "More filters"; its line shows how many options in it are picked.
const group = (key: string, label: string, inner: string) =>
  `<details class="fgroup" data-group="${key}"><summary>${esc(label)}<span class="picked"></span></summary><fieldset><legend class="sr">${esc(label)}</legend>${inner}</fieldset></details>`;
// One button of the row under the search box, all alike: it opens a small menu, and says how many options in it are picked.
const menu = (key: string, label: string, inner: string) =>
  `<details class="fgroup fbtn" data-group="${key}"><summary>${esc(label)}<span class="picked"></span></summary><div class="fmenu"><fieldset><legend class="sr">${esc(label)}</legend>${inner}</fieldset><div class="fm-end"><button type="button" class="linkish" data-clear="${key}" disabled>Clear</button><button type="button" class="btn solid sm" data-done>Show jobs</button></div></div></details>`;
// Roles: the most common ones (seniority and specialty dropped) fill the search list; the top 3 show as boxes.
const roleCounts = new Map<string, number>();
for (const j of jobs) {
  if (j.country === 'intl') continue;
  const r = roleOf(j.title);
  if (r) roleCounts.set(r, (roleCounts.get(r) ?? 0) + 1);
}
const topRoles = [...roleCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
const FIELD_SHOWN = 5;
const facetFields = FIELDS.filter((x) => (counts.fields.get(x) ?? 0) > 0).sort((a, b) => (counts.fields.get(b) ?? 0) - (counts.fields.get(a) ?? 0));

/** The plain searches across the country ("Remote jobs"): the few links under the list. Everything else is on /browse/. */
const popular = pages.filter((l) => l.theme && !l.place && isPlainSearch(l.theme));
const jobsBody = `
<div class="hero-band"><section class="hero wrap">
<h1>What kind of work do you want?</h1>
<p class="lede">Search <strong>${fmt(usJobs)}</strong> open jobs at <strong>${fmt(usCompanies)}</strong> companies. No account needed.</p>
<p class="trust-line"><strong>${fmt(newThisWeek)}</strong> new this week. <strong>Checked for scams.</strong> Never pay to apply. <a href="${BASE}about/#scams">How we check</a></p>
</section></div>
<section class="wrap board">
<form class="search" role="search" id="search" action="${BASE}" method="get">
<label class="sr" for="q">Search jobs</label>
<input id="q" name="q" type="search" placeholder="Job, company or city" autocomplete="off" list="title-list"><datalist id="title-list"></datalist>
<button class="btn solid" type="submit">Search</button>
</form>
<a class="to-jobs" id="to-jobs" href="#count">Skip to the jobs</a>
<aside class="filters" id="filters" aria-label="Filters">
${menu('where', 'Where', `<fieldset><legend>Workplace</legend>${(['remote', 'hybrid', 'onsite', 'unstated'] as const).map((x) => opt('workplace', x, WORKPLACE_LABELS[x], counts.workplaces.get(x))).join('') + `<label class="opt from-state"><span>Remote jobs I can do from</span><select name="livein"><option value="">Any state</option>${Object.entries(STATE_NAMES).sort((a, b) => a[1].localeCompare(b[1])).map(([c, n]) => `<option value="${c}">${esc(n)}</option>`).join('')}</select></label>`}</fieldset><fieldset><legend>City</legend><div class="city-add"><label class="sr" for="city-in">Any US city</label><input id="city-in" type="text" list="city-list" placeholder="Any US city, e.g. Dallas" autocomplete="off" enterkeyhint="done"><button type="button" class="btn ghost sm" id="city-btn">Add</button></div><datalist id="city-list"></datalist><p class="muted small" id="city-msg" aria-live="polite"></p><label class="opt"><span>Distance</span><select name="within"><option value="0">In the city only</option>${MILES.map((m) => `<option value="${m}">Within ${m} miles</option>`).join('')}</select></label>${topPlaces.map(([p, n], i) => opt('place', p, p, n).replace('class="opt"', i < FIELD_SHOWN ? 'class="opt"' : 'class="opt extra"')).join('')}${topPlaces.length > FIELD_SHOWN ? `<button type="button" class="linkish more-btn" aria-expanded="false">Show all ${topPlaces.length}</button>` : ''}<label class="opt"><input type="checkbox" name="orRemote" value="1"><span>Also show remote jobs</span></label></fieldset>
${group('state', 'State', `<label class="sr" for="state-find">Search states</label><input id="state-find" class="state-find" type="search" placeholder="Search states, e.g. tex or TX" autocomplete="off" autocapitalize="off" enterkeyhint="done" aria-controls="state-list"><p class="muted small" id="state-find-msg" role="status"></p><div class="state-list" id="state-list">${Object.entries(STATE_NAMES).sort((a, b) => a[1].localeCompare(b[1])).map(([c, n]) => opt('state', c, n, counts.states.get(c))).join('')}</div><label class="opt"><input type="checkbox" name="orRemoteState" value="1"><span>Also show remote jobs</span></label><p class="muted small">Remote jobs that name no state show only when this is ticked.</p>`)}`)}
${menu('pay', 'Pay', `<label class="opt"><span>At least</span><select name="pay" aria-label="Minimum pay"><option value="0">Any</option><option value="${PAY_LISTED}">Any pay, if it’s listed</option><optgroup label="By the hour">${HOUR_STEPS.map((h) => `<option value="${h * YEAR_HOURS}">$${h} / hr</option>`).join('')}</optgroup><optgroup label="By the year">${PAY_STEPS.map((y) => `<option value="${y}">$${y / 1000}k / yr</option>`).join('')}</optgroup></select></label><p class="muted small">Only jobs that state pay. Hourly pay is counted as full time.</p>` + (['health', 'retirement'] as const).map((x) => opt('offers', x, OFFER_LABELS[x], counts.says.get(x))).join('') + '<p class="muted small">Benefits: only postings that say so.</p>' + '<p class="pay-note small" id="pay-note" hidden></p>')}
${menu('kind', 'Job type', (Object.keys(KIND_LABELS) as Array<keyof typeof KIND_LABELS>).map((x) => opt('kind', x, KIND_LABELS[x], counts.kinds.get(x))).join('') + `<div id="terms" hidden><p class="muted small">Internship term</p>${(Object.keys(TERM_LABELS) as Array<keyof typeof TERM_LABELS>).map((x) => opt('term', x, TERM_LABELS[x], counts.terms.get(x))).join('')}</div>` + (Object.keys(SHIFT_LABELS) as Array<keyof typeof SHIFT_LABELS>).map((x) => opt('shift', x, SHIFT_LABELS[x], counts.shifts.get(x))).join('') + opt('offers', 'weekendsoff', OFFER_LABELS.weekendsoff, counts.says.get('weekendsoff')))}
${menu('posted', 'Date posted', [['1', 'Past 24h'], ['3', 'Past 3 days'], ['7', 'Past week'], ['30', 'Past month']].map(([v, l]) => `<label class="opt"><input type="radio" name="posted" value="${v}"><span>${l}</span><span class="n">${fmt(counts.posted.get(v!) ?? 0)}</span></label>`).join('') + '<label class="opt"><input type="radio" name="posted" value="" checked><span>Any time</span></label>' + opt('now', '1', 'Hiring right away', counts.says.get('now')))}
${menu('more', 'More filters', `<div class="chips" id="chips" aria-live="polite"></div><div class="narrow" id="narrow"></div>
${group('level', 'Experience', (Object.keys(LEVEL_LABELS) as Array<keyof typeof LEVEL_LABELS>).map((x) => opt('level', x, x === 'mid' ? 'Mid level or not stated' : LEVEL_LABELS[x], counts.levels.get(x))).join('') + opt('noexp', '1', 'No experience required', counts.says.get('noexp')) + opt('nodegree', '1', 'No degree needed', counts.says.get('nodegree')) + opt('train', '1', 'Will train', counts.says.get('train')) + '<p class="muted small">The last three show only postings that say so.</p>')}
${group('field', 'Category', facetFields.map((x, i) => opt('field', x, FIELD_LABELS[x], counts.fields.get(x)).replace('class="opt"', i < FIELD_SHOWN ? 'class="opt"' : 'class="opt extra"')).join('') + (facetFields.length > FIELD_SHOWN ? `<button type="button" class="linkish more-btn" data-more="field" aria-expanded="false">Show all ${facetFields.length}</button>` : ''))}
${group('role', 'Role', `<div class="city-add"><label class="sr" for="role-in">Any role</label><input id="role-in" type="text" list="role-list" placeholder="Any role, e.g. Nurse" autocomplete="off" enterkeyhint="done" maxlength="60"><button type="button" class="btn ghost sm" id="role-btn">Add</button></div><datalist id="role-list">${topRoles.slice(0, 200).map(([r]) => `<option value="${esc(r)}">`).join('')}</datalist><div id="role-top">${topRoles.slice(0, 3).map(([r, n]) => opt('role', r, r, n)).join('')}</div>`)}
${group('degree', 'Degree', `<p class="muted small" id="degree-help">Pick your highest degree. You'll see jobs that ask for it or less.</p><label class="opt"><input type="radio" name="degree" value="" checked><span>Any</span></label>${DEGREE_KEYS.map((x) => `<label class="opt"><input type="radio" name="degree" value="${x}"><span>${esc(DEGREE_LABELS[x])}</span></label>`).join('')}<label class="opt"><input type="checkbox" name="degreeunk" value="1" checked><span>Also show jobs that don't say what degree they need</span></label>${opt('offers', 'experience', OFFER_LABELS.experience, counts.says.get('experience'))}<p class="muted small">Only jobs that name a degree and say work experience will do instead.</p>`)}
${group('apply', 'Applying', opt('short', '1', `${SHORT_FORM} minutes or less`, counts.says.get('short')) + opt('quick', '1', 'Quick apply', counts.says.get('quick')) + opt('offers', 'record', OFFER_LABELS.record, counts.says.get('record')) + '<p class="muted small">Quick apply: no account to make first. Minutes come from the form’s questions; jobs whose form we can’t see are left out.</p>')}
${group('visa', 'Visa sponsorship', `<label class="opt"><input type="radio" name="visa" value="" checked><span>Any</span></label><label class="opt"><input type="radio" name="visa" value="ok"><span>Hide jobs that won't sponsor a visa</span></label><label class="opt"><input type="radio" name="visa" value="yes"><span>Says it sponsors visas</span></label><p class="muted small">Many postings don't say, so check the posting.</p>`)}
${group('hide', 'Hide jobs', `<label class="opt"><input type="checkbox" id="hide-seen" name="seen" value="1"><span>Hide jobs I viewed</span></label><label class="opt"><input type="checkbox" id="hide-applied" name="applied" value="1"><span>Hide jobs I applied to</span></label><div class="city-add"><label class="sr" for="hide-in">Company to hide</label><input id="hide-in" type="text" list="hide-list" placeholder="Company to hide" autocomplete="off" enterkeyhint="done"><button type="button" class="btn ghost sm" id="hide-btn">Hide</button></div><datalist id="hide-list"></datalist><p class="muted small" id="hide-msg" role="status"></p><ul class="hidden-cos" id="hidden-cos"></ul>`)}
<label class="opt" title="Only jobs whose title contains your search as written, closest titles first"><input type="checkbox" id="exact" name="exact" value="1" form="search"><span>Exact title match</span></label><label class="opt"><span>Jobs in</span><select id="region" name="region" form="search"><option value="us">United States + remote</option><option value="any">Everywhere</option></select></label><button type="button" class="linkish" id="guide-open" hidden>Help me search</button>
`)}
<details class="fgroup fbtn" data-group="you"><summary>For you<span class="picked"></span></summary><div class="fmenu"><fieldset><legend class="sr">For you</legend>
<div id="mine"><a href="${BASE}resume/">Add my resume</a></div>
<div class="pick-line" id="pick-line"><button type="button" class="linkish" data-pick="five" disabled>My 5 best jobs today</button><button type="button" class="linkish" data-pick="swipe" disabled>Swipe yes or no</button></div>
<div id="quick" role="group" aria-label="This search"></div>
<div class="searches" id="searches" role="group" aria-label="Saved searches" hidden></div>
<div class="left-off" id="left-off" hidden></div>
</fieldset></div></details>
<div class="fshade" id="fshade"></div>
</aside>
<div class="start">
<nav class="kinds" aria-label="Kinds of work">${KINDS.map((k) => `<a class="k-${k.field}" href="${BASE}?field=${k.field}&amp;sort=rel" data-work="${k.field}">${k.art}<b>${k.name}</b> <span>${jobsN(counts.fields.get(k.field) ?? 0)}</span></a>`).join('')}</nav>
<div class="taps" role="group" aria-label="Other ways to start"><a href="${BASE}browse/">All kinds of work</a><a href="${BASE}?workplace=remote&amp;sort=rel" data-tap="remote">Remote</a><a href="${BASE}?level=entry&amp;sort=rel" data-tap="entry">Entry level</a><button type="button" data-tap="near">Near me</button><button type="button" id="quick-start" disabled>Help me choose</button><a href="${BASE}resume/">Add my resume</a><button type="button" class="tour-line" id="tour-open">Quick tour</button></div>
<p class="tired"><a href="${BASE}job-board-complaints/">Tired of job boards? See what we do differently</a></p>
</div>
<dialog id="guide" aria-labelledby="guide-h"></dialog><dialog id="tour" aria-labelledby="tour-h"></dialog><dialog id="picks" aria-labelledby="picks-h"></dialog>
<form class="state-pick" id="state-pick" aria-labelledby="state-pick-h" hidden>
<label id="state-pick-h" for="state-pick-in">Where do you want to work?</label>
<input id="state-pick-in" type="text" list="state-pick-list" placeholder="City, state or ZIP code" autocomplete="off" autocapitalize="words" enterkeyhint="go" aria-describedby="state-pick-msg"><datalist id="state-pick-list">${Object.entries(STATE_NAMES).sort((a, b) => a[1].localeCompare(b[1])).filter(([c]) => counts.states.get(c)).map(([c, n]) => `<option value="${esc(n)}" label="${c} · ${fmt(counts.states.get(c) ?? 0)} jobs">`).join('')}</datalist>
<button class="btn solid sm" type="submit">Show jobs</button><button class="btn ghost sm" type="button" id="state-pick-skip">Not now</button>
<span class="small state-msg" id="state-pick-msg" role="status"></span>
</form>
<div class="layout">
<div class="results">
<h2 class="sr">Jobs</h2>
<div class="results-head"><p id="count" aria-live="polite" tabindex="-1"><strong>${fmt(usJobs)}</strong> jobs</p>
<span class="also"><span id="new-jobs" hidden></span><span id="keep" hidden></span><button type="button" class="linkish" id="clear-all" hidden>Clear all</button></span>
<label class="sort">Sort <select id="sort" name="sort"><option value="rel">Relevant</option><option value="new">Newest</option><option value="pay">Highest pay</option><option value="fast">Quickest to apply</option></select></label></div>
<div class="table-head" aria-hidden="true"><span>Role</span><span>Company</span><span>Location</span><span>Type</span><span>Pay</span><span>Posted</span></div>
<p class="swipe-tip small" id="swipe-tip" hidden>Swipe a job right to save it, left to hide it. <button type="button" class="linkish">Got it</button></p>
<p class="swipe-tip small" id="app-tip" hidden>Put ApplyPilot on your home screen. <a href="${BASE}app/">Show me how</a> <button type="button" class="linkish">No thanks</button></p>
<ol class="rows" id="rows">${firstRows}</ol>
<p class="showing muted" id="showing">Showing 1 to ${Math.min(50, different)} of ${fmt(different)}${different < firstList.length ? ' different jobs' : ''}</p>
<nav class="pager" id="pager" aria-label="Pages of jobs" hidden><button class="btn ghost" id="prev" type="button">← Previous</button><span id="page-no" class="mono"></span><button class="btn solid" id="next" type="button">Next 50 →</button></nav>
</div></div>
</section>
${popular.length ? `<section class="wrap popular" aria-labelledby="popular-h"><h2 id="popular-h">Popular searches</h2><p>${popular.map((l) => `<a href="${BASE}${l.path.slice(1)}">${esc(landingTitle(l))}</a>`).join('')}${START_LINKS.map(([key, label]) => `<a href="${BASE}${key}/">${label}</a>`).join('')}<a class="all" href="${BASE}browse/">All fields, cities and states →</a></p></section>` : ''}
<script id="boot" type="application/json">${JSON.stringify({ base: BASE, day: today, build: BUILD_ID, usJobs }).replace(/</g, '\\u003c')}</script>`;

const jobsPage = page({
  title: `Free job search, matched to you · ${NAME}`,
  description: `Search ${fmt(usJobs)} open jobs at ${fmt(usCompanies)} companies, free and with no account. Add your resume to see the jobs that fit you first. It stays in your browser.`,
  path: '/',
  body: jobsBody,
  // One search box and one button until the visitor searches: client/jobs.ts takes "simple" off then.
  bodyClass: 'home simple',
  scripts: ['assets/jobs.js'],
});
writeFileSync(join(out, 'index.html'), jobsPage);

write(
  'job',
  page({
    title: `Job · ${NAME}`,
    description: 'Job details, read from the company’s own job board.',
    path: '/job/',
    noindex: true,
    image: 'share-job',
    // The page is the same file for every job, so a shared link can't name the one behind it.
    share: { title: `See this job on ${NAME}`, description: 'Pay, place and what they ask for. Apply on the company’s own site. Free, no account.' },
    scripts: ['assets/early.js', 'assets/job.js'],
    body: `<div class="wrap narrow" id="job"><p class="muted wait">Loading the job…</p><noscript><p>This page needs JavaScript to show the job. <a href="${BASE}">Back to all jobs</a></p></noscript></div>
<script id="boot" type="application/json">${JSON.stringify({ base: BASE, day: today, report: FEEDBACK_ACTION, ...(EXTENSION_URL ? { ext: EXTENSION_URL } : {}) }).replace(/</g, '\\u003c')}</script>`,
  }),
);

// One static page per recent US job with a stated date, for search engines (the /job/ page is built in the browser and
// not indexed). Google's job listings read the JobPosting data; nothing here is invented: no date, no page.
const searchTypes = (j: Job) => (jobType(j) ? kindsOf(j).map((k) => ({ full: 'FULL_TIME', part: 'PART_TIME', contract: 'CONTRACTOR', intern: 'INTERN' })[k]) : []);
/** Companies with a page search engines can read: those with a few jobs here, the biggest first. The rest keep the page built in the browser. */
const COMPANY_PAGES = { most: 8000, jobs: 3, /** Fewer jobs than this: a page, but not in the sitemap. */ listed: 10 };
const companyPages = companySlugs(
  allFacts
    .filter((c) => c.jobs >= COMPANY_PAGES.jobs && c.name !== NO_NAME)
    .sort((a, b) => b.jobs - a.jobs || a.name.localeCompare(b.name))
    .slice(0, COMPANY_PAGES.most)
    .map((c) => c.name),
);
const companyPath = (name: string) => `/companies/${companyPages.get(name)}/`;
/** A company's page: the one search engines read when it has one. */
const companyLink = (name: string) => (companyPages.has(name) ? `${BASE}${companyPath(name).slice(1)}` : companyUrl(BASE, name));
const JOB_PAGES = 9000;
const couldHavePage = indexed.filter((j) => j.company !== NO_NAME && j.postedAt && j.description && jobOf.get(j.id)!.country !== 'intl');
const staticJobs = steadyPick(couldHavePage, JOB_PAGES)
  .map((j) => ({ ...j, about: postingHtml(j.description, j.company) }))
  .filter((j) => j.about);
console.log(`search pages: ${staticJobs.length} of ${couldHavePage.length} dated US jobs with text, ${companyPages.size} companies`);
for (const j of staticJobs) {
  const job = jobOf.get(j.id)!;
  const locs = places.get(j.id)!;
  // City and state as search engines want them; "Remote - US" is not a city, and a place we can't split goes as written.
  const hubs = [job.place, ...job.otherPlaces].filter(Boolean);
  const spots = addressesOf(hubs, locs, job.states);
  const lastDay = deadlineOf(j.description, job.posted || j.postedAt!.slice(0, 10));
  const types = searchTypes(job);
  const ld = {
    '@context': 'https://schema.org/',
    '@type': 'JobPosting',
    title: job.title,
    // The same words, headings and lists the page shows: search engines want both to agree, and HTML rather than one block.
    description: j.about,
    datePosted: job.posted || j.postedAt,
    // The last day to apply, only when the posting gives one: a search engine takes the job down by itself after it.
    ...(lastDay && lastDay >= today ? { validThrough: `${lastDay}T23:59` } : {}),
    // The logo is the company's own, from its job board; only said when this site serves it.
    hiringOrganization: { '@type': 'Organization', name: j.company, ...(SITE_URL && job.logo ? { logo: `${SITE_URL}/logos/${job.logo}` } : {}) },
    ...(job.workplace === 'remote' ? { jobLocationType: 'TELECOMMUTE', applicantLocationRequirements: (job.flags ?? 0) & FLAG.livesThere ? job.states.map((s) => ({ '@type': 'State', name: `${STATE_NAMES[s]}, USA` })) : { '@type': 'Country', name: 'USA' } } : {}),
    ...(spots.length ? { jobLocation: spots.map((address) => ({ '@type': 'Place', address })) } : {}),
    // Search engines ask for the base salary; an amount with commission in it is not one.
    ...(job.pay && !((job.flags ?? 0) & FLAG.notAllBase) && !['visit', 'session', 'class'].includes(job.pay.period) ? { baseSalary: { '@type': 'MonetaryAmount', currency: 'USD', value: { '@type': 'QuantitativeValue', ...((job.flags ?? 0) & FLAG.payMost ? {} : { minValue: job.pay.min }), ...((job.flags ?? 0) & FLAG.payLeast ? {} : { maxValue: job.pay.max }), unitText: { hour: 'HOUR', year: 'YEAR', week: 'WEEK', month: 'MONTH', day: 'DAY' }[job.pay.period as 'hour'] } } } : {}),
    ...(types.length ? { employmentType: types } : {}),
    directApply: false,
  };
  write(
    `j/${job.id}`,
    page({
      title: `${job.title} at ${j.company}${hubs[0] ? ` in ${job.place || job.otherPlaces[0]}` : job.workplace === 'remote' ? ' (remote)' : ''} · ${NAME}`,
      description: `${job.title} at ${j.company}${locs[0] ? `, ${locs[0]}` : job.workplace === 'remote' ? ', remote' : ''}. Free, no account: see the posting and apply on the company's own site.`,
      path: `/j/${job.id}/`,
      image: 'share-job',
      body: `<section class="wrap narrow"><nav class="muted small" aria-label="Breadcrumb"><a href="${BASE}">All jobs</a>${companyPages.has(j.company) ? ` › <a href="${esc(companyLink(j.company))}">${esc(j.company)}</a>` : ''}</nav>
<h1>${esc(job.title)}</h1><p><b>${esc(j.company)}</b> · ${esc(locs[0] ?? (job.workplace === 'remote' ? 'Remote' : 'Location not listed'))} · posted ${esc(job.posted || j.postedAt!)}${job.pay ? ` · ${esc(formatPay(job.pay, job.flags))}` : ''}</p>
<p class="hero-links"><a class="btn solid" href="${BASE}job/?id=${encodeURIComponent(job.id)}">See how you match</a><a class="btn ghost" href="${esc(safeUrl(j.url))}" rel="noopener nofollow">Apply on ${esc(siteOf(j))}</a></p>
<h2>About the role</h2><div class="desc">${j.about}</div>
${moreLinks({ ...job, more: moreOf(job) }).map((m) => `<p><a href="${esc(BASE + m.query)}">${esc(m.label)} →</a></p>`).join('')}
${ldScript(ld)}${SITE_URL && companyPages.has(j.company) ? ldScript(breadcrumbs(SITE_URL, [['All jobs', '/'], [j.company, companyPath(j.company)], [job.title, `/j/${job.id}/`]])) : ''}</section>`,
    }),
  );
}

const pagesIn = new Map<string, typeof pages>();
for (const l of pages) if (l.place) pagesIn.set(l.place, [...(pagesIn.get(l.place) ?? []), l]);
const cityPage = new Map(pages.filter((l) => l.theme === 'all').map((l) => [l.place, `${BASE}${l.path.slice(1)}`]));
// Landing pages per common role, theme and city, and per role in a city, for search engines: the newest 50 roles, rendered now.
for (const l of pages) {
  const title = landingTitle(l);
  const rows = rowsHtml(sortJobs(l.jobs, { ...f, sort: 'new' }, today));
  const parent = l.place ? pages.find((x) => x.role === l.role && x.theme === l.theme && !x.place) : undefined;
  const cities = l.place ? [] : pages.filter((x) => x.role === l.role && x.theme === l.theme && x.place).slice(0, 100);
  // In a city: its other pages, so "Jobs in Dallas" leads to its nurse jobs and its part-time ones.
  const here = l.place ? (pagesIn.get(l.place) ?? []).filter((x) => x !== l).slice(0, 40) : [];
  const companiesHere = new Set(l.jobs.map((j) => j.company)).size;
  write(
    l.path.slice(1, -1),
    page({
      title: `${title} (${fmt(l.jobs.length)} open) · ${NAME}`,
      description: `${title}: ${fmt(l.jobs.length)} open roles at ${fmt(companiesHere)} ${companiesHere === 1 ? 'company' : 'companies'}, read today from company job boards. Match them to your resume privately in your browser.`,
      path: l.path,
      body: `<section class="wrap"><nav class="muted small" aria-label="Breadcrumb"><a href="${BASE}">All jobs</a>${parent ? ` › <a href="${BASE}${parent.path.slice(1)}">${esc(landingTitle(parent))}</a>` : ''}</nav>
<h1>${esc(title)}</h1>
<p class="lede"><strong>${fmt(l.jobs.length)}</strong> open jobs at <strong>${fmt(companiesHere)}</strong> ${companiesHere === 1 ? 'company' : 'companies'}, updated ${esc(today)}. Every job links to the company's own posting.</p>
<p class="hero-links"><a class="btn solid" href="${BASE}resume/">Add my resume to rank these jobs</a><a href="${BASE}${landingQuery(l).replace(/&/g, '&amp;')}">Filter all ${fmt(l.jobs.length)} →</a></p>
<div class="table-head" aria-hidden="true"><span>Role</span><span>Company</span><span>Location</span><span>Type</span><span>Pay</span><span>Posted</span></div>
<ol class="rows">${rows}</ol>
${cities.length ? `<p class="browse-grid"><span>By city:</span> ${cities.map((c) => `<a href="${BASE}${c.path.slice(1)}">${esc(c.place)}</a>`).join(' ')}</p>` : ''}
${here.length ? `<p class="browse-grid"><span>More in ${esc(l.place)}:</span> ${here.map((c) => `<a href="${BASE}${c.path.slice(1)}">${esc(landingTitle(c).replace(` in ${c.place}`, ''))}</a>`).join(' ')}</p>` : ''}
${SITE_URL ? ldScript(breadcrumbs(SITE_URL, [['All jobs', '/'], ...(parent ? [[landingTitle(parent), parent.path] as const] : []), [title, l.path]])) : ''}</section>`,
    }),
  );
}

// Where the link in our Instagram and TikTok posts leads: the jobs they showed that are still open. One page per place, to know which one brings people.
const shownPosts = openPosts(new Map(jobs.map((j) => [j.id, j])));
for (const channel of Object.keys(CHANNELS)) {
  write(
    channel,
    page({
      title: `Jobs from our posts · ${NAME}`,
      description: 'The jobs in our posts that are still open. Free, no account.',
      path: `/${channel}/`,
      noindex: true,
      body: `<section class="wrap"><h1>Jobs from our posts</h1><p class="lede">Tap one to see it. Free, no account.</p>
${shownPosts.map(({ post, open, closed }) => `<h2>${esc(post.title)}</h2>${open.length ? `<ol class="rows">${rowsHtml(open)}</ol>` : ''}${closed ? `<p class="muted small">${closed} ${closed === 1 ? 'has' : 'have'} closed.</p>` : ''}<p><a class="btn solid" href="${BASE}${esc(post.more.query)}">${esc(post.more.label)}</a></p>`).join('\n')}</section>`,
    }),
  );
}

// Lists for people starting out or starting over (starters.ts). A list with nothing on it today keeps its page, so links stay good.
{
  const lc = (s: string) => s[0]!.toLowerCase() + s.slice(1);
  const about = (key: StarterKey): { h1: string; what: string; tips: string } => {
    if (key === 'new-grads') return { h1: 'Jobs for new graduates', what: 'open jobs that say they want new or recent graduates', tips: `<p>Still in school? See <a href="${BASE}?type=intern&amp;sort=new">internships</a>.</p>` };
    if (key === 'teens') return { h1: 'Jobs for teens', what: 'open jobs that say they hire under 18', tips: `<p>Some states ask for a work permit, and hours are limited under 16. <a href="https://www.dol.gov/agencies/whd/state/age-certificates" rel="noopener">See your state’s rules</a>.</p><p>No jobs before this? <a href="${BASE}resume/">Make a first resume</a>.</p>` };
    if (key === 'career-change') return { h1: 'Change careers', what: 'open jobs that say career changers are welcome', tips: '' };
    const name = lc(PAST_NAMES[key.split('/')[1] as keyof typeof PAST_NAMES]);
    return { h1: `New careers after ${name} work`, what: `open jobs in other kinds of work that count ${name} experience`, tips: `<p><a href="${BASE}resume/">Add my resume</a> to see which jobs fit best.</p>` };
  };
  for (const key of starterKeys) {
    const list = starters.get(key)!;
    const { h1, what, tips } = about(key);
    const { html, rows } = starterRows(list, ROWS, today, BASE);
    const tally = (of: (j: Job) => readonly string[]) => {
      const n = new Map<string, number>();
      for (const e of list) for (const x of of(e.job)) n.set(x, (n.get(x) ?? 0) + 1);
      return n;
    };
    const states = tally((j) => j.states);
    const remote = list.filter((e) => e.job.workplace === 'remote').length;
    const fields = [...tally((j) => [j.field])].sort((a, b) => b[1] - a[1]);
    const option = (value: string, label: string, n: number) => `<option value="${esc(value)}">${esc(label)} (${fmt(n)})</option>`;
    const ages = [14, 15, 16, 17].map((a) => [a, list.filter((e) => (e.age ?? 99) <= a).length] as const).filter(([, n]) => n);
    const hub = key === 'career-change';
    const sub = key.startsWith('career-change/');
    write(
      key,
      page({
        title: `${h1} (${fmt(list.length)} open) · ${NAME}`,
        description: `${fmt(list.length)} ${what}, in the posting’s own words. Read from company job boards. Free, no account.`,
        path: `/${key}/`,
        noindex: !list.length,
        scripts: ['assets/starters.js'],
        start: key,
        body: `<section class="wrap start-page"><nav class="muted small" aria-label="Breadcrumb"><a href="${BASE}">All jobs</a>${sub ? ` › <a href="${BASE}career-change/">Change careers</a>` : ''}</nav>
<h1>${esc(h1)}</h1>
${hub ? `<p class="lede">What work have you done? See other jobs that count it.</p><p id="from-resume" hidden></p>
<ul class="past-list">${PASTS.map((p) => [p, starters.get(`career-change/${p}`)!.length] as const).filter(([, n]) => n).map(([p, n]) => `<li><a href="${BASE}career-change/${p}/">${esc(PAST_NAMES[p])} <span class="n">${fmt(n)}</span></a></li>`).join('')}</ul><h2>Career changers welcome</h2>` : ''}
<p class="lede"><strong>${fmt(list.length)}</strong> ${esc(what)}.</p>
${list.length ? `<form id="start-form" class="start-form">${ages.length ? `<label>My age <select name="age"><option value="">Any</option>${ages.map(([a, n]) => option(String(a), String(a), n)).join('')}</select></label>` : ''}<label>Where <select name="state"><option value="">Anywhere</option>${remote ? option('remote', 'Remote', remote) : ''}${Object.entries(STATE_NAMES).filter(([c]) => states.get(c)).sort((a, b) => a[1].localeCompare(b[1])).map(([c, n]) => option(c, n, states.get(c)!)).join('')}</select></label><label>Kind of work <select name="field"><option value="">Any</option>${fields.map(([x, n]) => option(x, FIELD_LABELS[x as keyof typeof FIELD_LABELS] ?? x, n)).join('')}</select></label></form>` : ''}
<p id="start-count" class="small" role="status">${list.length ? '' : 'None today. New jobs come in twice a day.'}</p>
<ol class="rows" id="start-rows">${html}</ol>
<p><button type="button" class="btn ghost" id="start-more"${rows <= ROWS ? ' hidden' : ''}>Show more jobs</button></p>
${tips}
<script id="boot" type="application/json">${JSON.stringify({ base: BASE, day: today })}</script>
${SITE_URL ? ldScript(breadcrumbs(SITE_URL, [['All jobs', '/'], ...(sub ? [['Change careers', '/career-change/'] as const] : []), [h1, `/${key}/`]])) : ''}</section>`,
      }),
    );
  }
}

// Every popular search on one page: the way in for search engines, and for people who would rather tap than type.
{
  const link = (l: (typeof pages)[number]) => `<a href="${BASE}${l.path.slice(1)}">${esc(landingTitle(l))} <span class="n">${fmt(l.jobs.length)}</span></a>`;
  const top = pages.filter((l) => l.theme && !l.place);
  const block = (h: string, list: typeof pages) => (list.length ? `<div class="browse popular"><h2>${h}</h2><p>${list.map(link).join('')}</p></div>` : '');
  write(
    'jobs',
    page({
      title: `Popular job searches · ${NAME}`,
      description: `Remote, part-time, warehouse, nursing, driving and more: ${fmt(usJobs)} open US jobs by the searches people make most.`,
      path: '/jobs/',
      body: `<section class="wrap"><nav class="muted small" aria-label="Breadcrumb"><a href="${BASE}">All jobs</a></nav><h1>Popular searches</h1>
${block('How you want to work', top.filter((l) => isPlainSearch(l.theme!)))}
${block('Kinds of work', top.filter((l) => !isPlainSearch(l.theme!)).sort((a, b) => landingTitle(a).localeCompare(landingTitle(b))))}
${block('From home', pages.filter((l) => l.theme && l.place === 'Remote'))}
${block('Big cities', pages.filter((l) => l.theme === 'all').slice(0, 40))}
${block('Job titles', pages.filter((l) => l.role && !l.place).slice(0, 60))}</section>`,
    }),
  );
}

// One page per US state with jobs: the newest 50 roles in it, and honest counts (see states.ts).
for (const st of statePgs) {
  const rows = rowsHtml(sortJobs(st.jobs, { ...f, sort: 'new' }, today));
  const q = `?state=${st.code}&amp;sort=new`;
  const onsite = st.jobs.length - st.remote;
  const fieldsHere = new Map<string, number>();
  for (const j of st.jobs) fieldsHere.set(j.field, (fieldsHere.get(j.field) ?? 0) + 1);
  const topFields = [...fieldsHere.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  write(
    st.path.slice(1, -1),
    page({
      title: `${fmt(st.jobs.length)} jobs in ${st.name} · ${NAME}`,
      description: `${fmt(st.jobs.length)} open jobs in ${st.name} at ${fmt(st.companies)} companies, read daily from company job boards. Each links to the company's own posting.`,
      path: st.path,
      body: `<section class="wrap"><nav class="muted small" aria-label="Breadcrumb"><a href="${BASE}">All jobs</a> › <a href="${BASE}states/">By state</a></nav>
<h1>Jobs in ${esc(st.name)}</h1>
<p class="lede"><strong>${fmt(st.jobs.length)}</strong> open jobs at <strong>${fmt(st.companies)}</strong> ${st.companies === 1 ? 'company names' : 'companies name'} ${esc(st.name)}: <strong>${fmt(onsite)}</strong> on-site or hybrid and <strong>${fmt(st.remote)}</strong> remote.${st.newThisWeek ? ` <strong>${fmt(st.newThisWeek)}</strong> were posted in the last 7 days.` : ''} Updated ${esc(today)}. Every job links to the company's own posting.</p>
<p class="muted small">A job that names several states counts in each of them. <strong>Remote jobs open across the US</strong> (the posting names no state, so they are not counted above): <a href="${BASE}?workplace=remote&amp;sort=new">${fmt(remoteWide.length)} remote US jobs</a>.</p>
<p class="hero-links"><a class="btn solid" href="${BASE}resume/">Add my resume to rank these jobs</a><a href="${BASE}${q}">Filter all ${fmt(st.jobs.length)} →</a><a href="${BASE}${q}&amp;remote=1">…and remote US jobs too →</a></p>
${st.cities.length ? `<div class="browse"><h3>Cities in ${esc(st.name)}</h3><p>${st.cities.slice(0, 20).map(([p, n]) => `<a href="${cityPage.get(p) ?? `${BASE}?place=${encodeURIComponent(p)}&amp;sort=new`}">${esc(p)} <span class="n">${fmt(n)}</span></a>`).join('')}</p></div>` : ''}
<div class="browse"><h3>Fields in ${esc(st.name)}</h3><p>${topFields.map(([x, n]) => `<a href="${BASE}${q}&amp;field=${esc(x)}">${esc(FIELD_LABELS[x as keyof typeof FIELD_LABELS] ?? x)} <span class="n">${fmt(n)}</span></a>`).join('')}</p></div>
<div class="table-head" aria-hidden="true"><span>Role</span><span>Company</span><span>Location</span><span>Type</span><span>Pay</span><span>Posted</span></div>
<ol class="rows">${rows}</ol></section>`,
    }),
  );
}
// A way in for people who search in Spanish: the jobs people ask for most, by the Spanish words the search knows (spanish.ts).
const esLinks = (items: Array<[label: string, query: string]>) =>
  items
    .map(([label, query]) => [label, query, jobsMatching(jobs, filtersFromQuery(query), today).length] as const)
    .filter(([, , n]) => n > 0)
    .map(([label, query, n]) => `<a href="${esc(BASE + query)}">${esc(label)} <span class="n">${fmt(n)}</span></a>`)
    .join('');
write(
  'es',
  page({
    lang: 'es',
    title: `Trabajos en Estados Unidos · ${NAME}`,
    description: 'Busca trabajo en español: limpieza, almacén, cocina, construcción, chofer y más. Gratis y sin cuenta. Cada trabajo lleva a la página de la empresa.',
    path: '/es/',
    image: 'share-es',
    body: `<section class="wrap"><h1>Busca trabajo en español</h1>
<p class="lede"><strong>${fmt(usJobs)}</strong> trabajos en Estados Unidos. Gratis y sin crear una cuenta.</p>
<form class="search" role="search" action="${BASE}" method="get"><label class="sr" for="es-q">Buscar trabajos</label><input id="es-q" name="q" type="search" placeholder="Por ejemplo: cajero, limpieza, chofer" autocomplete="off"><button class="btn solid" type="submit">Buscar</button></form>
<div class="browse"><h2>Trabajos más buscados</h2><p>${esLinks([['Limpieza', '?q=limpieza'], ['Almacén', '?q=almacen'], ['Cocina', '?q=cocinero'], ['Meseros', '?q=mesero'], ['Cajeros', '?q=cajero'], ['Construcción', '?q=construccion'], ['Choferes', '?q=chofer'], ['Cuidado de personas', '?q=cuidadora'], ['Enfermería', '?q=enfermera'], ['Mantenimiento', '?q=mantenimiento'], ['Jardinería', '?q=jardinero'], ['Mecánicos', '?q=mecanico'], ['Electricistas', '?q=electricista'], ['Plomeros', '?q=plomero'], ['Soldadores', '?q=soldador'], ['Seguridad', '?q=guardia'], ['Ventas', '?q=ventas'], ['Bilingüe', '?q=bilingue']])}</p>
<h2>Como te convenga</h2><p>${esLinks([['Medio tiempo', '?type=part'], ['Sin experiencia', '?noexp=1'], ['Sin título universitario', '?nodegree=1'], ['Desde casa', '?workplace=remote'], ['Publicados esta semana', '?posted=7&sort=new']])}</p></div>
<h2>Cómo funciona</h2>
<ol><li>Busca con tus propias palabras. Por ejemplo: “limpieza en Dallas”.</li><li>Abre un trabajo y mira qué piden y cuánto pagan.</li><li>Presiona “Apply” para solicitarlo en la página de la empresa.</li></ol>
<p>Casi todos los anuncios, y el resto de este sitio, están en inglés.</p>
<h2 id="solicitud">Qué preguntan las solicitudes</h2>
<p>Las solicitudes también están en inglés. Toca un tema para ver qué significa cada pregunta.</p>
${FORM_WORDS.map((g) => `<details class="more"><summary>${esc(g.title)}</summary><dl class="form-words">${g.rows.map(([en, es]) => `<div><dt lang="en">${esc(en)}</dt><dd>${esc(es)}</dd></div>`).join('')}</dl></details>`).join('\n')}
<p class="trust-line"><strong>Cuidado con las estafas.</strong> Una empresa de verdad nunca te pide dinero para darte trabajo.</p></section>`,
  }),
);
// Every way into the list, on one page: the home page links here instead of carrying a wall of links.
const browseList = (title: string, links: Array<[href: string, label: string, n?: number]>) =>
  links.length ? `<section><h2>${title}</h2><ul>${links.map(([href, label, n]) => `<li><a href="${BASE}${href}">${esc(label)}</a>${n === undefined ? '' : ` <span class="n">${fmt(n)}</span>`}</li>`).join('')}</ul></section>` : '';
write(
  'browse',
  page({
    title: `Browse jobs · ${NAME}`,
    description: `Open jobs by field, city, state, role, level and pay, with counts, read daily from company job boards.`,
    path: '/browse/',
    body: `<div class="wrap browse-all"><nav class="muted small" aria-label="Breadcrumb"><a href="${BASE}">All jobs</a></nav>
<h1>Browse jobs</h1>
${browseList('Popular', [...popular.map((l): [string, string, number] => [l.path.slice(1), landingTitle(l), l.jobs.length]), ['jobs/', 'All popular searches']])}
${browseList('Starting out or starting over', START_LINKS.map(([key, label]) => [`${key}/`, label, starters.get(key)!.length]))}
${browseList('Fields', facetFields.map((x) => [`?field=${x}&amp;sort=rel`, FIELD_LABELS[x], counts.fields.get(x)]))}
${browseList('Roles', pages.filter((l) => l.role && !l.place).slice(0, 24).map((l) => [l.path.slice(1), l.role, l.jobs.length]))}
${browseList('Cities', topPlaces.map(([p, n]) => [`?place=${encodeURIComponent(p)}&amp;sort=rel`, p, n]))}
${browseList('States', statePgs.map((st) => [st.path.slice(1), st.name, st.jobs.length]))}
${browseList('Levels', (Object.keys(LEVEL_LABELS) as Array<keyof typeof LEVEL_LABELS>).map((x) => [`?level=${x}&amp;sort=rel`, LEVEL_LABELS[x], counts.levels.get(x) ?? 0]))}
${browseList('Pay', [[`?pay=100000&amp;sort=pay`, '$100k and up'], [`?pay=200000&amp;sort=pay`, '$200k and up'], [`?pay=300000&amp;sort=pay`, '$300k and up']])}
</div>`,
  }),
);

write(
  'states',
  page({
    title: `Jobs by state · ${NAME}`,
    description: `Open jobs in every US state, with counts, read daily from company job boards.`,
    path: '/states/',
    body: `<section class="wrap"><nav class="muted small" aria-label="Breadcrumb"><a href="${BASE}">All jobs</a></nav>
<h1>Jobs by state</h1>
<p class="lede">A job counts in each state its posting names. <a href="${BASE}?workplace=remote&amp;sort=new">${fmt(remoteWide.length)} remote US jobs</a> name no state and are listed apart.</p>
<ul class="state-index">${statePgs.map((st) => `<li><a href="${BASE}${st.path.slice(1)}">${esc(st.name)}</a> <span class="n">${fmt(st.jobs.length)}</span>${st.newThisWeek ? ` <span class="muted small">${fmt(st.newThisWeek)} new this week</span>` : ''}</li>`).join('')}</ul></section>`,
  }),
);

write(
  'company',
  page({
    title: `Company · ${NAME}`,
    description: 'What a company does, its open jobs and the pay it lists, from its own job postings.',
    path: '/company/',
    noindex: true,
    scripts: ['assets/early.js', 'assets/company.js'],
    body: `<div class="wrap narrow" id="company"><p class="muted wait">Loading the company…</p><noscript><p>This page needs JavaScript. <a href="${BASE}companies/">Back to all companies</a></p></noscript></div>
<script id="boot" type="application/json">${JSON.stringify({ base: BASE, day: today })}</script>`,
  }),
);
/** The same count a company's own page shows: jobs in the US or remote, or all of them when it has none here. */
const companiesHere = new Map(companies);
const usCount = new Map<string, number>();
for (const j of jobs) if (j.country !== 'intl') usCount.set(j.company, (usCount.get(j.company) ?? 0) + 1);
for (const [name, n] of usCount) companiesHere.set(name, n);
// Companies with jobs in the US or remote first; one with none here says so.
const logoOf = new Map(jobs.filter((j) => j.logo).map((j) => [j.company, j.logo!]));
const companyRows = [...companiesHere.entries()]
  .filter(([name]) => name !== NO_NAME)
  .sort((a, b) => Number(usCount.has(b[0])) - Number(usCount.has(a[0])) || b[1] - a[1] || a[0].localeCompare(b[0]))
  .map(([name, n]): CompanyRow => (logoOf.has(name) ? [name, n, usCount.has(name) ? 0 : 1, logoOf.get(name)!] : usCount.has(name) ? [name, n] : [name, n, 1]));
writeFileSync(join(out, 'data', 'companies.js'), JSON.stringify(companyRows));
write(
  'companies',
  page({
    title: `${fmt(usCompanies)} companies hiring · ${NAME}`,
    description: `Every company in the ${NAME} index, with its number of open roles.`,
    path: '/companies/',
    body: `<section class="wrap"><h1>Companies hiring</h1><p class="lede">${fmt(usCompanies)} companies with US or remote jobs today${companies.size > usCompanies ? `, and ${fmt(companies.size - usCompanies)} hiring only abroad` : ''}.</p>
<label class="sr" for="cq">Find a company</label><input id="cq" class="filter-box" type="search" placeholder="Find a company" autocomplete="off">
<p id="cq-said" class="muted small" role="status">${companyRows.length > COMPANIES_AT_ONCE ? 'The ones with the most jobs first.' : ''}</p>
<ul class="company-list" id="company-list">${companyRows.slice(0, COMPANIES_AT_ONCE).map((c) => companyRowHtml(c, BASE, companyLink(c[0]))).join('')}</ul>
<p><button type="button" class="btn ghost" id="more-companies"${companyRows.length > COMPANIES_AT_ONCE ? '' : ' hidden'}>Show more</button></p></section>
<script id="boot" type="application/json">${JSON.stringify({ base: BASE, day: today })}</script>`,
    scripts: ['assets/companies.js'],
  }),
);

// A page per company with a few jobs here, for search engines and for anyone without scripts: the same facts, counts and
// newest jobs the page built in the browser shows, all from its own postings.
{
  const jobsWord = (n: number) => `${fmt(n)} open ${n === 1 ? 'job' : 'jobs'}`;
  for (const c of allFacts) {
    if (!companyPages.has(c.name)) continue;
    const where = c.places.slice(0, 2).map(([p]) => p);
    write(
      companyPath(c.name).slice(1, -1),
      page({
        title: `${c.name} jobs (${fmt(c.jobs)} open) · ${NAME}`,
        description: `${jobsWord(c.jobs)} at ${c.name}${where.length ? ` in ${where.join(' and ')}${c.places.length > 2 ? ' and more' : ''}` : ''}${c.pay ? `. Usual pay ${formatPay(c.pay)}` : ''}. Read from its own job board on ${today}; you apply on its site.`,
        path: companyPath(c.name),
        body: `<div class="wrap narrow" id="company">${companyHtml(c, { base: BASE, day: today, linkTo: companyLink })}
${SITE_URL ? ldScript(breadcrumbs(SITE_URL, [['All jobs', '/'], ['Companies', '/companies/'], [c.name, companyPath(c.name)]])) : ''}</div>`,
      }),
    );
  }
}

write(
  'resume',
  page({
    title: `Add my resume · ${NAME}`,
    description: 'Rank every open job by how well it fits your resume. Runs entirely in your browser.',
    path: '/resume/',
    image: 'share-resume',
    scripts: ['assets/resume.js'],
    google: true,
    body: `<section class="wrap narrow" id="resume-app"><h1>Add my resume</h1>
<p class="lede">See the jobs that fit you first, and what to fix on your resume. It stays <strong>in this browser</strong>: no account, no upload.</p>
<noscript><p>Resume matching needs JavaScript.</p></noscript><div id="resume-root"></div></section>
<script id="boot" type="application/json">${JSON.stringify({ base: BASE, day: today, ...(GOOGLE_CLIENT_ID ? { google: GOOGLE_CLIENT_ID } : {}) })}</script>`,
  }),
);

write(
  'saved',
  page({
    title: `My jobs · ${NAME}`,
    description: 'Jobs you saved or marked as applied, kept in this browser.',
    path: '/saved/',
    noindex: true,
    scripts: ['assets/saved.js'],
    body: `<section class="wrap"><h1>My jobs</h1><p class="lede">Saved only in this browser. <a href="${BASE}answers/">My answers</a></p><div id="saved-root"><p class="muted wait">Loading…</p></div></section>
<script id="boot" type="application/json">${JSON.stringify({ base: BASE, day: today, ...(offline.length ? { down: offline } : {}) })}</script>`,
  }),
);

// An older browser can't run the page's script (nor the bookmark, which uses the same rules): the line inside phone-root then stays.
write(
  'phone',
  page({
    title: `Fill job forms on your phone · ${NAME}`,
    description: 'A free bookmark that fills job application forms on an iPhone or Android phone from your own answers. No app, no account.',
    path: '/phone/',
    scripts: ['assets/phone.js'],
    body: `<section class="wrap narrow"><h1>Fill forms on your phone</h1><p class="lede">Set it up once. Then a tap fills job forms.</p><p class="small muted">Needs iOS 16.4 or newer, or Chrome on Android.</p><noscript><p>This needs JavaScript.</p></noscript><div id="phone-root"><p class="phone-old"><b>Nothing here yet? This phone may be too old for Fill.</b> Update it in Settings, or apply on a computer.</p></div>
<details class="more"><summary>Good to know</summary><ul><li>You check every answer and press Submit yourself.</li><li>Add your resume file yourself.</li><li>Your details are in the bookmark. If your phone syncs bookmarks, it syncs too. Nothing is sent to us.</li><li>Changed a detail? Set it up again.</li><li>It doesn't work on LinkedIn, Indeed and a few other sites. Copy from <a href="${BASE}answers/">My answers</a> there.</li></ul></details></section>
<script id="boot" type="application/json">${JSON.stringify({ base: BASE, day: today })}</script>`,
  }),
);

// A made-up form to try the Fill bookmark on. It sends nothing: no action, no button that submits.
write(
  'phone/try',
  page({
    title: `Practice form · ${NAME}`,
    description: 'A made-up job form to try your Fill bookmark on. Nothing is sent.',
    path: '/phone/try/',
    noindex: true,
    body: `<section class="wrap narrow"><h1>Practice form</h1><p class="lede"><b>iPhone:</b> tap the address bar, then <b>Fill</b>.<br><b>Android:</b> type <b>Fill</b> in the address bar, tap the one with a star.</p>
<form class="phone-form" data-applypilot-practice><label><span>First name *</span><input name="first_name" type="text" required></label><label><span>Last name *</span><input name="last_name" type="text" required></label><label><span>Email *</span><input name="email" type="email" required></label><label><span>Phone</span><input name="phone" type="tel"></label><label><span>Are you legally authorized to work in the United States? *</span><select name="auth" required><option value="">Select</option><option>Yes</option><option>No</option></select></label></form>
<p class="small muted">Made up. Nothing is sent.</p><p class="small"><a href="${BASE}phone/">Didn't fill? Go back a step</a></p></section>`,
  }),
);

write(
  'app',
  page({
    title: `Add ${NAME} to your home screen`,
    description: `Open ${NAME} from your iPhone or Android home screen like an app. Free, nothing to download.`,
    path: '/app/',
    scripts: ['assets/app.js'],
    body: `<section class="wrap narrow prose" id="add-app"><h1>Add to your home screen</h1><p class="lede">Open ${NAME} like an app. Free, nothing to download.</p>
<p id="app-in" hidden>You're in it now. <a href="${BASE}">See the jobs</a></p>
<p id="app-now" hidden><button class="btn solid" type="button" id="app-add">Add ${NAME}</button> <span role="status" id="app-said"></span></p>
<div id="app-ios"><h2>iPhone</h2><ol><li>Open this page in Safari.</li><li>Tap Share (the square with an arrow). Don't see it? Tap ••• first.</li><li>Tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</li></ol>
<p class="muted small">On iPhone the icon keeps its own saved jobs and resume, apart from Safari's. To bring yours: in Safari open <a href="${BASE}saved/">My jobs</a> and press “Back up”, then in the app open My jobs and press “Restore”.</p></div>
<div id="app-android"><h2>Android</h2><ol><li>Open this page in Chrome.</li><li>Tap the menu (⋮).</li><li>Tap <strong>Add to Home screen</strong>, then <strong>Install</strong>.</li></ol><p class="muted small">Your saved jobs and resume are there already.</p></div></section>`,
  }),
);

write(
  'answers',
  page({
    title: `My answers · ${NAME}`,
    description: 'Type your usual application answers once, then copy them with one tap. Kept in this browser.',
    path: '/answers/',
    noindex: true,
    scripts: ['assets/answers.js'],
    body: `<section class="wrap narrow"><h1>My answers</h1><p class="lede">Type them once. Copy them into any form. They stay in this browser. On a phone? <a href="${BASE}phone/">Fill forms with one tap</a>.</p><noscript><p>Saving answers needs JavaScript.</p></noscript><div id="answers-root"></div><div id="story-root"></div><p class="answers-status small" id="answers-status" role="status"></p></section>
<script id="boot" type="application/json">${JSON.stringify({ base: BASE, day: today })}</script>`,
  }),
);

write(
  'about',
  page({
    title: `How it works · ${NAME}`,
    description: `How ${NAME} finds jobs and matches them to your resume without collecting your data.`,
    path: '/about/',
    body: `<article class="wrap narrow prose"><h1>How it works</h1>
<p class="lede">Free, no account. Your resume stays in your browser. <a href="${BASE}#tour">Take the quick tour</a></p>
<ol class="flow" aria-label="How it works in five steps"><li><b>We look</b><span>Company job pages, every night</span></li><li><b>You search</b><span>By job, place and pay</span></li><li><b>We match</b><span>Your resume, in your browser only</span></li><li><b>You tailor</b><span>A one-page resume from your own lines</span></li><li><b>You apply</b><span>On the company’s own site</span></li></ol>
<h2 id="scams">How we keep scams out</h2><p>We work hard to keep fake jobs off ${NAME}:</p><ul>
<li><strong>Real companies only.</strong> Every listing comes from an employer's own job board and links to it.</li>
<li><strong>Fresh jobs only.</strong> We hide jobs posted more than ${MAX_AGE_DAYS} days ago, taken down, filled, past their deadline, or open only to current employees.</li>
<li><strong>Scam check on every job.</strong> We leave out postings that ask you to pay, buy gift cards or equipment, take crypto, reship packages, share bank or Social Security details up front, or contact "HR" on WhatsApp, Telegram or a personal email.</li>
<li><strong>A note when something is worth checking.</strong> If a real posting asks for something unusual, or the company warns of fake recruiters, the job page tells you.</li>
<li><strong>Paid jobs only.</strong> We leave out unpaid and volunteer work, paid surveys and studies, and a few companies that repeat one ad with no pay in dozens of cities.</li>
<li><strong>One job, one listing.</strong> The same job posted many times by one company is listed once where we can tell.</li></ul>
<p>No filter is perfect. If a job asks for money or feels off, stop and press “Report a wrong job” on its page. We'll check it.</p>
<h2>What we never do</h2><ul><li>Upload, store or sell your resume or any personal data. There are no accounts. (The only things we receive are feedback and job reports you choose to send, and a count of visitors that doesn’t say who they are.)</li><li>Use ad trackers, analytics cookies or third-party scripts${GOOGLE_CLIENT_ID ? ' (except Google’s sign-in, on Add my resume, only after you press “Continue with Google”)' : ''}.</li><li>Apply to a job for you. You review and submit every application yourself.</li><li>Crawl or automate LinkedIn or Indeed, or get around any site's access controls. (The extension's resume scan reads a posting you have open, on any site, only when you press Scan.)</li></ul>
<h2 id="phone">On a phone</h2><p>Phone browsers don't take the extension. <a href="${BASE}phone/">Fill on a phone</a> makes a bookmark that fills a form from your answers when you tap it. You check and submit.</p>
<h2 id="extension">The Chrome extension</h2><ul>
<li><strong>Scans a posting.</strong> On the job posting you have open, on any site, its toolbar button shows a match score and the keywords your resume has and doesn't, underlined on the page in green and red.</li>
<li><strong>Fills forms for you to check.</strong> On Greenhouse, Lever and Ashby with a button on the form, and on Workday, BambooHR, iCIMS and other job sites too if you allow it. Elsewhere (never LinkedIn or Indeed) press “Fill this form” in the toolbar popup. With it installed, job pages here show “Fill with extension”, which opens the company's form with your answers ready to fill. Going through your saved jobs, “I submitted it, next job” on a form opens the next one.</li>
<li><strong>A resume for each job.</strong> Fill attaches a one-page resume made for that job from your own lines, word for word. One press swaps in your own file.</li>
<li><strong>A copy of what you sent.</strong> When you press Submit, your answers are saved by job on your computer. Delete any of them, or turn it off.</li>
<li><strong>Never submits.</strong> You check every answer and press Submit yourself. A required question it has no answer for is left for you.</li></ul>
<p>It doesn't look for jobs itself: finding jobs is what this website is for.</p>
<h2>The details</h2>
<details class="more"><summary><h2>Where the jobs come from</h2></summary><p>Every day ${NAME} reads the public job boards of ${fmt(companies.size)} companies (on Greenhouse, Lever, Ashby, Workable, Recruitee, BambooHR, Breezy HR, Personio, Gem, Teamtailor, JazzHR, Hireology, Paylocity, Oracle, iSolved, AppliTrack and Workday, and on some employers' own careers sites) and the federal government's jobs from <a href="https://www.usajobs.gov/">USAJOBS</a>, and lists open roles posted in the last ${MAX_AGE_DAYS} days, leaving out older listings the company keeps up, template or test postings, postings that link anywhere but the company's own job system, postings with common scam signs (such as asking you to message on WhatsApp, pay a fee or for training, buy gift cards, reship packages, take pay in crypto, or send a resume to a personal Gmail address), and unpaid or volunteer roles. The list of companies comes from public, community-kept job lists and Common Crawl's free public web index. A job disappears from ${NAME} once the company takes it down, or once it's more than ${MAX_AGE_DAYS} days old. Each listing links to the company's own posting, and you always apply on the company's site. City locations, used for “within 25 miles”, come from <a href="https://www.geonames.org/">GeoNames</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>) and US ZIP codes; distances are in a straight line and worked out in your browser. Federal jobs link to their official announcement on USAJOBS; ${NAME} isn't part of, or endorsed by, the U.S. Office of Personnel Management or any agency. “Similar jobs pay” on a job page is the middle half of what companies state for the same title and level, one figure per company, and is shown only when at least five say. With eight or more in the job's own state (or, for a remote job, the country), the page also says whether this job pays less, more or about the same.</p></details>
<details class="more"><summary><h2>Finding jobs</h2></summary><p>Filter by field, city, workplace, job type, level (including postings that say no experience is required), internship term, posting date and pay; each group folds open and shut. Type any US city with its state (“Dallas, Texas” or “Dallas, TX”) to see jobs that list that city in any of their locations, and tick “Also show remote jobs” to add remote roles. Internship terms (summer, fall, winter, spring) come from the internship's title, so an internship that doesn't name its term shows only when no term is picked. “Help me search” asks a few short questions and sets these filters for you; your answers aren't saved.</p></details>
<details class="more"><summary><h2>How matching works</h2></summary><p>When you add your resume, your browser reads it and keeps your job titles (the ones you’ve held, and one your summary asks for), the skills your resume names (which you can edit) and your years of experience for matching, plus your resume's text for tailored resumes (below), all in this browser. Each job gets a score out of 100: skills the posting asks for that you have (40), how close the title is to roles you've held, the first in your list counting most (30), experience asked versus yours (20), and location (10). Jobs in an unrelated field score much lower. In the list, scores are a quick estimate from each job's title and listed skills; open a job for the score from its full text. Skills are the tools, kinds of work, and licenses or certifications a posting names; a tool or a license counts fully and a general kind of work counts half. A skill counts if your resume names it, or if it's clearly part of one you named (PostgreSQL is SQL; a Class A CDL is a CDL); those are used for scoring only and never added to your resume. When this site learns to recognise more skills, your browser reads your saved resume again for them. Searching by a skill finds jobs whose posting asks for it.</p></details>
<details class="more"><summary><h2>Fit reasons and things to check</h2></summary><p>With your resume added, a job page lists why the job fits and where it falls short: skills the posting asks for that your resume names or doesn't (split into requirements and nice-to-haves), years asked versus yours, how close the title is to roles you've held, the job's level, and location. Every job page with a description also points out requirements that can rule someone out (a security clearance, US citizenship or a green card, no visa sponsorship, a degree with no experience alternative), quoting the posting's own words. If you've added your resume, your browser compares the degree and clearance lines with it. These are checks to help you read the posting, not decisions: read the full posting to be sure.</p></details>
<details class="more"><summary><h2>Tailored resumes and the apply kit</h2></summary><p>On any job page, “Get my apply kit” puts together a tailored resume, a short cover letter and the answers you saved on <a href="${BASE}answers/">My answers</a>, for you to copy into the company's form. “Apply one by one” on My jobs takes you through your saved jobs in turn. Saved them on your phone? Press “Send to computer” and open the link there. You apply on each company's site yourself. The resume is a one-page PDF built from your own resume: it picks the bullet points that fit the job best, keeps every role with its real title and dates, and fills one page with the most relevant lines (a second page is used only when one page can't hold every job). Your own section headings and the subheadings inside a job stay. Every line is copied word for word from your resume; nothing is added, reworded or invented, and a check refuses any line it can't trace back. The PDF is made in your browser and downloaded to your device; read it over before you send it.</p></details>
<details class="more"><summary><h2>Cover letters</h2></summary><p>Next to the tailored resume you get a short cover letter: a greeting to the company's hiring team, the job, who you are (from your resume's summary or your latest job), the two resume lines that say most about this job, the skills on your resume that the posting asks for, a closing line, and your name, email and phone. Your lines keep your own words, said as “I …”; nothing is added about you. If your resume's wording reads as stock or machine-written, the page says so and leaves it as you wrote it. You can edit the letter on the page; the text and PDF are made in your browser, are not stored, and are not sent anywhere.</p></details>
<details class="more"><summary><h2>“Why do you want to work here?”</h2></summary><p>The apply kit also writes a short answer to this question. It uses two things only: what the posting says (what the company does, what the job asks for) and one or two lines of your resume, with at most “I” put in front. If your resume and the posting share nothing, it writes no answer and leaves it to you. The extension uses the same answer when a form requires the question. Read it and add your own reason before you send it. Pick short, medium or long.</p></details>
<details class="more"><summary><h2>“Tell us about a time when…”</h2></summary><p>In the apply kit and on <a href="${BASE}answers/">My answers</a>, pick the question and a line of your resume to start from. A resume doesn't say what was going on or how it ended, so those parts are marked blanks for you to fill; nothing is made up. Copy it short, medium or long. Your story is kept in your browser and works for the next job too. With the extension, Fill offers your finished stories under a matching question on a company's form; you tap one to use it.</p></details>
<section class="case" id="case-study" aria-labelledby="case-h"><h2 id="case-h">Case study: how it was built</h2>
<figure class="demo"><img src="${BASE}demo.gif" width="800" height="509" alt="The job fit report running: twelve helpers check a sample job for a made-up person, then the report shows the score, the missing keywords and a new resume to download." loading="lazy"><figcaption>The job fit report on a sample job and a made-up person. Nothing is sent.</figcaption></figure>
<p><b>Problem.</b> Job seekers spend hours copying the same answers into forms and rewriting resumes, and AI tools that “tailor” a resume often invent experience. Job sites also collect a lot of personal data. ${NAME} set out to cut the busywork without inventing anything or collecting anyone's data.</p>
<p><b>Architecture.</b> A nightly crawler on GitHub Actions reads public company job boards (respecting robots.txt and rate limits) and builds this static site on GitHub Pages behind Cloudflare. Resume matching, tailored PDFs and cover letters run in the visitor's browser in TypeScript, with a small language model (MiniLM, ONNX) running on the device; the list page never asks the server for per-job files, so the host can't learn who fits what. A Chrome extension (Manifest V3) fills company forms for the person to review. A separate local agent, packaged with Docker, ranks jobs, keeps a SQLite history, learns interview odds from logged results with a Beta-Binomial model, and uses Claude only as an advisor whose quotes must match the resume word for word.</p>
<p><b>Results.</b> ${fmt(jobs.length)} open jobs from ${fmt(companies.size)} companies, refreshed daily; no accounts and no personal data stored. Every tailored line traces word for word to the person's resume, and a check refuses any line that doesn't. Measured honestly: on 45 held-out pairs labelled by a person, the on-device proof matcher scored 0.50 AUC (a coin flip on look-alikes), so it only suggests and never decides. A Claude-based judge in the local agent scored 0.99 AUC (43 of 45 right) on the same pairs; it advises and never changes what is sent.</p></section></article>`,
  }),
);

write(
  'lab',
  page({
    title: `Job fit report · ${NAME}`,
    description: 'Watch twelve job-search agents read a posting, map evidence, search every possible resume page, fill must-have gaps, prove every line and dry-run the application, all in your browser.',
    path: '/lab/',
    image: 'share-resume',
    scripts: ['assets/lab.js'],
    body: `<div class="lab">
<section class="lab-hero wrap"><h1>Job fit report</h1>
<p class="lede">See how well your resume fits a job. Nothing leaves your browser.</p>
<p class="lab-try"><button type="button" class="btn solid" id="lab-sample">Try it with a sample resume</button></p>
<nav class="lab-progress" id="lab-progress" aria-label="Steps"><p class="lab-progress-now" id="lab-progress-now" aria-live="polite">Step 1 of 5 · Whose resume?</p><ol>
<li><a href="#lab-s1" data-step="1">Resume</a></li><li><a href="#lab-s2" data-step="2">Job</a></li><li><a href="#lab-s3" data-step="3">Check</a></li><li><a href="#lab-report" data-step="4" aria-disabled="true">Add what you have</a></li><li><a href="#lab-report" data-step="5" aria-disabled="true">New resume</a></li></ol></nav>

<form id="lab-form" class="lab-console lab-steps" aria-label="Check a job in three steps">
<section class="lab-step" id="lab-s1"><h2><span class="sn">1</span> Whose resume?</h2>
<label for="lab-person">Resume</label><select id="lab-person"></select><p class="lab-dare" id="lab-dare">No resume yet? <a href="${BASE}resume/">Add yours</a> (it stays on your device).</p></section>
<section class="lab-step" id="lab-s2"><h2><span class="sn">2</span> Which job?</h2>
<fieldset class="lab-src"><legend class="sr">Where the job comes from</legend>
<label><input type="radio" name="src" value="url"> Job link</label>
<label><input type="radio" name="src" value="paste"> Paste the text</label>
<label><input type="radio" name="src" value="saved"> My saved jobs</label>
<label><input type="radio" name="src" value="sample" checked> Sample job</label>
<label><input type="radio" name="src" value="live"> Surprise me</label>
</fieldset>
<div data-src="url" hidden><label for="lab-url">Greenhouse, Lever, Ashby or ApplyPilot job link</label><input id="lab-url" type="url" inputmode="url" placeholder="https://boards.greenhouse.io/company/jobs/1234567" autocomplete="off"></div>
<div data-src="saved" hidden class="lab-saved"><label for="lab-saved-job">Saved job</label><div class="lab-saved-row"><select id="lab-saved-job"></select><button type="button" class="btn ghost" id="lab-compare">Compare all saved</button></div><p class="muted small" id="lab-saved-note"></p><div id="lab-compare-out" aria-live="polite"></div></div>
<div data-src="paste" hidden class="lab-paste"><label for="lab-title">Job title</label><input id="lab-title" autocomplete="off"><label for="lab-company">Company</label><input id="lab-company" autocomplete="off"><label for="lab-location">Location <span class="muted">(optional, e.g. Austin, TX or Remote)</span></label><input id="lab-location" autocomplete="off" maxlength="120"><label for="lab-text">Posting text</label><textarea id="lab-text" rows="7" maxlength="20000"></textarea></div></section>
<section class="lab-step" id="lab-s3"><h2><span class="sn">3</span> Check it</h2>
<div class="lab-run"><button class="btn solid launch" id="lab-go" type="submit">Check my match</button></div>
<details class="lab-more"><summary>More options</summary><fieldset class="lab-opts"><legend class="sr">Options</legend>
<label class="opt" id="lab-model-box" hidden><input type="checkbox" id="lab-model" aria-describedby="lab-model-hint"> <span><strong>On-device AI model</strong> <span class="muted small" id="lab-model-hint">Suggests the resume line that proves each requirement. <span id="lab-model-size">23 MB model + 15 MB engine, once</span>.</span></span></label><label class="opt" id="lab-nli-box" hidden><input type="checkbox" id="lab-nli" aria-describedby="lab-nli-hint"> <span><strong>Entailment model (DeBERTa)</strong> <span class="muted small" id="lab-nli-hint">Better suggestions (right line about twice as often). <span id="lab-nli-size">172 MB</span>, once.</span></span></label>
<label class="opt"><input type="checkbox" id="lab-instant" aria-describedby="lab-instant-hint"> <span><strong>Instant replay</strong> <span class="muted small" id="lab-instant-hint">Skip the animation.</span></span></label>
</fieldset></details>
<p id="lab-status" class="lab-status" role="status" aria-live="polite"></p><div class="prog" id="lab-load" role="progressbar" aria-label="Model download" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" hidden><i style="width:0%"></i></div>
</section>
</form>
<details class="lab-pipe-box"><summary>How it works</summary><ol class="pipe" aria-label="The twelve agents, in order"><li class="stg"><p class="stg-n">Read</p><ol><li style="--i:1"><strong>Intake</strong><span>reads the posting</span></li><li style="--i:2"><strong>Skill matcher</strong><span>weighs every skill</span></li><li style="--i:3"><strong>Risk scanner</strong><span>finds deal-breakers</span></li><li style="--i:4"><strong>Odds model</strong><span>estimates interview odds</span></li><li style="--i:5"><strong>Evidence mapper</strong><span>pairs requirements with proof</span></li></ol></li><li class="stg"><p class="stg-n">Tailor</p><ol><li style="--i:6"><strong>Strategy swarm</strong><span>races 5 strategies</span></li><li style="--i:7"><strong>Exact optimizer</strong><span>searches every page</span></li><li style="--i:8"><strong>Critic</strong><span>fills must-have gaps</span></li></ol></li><li class="stg"><p class="stg-n">Prove</p><ol><li style="--i:9"><strong>Validator</strong><span>every line verbatim</span></li><li style="--i:10"><strong>Cover letter</strong><span>from your lines only</span></li></ol></li><li class="stg"><p class="stg-n">Act</p><ol><li style="--i:11"><strong>Form pilot</strong><span>dry-runs the form</span></li><li style="--i:12"><strong>Director</strong><span>makes the call</span></li></ol></li></ol></section></details>
<section id="lab-stage" class="lab-stage wrap" hidden aria-label="Mission">
<p id="lab-target" class="lab-target"></p>
<nav id="lab-jump" class="lab-jump" aria-label="Mission sections" hidden></nav>
<section id="lab-report" class="card lab-report" aria-labelledby="lab-report-h"><h2 id="lab-report-h" class="sr">Mission report</h2><div id="lab-report-body"></div><div id="lab-act" class="lab-act" hidden></div><button class="btn" type="button" id="lab-trace" hidden>Export the full trace (JSON)</button></section>
<section id="lab-arena" class="lab-arena" aria-label="Agents at work">
<ol id="lab-rail" class="lab-rail" aria-label="Agents"></ol><div id="lab-radar" class="radar" aria-hidden="true"></div></section>
<details class="lab-trace-box"><summary>Agent trace</summary><div class="lab-grid">
<div class="lab-term"><div class="term-bar"><span></span><span></span><span></span><strong>agent trace</strong><em>deterministic · computed live</em></div><ol id="lab-log" class="lab-log" aria-label="Agent trace"></ol></div>
</div></details>
<div id="lab-panels" class="lab-panels"></div>
</section>
<details class="wrap lab-how"><summary>What is real here</summary><ul>
<li><strong>The rules are the product’s own.</strong> The same TypeScript the site, the Chrome extension and the form runner use: posting reader, skill weights, deal-breaker scan, odds model, line selection, validator, cover letter, form answers.</li>
<li><strong>Search, not vibes.</strong> The optimizer scores every page that can be made from the resume’s own lines and returns the best one for three simulated screeners, with the Pareto front between them. An evidence matrix the optimizer never sees then checks its page (an independent check with a bootstrap interval, reported even when the gain is zero or negative), and a critic uses that matrix to ask for proof of any must-have the page leaves out.</li>
<li><strong>Nothing is written.</strong> Every candidate is a choice of the resume’s own lines, and the validator refuses any line that isn’t word for word. The only exception is what you add yourself by tapping a missing keyword: a line you write (or pick from examples) under the role or project where you used it, or a skill in your skills list. It counts for that run only, is never saved, and should be something you really have.</li>
<li><strong>Walls stay walls.</strong> Questions without an answer go to the person, Submit is never pressed, and the sample people are fictional. No AI service is called. The optional neural model only scores how well a resume line proves a requirement; it never writes a word, and its cross-validated accuracy on a labelled set is shown next to the word-overlap matcher’s, and since its calls aren’t reliable enough to decide on their own, its pairings are suggestions you confirm.</li>
</ul></details>
</div>
<script id="boot" type="application/json">${JSON.stringify({ base: BASE, day: today })}</script>`,
  }),
);

const help = helpPages({ base: BASE, name: NAME, jobs: fmt(usJobs), companies: fmt(usCompanies), maxAgeDays: MAX_AGE_DAYS, repo: REPO, ext: EXTENSION_URL, site: SITE_URL && SITE_URL + BASE, withPay: fmt(jobs.filter((j) => j.country !== 'intl' && j.pay).length) });
for (const { image, ...p } of help) write(p.path.slice(1, -1), page({ ...p, ...(image ? { image: `share-${image}` as const } : {}) }));

// The add-on for Claude reads this site by its address, so a build without one has no add-on (and no page for it).
if (SITE_URL) {
  const { bundle, script } = await packAddOn(SITE_URL + BASE, NAME, readFileSync(join(here, '../static/icon-512.png')));
  writeFileSync(join(out, 'applypilot.mcpb'), bundle);
  writeFileSync(join(out, 'applypilot-mcp.js'), script);
}

const feedbackForm = `<form class="feedback" method="POST" action="${esc(FEEDBACK_ACTION)}">
<label for="fb-about">What is it about?</label><select id="fb-about" name="about"><option>The website</option><option>The Chrome extension</option><option>Both</option><option>A job listing</option></select>
<label for="fb-msg">What can we improve?</label><textarea id="fb-msg" name="message" rows="6" maxlength="4000" required placeholder="Something broken, missing or confusing? Tell us."></textarea>
<label for="fb-email">Your email <span class="muted">(optional, only if you want a reply)</span></label><input id="fb-email" type="email" name="email" autocomplete="email">
<input type="text" name="_honey" tabindex="-1" autocomplete="off" aria-hidden="true" class="hp">
<input type="hidden" name="_subject" value="${NAME} feedback"><input type="hidden" name="_captcha" value="false"><input type="hidden" name="_template" value="table">
${SITE_URL ? `<input type="hidden" name="_next" value="${esc(SITE_URL)}${BASE}feedback/thanks/">` : ''}
<button class="btn solid" type="submit">Send feedback</button>
<p class="muted small">Please don't include your resume or other private details. <a href="${BASE}privacy/#feedback">How feedback is handled</a>.</p>
</form>`;

write(
  'feedback',
  page({
    title: `Feedback · ${NAME}`,
    description: `Tell us what to improve in ${NAME} and its Chrome extension.`,
    path: '/feedback/',
    scripts: ['assets/feedback.js'],
    body: `<article class="wrap narrow prose"><h1>What can we improve?</h1><p>Ideas, bugs or anything that annoyed you, on the site or the Chrome extension. Every message is read.</p>${feedbackForm}<div id="fb-done" tabindex="-1" hidden><h2>Thanks!</h2><p id="fb-status" role="status">Your message is on its way. You can keep browsing.</p><p><a class="btn solid" href="${BASE}">Back to jobs</a></p></div></article>`,
  }),
);

write(
  'feedback/thanks',
  page({
    title: `Thanks · ${NAME}`,
    description: `Feedback sent.`,
    path: '/feedback/thanks/',
    noindex: true,
    body: `<article class="wrap narrow prose"><h1>Thanks!</h1><p>Your feedback was sent.</p><p><a class="btn solid" href="${BASE}">Back to jobs</a></p></article>`,
  }),
);

write(
  'privacy',
  page({
    title: `Privacy · ${NAME}`,
    description: `${NAME} privacy policy.`,
    path: '/privacy/',
    body: `<article class="wrap narrow prose"><h1>Privacy</h1><p class="muted">Effective ${esc(today)}</p>
<p><strong>Short version:</strong> ${NAME} does not collect personal information, except feedback and job reports you choose to send. Your resume and everything you save stay in your own browser. We count how many people visit, not who they are.</p>
<h2>What stays on your device</h2><p>If you use “Add my resume”, your browser reads the PDF (the file itself is not kept), or what you type into “Start one here” if you have no resume yet, and stores, in this browser's local storage, a matching profile (job titles and which of them you want more of, skills, years of experience, what you are studying, where you want to work) and the text read from your resume, with the corrections and edits you make on that page (name, email, phone, city, LinkedIn and GitHub links, summary, each role's title, company, location, dates and bullet points, projects, skills, education and certifications) and any keyword you add to it on a job page, which is used to build tailored resumes. You can keep up to five resumes this way, each with its profile and the name you give it, and choose which one is used. It also remembers which quick fixes for your resume you skipped and that you closed the home screen tip. A tailored resume, a PDF of your whole resume and a cover letter are made in your browser and saved only where you download or paste them; the letter, and any edits you make to it, are not stored. The “Quick fixes” on the resume page are worked out in your browser from your resume and are not stored. Jobs you save or mark as applied, an interview, an offer or “Not selected” are stored in local storage too, with the day you applied, the day you followed up, how many applications a week you aim for if you set a goal, what an offer pays and costs you if you type it in to compare, and any notes and next-step dates you add to them, and so are jobs from other sites that you type in on the My jobs page (title, company, link and the day you applied), as are your last search on the jobs list (so your next visit starts there; “Start over” clears it), the page of it you were on that day, searches you save (with which of their jobs were there when you last opened them, to count the new ones), companies, jobs and kinds of job you hide, which job pages you opened (to mark them “Viewed” and list the last few under “Pick up where you left off”), your 5 best jobs of the day and the ones shown on earlier days (so you get new ones), whether you have seen the tip about swiping, when you last visited (to show which jobs are new since then), light or dark if you pick one, how many times we asked “Is ${NAME} helping you?”, and the answers you type on the My answers page (such as your address, work authorization or the pay you want), and the stories you write for “Tell us about a time when…”, which are only copied when you press them. If you make a Fill bookmark on the “Fill on a phone” page, the details you type there (name, email, phone, city, state, whether you can work in the US and whether you need sponsorship) are stored in local storage as well, and the bookmark itself, which you save in your own browser, holds those details, your resume's text and your saved answers; if your browser syncs bookmarks between your devices, Apple, Google or whoever runs that sync stores this one too, and anyone you give the bookmark to can read it; when you tap it on a company's form it fills that form in your browser and sends nothing to us or to anyone else, and what you then submit goes only to that company. While you go through saved jobs with “Apply one by one”, the list of those jobs is kept in that browser tab until you finish or close it. “Send to computer” makes a link that holds only which jobs you saved, in a part of the address browsers don't send to us; you choose how to send it, and whoever opens it can see those jobs. “Back up” on the My jobs page saves all of this to a file on your device, and “Restore” reads such a file back, in your browser. If you download them as a CSV file from the saved page, your browser makes that file and saves it to your device; it is not uploaded anywhere. Mission control (the lab page) runs every step in your browser: job text you paste there and the results are not stored or sent anywhere, and a job link you paste, or a saved job you pick or compare there, is only looked up in this site's own files, never fetched from the employer. Unless you turn it off (or your browser asks to save data), it uses an on-device AI model: your browser downloads the model (all-MiniLM-L6-v2) and the ONNX Runtime engine from this site, checks each file against a fingerprint built into the page, and runs them in the page; the text it reads never leaves your device. If you turn it on, it also downloads a larger entailment model (nli-deberta-v3-small, about 172 MB) the same way, checked the same way, and runs it in the page too. Interview practice questions on job pages are made in your browser from the job and your resume; follow-up and thank-you notes on the My jobs page are made from the job you saved, the day you marked it applied and your name; the messages on a job page are made from the job, the link to the company's posting, your name and, for a recruiter, one line of your resume. None of these is stored or sent: you copy the text and send it yourself. “Remind me daily” adds an event to your own calendar: the same one for everyone, with a link back to this site and nothing about your searches. If you pick Google Calendar, it opens Google's site, under Google's privacy policy; we don't know who added it. Answers to “Help me search” only set the filters on the jobs page (and in its address, like any filter); they are not stored. This information is not sent to ${NAME} or anyone else. You can delete it at any time on the <a href="${BASE}resume/">resume page</a> (“Delete my data”) or by clearing this site's data in your browser.</p>
${GOOGLE_CLIENT_ID ? `<h2 id="google">Continue with Google (optional)</h2><p>“Add my resume” offers “Continue with Google” to fill in your name and email. Google's sign-in script loads only after you press it, and only on that page. Google then gives your browser a sign-in token; the page reads your name and email from it and keeps just those two in this browser's local storage, to fill your profile and the start-a-resume form, and to sign the follow-up, thank-you and job page notes when your resume has no name. Nothing is sent to ${NAME} (there is no ${NAME} server or account), and the token is not kept. Google sees that you signed in to ${NAME}, under <a href="https://policies.google.com/privacy" rel="noopener">Google's privacy policy</a>. “Delete my data” removes the name and email; you can also remove ${NAME} from your Google account's third-party connections.</p>` : ''}
<h2>What our servers see</h2><p>${NAME} is a set of static files. Like any website, the companies that host it receive standard request information, such as IP address, browser type and which pages and job files were requested, to deliver pages and protect against abuse: Cloudflare, which serves this address${IN_R2 ? ' and stores the job files' : ''}, and GitHub Pages, which stores the ${IN_R2 ? 'other ' : ''}files. See Cloudflare's and GitHub's privacy statements. Cloudflare may set a security cookie of its own to tell visitors from automated traffic. Filters on the jobs list, such as a city, are part of the page's address, so the host sees them if you reload the page or open a link that has them. Resume matching is designed so these requests don't reveal your resume: the job list is ranked from data every visitor downloads, a company's facts are fetched only when you open that company's page, and a job's full text is fetched only when you open that job, or, on the Job fit report page, when you pick it or press “Compare all saved” (which fetches each saved job's file). The ${NAME} Chrome extension downloads only the file of a job you press “Fill with extension” on; your resume and answers stay in the extension. ${NAME} itself sets no cookies of its own, and loads no third-party scripts or ads.</p>
<h2 id="count">How we count visitors</h2><p>To know how many people use ${NAME}, your browser asks this site for one tiny file the first time you move, tap, scroll or type on a page here, and one on each day you do. If your first visit came by the link in our Instagram or TikTok posts, it asks for one more, so we know which brings people. To see where people get stuck, it also asks for one the first time each day you search, open a job or tap Apply: that you did, never what you searched or which job. That leaves out robots, which only load pages. Cloudflare counts those requests for us, and we read only the totals. They carry no name, no ID and nothing about your resume, your searches or the jobs you open; like any request, they reach Cloudflare with your IP address and browser type. The day you were last counted, and for which of these, is kept in this browser's local storage, so you are counted once a day; “Delete my data” removes it.</p>
<h2 id="extension">The Chrome extension</h2><p>The ${NAME} extension keeps your resume, your contact details, your answers (with the answers you type or pick on a company's form after pressing Fill there, and your changes to what Fill put in, kept so it can answer the same question on the next form and offer you the answer for a similar one; it leaves out pay, health, demographics, ID numbers and signatures, and you can change or remove each one, or turn this off, on its Fill page), the stories you wrote on this site for “Tell us about a time when…” (it reads them from this browser when you open a job page here, and offers a finished one for you to tap on a company's form), the jobs you sent to it with “Fill with extension” and the applications you mark as submitted in Chrome's storage for the extension, on your computer only; it has no account and no server of its own, and it is not synced. It sends nothing about you to ${NAME} or anyone else. It makes two kinds of request from your browser: the file of a job you pressed “Fill with extension” on, or of the next saved job when you press “I submitted it, next job” (Cloudflare and GitHub Pages see these, as above), and, when Fill runs on a form whose page doesn't show the job's description, that job's own page on the same site, to make your resume for it; that request carries nothing about you. It reads no company's job board itself. On ${NAME}'s job pages it tells the page it is installed, so the page can show “Fill with extension”; when you press it, the page gets back only a status message. While you go through your saved jobs one by one, that page also tells it which jobs come next (kept until you close Chrome), so “I submitted it, next job” on a company's form can open the next company's form in that tab and fill it when it comes onto your screen. When you record a job as submitted there, it tells that job's page here which job it was, so My jobs shows it as applied; that stays in your browser. Your details reach an employer only through that employer's own form, when the extension fills it at your request: when you press Next or Submit, or sooner if the form saves as it is filled (many upload a resume as soon as it is attached). Its resume scan keeps the text of the resume you upload to it in that same storage; when you press Scan, it reads the text of the job posting in your current tab, on your computer, keeps none of it, and underlines the keywords on that page (green: on your resume; red: not yet) until you reload it. A resume you build there is kept until you close Chrome, so it can be attached to that job's form. When Fill finds a box for a resume, it makes a one-page resume for that job on your computer, from the job's description and your own resume's lines, word for word, and attaches it; the form's panel says which resume is on the form, shows it, and swaps in your own file on one press. Your own resume file is kept in that same storage for this, and the Fill page chooses which one is attached. When you press a form's Submit after Fill, it saves a copy of the answers on that form, by job, in that same storage, for your last 300 forms, so you can look up what you sent; health, demographic and ID answers are left out of the copy, each copy has a Delete button on the Fill page, and you can turn the copies off there. On Greenhouse, Lever and Ashby pages it looks for an application form so it can show its Fill button. If you press “Show the Fill button on job sites”, Chrome asks you, and it then does the same on the job sites Chrome lists (Workday, BambooHR, iCIMS and others); you can turn that off on its Fill page. It fills nothing until you press Fill, unless you turn on “Fill forms as soon as I open one” for a site; then a form on that site is filled when it comes onto your screen, until you turn that off. After you press Fill, it also keeps what you type on that form for two weeks on your computer, so a page that closed can be put back; it leaves out ID numbers, health and demographic answers, and deletes it when you record the application. Its spelling check uses a word list inside the extension: what you write is checked on your computer and sent nowhere. On a form with several pages, it also fills the next pages of that same application in that tab as you press Next, for up to an hour, until you press “Stop after this page” or record the application; to do that it notes that page's address until you close Chrome. It never presses Next or Submit. It never reads any other page unless you press Scan, “Fill this form” or “Copy this form’s layout” there. The last one copies how the form is built (its questions and field names, not your answers) to your clipboard, and sends it nowhere. “Save my setup” on its Fill page makes a file of your resume, details and answers in your downloads, to load on another computer; it is sent nowhere. Removing the extension, or “Delete all my data” in its settings, deletes what it stored, but not a file you saved.</p>
${SITE_URL ? `<h2 id="claude">The add-on for Claude</h2><p>The <a href="${BASE}claude/">add-on for Claude</a> runs on your computer. It downloads the same job list every visitor does and searches it there, so ${NAME} never sees what you look for. When Claude reads a job in full, the add-on asks this site for a file that holds that job and a few dozen others; Cloudflare and GitHub Pages see that request, as above. It doesn't read your resume, your files or anything saved on this site, and it stores nothing. What you write to Claude, and the jobs the add-on gives it, go to Anthropic, or to the maker of the app you use it in, under their own privacy policy.</p>
` : ''}<h2 id="feedback">Feedback</h2><p>If you use the <a href="${BASE}feedback/">feedback form</a>, what you type (your message, the topic you pick and your email if you give one) is sent through FormSubmit (formsubmit.co), a form-to-email service, and arrives as an email to ${NAME}'s owner. It is used only to improve ${NAME} and to reply if you asked, and is never sold or shared. “Report a wrong job” on a job's page goes the same way when you press Send: it holds the job, the reason you pick and any details you type, nothing else. So does “Is ${NAME} helping you?”, which a job's page may ask after you mark a job as applied or have opened a few jobs: it holds your yes or no, what you type, and whether we may show your words on the site without your name (only if you tick that). None of them loads scripts from FormSubmit. FormSubmit sees the message and your request information; see its privacy policy. To have a message deleted, ask at ${mailto}.</p>
<h2>Job data</h2><p>Job listings are public information published by employers on their job boards. They contain no data about job seekers.</p>
<h2>Your rights</h2><p>Apart from feedback and job reports you choose to send, ${NAME} holds no personal information about you, so there is nothing for us to access, correct, delete or sell. Residents of California, Colorado, Virginia, Texas and other states with privacy laws: we do not sell or share personal information and do not use it for targeted advertising or profiling. Questions: ${mailto}.</p>
<h2>Children</h2><p>${NAME} is meant for job seekers aged 16 and over and does not knowingly collect information from anyone.</p>
<h2>Changes</h2><p>If this policy changes, the new version will be posted here with a new effective date.</p></article>`,
  }),
);

write(
  'terms',
  page({
    title: `Terms · ${NAME}`,
    description: `${NAME} terms of use.`,
    path: '/terms/',
    body: `<article class="wrap narrow prose"><h1>Terms</h1><p class="muted">Effective ${esc(today)}</p>
<h2>The service</h2><p>${NAME} lists job openings that companies publish on their public job boards and links to each company's own posting. ${NAME} is not the employer, is not an employment agency, does not make hiring decisions, and does not decide who sees which job. Rankings are computed in your browser from the resume you give it, to help you sort jobs; they are suggestions, not judgments about you. Tailored resumes and cover letters are built in your browser only from lines on the resume you give it; check them before you send them, since you are responsible for what you submit to an employer.</p>
<h2>Accuracy</h2><p>Listings are refreshed daily but can be out of date. Pay, location and other details are what the employer posted; “Similar jobs pay” is what other companies’ postings for the same title and level state, not this employer’s offer; a company’s page counts and quotes its own postings (its size and what it does are in its words, not checked by us), and a job that stays up long or goes up again can be a real opening; always check the company's posting before applying. ${NAME} is provided “as is” without warranties of any kind.</p>
<h2>Acceptable use</h2><p>Don't use ${NAME} to scrape, resell or bulk-download the listings, to overload the site, or for any unlawful purpose.</p>
<h2>Employers and content owners</h2><p>Each listing remains the property of its employer. To have a listing corrected or removed, see <a href="${BASE}bot/#removal">removal requests</a>.</p>
<h2>Liability</h2><p>To the extent the law allows, ${NAME} is not liable for any loss arising from use of the site or reliance on any listing.</p>
<h2>Contact</h2><p>${mailto}</p></article>`,
  }),
);

write(
  'bot',
  page({
    title: `For employers and our crawler · ${NAME}`,
    description: `How ApplyPilotBot reads public job boards, and how to have a listing removed.`,
    path: '/bot/',
    body: `<article class="wrap narrow prose"><h1>ApplyPilotBot</h1>
<p>${NAME}'s crawler identifies itself as <code>ApplyPilotBot</code> with a link to this page.</p>
<ul><li>It reads only public job listings: the public job APIs that Greenhouse, Lever, Ashby, Workable and Recruitee provide for listing jobs (on Greenhouse also, once per job, the questions its form asks, to tell how long applying takes), the public job lists on companies' BambooHR and Breezy HR careers sites (and, once per job, that job's own public page there), the public job feeds on companies' Personio and Teamtailor career sites, the public job board APIs behind companies' Gem and Hireology careers pages, the public careers pages of companies on JazzHR and Paylocity (and, once per job, that job's own page), the public job lists of companies' Oracle careers sites (and, once per job, that job's own public record), the public careers sites of companies on iSolved, also called ApplicantPro (and, once per job, that job's own page), the public job lists of school districts on AppliTrack, companies' public Workday career sites, and the careers sites some employers run themselves, such as Target, CVS and Petco (the sitemap each site publishes, and each job's own page). The federal government's jobs come from the search API of USAJOBS, read with a key USAJOBS gave ${NAME} for it and shown under its terms: only announcements open to the public, each with a link to the official one. ${NAME} isn't part of, or endorsed by, the U.S. Office of Personnel Management or any agency. Once per company it also reads the company's public careers page on Greenhouse, Lever, Ashby, Paylocity, BambooHR, Hireology, Recruitee, Teamtailor, Personio, Breezy HR or JazzHR, or one job's page on its own careers site, to save the logo shown there; this site serves that copy, so visitors' browsers never ask anyone else for it.</li>
<li>It learns which companies have a board from public job lists and from Common Crawl's public web index (the index files on data.commoncrawl.org, not the companies' sites), and from the sitemaps JazzHR, Hireology and iSolved publish. Employers' own careers sites are picked by hand.</li>
<li>It checks <code>robots.txt</code> on every host it reads and skips anything disallowed for <code>ApplyPilotBot</code> or for all crawlers. If robots.txt can't be read, it waits until the next night. The one exception is the USAJOBS API, whose robots.txt keeps out crawlers without a key: ${NAME} has one.</li>
<li>It reads each company’s list of jobs once a day, or twice when it still has job pages to read or its list is one request to the public API of Greenhouse, Lever or Ashby, and each job’s own page or list of form questions once, or once more when we start showing something new from it (on employers' own careers sites again every two weeks, and on Oracle's largest boards again each day once a job drops off the part of the list we read, to see that the job is still open), and opens one job of each company on Ashby and Greenhouse about once a week, to see that its link works, with pauses between requests: at most two requests in flight per job-board provider (four across Oracle, where every employer has its own site), one request every 3 seconds across all Workday sites, and one a second on each employer's own careers site. It backs off when a server is busy or rate-limits it: a provider that keeps rate-limiting is left alone for the rest of the night (some, like Workable and BambooHR, first rest ten minutes and continue at half the pace).</li>
<li>It never signs in, never creates accounts, never solves CAPTCHAs and never submits applications. It doesn't read LinkedIn or Indeed.</li>

<li>Each listing shows the job's key facts and a summary of the posting, and links to the company's own posting, where candidates apply. The posting text is kept in the site's data files so visitors' browsers can compare it with their resume.</li>
<li>When a job leaves your board, it leaves the lists here at the next update. For up to ${LEFT_DAYS} days an old link to it still says which job it was (title, company and town, not the posting) and that it has closed.</li></ul>
<h2 id="removal">Corrections and removal requests</h2><p>If you represent an employer and want a listing corrected or removed, or want your company left out entirely, contact ${mailto} with the company name and a job link. Removals are added to ${NAME}'s exclusion list, usually within 3 business days: excluded companies are no longer read and their jobs come off the site at the next nightly update.</p>
<p>Opting out through robots.txt works for career sites you host (such as your Workday site): add <code>User-agent: ApplyPilotBot</code> and <code>Disallow: /</code>. For boards on Greenhouse, Lever, Ashby, Workable, Recruitee, BambooHR, Breezy HR, Personio, Gem, Teamtailor, JazzHR, Hireology, Paylocity, Oracle, iSolved, AppliTrack or USAJOBS, whose robots.txt the provider controls, please use the contact above.</p>
<p>To report a problem with a listing (a scam, a closed job, wrong details), press “Report a wrong job” on its page, or use the same contact.</p></article>`,
  }),
);

writeFileSync(
  join(out, '404.html'),
  page({ title: `Not found · ${NAME}`, description: 'Page not found.', path: '/404', noindex: true, body: `<section class="wrap narrow"><h1>Page not found</h1><p>That page doesn't exist. If it was a job, the company has taken it down or filled it.</p><p><a class="btn solid" href="${BASE}">See all open jobs</a></p></section>`, scripts: ['assets/not-found.js'] }),
);
// Job data files stay out of search engines. Auto-Apply-Bot, this project's own local agent, may read the US index
// and single jobs; their format is held by tests/data-contract.test.ts. (A crawler with its own group ignores "*".)
const ROBOTS = `User-agent: *
Allow: /
Disallow: /d/
Disallow: /data/

User-agent: auto-apply-bot
Allow: /data/index.json
Allow: /d/
Disallow: /data/

`;
writeFileSync(join(out, 'robots.txt'), `${ROBOTS}${SITE_URL ? `Sitemap: ${SITE_URL}/sitemap.xml\n` : ''}`);
// security.txt (RFC 9116): where to report a security issue. Uses the feedback form unless a contact is configured,
// so no personal address is published. Expires a year out; the nightly build keeps it fresh.
const secContact = CONTACT ? `mailto:${CONTACT}` : REPO ? `${REPO}/security/advisories/new` : SITE_URL ? `${SITE_URL}${BASE}feedback/` : '';
mkdirSync(join(out, '.well-known'), { recursive: true });
writeFileSync(
  join(out, '.well-known', 'security.txt'),
  [secContact && `Contact: ${secContact}`, `Expires: ${Number(today.slice(0, 4)) + 1}${today.slice(4)}T00:00:00.000Z`, SITE_URL && `Canonical: ${SITE_URL}/.well-known/security.txt`, 'Preferred-Languages: en'].filter(Boolean).join('\n') + '\n',
);
if (SITE_URL) {
  // A job's page last changed the day it was posted; the lists and counts on every other page are from today.
  const now = (paths: string[]) => paths.map((path) => ({ path, lastmod: today }));
  const jobCount = new Map(allFacts.map((c) => [c.name, c.jobs]));
  // Asked for fewer pages, Google reads the useful ones sooner: in its first week it left 18,000 of ours unread, and none of
  // the 9,000 job pages was shown once. So the list names searches ("Teacher jobs in Kansas City") and the bigger companies.
  // Job pages have a list of their own, which Google hears of through tell-google.ts.
  const files = sitemapFiles(
    SITE_URL,
    {
      pages: now(['/', '/companies/', '/about/', '/privacy/', '/feedback/', '/terms/', '/bot/', '/resume/', '/lab/', '/phone/', '/browse/', '/states/', '/es/', '/jobs/', '/app/', ...[...starters].filter(([, list]) => list.length).map(([key]) => `/${key}/`), ...help.map((h) => h.path), ...statePgs.map((x) => x.path), ...pages.map((l) => l.path)]),
      companies: now([...companyPages.keys()].filter((name) => jobCount.get(name)! >= COMPANY_PAGES.listed).map(companyPath)),
    },
    today,
  );
  const jobList = sitemapFiles(SITE_URL, { jobs: staticJobs.map((j) => ({ path: `/j/${j.id}/`, lastmod: jobOf.get(j.id)!.posted || today })) }, today);
  for (const [file, text] of jobList) if (file !== 'sitemap.xml') files.set(file, text);
  for (const [file, text] of files) writeFileSync(join(out, file), text);
}
// The daily reminder for saved searches: a real file, because an iPhone offers to add one to its calendar only then.
writeFileSync(join(out, 'new-jobs.ics'), reminderFile(`${SITE_URL}${BASE}`, today));
writeFileSync(join(out, '.nojekyll'), '');
cpSync(join(here, '../static'), out, { recursive: true });
// Nothing shows on a page until its styles are in, so they go without their comments and spaces.
writeFileSync(join(out, 'style.css'), (await transform(readFileSync(join(here, '../static/style.css'), 'utf8'), { loader: 'css', minify: true })).code);
if (usedLogos.size) {
  mkdirSync(join(out, 'logos'), { recursive: true });
  for (const f of usedLogos) cpSync(join(stateDir, 'logos', f), join(out, 'logos', f));
  // Together in one file, the companies with the most jobs first, up to a size a page can load: for lists made from a
  // resume, where asking for each would tell which jobs matched.
  const jobsWith = new Map<string, number>();
  for (const j of jobs) if (j.logo) jobsWith.set(j.logo, (jobsWith.get(j.logo) ?? 0) + 1);
  const together: Array<[string, Uint8Array]> = [];
  let room = LOGO_PACK_BYTES;
  for (const [f] of [...jobsWith].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
    const body = readFileSync(join(stateDir, 'logos', f));
    if ((room -= body.length) < 0) break;
    together.push([f, body]);
  }
  writeFileSync(join(out, 'data', 'logos.js'), packLogos(together));
  const covered = together.reduce((n, [f]) => n + jobsWith.get(f)!, 0);
  console.log(`logos: ${together.length} in one file, ${Math.round((LOGO_PACK_BYTES - Math.max(room, 0)) / 1024)} KB, for ${fmt(covered)} of the ${fmt(jobs.filter((j) => j.logo).length)} jobs with one`);
}

lap('pages');
console.log(`Built ${fmt(jobs.length)} jobs (${fmt(usJobs)} US + remote, ${fmt(newThisWeek)} new this week) from ${fmt(companies.size)} companies (${fmt(usCompanies)} with US or remote jobs) into ${out}, using up to ${(process.resourceUsage().maxRSS / 1e6).toFixed(1)} GB of memory`);
