/** Writes every labelled (requirement, line) pair of the lab's eval set as JSON, for scoring candidate models. */
import { writeFileSync } from 'node:fs';
import { EVAL_PAIRS } from '../../src/lab/eval-set.ts';
const pairs = [...new Map(EVAL_PAIRS.map(([a, b]) => [`${a}\u0000${b}`, [a, b]])).values()];
writeFileSync(process.argv[2] ?? 'pairs.json', JSON.stringify(pairs));
console.log(`${pairs.length} pairs`);
