/** Puts each candidate model's pair scores through the lab's own calibration (same folds, same rules) and prints the card. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MIN_PRECISION, trainMatcher } from '../../src/lab/calibrate.ts';
const dir = process.argv[2] ?? 'scores';
for (const f of readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
  const c = JSON.parse(readFileSync(join(dir, f), 'utf8')) as { name: string; bytes: number; scores: Record<string, number> };
  const m = trainMatcher((a, b) => c.scores[`${a}\u0000${b}`]);
  const u = m.models.find((x) => x.used)!.metrics;
  console.log(`MODEL ${c.name} ${(c.bytes / 1e6).toFixed(1)}MB auc=${u.auc.toFixed(3)} [${u.aucLo.toFixed(2)}-${u.aucHi.toFixed(2)}] lookalike=${u.byKind.lookalike.toFixed(2)} near=${u.byKind.near.toFixed(2)} other=${u.byKind.other.toFixed(2)} top1=${u.top1.toFixed(2)} precision=${u.precision.toFixed(2)} recall=${u.recall.toFixed(2)} unsure=${u.unsure.toFixed(2)} falseYes=${m.falseYes.toFixed(2)} informative=${m.informative} (bar ${MIN_PRECISION})`);
}
