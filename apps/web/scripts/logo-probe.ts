/**
 * Where each job system shows a company's logo: a few boards of each, one page each, and the images found there.
 * Reads only. Run through the "Reading report" workflow (check: logos), since job boards can't be reached from a sandbox.
 *
 *   node apps/web/scripts/logo-probe.ts --state .crawl-state [--each 4]
 */
import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { Robots } from '@applypilot/core/discovery/robots.ts';
import { FileStore, isLive } from '@applypilot/crawler/src/store.ts';
import type { Seed } from '@applypilot/crawler/src/types.ts';
import { boardPage, logoUrl } from './fetch-logos.ts';

/** Pages that may show the logo, for systems `boardPage` doesn't know yet. */
function guesses(seed: Seed): string[] {
  const s = encodeURIComponent(seed.slug);
  switch (seed.ats) {
    case 'bamboohr': return [`https://${s}.bamboohr.com/careers/company-info`, `https://${s}.bamboohr.com/careers`];
    case 'breezy': return [`https://${s}.breezy.hr/`];
    case 'recruitee': return [`https://${s}.recruitee.com/`];
    case 'teamtailor': return [`https://${s}.teamtailor.com/`];
    case 'jazzhr': return [`https://${s}.applytojob.com/apply`];
    case 'paylocity': return [`https://recruiting.paylocity.com/recruiting/jobs/All/${s}`];
    case 'workable': return [`https://apply.workable.com/api/v1/accounts/${s}`, `https://apply.workable.com/${s}/`];
    case 'gem': return [`https://jobs.gem.com/${s}`];
    case 'hireology': return [`https://careers.hireology.com/${s}`];
    case 'isolved': return [`https://${seed.host}/jobs/`];
    case 'personio': return [`https://${seed.host ?? `${s}.jobs.personio.de`}/`];
    case 'workday': return [`https://${seed.host}/${encodeURIComponent(seed.slug.split('/')[1] ?? '')}/assets/logo`];
    default: return [];
  }
}

const args = process.argv.slice(2);
const flag = (n: string, d: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1]! : d);
const today = new Date().toISOString().slice(0, 10);
const each = Number(flag('each', '4'));
const store = new FileStore(flag('state', '.crawl-state'));

const companies = new Map<string, Set<string>>();
const jobs = new Map<string, number>();
const picked = new Map<string, Array<{ seed: Seed; key: string; url: string }>>();
for await (const b of store.boards()) {
  const live = b.jobs.filter((j) => isLive(j, today));
  const ats = b.key.split(':')[0]!;
  if (!live.length) continue;
  jobs.set(ats, (jobs.get(ats) ?? 0) + live.length);
  companies.set(ats, (companies.get(ats) ?? new Set()).add(live[0]!.company));
  const own = picked.get(ats) ?? [];
  if (b.seed) own.push({ seed: b.seed, key: b.key, url: live[0]!.url });
  picked.set(ats, own);
}
for (const [ats, names] of [...companies].sort((a, b) => b[1].size - a[1].size)) console.log(`${ats}: ${names.size} companies, ${jobs.get(ats)} jobs`);

const site = (process.env.SITE_URL || 'https://applypilot.kevinvtran.dev').replace(/\/$/, '');
const http = new PoliteHttp({ userAgent: `Mozilla/5.0 (compatible; ApplyPilotBot/0.1; +${site}/bot/)`, minIntervalMs: 1500, timeoutMs: 15_000, retries: 0 });
const robots = new Robots(await store.readRobots(), today, async (url) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  return { status: res.status, text: await res.text() };
});
for (const all of picked.values()) {
  for (let i = 0; i < each && i < all.length; i++) {
    const { key, seed, url } = all[Math.floor((i * all.length) / Math.min(each, all.length))]!;
    const page = boardPage(key);
    const tries = page ? [page] : guesses(seed);
    // A system we have no page for: the first job's own page.
    for (const at of tries.length ? tries : [url]) {
      try {
        if (!(await robots.allows(at))) { console.log(`${key} ${at}: robots.txt says no`); continue; }
        const res = await http.request(at, { headers: { Accept: '*/*' } });
        const type = res.headers.get('content-type') ?? '';
        const text = /^image/.test(type) ? '' : await res.text();
        console.log(`${key} ${at}: ${res.status} ${type} ${text.length} letters; found ${logoUrl(text, at)}`);
        const seen = [...(text.match(/<img\b[^>]{0,400}>/gi) ?? []).slice(0, 4), ...(text.match(/<meta[^>]*(?:og:image|twitter:image)[^>]*>/gi) ?? []).slice(0, 2), ...(text.match(/<link[^>]*icon[^>]*>/gi) ?? []).slice(0, 2), ...(text.match(/"[^"]{0,30}logo[^"]{0,30}"\s*:\s*"[^"]{0,200}"/gi) ?? []).slice(0, 4)];
        for (const s of seen) console.log(`    ${s.replace(/\s+/g, ' ').slice(0, 260)}`);
      } catch (err) {
        console.log(`${key} ${at}: ${(err as Error).message}`);
      }
    }
  }
}
