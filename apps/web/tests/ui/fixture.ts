/**
 * The fixture site every UI test runs against: a small but varied set of public-looking job postings across
 * fields, places, workplaces, levels, pay and dates, plus one board whose text is hostile (scripts and
 * handlers in titles, locations, descriptions and links). Built with the real crawler indexer and site build.
 */
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { promisify } from 'node:util';
import { indexPostings } from '@applypilot/crawler/src/crawl.ts';
import { FileStore } from '@applypilot/crawler/src/store.ts';
import type { Posting, Seed } from '@applypilot/crawler/src/types.ts';

/** A saved company logo: a green square. */
const LOGO_WEBP = 'UklGRkgBAABXRUJQVlA4IDwBAAAwCQCdASowADAAPnEsj0ekoqEhPGCQDglmAILxPipP7dTANsBdgG814AAlQJUEMM8YKYAaFWJJT+hUX7BZPNV6xRVtr4hEQDy7iD0qAy3Me6AAAP6LpF5kMnpT1lum9Pj0a///NgfwR+sbLV/gHxko8Im6xb8Ku+di7vMqnZcU44PF73J1sctaUjnOe9l9EQhtSe+a6rfvVzD7L2dTwIEKCZrCQ/QM/UT3mnNP5X+aC9dtVbeBY69bC/LCO7jdBVw200GFKYBCqrvDgOIAW5ycXecryqeqg14itNZYZ/k8ZGD4Dntjqz1swhsDuW/FR80osANkwwK+qhYm2DXACVzdRrdnjiSlQvxaldGO+BYCZ/cGXtlxhE5aylC2N30/LlNBTK9/74Klu5EGGEkL97miXlyUPa/ErC0KdwAA';

export const EVIL = `<img src=x onerror="window.__pwned=1"><script>window.__pwned=1</script>`;

const daysAgo = (today: string, n: number) => new Date(Date.parse(`${today}T12:00:00Z`) - n * 86_400_000).toISOString();

/** Makes the engineers' text long enough to be kept under one of them only (src/same-text.ts). */
const SHARED = Array.from({ length: 12 }, (_, i) => `Clinic story ${i + 1}: a small team opened its doors and wanted fewer missed visits, so we sat down with them.`).join('\n');

/** Boards in the fixture. Titles are chosen so each field, level, workplace and kind filter has jobs. */
export function fixtureBoards(today: string): Array<{ seed: Seed; postings: Posting[] }> {
  const p = (id: string, title: string, locations: string[], description: string, ageDays: number | null, extra: Partial<Posting> = {}): Posting => ({
    sourceJobId: id,
    title,
    locations,
    description,
    url: `https://jobs.example.com/${id}`,
    postedAt: ageDays === null ? null : daysAgo(today, ageDays),
    ...extra,
  });
  const nurseDesc = 'About the role\nJoin our ICU team.\nRequirements:\n- Active RN license\n- BLS and ACLS\n- 2+ years ICU experience\n- Epic charting\nPay: $42 - $58 per hour';
  const sweDesc = `Acme Software is a maker of scheduling tools for small clinics.\nWe have more than 1,200 employees across the country.\n${SHARED}\nRequirements:\n- 3+ years of experience with TypeScript and React\n- SQL and PostgreSQL\nNice to have: AWS\nSalary range: $120,000 - $160,000 per year`;
  // Lever and Workable jobs link to the company's own board, as the crawler requires (Greenhouse links are pointed there itself).
  const onBoard = (base: string, list: Posting[]) => list.map((x) => (x.url.startsWith('https://jobs.example.com/') ? { ...x, url: `${base}/${x.sourceJobId}` } : x));
  return [
    {
      seed: { ats: 'greenhouse', slug: 'hope', name: 'Hope Health' },
      postings: [
        ...Array.from({ length: 70 }, (_, i) => p(`rn${i}`, i ? `Registered Nurse - ICU (Req R${100 + i})` : 'Registered Nurse - ICU', [i % 3 ? 'Dallas, TX' : 'Denver, CO'], nurseDesc, i % 40, i % 2 ? {} : { form: { contact: 5, choice: 9, typed: 2, written: 0, files: 0 } })),
        p('cna', 'Certified Nursing Assistant', ['Houston, TX'], 'Requirements: CNA certification, BLS. $18 - $22 per hour\nNew graduates are welcome to apply.', 3, { form: { contact: 4, choice: 0, typed: 0, written: 0, files: 0 } }),
        p('4567', 'Charge Nurse (Night Shift)', ['Austin, TX'], nurseDesc, null, { url: 'https://hope.example.com/careers?gh_jid=4567' }), // on the employer's own site
      ],
    },
    {
      seed: { ats: 'lever', slug: 'acme', name: 'Acme Software' },
      postings: onBoard('https://jobs.lever.co/acme', [
        ...Array.from({ length: 30 }, (_, i) => p(`swe${i}`, i % 5 === 0 ? `Senior Software Engineer (R${200 + i})` : `Software Engineer (R${200 + i})`, [i % 2 ? 'Remote - US' : 'San Francisco, CA'], sweDesc, i % 20, i % 2 ? { remote: true } : {})),
        p('intern', 'Software Engineering Intern, Summer 2027', ['New York, NY'], 'Internship for students. Python or Java. $35 - $45 per hour', 1),
        // Its form is on a board the extension fills ("Fill with extension" shows on its page).
        p('qa', 'QA Analyst', ['Hybrid - Chicago, IL'], 'Requirements: Master\'s degree in computer science required.\n- 2+ years testing web apps, Playwright, SQL, JIRA. $70,000 - $90,000 per year', 5, { url: 'https://jobs.lever.co/acme/qa' }),
        p('pt', 'Part-Time Customer Support Specialist', ['Remote'], 'Answer customer questions by chat and email.\nSchedule: Saturday and Sunday\n$20 per hour\nMust be at least 17 years old.\nExperience in retail, restaurants or customer service is a plus.\nCareer changers are welcome.', 2, { remote: true }),
      ]),
    },
    {
      seed: { ats: 'workable', slug: 'ledger', name: 'Ledger & Co' },
      // A board the extension doesn't fill (no "Fill with extension" box on its job pages).
      postings: onBoard('https://apply.workable.com/ledger/j', [
        p('acct', 'Staff Accountant', ['Phoenix, AZ'], 'Requirements: Associate degree in accounting required.\n- CPA preferred, 2+ years GAAP, Excel, QuickBooks. $65,000 - $80,000 per year', 4),
        p('teach', 'Elementary School Teacher', ['Seattle, WA'], 'Requirements:\n- Bachelor\'s degree in Education required.\n- Must be a US citizen.\n- State teaching license required. Classroom management.', 9),
        p('wh', 'Warehouse Associate', ['Reno, NV'], 'Lift 50 lbs. No experience necessary. No degree required. Forklift a plus. We will train you. We are hiring immediately. $19 per hour\nMonday to Friday, 7am to 3:30pm.\nBenefits: health, dental and vision insurance, 401(k) with company match.\nWe consider qualified applicants with arrest or conviction records.\nMust be 16 years of age or older.', 0),
        p('dir', 'Director of Finance', ['Boston, MA'], `Requirements: 10+ years finance leadership. $200,000 - $240,000 per year\n- Bachelor's degree in Finance, or equivalent work experience.\nApplication deadline: ${daysAgo(today, -30).slice(0, 10)}`, 20),
        // Up for months: left out of the list, counted on the company's page.
        ...Array.from({ length: 8 }, (_, i) => p(`old${i}`, `Bookkeeper ${'ABCDEFGH'[i]}`, ['Phoenix, AZ'], 'Keep the books.', 90 + i)),
        p('intl', 'Data Analyst', ['London, United Kingdom'], 'SQL, Python, Tableau.', 7),
      ]),
    },
    {
      seed: { ats: 'greenhouse', slug: 'evil', name: `Evil ${EVIL} Co` },
      postings: [
        p('evil', `Registered Nurse ${EVIL}`, [`Dallas, TX ${EVIL}`], `Requirements:\n- BLS ${EVIL}\nPay: $40 - $55 per hour`, 0, { url: 'javascript:window.__pwned=1' }),
      ],
    },
  ];
}

