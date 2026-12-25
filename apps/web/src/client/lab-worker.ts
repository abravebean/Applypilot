/**
 * Mission control's worker: loads the on-device model (once), embeds the texts, and runs the twelve agents, all
 * off the page's main thread, so the page stays responsive. It gets plain data and returns plain data.
 */
import { evidenceTexts, runMission, textsToEmbed, type Engine, type LabJob, type LabPerson, type Mission } from '../lab/mission.ts';
import type { Entailer } from '../lab/embed/nli.ts';
import type { Embedder, Ort, similarity as Similarity } from '../lab/embed/minilm.ts';
import type { ModelCard } from '../lab/embed/card.ts';

export type ToWorker = { type: 'run'; id: number; base: string; job: LabJob; person: LabPerson; today: string; model: Engine | null };
export type FromWorker =
  | { type: 'status'; id: number; text: string; frac?: number }
  | { type: 'done'; id: number; mission: Mission; fellBack: boolean }
  | { type: 'error'; id: number; message: string };

declare const __LAB_MODEL__: ModelCard | null;
const card: ModelCard | null = typeof __LAB_MODEL__ === 'undefined' ? null : __LAB_MODEL__;
type Loaded = { embedder: Embedder; similarity: typeof Similarity; ort: Ort };
type LoadedNli = { entailer: Entailer; evalScores: Record<string, number> };
let loadedNli: Promise<LoadedNli> | null = null;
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
      pinned(base, 'ort/ort-wasm-simd-threaded.wasm.bin', (n) => ((gotRuntime = n), progress())),
      pinned(base, 'models/minilm/minilm-int8.onnx.bin', (n) => ((got = n), progress())),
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
    return { embedder: await emb.loadEmbedder(ort, model, parseVocab(new TextDecoder().decode(vocab))), similarity: emb.similarity, ort };
  })();
  loaded.catch(() => (loaded = null));
  return loaded;
}

/** Loads the entailment model in its parts (each checked), joins them and checks the whole file, once per visit. */
function loadNli(base: string, ort: Ort, onStatus: (t: string, frac?: number) => void): Promise<LoadedNli> {
  loadedNli ??= (async () => {
    const n = card!.nli!;
    const got = new Array<number>(n.parts.length).fill(0);
    let live = true;
    const progress = () => live && onStatus(`Downloading the entailment model (${(n.bytes / 1e6).toFixed(0)} MB), once: ${(got.reduce((a, b) => a + b, 0) / 1e6).toFixed(1)} MB…`, got.reduce((a, b) => a + b, 0) / n.bytes);
    const [parts, vocab, scores, nli, uni] = await Promise.all([
      Promise.all(n.parts.map((p, k) => pinned(base, p, (b) => ((got[k] = b), progress())))),
      pinned(base, 'models/nli/unigram.json'),
      pinned(base, 'models/nli/eval-scores.json'),
      import('../lab/embed/nli.ts'),
      import('../lab/embed/unigram.ts'),
    ]).finally(() => (live = false));
    const whole = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
    let at = 0;
    for (const p of parts) (whole.set(p, at), (at += p.length));
    if (hex(await crypto.subtle.digest('SHA-256', whole)) !== n.sha256) throw new Error('entailment model: checksum mismatch');
    onStatus('Starting the entailment model on this device…');
    const dec = new TextDecoder();
    return {
      entailer: await nli.loadEntailer(ort, whole, uni.parseUnigram(JSON.parse(dec.decode(vocab))), n.entailment),
      evalScores: JSON.parse(dec.decode(scores)) as Record<string, number>,
    };
  })();
  loadedNli.catch(() => (loadedNli = null));
  return loadedNli;
}

const post = (m: FromWorker) => (self as unknown as { postMessage(m: FromWorker): void }).postMessage(m);

self.onmessage = async (e: MessageEvent<ToWorker>) => {
  const { id, base, job, person, today, model } = e.data;
  try {
    let sem: Parameters<typeof runMission>[2]['sem'];
    let fellBack = false;
    let engine: Engine = 'minilm';
    const status = (text: string, frac?: number) => post({ type: 'status', id, text, ...(frac === undefined ? {} : { frac }) });
    if (model && card) {
      try {
        const { embedder, similarity, ort } = await loadModel(base, status);
        status('Embedding the posting and the resume on this device…');
        const texts = textsToEmbed(job, person.master);
        const vecs = await embedder.embed(texts);
        sem = similarity(new Map(texts.map((t, i) => [t, vecs[i]!])));
        if (model === 'nli' && card.nli) {
          try {
            const { entailer, evalScores } = await loadNli(base, ort, status);
            const { shortlist, entailmentSimilarity } = await import('../lab/embed/shortlist.ts');
            const { reqs, units } = evidenceTexts(job, person.master);
            const pairs = shortlist(sem, reqs, units);
            const p = await entailer.score(pairs, (done, total) => status(`Reading ${total} requirement–line pairs with the entailment model: ${done} of ${total}…`, done / total));
            sem = entailmentSimilarity(sem, new Map(pairs.map(([r, u], i) => [`${r}\u0000${u}`, p[i]!])), evalScores, new Set(texts));
            engine = 'nli';
          } catch (err) {
            console.warn('Entailment model unavailable, using MiniLM:', err);
            fellBack = true;
          }
        }
      } catch (err) {
        // The mission still runs, with the lexical matcher; the page says so. The reason goes to the console.
        console.warn('On-device model unavailable, using the lexical matcher:', err);
        fellBack = true;
      }
    }
    post({ type: 'status', id, text: 'Agents at work…' });
    post({ type: 'done', id, mission: runMission(job, person, { today, sem, engine }), fellBack });
  } catch (err) {
    post({ type: 'error', id, message: err instanceof Error ? err.message.slice(0, 160) : 'unknown error' });
  }
};
