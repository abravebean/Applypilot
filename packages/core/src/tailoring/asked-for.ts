import { literalRegex, normalizeText, type LiteralTerm } from '../ranking/recruiter-scan.ts';
import { classifyLines } from '../ranking/sections.ts';

/**
 * How firmly a posting asks for something, so an answer never says "the role calls for Playwright" when Playwright is a
 * plus or one tool of several, and never names a thing the posting says the job is not. The private bot has the same rule.
 */
export type Asked = 'firm' | 'listed' | 'no';

/** Right before the word: "This is not manual testing", "rather than test cases". "Not only manual testing" still asks. */
const DENIED_BEFORE =
  /\b(?:(?:not|isn['’]?t|aren['’]?t|don['’]?t|doesn['’]?t|won['’]?t)(?! (?:only|just|limited))|no|never|without|rather than|instead of|(?:cut(?:ting)?|reduc(?:e|ing)|replac(?:e|ing)|eliminat(?:e|ing))|(?:moving|move|shift(?:ing)?) (?:away )?from)\b[^.;:]*$/i;
/** Right after it: "Selenium is not required", "SQL not needed". */
const DENIED_AFTER = /^[^.;,]{0,20}\b(?:not|isn['’]?t|aren['’]?t) (?:required|needed|necessary|used|a requirement)\b/i;
/** A choice, an example or a wish in the same sentence: any one of the list would do. */
const LOOSE =
  /\bor\b|\w ?\/ ?\w|\be\. ?g\b|\beg\b|\bsuch as\b|\blike\b|\bsimilar\b|\bequivalent\b|\bcomparable\b|\b(?:one|any) of\b|\bprefer\w*|\bpreference\b|\bideal(?:ly)?\b|\bplus\b|\bbonus\b|\bnice\b|\betc\b|\bincluding\b/i;

/** A reader of one posting: how it asks for each of its keywords. */
export function askedIn(title: string, description: string): (t: Pick<LiteralTerm, 'term' | 'variants'>) => Asked {
  const head = normalizeText(title);
  const parts = classifyLines(description)
    .filter((l) => l.context !== 'ignore')
    .flatMap((l) => l.text.split(/(?<=[.!?;])(?<!\b[ei]\. ?[ge]\.)\s+(?=[A-Z])/).map((s) => ({ raw: s, text: normalizeText(s), wish: l.context === 'preferred' })));
  return (t) => {
    const names = [t.term, ...(t.variants ?? [])].map(literalRegex);
    if (names.some((re) => new RegExp(re.source, 'i').test(head))) return 'firm';
    let asked: Asked = 'no';
    let named = false;
    for (const p of parts) {
      const m = names.map((re) => new RegExp(re.source, 'i').exec(p.text)).find(Boolean);
      if (!m) continue;
      named = true;
      if (DENIED_BEFORE.test(p.text.slice(0, m.index)) || DENIED_AFTER.test(p.text.slice(m.index + m[0].length))) continue;
      if (!p.wish && !LOOSE.test(p.raw)) return 'firm';
      asked = 'listed';
    }
    // Known by its spelling elsewhere (a phrase over two lines): listed, but never said more firmly than that.
    return named ? asked : 'listed';
  };
}
