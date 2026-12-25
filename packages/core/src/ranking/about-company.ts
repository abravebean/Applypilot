import { isCompanyBlurb, sentences } from './sections.ts';

/** A sentence that sells the job or states a policy says nothing about what the company does. */
const NOT_ABOUT = /\b(equal|applicants?|values?|culture|passion|mission is|inclusive|diverse|in support of|supporting an?|opportunit(?:y|ies)|employer|employment|discriminat\w*|accommodat\w*|candidates?|hiring|seeking|looking|recruit\w*|join|career|position|role|job|salary|compensation|benefits?|committed|commitment|proud|excited|believe|you|your|e-?verify|i-9|drug|background check|visa|agenc(?:y|ies) (?:submissions?|resumes?)|click|apply|please|copyright|trademark)\b/i;
/** "Acme is a ...", or "Acme makes ...": what it is or does, right after its name. */
const IS_A = /^[^.;]{2,80}? (?:is|are) (?:an?|the|one of)\b/i;
const DOES = /^(?:(?!(?:will|to|and|that|which)\b)[^\s,.;]+ ){1,6}?(?:provides?|builds|makes|designs|develops|manufactures|offers|delivers|helps|creates|specializes|supplies|sells)\b/i;
const SHORTEST = 45;
const LONGEST = 260;
/** The sentence about itself that most of a company's postings share, or undefined. */
export function aboutOf(company: string, texts: readonly string[]): string | undefined {
  const seen = new Map<string, number>();
  for (const text of texts) {
    const here = new Set<string>();
    for (const line of text.split('\n')) for (const s of sentences(line.trim())) if (s.length >= SHORTEST && s.length <= LONGEST && /[.!]$/.test(s) && startsWithName(s, company) && isCompanyBlurb(s, company) && (IS_A.test(s) || DOES.test(s)) && !NOT_ABOUT.test(s)) here.add(s);
    for (const s of here) seen.set(s, (seen.get(s) ?? 0) + 1);
  }
  const [best] = [...seen].sort((a, b) => b[1] - a[1] || Number(IS_A.test(b[0])) - Number(IS_A.test(a[0])));
  // One posting of many may be about a client or one office.
  return best && best[1] >= Math.min(2, texts.length) ? best[0] : undefined;
}
const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** The company's first word in plain letters, kept for its next sentence. */
let asked = '';
let word = '';
function firstWord(company: string): string {
  if (company !== asked) [asked, word] = [company, letters(company.replace(/^the /i, '').split(/\s+/)[0]!)];
  return word;
}
/** The sentence names the company first, so it can be read on its own. "Acme's team ..." is about something else. */
export function startsWithName(s: string, company: string): boolean {
  const first = firstWord(company);
  const said = s.replace(/^the /i, '');
  // Most sentences start with another letter: they are passed over before anything is cut up.
  if (first.length < 2 || !/[\p{L}\p{N}]/u.exec(said)?.[0].toLowerCase().startsWith(first[0]!)) return false;
  const [start = ''] = said.split(/\s+/);
  return !/[’']s$/.test(start) && letters(said).startsWith(first);
}
