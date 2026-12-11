/**
 * BERT WordPiece tokenizer (uncased), as all-MiniLM-L6-v2 expects: lower-case, strip accents, split on
 * whitespace and punctuation, then greedy longest-match sub-words with "##" continuations.
 * Checked against the Hugging Face tokenizer's ids (written by scripts/fetch-model.py) in tests/lab-model.test.ts.
 */
export interface Vocab { ids: Map<string, number>; cls: number; sep: number; unk: number; pad: number }

export function parseVocab(text: string): Vocab {
  const ids = new Map<string, number>();
  text.split(/\r?\n/).forEach((t, i) => {
    if (t) ids.set(t, i);
  });
  const need = (t: string) => {
    const id = ids.get(t);
    if (id === undefined) throw new Error(`vocab has no ${t}`);
    return id;
  };
  return { ids, cls: need('[CLS]'), sep: need('[SEP]'), unk: need('[UNK]'), pad: need('[PAD]') };
}

const isPunct = (ch: string) => {
  const c = ch.codePointAt(0)!;
  if ((c >= 33 && c <= 47) || (c >= 58 && c <= 64) || (c >= 91 && c <= 96) || (c >= 123 && c <= 126)) return true;
  return /\p{P}/u.test(ch);
};
const isCjk = (c: number) =>
  (c >= 0x4e00 && c <= 0x9fff) || (c >= 0x3400 && c <= 0x4dbf) || (c >= 0x20000 && c <= 0x2a6df) || (c >= 0x2a700 && c <= 0x2b73f) ||
  (c >= 0x2b740 && c <= 0x2b81f) || (c >= 0x2b820 && c <= 0x2ceaf) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0x2f800 && c <= 0x2fa1f);

function basic(text: string): string[] {
  let clean = '';
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    if (c === 0 || c === 0xfffd || (/\p{Cc}|\p{Cf}/u.test(ch) && !/[\t\n\r]/.test(ch))) continue;
    clean += /\s/.test(ch) ? ' ' : isCjk(c) ? ` ${ch} ` : ch;
  }
  const out: string[] = [];
  for (const raw of clean.trim().split(/\s+/)) {
    if (!raw) continue;
    const word = raw.toLowerCase().normalize('NFD').replace(/\p{Mn}/gu, '');
    let cur = '';
    for (const ch of word) {
      if (isPunct(ch)) {
        if (cur) out.push(cur);
        out.push(ch);
        cur = '';
      } else cur += ch;
    }
    if (cur) out.push(cur);
  }
  return out;
}

function wordpiece(word: string, v: Vocab, out: number[]) {
  const chars = [...word];
  if (chars.length > 100) {
    out.push(v.unk);
    return;
  }
  const pieces: number[] = [];
  let start = 0;
  while (start < chars.length) {
    let end = chars.length;
    let found = -1;
    while (start < end) {
      const sub = (start > 0 ? '##' : '') + chars.slice(start, end).join('');
      const id = v.ids.get(sub);
      if (id !== undefined) {
        found = id;
        break;
      }
      end--;
    }
    if (found < 0) {
      out.push(v.unk);
      return;
    }
    pieces.push(found);
    start = end;
  }
  out.push(...pieces);
}

/** Token ids with [CLS] and [SEP], truncated to `max` tokens. */
export function encode(text: string, v: Vocab, max = 128): number[] {
  const ids: number[] = [];
  for (const w of basic(text)) wordpiece(w, v, ids);
  return [v.cls, ...ids.slice(0, max - 2), v.sep];
}
