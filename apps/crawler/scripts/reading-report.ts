// Throwaway: application questions employers publish (Greenhouse's public API), for the wording rules. Reads only.
import { readFileSync } from 'node:fs';
import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { canRemember, questionKey } from '@applypilot/core/apply/remembered.ts';
const ex = JSON.stringify(JSON.parse(readFileSync('apps/crawler/seeds/excluded.json', 'utf8')));
const all = (JSON.parse(readFileSync('apps/crawler/seeds/companies.json', 'utf8')) as Array<{ ats: string; slug: string }>).filter((c) => c.ats === 'greenhouse' && !ex.includes(`greenhouse:${c.slug}"`));
const step = Math.max(1, Math.floor(all.length / 900));
const boards = all.filter((_, i) => i % step === 0).slice(0, 900);
const http = new PoliteHttp({ userAgent: 'Mozilla/5.0 (compatible; ApplyPilotBot/0.1; +https://applypilot.kevinvtran.dev/bot/)', minIntervalMs: 250, retries: 1, timeoutMs: 15000 });
const seen = new Map<string, { l: string; t: string; o: string[]; n: number }>();
let ok = 0;
const one = async (slug: string) => {
  const b = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs`;
  const jobs = (await http.json<{ jobs: Array<{ id: number }> }>(b)).jobs;
  for (const j of [jobs[0], jobs[Math.floor(jobs.length / 2)]].filter((x, i, a) => x && a.indexOf(x) === i)) {
    const d = await http.json<{ questions?: Array<{ label: string; fields: Array<{ type: string; values?: Array<{ label: string }> }> }> }>(`${b}/${j!.id}?questions=true`);
    ok++;
    for (const q of d.questions ?? []) {
      const f = q.fields[0];
      if (!f || f.type === 'input_file') continue;
      const o = (f.values ?? []).map((v) => String(v.label));
      const type = o.length ? 'select' : f.type === 'textarea' ? 'textarea' : 'text';
      if (!canRemember({ label: q.label, type, required: true })) continue;
      const k = questionKey(q.label);
      const e = seen.get(k);
      if (e) e.n++;
      else seen.set(k, { l: q.label.slice(0, 300), t: type, o: o.slice(0, 12).map((x) => x.slice(0, 60)), n: 1 });
    }
  }
};
const queue = [...boards];
const end = Date.now() + 11 * 60_000;
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let c = queue.shift(); c && Date.now() < end; c = queue.shift()) await one(c.slug).catch(() => undefined);
}));
console.log(`forms ${ok}, questions ${seen.size}`);
for (const e of seen.values()) console.log(`Q\t${JSON.stringify(e)}`);
