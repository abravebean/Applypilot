/**
 * Development only: builds crawler state from a Simplify-style listings.json (real public listings),
 * so the site can be built and checked without network access to job boards.
 *   node scripts/demo-state.ts <listings.json>... --out <state dir> --today yyyy-mm-dd
 */
import { readFileSync } from 'node:fs';
import { indexPostings } from '@applypilot/crawler/src/crawl.ts';
import { seedsFromText } from '@applypilot/crawler/src/seeds.ts';
import { FileStore } from '@applypilot/crawler/src/store.ts';
import { seedKey, type BoardRead, type Seed } from '@applypilot/crawler/src/types.ts';

const args = process.argv.slice(2);
const out = args[args.indexOf('--out') + 1]!;
const today = args[args.indexOf('--today') + 1]!;
const files = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--out' && args[i - 1] !== '--today');
const boards = new Map<string, { seed: Seed; read: BoardRead }>();
const SAMPLE = 'Requirements: 2+ years of experience. Experience with SQL, Python and Excel. Strong communication skills. Nice to have: Tableau, JIRA.';
let n = 0;
for (const f of files) {
  for (const x of JSON.parse(readFileSync(f, 'utf8')) as Array<Record<string, any>>) {
    if (!x.active || !x.is_visible || typeof x.url !== 'string') continue;
    const seed = seedsFromText(x.url, x.company_name)[0] ?? { ats: 'greenhouse' as const, slug: String(x.company_name).toLowerCase().replace(/\W+/g, '-'), name: x.company_name };
    const key = seedKey(seed);
    if (!boards.has(key)) boards.set(key, { seed: { ...seed, name: x.company_name }, read: { company: x.company_name, postings: [] } });
    const posted = new Date((x.date_posted ?? x.date_updated) * 1000).toISOString();
    boards.get(key)!.read.postings.push({
      sourceJobId: String(x.id), title: x.title, locations: (x.locations ?? []).map((l: string) => l.replace(/^Remote in USA$/, 'Remote, United States')),
      description: n++ % 3 === 0 ? SAMPLE : '', url: x.url, postedAt: posted,
    });
  }
}
const store = new FileStore(out);
await store.init();
for (const { seed, read } of boards.values()) {
  const { company, jobs } = indexPostings(seed, read, null, today);
  // First-seen spread over the posting dates, as a real index would have.
  for (const j of jobs) j.firstSeen = (j.postedAt ?? today).slice(0, 10) > today ? today : (j.postedAt ?? today).slice(0, 10);
  await store.writeBoard({ key: seedKey(seed), seed, company, lastRead: today, lastError: null, jobs });
}
console.log(`${boards.size} boards, ${n} postings`);
