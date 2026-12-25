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
/** "The Acme Group" is known by "acme". The same company is asked about for sentence after sentence, so the last answer is kept. */
let last: [company: string, first: string] = ['', ''];
const firstWord = (company: string): string => {
  if (last[0] !== company) last = [company, letters(company.replace(/^the /i, '').split(/\s+/)[0]!)];
  return last[1];
};
/** The sentence names the company first, so it can be read on its own. "Acme's team ..." is about something else. */
export function startsWithName(s: string, company: string): boolean {
  const first = firstWord(company);
  if (first.length < 2) return false;
  const rest = s.replace(/^the /i, '');
  // Its first letters settle it, nearly always with "no": the whole sentence is looked at only when signs fill the start.
  const start = letters(rest.slice(0, first.length + 40));
  if (!(start.length >= first.length ? start : letters(rest)).startsWith(first)) return false;
  return !/[’']s$/.test(rest.split(/\s+/, 1)[0]!);
}
