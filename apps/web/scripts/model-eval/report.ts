/** Puts each candidate model's pair scores through the lab's own calibration (same folds, same rules) and prints the card. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MIN_PRECISION, trainMatcher } from '../../src/lab/calibrate.ts';
const dir = process.argv[2] ?? 'scores';
type C = { name: string; bytes: number; scores: Record<string, number> };
const all = readdirSync(dir).filter((x) => x.endsWith('.json')).sort().map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as C);
const by = (c: C) => (a: string, b: string) => c.scores[`${a}\u0000${b}`];
const base = all.find((c) => c.name === 'all-minilm');
// Each model alone, then each one fused with the shipped MiniLM cosine (passed as the second signal; the fit can zero it).
const runs: Array<[string, number, ReturnType<typeof trainMatcher>]> = all.map((c) => [c.name, c.bytes, trainMatcher(by(c))]);
if (base) for (const c of all.filter((x) => x !== base)) runs.push([`${c.name}+all-minilm`, c.bytes + base.bytes, trainMatcher(by(c), by(base))]);
for (const [name, bytes, m] of runs) {
  const u = m.models.find((x) => x.used)!.metrics;
  const c = { name: `${name} (${m.models.find((x) => x.used)!.name})`, bytes };
  console.log(`MODEL ${c.name} ${(c.bytes / 1e6).toFixed(1)}MB auc=${u.auc.toFixed(3)} [${u.aucLo.toFixed(2)}-${u.aucHi.toFixed(2)}] lookalike=${u.byKind.lookalike.toFixed(2)} near=${u.byKind.near.toFixed(2)} other=${u.byKind.other.toFixed(2)} top1=${u.top1.toFixed(2)} precision=${u.precision.toFixed(2)} recall=${u.recall.toFixed(2)} unsure=${u.unsure.toFixed(2)} falseYes=${m.falseYes.toFixed(2)} informative=${m.informative} (bar ${MIN_PRECISION})`);
}
