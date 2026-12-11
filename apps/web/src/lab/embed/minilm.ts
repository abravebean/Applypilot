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

/** A text's sentence vector, and its word-piece tokens with their own (unit-length) contextual vectors. */
export interface Embedded { vec: Float32Array; tokens: string[]; tvecs: Float32Array[] }
export interface Embedder { embed(texts: string[]): Promise<Embedded[]>; dims: number }

const unit = (v: Float32Array) => {
  let n = 0;
  for (let k = 0; k < v.length; k++) n += v[k]! ** 2;
  n = Math.sqrt(n) || 1;
  for (let k = 0; k < v.length; k++) v[k] = v[k]! / n;
  return v;
};

export async function loadEmbedder(ort: Ort, model: Uint8Array | ArrayBuffer, vocab: Vocab): Promise<Embedder> {
  const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  const names: string[] = [];
  for (const [t, id] of vocab.ids) names[id] = t;
  const cache = new Map<string, Embedded>();
  const run = async (batch: string[]): Promise<Embedded[]> => {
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
      // Sentence vector: mean of every token (with [CLS] and [SEP]), as sentence-transformers pools.
      const v = new Float32Array(d);
      const tvecs: Float32Array[] = [];
      for (let j = 0; j < row.length; j++) {
        const t = new Float32Array(d);
        for (let k = 0; k < d; k++) {
          const x = data[(i * len + j) * d + k]!;
          v[k] = v[k]! + x;
          t[k] = x;
        }
        if (j > 0 && j < row.length - 1) tvecs.push(unit(t));
      }
      for (let k = 0; k < d; k++) v[k] = v[k]! / row.length;
      return { vec: unit(v), tokens: row.slice(1, -1).map((id) => names[id] ?? '[UNK]'), tvecs };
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

/** Word pieces that carry no meaning of their own (left out of late interaction and of the grounding shown). */
const FILLER = /^([^a-z0-9]+|[a-z]|a|an|and|the|of|to|in|on|for|with|by|at|or|as|is|are|be|was|were|from|that|this|your|our|you|we|it|its|their|into|per|each|every|other|than|then|who|what|any)$/;

/**
 * Similarity functions over embedded texts. `late` is ColBERT-style late interaction: for each meaningful token
 * of the requirement, the best cosine with any token of the line, averaged. `ground` names the token pairs behind it.
 */
export function similarity(by: ReadonlyMap<string, Embedded>) {
  // Each word piece, with the whole word it belongs to ("types" + "##cript" → "typescript") for showing.
  const keep = (e: Embedded) => {
    const words = e.tokens.map((_, i) => {
      let s = i;
      while (s > 0 && e.tokens[s]!.startsWith('##')) s--;
      let w = e.tokens[s]!;
      for (let k = s + 1; k < e.tokens.length && e.tokens[k]!.startsWith('##'); k++) w += e.tokens[k]!.slice(2);
      return w;
    });
    return e.tokens.map((t, i) => [t, e.tvecs[i]!, words[i]!] as const).filter(([t, , w]) => !t.startsWith('##') && !FILLER.test(w));
  };
  const kept = new Map<string, ReturnType<typeof keep>>();
  const tok = (text: string) => {
    let k = kept.get(text);
    if (!k) {
      const e = by.get(text);
      if (!e) return null;
      kept.set(text, (k = keep(e)));
    }
    return k;
  };
  const best = (a: string, b: string) => {
    const x = tok(a);
    const y = tok(b);
    if (!x || !y || !x.length || !y.length) return null;
    return x.map(([, v, word]) => {
      let m = -1;
      let w = '';
      for (const [, z, u] of y) {
        const c = cosine(v, z);
        if (c > m) (m = c), (w = u);
      }
      return { from: word, to: w, sim: m };
    });
  };
  return {
    cosine: (a: string, b: string) => {
      const x = by.get(a);
      const y = by.get(b);
      return x && y ? cosine(x.vec, y.vec) : undefined;
    },
    late: (a: string, b: string) => {
      const r = best(a, b);
      return r ? r.reduce((n, x) => n + x.sim, 0) / r.length : undefined;
    },
    /** The requirement's tokens that found the closest match in the line, strongest first. */
    ground: (a: string, b: string, n = 3) => (best(a, b) ?? []).filter((x) => x.sim >= 0.5).sort((p, q) => q.sim - p.sim).slice(0, n),
  };
}
export type Similarity = ReturnType<typeof similarity>;
