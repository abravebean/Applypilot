/**
 * Sentence embeddings with all-MiniLM-L6-v2 (int8), run by ONNX Runtime's WebAssembly backend on the
 * visitor's own device. The model, tokenizer vocabulary and runtime are files on this site; nothing is sent
 * anywhere. Mean pooling over the attention mask, then L2 normalisation, as sentence-transformers does.
 */
import { encode, type Vocab } from './wordpiece.ts';

/** The slice of onnxruntime-web this file uses (so tests can pass the Node build). */
export interface Ort {
  Tensor: new (type: 'int64', data: BigInt64Array, dims: number[]) => unknown;
  InferenceSession: { create(model: Uint8Array | ArrayBuffer, opts?: object): Promise<Session> };
}
interface Session { run(feeds: Record<string, unknown>): Promise<Record<string, { data: Float32Array | ArrayLike<number>; dims: readonly number[] }>> }

export interface Embedder { embed(texts: string[]): Promise<Float32Array[]>; dims: number }

export async function loadEmbedder(ort: Ort, model: Uint8Array | ArrayBuffer, vocab: Vocab): Promise<Embedder> {
  const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  const cache = new Map<string, Float32Array>();
  const run = async (batch: string[]): Promise<Float32Array[]> => {
    const ids = batch.map((t) => encode(t, vocab));
    const len = Math.max(...ids.map((x) => x.length));
    const n = batch.length;
    const inputIds = new BigInt64Array(n * len);
    const mask = new BigInt64Array(n * len);
    ids.forEach((row, i) => row.forEach((id, j) => {
      inputIds[i * len + j] = BigInt(id);
      mask[i * len + j] = 1n;
    }));
    const out = await session.run({
      input_ids: new ort.Tensor('int64', inputIds, [n, len]),
      attention_mask: new ort.Tensor('int64', mask, [n, len]),
      token_type_ids: new ort.Tensor('int64', new BigInt64Array(n * len), [n, len]),
    });
    const h = out.last_hidden_state!;
    const d = h.dims[2]!;
    const data = h.data as Float32Array;
    return ids.map((row, i) => {
      const v = new Float32Array(d);
      for (let j = 0; j < row.length; j++) for (let k = 0; k < d; k++) v[k] = v[k]! + data[(i * len + j) * d + k]!;
      let norm = 0;
      for (let k = 0; k < d; k++) norm += (v[k] = v[k]! / row.length) ** 2;
      norm = Math.sqrt(norm) || 1;
      for (let k = 0; k < d; k++) v[k] = v[k]! / norm;
      return v;
    });
  };
  return {
    dims: 384,
    async embed(texts) {
      const todo = [...new Set(texts.filter((t) => !cache.has(t)))];
      // Similar lengths together, so little padding is computed.
      todo.sort((a, b) => a.length - b.length);
      for (let i = 0; i < todo.length; i += 16) {
        const batch = todo.slice(i, i + 16);
        (await run(batch)).forEach((v, j) => cache.set(batch[j]!, v));
      }
      return texts.map((t) => cache.get(t)!);
    },
  };
}

export const cosine = (a: Float32Array, b: Float32Array) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s;
};
