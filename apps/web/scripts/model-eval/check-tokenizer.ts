/** Compares the site's Unigram tokenizer with the Hugging Face ids written by fetch-nli.py; prints every mismatch. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { encodeUnigram, parseUnigram } from '../../src/lab/embed/unigram.ts';
const dir = process.argv[2]!;
const v = parseUnigram(JSON.parse(readFileSync(join(dir, 'unigram.json'), 'utf8')));
const ref = JSON.parse(readFileSync(join(dir, 'tokens.json'), 'utf8')) as Record<string, number[]>;
let bad = 0;
for (const [t, ids] of Object.entries(ref)) {
  const got = encodeUnigram(t, v);
  if (JSON.stringify(got) !== JSON.stringify(ids)) {
    bad++;
    if (bad <= 15) console.log(`MISMATCH ${JSON.stringify(t)}\n  hf  ${ids.join(' ')}\n  ours ${got.join(' ')}`);
  }
}
const pairs = JSON.parse(readFileSync(join(dir, 'pairs-tokens.json'), 'utf8')) as Array<[string, string, number[]]>;
for (const [a, b, ids] of pairs) if (JSON.stringify(encodeUnigram(b, v, a)) !== JSON.stringify(ids)) (bad++, console.log(`PAIR MISMATCH ${a} | ${b}`));
console.log(`TOKENIZER ${bad} mismatches of ${Object.keys(ref).length + pairs.length}`);
process.exitCode = bad ? 1 : 0;
