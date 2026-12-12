/**
 * Entailment with nli-deberta-v3-small (int8), run by ONNX Runtime's WebAssembly backend on the visitor's device:
 * does a resume line (premise) entail a requirement (hypothesis)? It reads the two together, so it can tell "ran the
 * on-call rotation" from "read about on-call", which a sentence-similarity model can't. It only scores.
 */
import type { Ort } from './minilm.ts';
import { encodeUnigram, type Unigram } from './unigram.ts';

export interface Entailer {
  /** Probability that `line` entails `req`, for each [req, line] pair (cached per pair). */
  score(pairs: ReadonlyArray<readonly [string, string]>, onProgress?: (done: number, total: number) => void): Promise<number[]>;
}

export async function loadEntailer(ort: Ort, model: Uint8Array | ArrayBuffer, vocab: Unigram, entailment: number): Promise<Entailer> {
  const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  const cache = new Map<string, number>();
  const key = (r: string, l: string) => `${r}\u0000${l}`;
  const run = async (batch: ReadonlyArray<readonly [string, string]>) => {
    const ids = batch.map(([req, line]) => encodeUnigram(line, vocab, req));
    const len = Math.max(...ids.map((x) => x.length));
    const n = batch.length;
    const inputIds = new BigInt64Array(n * len);
    const mask = new BigInt64Array(n * len);
    ids.forEach((row, i) => row.forEach((id, j) => {
      inputIds[i * len + j] = BigInt(id);
      mask[i * len + j] = 1n;
    }));
    const out = await session.run({ input_ids: new ort.Tensor('int64', inputIds, [n, len]), attention_mask: new ort.Tensor('int64', mask, [n, len]) });
    const logits = Object.values(out)[0]!;
    const k = logits.dims[1]!;
    const d = logits.data as Float32Array;
    return batch.map((_, i) => {
      const row = Array.from({ length: k }, (_, j) => d[i * k + j]!);
      const m = Math.max(...row);
      const e = row.map((x) => Math.exp(x - m));
      return e[entailment]! / e.reduce((a, b) => a + b, 0);
    });
  };
  return {
    async score(pairs, onProgress) {
      const todo = [...new Map(pairs.filter(([r, l]) => !cache.has(key(r, l))).map((p) => [key(p[0], p[1]), p] as const)).values()];
      todo.sort((a, b) => a[0].length + a[1].length - (b[0].length + b[1].length));
      for (let i = 0; i < todo.length; i += 8) {
        const batch = todo.slice(i, i + 8);
        (await run(batch)).forEach((p, j) => cache.set(key(batch[j]![0], batch[j]![1]), p));
        onProgress?.(Math.min(i + 8, todo.length), todo.length);
      }
      return pairs.map(([r, l]) => cache.get(key(r, l))!);
    },
  };
}
