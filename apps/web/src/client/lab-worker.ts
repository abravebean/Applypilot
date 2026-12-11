/**
 * Mission control's worker: loads the on-device model (once), embeds the texts, and runs the twelve agents, all
 * off the page's main thread, so the page stays responsive. It gets plain data and returns plain data.
 */
import { runMission, textsToEmbed, type LabJob, type LabPerson, type Mission } from '../lab/mission.ts';
import type { Embedder, Ort, similarity as Similarity } from '../lab/embed/minilm.ts';
import type { ModelCard } from '../lab/embed/card.ts';

export type ToWorker = { type: 'run'; id: number; base: string; job: LabJob; person: LabPerson; today: string; model: boolean };
export type FromWorker =
  | { type: 'status'; id: number; text: string; frac?: number }
  | { type: 'done'; id: number; mission: Mission; fellBack: boolean }
  | { type: 'error'; id: number; message: string };

declare const __LAB_MODEL__: ModelCard | null;
const card: ModelCard | null = typeof __LAB_MODEL__ === 'undefined' ? null : __LAB_MODEL__;
type Loaded = { embedder: Embedder; similarity: typeof Similarity };
let loaded: Promise<Loaded> | null = null;

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

/** Downloads a file of this site and checks it against its pinned SHA-256 (progress: bytes so far). */
async function pinned(base: string, path: string, onBytes: (n: number) => void = () => undefined): Promise<Uint8Array<ArrayBuffer>> {
  const want = card?.sha256[path];
  if (!want) throw new Error(`${path}: no pinned hash`);
  const res = await fetch(`${base}${path}`);
  if (!res.ok || !res.body) throw new Error(`${path}: ${res.status}`);
  const parts: Uint8Array[] = [];
  let n = 0;
  for (const reader = res.body.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    onBytes((n += value.length));
  }
  const all = new Uint8Array(n);
  let at = 0;
  for (const p of parts) (all.set(p, at), (at += p.length));
  if (hex(await crypto.subtle.digest('SHA-256', all)) !== want) throw new Error(`${path}: checksum mismatch`);
  return all;
}
const moduleUrl = (bytes: Uint8Array<ArrayBuffer>) => URL.createObjectURL(new Blob([bytes], { type: 'text/javascript' }));

/** Loads ONNX Runtime and the model from this site, each file checked against its pinned hash, once per visit. */
function loadModel(base: string, onStatus: (t: string, frac?: number) => void): Promise<Loaded> {
  loaded ??= (async () => {
    const c = card!;
    let live = true;
    const say = (t: string, frac?: number) => live && onStatus(t, frac);
    const mb = (n: number) => (n / 1e6).toFixed(1);
    let got = 0, gotRuntime = 0;
    const total = c.bytes + c.runtimeBytes;
    const progress = () => say(`Downloading the on-device model (${mb(c.bytes)} MB) and its engine (${mb(c.runtimeBytes)} MB), once: ${mb(got + gotRuntime)} of ${mb(total)} MB…`, (got + gotRuntime) / total);
    const [runtime, glue, wasm, model, vocab, emb, { parseVocab }] = await Promise.all([
      pinned(base, 'ort/ort.wasm.min.mjs'),
      pinned(base, 'ort/ort-wasm-simd-threaded.mjs'),
      pinned(base, 'ort/ort-wasm-simd-threaded.wasm', (n) => ((gotRuntime = n), progress())),
      pinned(base, 'models/minilm/minilm-int8.onnx', (n) => ((got = n), progress())),
      pinned(base, 'models/minilm/vocab.txt'),
      import('../lab/embed/minilm.ts'),
      import('../lab/embed/wordpiece.ts'),
    ]).finally(() => (live = false));
    // The runtime runs from the bytes just checked (never re-fetched), and gets the checked WebAssembly directly.
    const ort = (await import(/* webpackIgnore: true */ moduleUrl(runtime))) as Ort & { env: { wasm: { wasmPaths: unknown; wasmBinary: ArrayBuffer; numThreads: number } } };
    ort.env.wasm.wasmPaths = { mjs: moduleUrl(glue) };
    ort.env.wasm.wasmBinary = wasm.buffer;
    ort.env.wasm.numThreads = 1;
    onStatus('Starting the model on this device…');
    return { embedder: await emb.loadEmbedder(ort, model, parseVocab(new TextDecoder().decode(vocab))), similarity: emb.similarity };
  })();
  loaded.catch(() => (loaded = null));
  return loaded;
}

const post = (m: FromWorker) => (self as unknown as { postMessage(m: FromWorker): void }).postMessage(m);

self.onmessage = async (e: MessageEvent<ToWorker>) => {
  const { id, base, job, person, today, model } = e.data;
  try {
    let sem: Parameters<typeof runMission>[2]['sem'];
    let fellBack = false;
    if (model && card) {
      try {
        const { embedder, similarity } = await loadModel(base, (text, frac) => post({ type: 'status', id, text, ...(frac === undefined ? {} : { frac }) }));
        post({ type: 'status', id, text: 'Embedding the posting and the resume on this device…' });
        const texts = textsToEmbed(job, person.master);
        const vecs = await embedder.embed(texts);
        sem = similarity(new Map(texts.map((t, i) => [t, vecs[i]!])));
      } catch (err) {
        // The mission still runs, with the lexical matcher; the page says so. The reason goes to the console.
        console.warn('On-device model unavailable, using the lexical matcher:', err);
        fellBack = true;
      }
    }
    post({ type: 'status', id, text: 'Agents at work…' });
    post({ type: 'done', id, mission: runMission(job, person, { today, sem }), fellBack });
  } catch (err) {
    post({ type: 'error', id, message: err instanceof Error ? err.message.slice(0, 160) : 'unknown error' });
  }
};
