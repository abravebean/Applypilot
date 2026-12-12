/**
 * SentencePiece Unigram tokenizer, as DeBERTa-v3 expects (Hugging Face pipeline: strip, NFKC-style normalization,
 * Metaspace "▁" pre-tokenizer, Viterbi segmentation by piece log-probability, consecutive unknowns fused).
 * Checked against the Hugging Face tokenizer's ids (written by scripts/fetch-nli.py) in tests/lab-model.test.ts.
 */
export interface Unigram { ids: Map<string, number>; scores: Float64Array; unk: number; unkScore: number; maxLen: number; cls: number; sep: number }

export function parseUnigram(json: { unk: number; pieces: Array<[string, number]> }): Unigram {
  const ids = new Map<string, number>();
  const scores = new Float64Array(json.pieces.length);
  let min = Infinity;
  let maxLen = 1;
  json.pieces.forEach(([p, s], i) => {
    if (!ids.has(p)) ids.set(p, i);
    scores[i] = s;
    if (s < min) min = s;
    maxLen = Math.max(maxLen, [...p].length);
  });
  const need = (t: string) => {
    const id = ids.get(t);
    if (id === undefined) throw new Error(`unigram vocab has no ${t}`);
    return id;
  };
  // Hugging Face scores an unknown character at (lowest piece score − 10).
  return { ids, scores, unk: json.unk, unkScore: min - 10, maxLen, cls: need('[CLS]'), sep: need('[SEP]') };
}

/** nmt_nfkc as the precompiled charsmap applies it: NFKC, whitespace controls to spaces, other controls dropped, runs of spaces made one. */
export function normalize(text: string): string {
  return text
    .trim()
    .normalize('NFKC')
    .replace(/[\t\n\r\f\v\u0085\u2028\u2029]/g, ' ')
    .replace(/[\u0000-\u0008\u000e-\u001f\u007f-\u0084\u0086-\u009f]/g, '')
    .replace(/ {2,}/g, ' ');
}

/** Metaspace: spaces become "▁", one is put in front, and each "▁" starts a new piece of text. */
function pretokenize(text: string): string[] {
  const s = text.replace(/ /g, '▁');
  const t = s.startsWith('▁') ? s : `▁${s}`;
  const out: string[] = [];
  let cur = '';
  for (const ch of t) {
    if (ch === '▁' && cur) {
      out.push(cur);
      cur = '';
    }
    cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

function viterbi(word: string, v: Unigram): number[] {
  const chars = [...word];
  const n = chars.length;
  const best = new Float64Array(n + 1).fill(-Infinity);
  const from = new Int32Array(n + 1).fill(-1);
  const tok = new Int32Array(n + 1).fill(-1);
  best[0] = 0;
  for (let i = 0; i < n; i++) {
    if (best[i] === -Infinity) continue;
    let piece = '';
    let any = false;
    for (let len = 1; len <= Math.min(v.maxLen, n - i); len++) {
      piece += chars[i + len - 1];
      const id = v.ids.get(piece);
      if (id === undefined) continue;
      if (len === 1) any = true;
      const s = best[i]! + v.scores[id]!;
      if (s > best[i + len]!) {
        best[i + len] = s;
        from[i + len] = i;
        tok[i + len] = id;
      }
    }
    // A character no piece starts with is an unknown token.
    if (!any) {
      const s = best[i]! + v.unkScore;
      if (s > best[i + 1]!) {
        best[i + 1] = s;
        from[i + 1] = i;
        tok[i + 1] = v.unk;
      }
    }
  }
  const ids: number[] = [];
  for (let at = n; at > 0; at = from[at]!) ids.push(tok[at]!);
  ids.reverse();
  // Consecutive unknowns are fused into one.
  return ids.filter((id, k) => !(id === v.unk && ids[k - 1] === v.unk));
}

/** Token ids of a text, without special tokens. */
export function pieces(text: string, v: Unigram): number[] {
  const t = normalize(text);
  if (!t) return [];
  return pretokenize(t).flatMap((w) => viterbi(w, v));
}

/** [CLS] text [SEP], or [CLS] a [SEP] b [SEP] for a pair; the longer side is cut first past `max` tokens. */
export function encodeUnigram(a: string, v: Unigram, b?: string, max = 256): number[] {
  const x = pieces(a, v);
  if (b === undefined) return [v.cls, ...x.slice(0, max - 2), v.sep];
  const y = pieces(b, v);
  while (x.length + y.length > max - 3) (x.length >= y.length ? x : y).pop();
  return [v.cls, ...x, v.sep, ...y, v.sep];
}
