/**
 * Whole-word phrase matching for the skill vocabulary: one pass over the text however many phrases there are,
 * so a dictionary of a thousand skills reads a posting as fast as one of a hundred.
 *
 * A spelling matches as whole words in a row ("basic life support"), with hyphens and slashes read as spaces
 * ("med-surg", "med/surg") and never across a comma, bracket, sentence end or line. The last word may carry a
 * plural ("forklifts", "pivot tables"), and an apostrophe is never needed ("driver's license" is "drivers
 * license"). A spelling written with capitals matches only text with those capitals, for names that are also
 * plain words: "Epic" (the records system, not "an epic launch"; "EPIC" also counts), "SOX". Only an all-capitals
 * spelling takes a plural ("RNs"): "Epics" are a team's backlog, not the records system.
 */

export interface PhraseDef {
  name: string;
  spellings: readonly string[];
}

export interface PhraseHit {
  name: string;
  /** Where the spelling sits in the text. */
  start: number;
  end: number;
}

interface Tokens {
  lower: string[];
  start: number[];
  end: number[];
  /** True when punctuation or a line end separates this word from the one before: no phrase runs across it. */
  cut: boolean[];
}

const isWord = (c: number) =>
  (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || (c >= 0xc0 && c <= 0x24f && c !== 0xd7 && c !== 0xf7) || (c >= 0x370 && c <= 0x1fff) || (c >= 0x3040 && c <= 0xd7ff);
// . & ' ’ hold a word together when a letter follows: "node.js", "R&D", "driver's".
const isJoiner = (c: number) => c === 46 || c === 38 || c === 39 || c === 0x2019;
const isSpace = (c: number) => c === 32 || c === 9 || c === 0xa0;
const isUpper = (c: number) => c >= 65 && c <= 90;
const isLower = (c: number) => c >= 97 && c <= 122;
/** A word without its apostrophes: "driver's" and "drivers" are the same word to a reader skimming for it. */
const bare = (word: string) => (word.includes("'") || word.includes('’') ? word.replace(/['’]/g, '') : word);
// , ; : ! ? ( ) [ ] { } | " “ ” • · … and line ends.
const CUTS = new Set([44, 59, 58, 33, 63, 40, 41, 91, 93, 123, 125, 124, 34, 0x201c, 0x201d, 0x2022, 0xb7, 0x2026, 10, 13]);

function tokenize(text: string): Tokens {
  const t: Tokens = { lower: [], start: [], end: [], cut: [] };
  const n = text.length;
  let cut = true;
  let i = 0;
  while (i < n) {
    const c = text.charCodeAt(i);
    if (isWord(c)) {
      const start = i++;
      while (i < n) {
        const d = text.charCodeAt(i);
        if (isWord(d)) i++;
        else if (isJoiner(d) && i + 1 < n && isWord(text.charCodeAt(i + 1))) {
          // "experience.Requirements" is two sentences that lost their space; "ASP.NET", "Node.JS" and "U.S." are one word.
          if (d === 46 && isLower(text.charCodeAt(i - 1)) && isUpper(text.charCodeAt(i + 1)) && i + 2 < n && isLower(text.charCodeAt(i + 2))) break;
          i += 2;
        } else {
          // "C++", "C#", "A+": plus and hash signs that end a word belong to it.
          if (d === 43 || d === 35) {
            let j = i;
            while (j < n && (text.charCodeAt(j) === 43 || text.charCodeAt(j) === 35)) j++;
            if (j === n || !isWord(text.charCodeAt(j))) i = j;
          }
          break;
        }
      }
      t.lower.push(bare(text.slice(start, i)).toLowerCase());
      t.start.push(start);
      t.end.push(i);
      t.cut.push(cut);
      cut = false;
      continue;
    }
    const spaced = (i === 0 || isSpace(text.charCodeAt(i - 1))) && (i + 1 >= n || isSpace(text.charCodeAt(i + 1)));
    if (CUTS.has(c)) cut = true;
    // A full stop that ends a sentence; one inside a word ("node.js") never gets here.
    else if (c === 46) cut = true;
    // A dash with a space on both sides separates; one between words joins them like a space.
    else if ((c === 45 || c === 0x2013 || c === 0x2014) && spaced) cut = true;
    // "health & safety" reads as "health and safety".
    else if (c === 38 && spaced && !cut) {
      t.lower.push('and');
      t.start.push(i);
      t.end.push(i + 1);
      t.cut.push(false);
    }
    i++;
  }
  return t;
}

interface Entry {
  name: string;
  lower: string[];
  /** The spelling's word as written when it has capitals (it must then match with them), else null. */
  cased: Array<string | null>;
}

const plural = (word: string, base: string) =>
  (base.length >= 2 && word === `${base}s`) || (base.length >= 3 && (word === `${base}es` || (base.endsWith('y') && word === `${base.slice(0, -1)}ies`)));

export class PhraseIndex {
  private readonly byFirst = new Map<string, Entry[]>();

  constructor(defs: Iterable<PhraseDef>) {
    const seen = new Set<string>();
    for (const def of defs) {
      for (const spelling of def.spellings) {
        const tk = tokenize(spelling);
        if (!tk.lower.length) continue;
        const cased = tk.lower.map((_, k) => {
          const raw = bare(spelling.slice(tk.start[k], tk.end[k]));
          return /[A-Z]/.test(raw) ? raw : null;
        });
        const key = `${def.name}\n${tk.lower.join(' ')}\n${cased.join(' ')}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const list = this.byFirst.get(tk.lower[0]!);
        const entry = { name: def.name, lower: tk.lower, cased };
        if (list) list.push(entry);
        else this.byFirst.set(tk.lower[0]!, [entry]);
      }
    }
  }

  /** Every spelling found, longest first where two start on the same word; one inside a longer one is dropped. */
  find(text: string): PhraseHit[] {
    const t = tokenize(text);
    const hits: PhraseHit[] = [];
    const n = t.lower.length;
    let covered = 0;
    const raw = (i: number) => bare(text.slice(t.start[i], t.end[i]));
    const wordOk = (e: Entry, k: number, i: number, last: boolean) => {
      const want = e.cased[k];
      if (want !== null && want !== undefined) {
        const got = raw(i);
        if (got === want) return true;
        const upper = want.toUpperCase();
        // An acronym takes a plural ("RNs", "KPIs"); a capitalised word doesn't ("Epics", "Words").
        if (want === upper) return last && got === `${want}s`;
        // "EPIC" for "Epic". A mixed-case name ("SAFe", "NextGen") counts only as written.
        return got === upper && want.slice(1) === want.slice(1).toLowerCase();
      }
      return t.lower[i] === e.lower[k] || (last && plural(t.lower[i]!, e.lower[k]!));
    };
    for (let i = 0; i < n; i++) {
      let best = 0;
      let found: Entry[] = [];
      const consider = (e: Entry) => {
        const len = e.lower.length;
        if (len < best || i + len > n) return;
        for (let k = 0; k < len; k++) {
          if (k > 0 && t.cut[i + k]) return;
          if (!wordOk(e, k, i + k, k === len - 1)) return;
        }
        if (len > best) {
          best = len;
          found = [];
        }
        found.push(e);
      };
      const word = t.lower[i]!;
      const same = this.byFirst.get(word);
      if (same) for (const e of same) consider(e);
      // A plural of a one-word spelling: "forklifts", "RNs", "therapies".
      if (word.length > 2 && word.endsWith('s')) {
        const bases = [word.slice(0, -1)];
        if (word.endsWith('es')) bases.push(word.slice(0, -2));
        if (word.endsWith('ies')) bases.push(`${word.slice(0, -3)}y`);
        for (const base of bases) {
          const list = this.byFirst.get(base);
          if (list) for (const e of list) if (e.lower.length === 1) consider(e);
        }
      }
      if (!best || i + best <= covered) continue;
      covered = i + best;
      const start = t.start[i]!;
      const end = t.end[i + best - 1]!;
      const names = new Set<string>();
      for (const e of found) {
        if (names.has(e.name)) continue;
        names.add(e.name);
        hits.push({ name: e.name, start, end });
      }
    }
    return hits;
  }
}
