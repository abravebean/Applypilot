/**
 * Scores the labelled pairs with the pinned entailment model in ONNX Runtime Web (the runtime the page uses), one pair
 * at a time, and writes <dir>/eval-scores.json, so the page's calibration uses exactly the numbers it would compute.
 *   node apps/web/scripts/model-eval/nli-eval-scores.ts apps/web/.model-nli
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as ort from 'onnxruntime-web';
import { loadEntailer } from '../../src/lab/embed/nli.ts';
import type { Ort } from '../../src/lab/embed/minilm.ts';
import { parseUnigram } from '../../src/lab/embed/unigram.ts';
import { EVAL_PAIRS } from '../../src/lab/eval-set.ts';

const dir = process.argv[2]!;
(ort as unknown as { env: { wasm: { numThreads: number } } }).env.wasm.numThreads = 1;
const meta = JSON.parse(readFileSync(join(dir, 'nli.json'), 'utf8')) as { entailment: number };
const e = await loadEntailer(ort as unknown as Ort, readFileSync(join(dir, 'model-int8.onnx')), parseUnigram(JSON.parse(readFileSync(join(dir, 'unigram.json'), 'utf8'))), meta.entailment);
const pairs = [...new Map(EVAL_PAIRS.map(([a, b]) => [`${a}\u0000${b}`, [a, b] as [string, string]])).values()];
const s = await e.score(pairs);
writeFileSync(join(dir, 'eval-scores.json'), JSON.stringify(Object.fromEntries(pairs.map(([a, b], i) => [`${a}\u0000${b}`, s[i]!]))));
console.log(`scored ${pairs.length} pairs`);