export async function buildFixtureSite(today = new Date().toISOString().slice(0, 10), env: Record<string, string> = {}): Promise<string> {
  const state = await mkdtemp(join(tmpdir(), 'ui-state-'));
  const out = await mkdtemp(join(tmpdir(), 'ui-site-'));
  const store = new FileStore(state);
  await store.init();
  for (const { seed, postings } of fixtureBoards(today)) {
    const { company, jobs } = indexPostings(seed, { postings }, null, today);
    await store.writeBoard({ key: `${seed.ats}:${seed.slug}`, seed, company, lastRead: today, since: daysAgo(today, 60).slice(0, 10), lastError: null, jobs });
  }
  // Two companies have a saved logo; the others show their initials.
  await mkdir(join(state, 'logos'));
  const logos: Record<string, { file: string; checked: string }> = {};
  for (const [name, file] of [['Hope Health', '00000000000000a1.webp'], ['Ledger & Co', '00000000000000b2.webp']] as const) {
    logos[name] = { file, checked: today };
    await writeFile(join(state, 'logos', file), Buffer.from(LOGO_WEBP, 'base64'));
  }
  await writeFile(join(state, 'logos', 'logos.json'), JSON.stringify(logos));
  await promisify(execFile)(process.execPath, [join(import.meta.dirname, '../../src/build.ts'), '--state', state, '--out', out, '--today', today], { env: { ...process.env, ...env } });
  return out;
}

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.txt': 'text/plain', '.xml': 'application/xml', '.ico': 'image/x-icon', '.png': 'image/png', '.webp': 'image/webp' };

/** Serves the built site like GitHub Pages does: /x/ → /x/index.html, unknown paths → 404.html with status 404. */
export async function serve(dir: string): Promise<{ server: Server; url: string }> {
  const server = createServer(async (req, res) => {
    let path = decodeURIComponent(new URL(req.url!, 'http://x').pathname);
    if (path.endsWith('/')) path += 'index.html';
    let body: Buffer;
    try {
      body = await readFile(join(dir, path));
    } catch {
      body = Buffer.alloc(0);
    }
    if (body.length || path.endsWith('.nojekyll')) {
      res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body);
    } else {
      const notFound = await readFile(join(dir, '404.html')).catch(() => Buffer.from('not found'));
      res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' }).end(notFound);
    }
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return { server, url: `http://127.0.0.1:${(server.address() as { port: number }).port}` };
}
