/**
 * Flags wording that reads as machine-written or stock in generated answers (cover letters, "why are you
 * interested"). It never rewrites: those texts are built from the person's own resume lines, and changing them
 * would break the rule that every line traces to the resume. Instead:
 *  - "hold" findings keep the text out of the form; the question goes to the person, who can edit their resume
 *    summary or answer it themselves.
 *  - "note" findings are logged next to the answer for review.
 */
export interface ToneFinding {
  phrase: string;
  severity: 'hold' | 'note';
  why: string;
}

const RULES: Array<{ re: RegExp; severity: ToneFinding['severity']; why: string }> = [
  { re: /\bas an ai\b|\blanguage model\b/i, severity: 'hold', why: 'mentions AI' },
  { re: /\bi hope this (message|letter|email) finds you\b/i, severity: 'hold', why: 'stock opener' },
  { re: /\bi am (thrilled|excited|delighted|eager) to (apply|submit|express)\b|\bi'?m (thrilled|excited|delighted) to (apply|submit)\b/i, severity: 'hold', why: 'stock enthusiasm' },
  { re: /\b(writing to express|express(ing)? my (keen|strong|sincere) interest)\b/i, severity: 'hold', why: 'stock opener' },
  { re: /\bdelv(e|es|ing)\b|\btapestry\b|\btestament to\b|\bunwavering\b|\bever-evolving\b|\bin today'?s (fast-paced|competitive|digital)\b/i, severity: 'hold', why: 'common AI wording' },
  { re: /\bnavigat(e|ing) the complexities\b|\bembark(ing)? on\b|\bsynerg(y|ies|istic)\b|\bperfect fit\b|\bunique blend\b/i, severity: 'hold', why: 'common AI wording' },
  { re: /\bpassionate about\b|\bfast-paced environment\b|\bdynamic team\b|\bresults-driven\b|\bgo-getter\b|\bthink outside the box\b/i, severity: 'note', why: 'cliché recruiters skim past' },
  { re: /\bleverag(e|ing) my\b|\bseamless(ly)?\b|\bcutting-edge\b|\belevate\b|\bproven track record\b/i, severity: 'note', why: 'buzzword' },
];

export function toneFindings(text: string): ToneFinding[] {
  const out: ToneFinding[] = [];
  for (const r of RULES) {
    const m = text.match(r.re);
    if (m) out.push({ phrase: m[0], severity: r.severity, why: r.why });
  }
  const dashes = (text.match(/—/g) ?? []).length;
  if (dashes >= 2) out.push({ phrase: '—', severity: 'note', why: `${dashes} em dashes` });
  return out;
}

export const describeFinding = (f: ToneFinding) => `"${f.phrase}" (${f.why})`;
