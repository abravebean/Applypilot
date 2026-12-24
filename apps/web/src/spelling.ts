/**
 * "softwear enginer" → "software engineer": offered when a search finds nothing. The only dictionary is the words of
 * the listed job titles and companies, so what is offered is always something the list has. Worked out in the page.
 */

const wordsOf = (text: string) => text.toLowerCase().replace(/(?<=\p{L})['’](?=\p{L})/gu, '').split(/[^\p{L}\p{N}+#]+/u).filter(Boolean);

/** Counts a title's words into the dictionary. */
export function learnWords(seen: Map<string, number>, text: string): void {
  for (const w of wordsOf(text)) if (w.length >= 4) seen.set(w, (seen.get(w) ?? 0) + 1);
}

/** Seen fewer times than this, a word may itself be a slip in someone's title. */
const TRUSTED = 5;

/** Letters to change, add, drop or swap to turn one word into the other; stops counting past `max`. */
export function slips(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let least = i;
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      let n = Math.min(last[j]! + 1, row[j - 1]! + 1, last[j - 1]! + (same ? 0 : 1));
      if (!same && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) n = Math.min(n, before[j - 2]! + 1);
      row.push(n);
      if (n < least) least = n;
    }
    if (least > max) return max + 1;
    [before, last] = [last, row];
  }
  return last[b.length]!;
}

/** The search with its unknown words put right, or null when there is nothing to put right. */
export function respell(query: string, seen: ReadonlyMap<string, number>): string | null {
  let changed = false;
  const fixed = wordsOf(query).map((word) => {
    // Short words have too many neighbours, and a word the list knows is not a slip.
    if (word.length < 4 || /\d/.test(word) || (seen.get(word) ?? 0) >= TRUSTED) return word;
    let best = '';
    let by = word.length >= 7 ? 2 : 1;
    let times = 0;
    for (const [known, n] of seen) {
      if (n < TRUSTED || (known[0] !== word[0] && known[1] !== word[1])) continue;
      const d = slips(word, known, by);
      if (d < by || (d === by && n > times)) [best, by, times] = [known, d, n];
    }
    if (!best) return word;
    changed = true;
    return best;
  });
  return changed ? fixed.join(' ') : null;
}
