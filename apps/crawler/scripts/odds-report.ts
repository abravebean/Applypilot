/**
 * Dry run only: scores every job in a crawl state for one person and prints the top N with reasons.
 * It reads local files and writes nothing; it never contacts a job site and never applies to anything.
 *
 *   node apps/crawler/scripts/odds-report.ts --state <crawl-state> --profile <profile.json> [--top 25] [--label "Name"] [--now 2026-12-10]
 *
 * The profile file is the plain JSON in @applypilot/core/odds/profile-file.ts (no name, email or resume lines).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { rankJobs, toScoring, type OddsJob, type OddsProfileFile, type RankInput } from '@applypilot/core/odds/index.ts';
import { normalizeTitle } from '@applypilot/core/discovery/normalize.ts';

const args = process.argv.slice(2);
const flag = (name: string, fallback?: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const stateDir = flag('state');
const profilePath = flag('profile');
if (!stateDir || !profilePath) {
  console.error('usage: node odds-report.ts --state <crawl-state> --profile <profile.json> [--top 25] [--label name] [--now yyyy-mm-dd]');
  process.exit(2);
}
const top = Number(flag('top', '25'));
const label = flag('label', 'profile')!;
const now = new Date(flag('now') ? `${flag('now')}T00:00:00Z` : Date.now());
const file = JSON.parse(readFileSync(profilePath, 'utf8')) as OddsProfileFile;
const { profile, titleFits, extraSkills } = toScoring(file);

const boardsDir = `${stateDir}/boards/`;
const items: RankInput[] = [];
const counts = new Map<string, number>();
const sameRole = (board: string, j: OddsJob) => `${board}|${normalizeTitle(j.title)}|${(j.locations[0] ?? '').toLowerCase()}`;
const jobs: Array<{ board: string; job: OddsJob & { company: string } }> = [];
for (const f of readdirSync(boardsDir)) {
  let state: { key: string; jobs: Array<OddsJob & { company: string }> };
  try {
    state = JSON.parse(readFileSync(boardsDir + f, 'utf8'));
  } catch {
    continue;
  }
  for (const job of state.jobs) {
    jobs.push({ board: state.key, job });
    counts.set(sameRole(state.key, job), (counts.get(sameRole(state.key, job)) ?? 0) + 1);
  }
}
for (const { board, job } of jobs) {
  items.push({ job, board: { sameRoleListings: counts.get(sameRole(board, job)) ?? 1 }, warmPath: file.warmPaths?.[job.company.toLowerCase()] });
}

const { ranked, excluded } = rankJobs(items, profile, { now, titleFits, extraSkills });
const walls = new Map<string, number>();
for (const e of excluded) for (const w of e.walls) walls.set(w.id, (walls.get(w.id) ?? 0) + 1);
const rows = ranked.slice(0, top);

console.log(`# Top ${top} for ${label} (dry run, ${now.toISOString().slice(0, 10)})`);
console.log(`Scored ${items.length} postings: ${ranked.length} ranked, ${excluded.length} excluded by walls (${[...walls].map(([k, v]) => `${k} ${v}`).join(', ')}).`);
const avg = rows.reduce((a, r) => a + r.score.odds, 0) / Math.max(1, rows.length);
console.log(`Average odds of this list: ${avg.toFixed(2)}x a typical application. If a typical application is about 5% (Huntr's channel rates run 3.4% to 6.0%), that is about ${(avg * 5).toFixed(1)}% each; 25 applications need 12% to expect 3 interviews. This is an assumption, not a measurement.\n`);
rows.forEach((r, i) => {
  const loc = r.job.locations[0] ?? '';
  console.log(`${i + 1}. [${r.score.points} · ${r.score.odds.toFixed(2)}x · ${r.score.tier}] ${r.job.title} — ${r.job.company} (${loc}, ${r.job.workplace})`);
  console.log(`   ${r.job.url}`);
  for (const reason of r.score.reasons) console.log(`   - ${reason.text} [${reason.multiplier.toFixed(2)}x, ${reason.basis}]`);
});
