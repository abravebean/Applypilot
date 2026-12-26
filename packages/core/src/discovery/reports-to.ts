/**
 * Whom the job reports to, when the posting says so ("This role reports to the QA Manager"): the person who most likely
 * picks whom to interview, so the best one to look for. The title is the posting's own, shortened for a
 * people search; null when the posting doesn't say it plainly.
 */

/** Who does the reporting: the job or its reader. "Test reports to management" and "people who report to you" have neither. */
const THE_JOB =
  /(?:^|\b(?:position|role|job|you|you['’]ll|internship|opportunity|hire|manager|engineer|analyst|tester|specialist|technician|lead|sdet|inspector|coordinator|associate|supervisor|administrator|nurse|assistant|aide|driver|teacher|clerk|representative|worker|person|candidate|incumbent|employee|intern)\b[^.]*)$/i;
const REPORTS =
  /\breport(?:s|ing)?(?: (?:directly|functionally|solid[- ]line))?(?: in)?(?: ?to)\b(?: ?:)?[ *]*(?:(?:the|our|a|an)\s+)?((?:[A-Z]|of\b)[^.;:()\n]{1,90})/gi;
const BOSS =
  /\b(?:manager|director|lead|leader|head|supervisor|vp|svp|evp|avp|vice president|president|principal|c[etopi]o|chief|founder|co-founder|owner|superintendent|foreman|dean|chef)\b/i;
/** Words that end a title: what the job does next, or a second boss. */
const AFTER_IT =
  /\s*(?:,?\s+(?:and (?:work|cover|be|will|you|is|are|collaborat|partner|serv|join|support|dotted|has|have|can|play)|and [a-z]|or\b|who\b|in\b|on\b|at\b|for\b|with\b|within\b|as\b|to\b|from\b|based\b|while\b|is\b|will\b|you\b|this\b|the\b)|,\s*(?:the|you|this|with|and|or|your|our|who|working|based|a|an|in)\b|\/| [-–—|] ).*$/;
/** LinkedIn's people search finds nobody for a long title. */
const MAX_WORDS = 5;

export function reportsTo(description: string): string | null {
  for (const line of description.split('\n')) {
    if (!/\breport/i.test(line)) continue;
    for (const m of line.matchAll(REPORTS)) {
      const before = line.slice(Math.max(0, m.index - 200), m.index).replace(/^[\s\-–•*·#]+/, '');
      const sentence = before.split(/[.!?]\s/).at(-1)!;
      // "Your team is led by the QA Lead, who reports to the Head of Engineering": that is the lead's boss.
      if (!THE_JOB.test(sentence) || /,\s*who\s*$/i.test(sentence)) continue;
      const title = shortTitle(m[1]!);
      if (title) return title;
    }
  }
  return null;
}

function shortTitle(said: string): string | null {
  if (!/^[A-Z]/.test(said)) return null;
  const s = said
    .replace(/\bQA\/QC\b/, 'QA')
    .replace(AFTER_IT, '')
    .replace(/\*+/g, '')
    .replace(/^(?:Senior|Sr\.?|Associate|Executive) (?=\S+)/, '')
    .replace(/\bVice President\b/, 'VP')
    // "QA Manager, Logistics" is found as a QA Manager; "Manager, Quality Assurance" needs both halves.
    .replace(/^((?!Team Lead,)[^,]+ [^,]+),.*$/, (all, first: string) => (BOSS.test(first) ? first : all))
    .replace(/,/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const words = s.split(' ');
  if (!BOSS.test(s)) return null;
  if (words.length <= MAX_WORDS) return s;
  // "Director of Quality Assurance & Regulatory Affairs": the first half still finds them.
  const half = s.split(/ (?:&|and) /)[0]!;
  return half !== s && BOSS.test(half) && half.split(' ').length <= MAX_WORDS ? half : null;
}
