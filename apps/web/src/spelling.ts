import { slips } from '@applypilot/core/apply/slips.ts';

export { slips };

/**
 * "softwear enginer" → "software engineer": offered when a search finds nothing. The only dictionary is the words of
 * the listed job titles and companies, so what is offered is always something the list has. Worked out in the page.
 */

const wordsOf = (text: string) => text.toLowerCase().replace(/(?<=\p{L})['’](?=\p{L})/gu, '').split(/[^\p{L}\p{N}+#]+/u).filter(Boolean);

/** "Managers" and "manager": two forms of one word, not a slip. */
const sameWord = (a: string, b: string) => a.startsWith(b) || b.startsWith(a) || a.replace(/(?:e[rd]|ing|e?s)$/, '') === b.replace(/(?:e[rd]|ing|e?s)$/, '');

/** Counts a title's words into the dictionary. */
export function learnWords(seen: Map<string, number>, text: string): void {
  for (const w of wordsOf(text)) if (w.length >= 4) seen.set(w, (seen.get(w) ?? 0) + 1);
}

/** Seen fewer times than this, a word may itself be a slip in someone's title. */
const TRUSTED = 5;

/** A slip that many titles share ("costumer service") is still one when the right word is this many times as common. */
const FAR_MORE = 30;

/** The search with its unknown words put right, or null when there is nothing to put right. */
export function respell(query: string, seen: ReadonlyMap<string, number>): string | null {
  let changed = false;
  const fixed = wordsOf(query).map((word) => {
    // Short words have too many neighbours, and a word the list knows is not a slip.
    if (word.length < 4 || /\d/.test(word)) return word;
    const own = seen.get(word) ?? 0;
    // A short known word has real neighbours ("nurse", "purse"), so only a long one may be a shared slip.
    if (own >= TRUSTED && word.length < 7) return word;
    const least = own >= TRUSTED ? own * FAR_MORE : TRUSTED;
    const by = word.length >= 7 ? 2 : 1;
    let best = '';
    let most = 0;
    for (const [known, n] of seen) {
      if (n < least || known === word || (own >= TRUSTED && sameWord(word, known)) || (known[0] !== word[0] && known[1] !== word[1])) continue;
      const d = slips(word, known, by);
      if (d > by) continue;
      // The nearer word, unless a word one slip further is far more common: "costumer" is "customer" on a job list, not "costume".
      const likely = n / 100 ** d;
      if (likely > most) [best, most] = [known, likely];
    }
    if (!best) return word;
    changed = true;
    return best;
  });
  return changed ? fixed.join(' ') : null;
}
