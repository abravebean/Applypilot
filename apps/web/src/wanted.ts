/**
 * The job a resume says its owner wants next: "Former teacher moving into project coordination", "Seeking a medical
 * assistant position". Past titles alone would send a career changer back to the work they are leaving. Read from the
 * summary, in the browser, and shown in the box of job titles on the review screen, where the person can change it.
 */
import { fieldOf } from '@applypilot/crawler/src/classify.ts';

const ASKS =
  /\b(?:seeking|(?:now |currently |actively )?looking (?:for|to (?:become|be|work as|move into|transition into|start as|grow (?:as|into)))|(?:transitioning|moving|shifting|changing careers?|pivoting|switching|(?:career )?chang(?:e|ing)|breaking) (?:in)?to|(?:move|transition|switch|shift|change|moving|transitioning|switching|changing)(?: careers?)? from [^.,;\n]{3,40}? (?:in)?to|pursuing|interested in|(?:to|and) (?:obtain|secure|land|find|gain)|aspiring|hoping to (?:become|be|work as)|(?:want|wants|eager|ready|excited) to (?:become|be|work as|start as|move into)|applying for|goal is to (?:become|be|work as))\s+/gi;
/** Words between the ask and the job. */
const FILLER =
  /^(?:(?:a|an|the|my|his|her|their|for|as|in|of|new|next|first|another|entry[- ]level|full[- ]?time|part[- ]?time|remote|hybrid|on-?site|seasonal|temporary|permanent|long[- ]term|stable|steady|challenging|rewarding|exciting|dynamic|growing|suitable|great|career|position|positions|role|roles|job|jobs|opportunity|opportunities|work|employment|internship)\s+)+/i;
/** Where the job's name ends. */
const ENDS =
  /\s*(?:[.,;:()|•\n]|\s[-–—]\s|\s(?:roles?|positions?|jobs?|opportunit(?:y|ies)|careers?|work|internships?|employment|openings?|fields?|industry|sector|where|in|at|with|that|to|who|using|within|on|for|by|while|after|from|which|so|of|because|since)\b)|\s*$/i;
/** Work named as an activity, as the title that does it: postings say "Project Coordinator", not "project coordination". */
const DOER: Record<string, string> = {
  coordination: 'coordinator', management: 'manager', analysis: 'analyst', analytics: 'analyst', engineering: 'engineer', development: 'developer', design: 'designer', nursing: 'nurse', accounting: 'accountant', administration: 'administrator',
  teaching: 'teacher', recruiting: 'recruiter', recruitment: 'recruiter', writing: 'writer', copywriting: 'copywriter', bookkeeping: 'bookkeeper', driving: 'driver', welding: 'welder', programming: 'programmer', testing: 'tester', assisting: 'assistant', caregiving: 'caregiver',
};
/** One of these alone is a kind of work too wide to rank by. */
const TOO_WIDE = /^(?:medical|clinical|technical|data|business|corporate|creative|general|office|digital)$/i;
const SMALL = /^(?:and|of|or|the)$/;
/** Words that say what kind of place or person, not what job. */
const NOT_A_JOB = /\b(company|team|organi[sz]ation|environment|employer|skills?|experience|knowledge|degree|certifications?|bachelor|master|associate'?s|challenges?|growth|learning|professional|individual|leader)\b/i;

/** The summary without what it asks for: "looking for warehouse work" doesn't say the person knows warehouse work. */
export function withoutWishes(summary: string): string {
  let out = '';
  let from = 0;
  for (const m of summary.matchAll(ASKS)) {
    if (m.index < from) continue;
    out += summary.slice(from, m.index) + ' ';
    const rest = summary.slice(m.index + m[0].length);
    const filler = rest.match(FILLER)?.[0].length ?? 0;
    from = m.index + m[0].length + filler + rest.slice(filler).search(ENDS);
  }
  return (out + summary.slice(from)).replace(/\s+/g, ' ').trim();
}

/** Up to two job titles the summary asks for, as postings would write them. Nothing when it names no line of work we know. */
export function wantedTitles(summary: string): string[] {
  const out: string[] = [];
  for (const m of summary.matchAll(ASKS)) {
    const rest = summary.slice(m.index + m[0].length).replace(FILLER, '');
    const name = rest.slice(0, rest.search(ENDS)).trim();
    for (const one of name.split(/\s+(?:or|and)\s+|\//)) {
      const words = one.trim().split(/\s+/).filter(Boolean);
      if (!words.length || words.length > 4 || words[0] === 'to' || NOT_A_JOB.test(one) || TOO_WIDE.test(one.trim())) continue;
      words.push(DOER[words.at(-1)!.toLowerCase()] ?? words.at(-1)!);
      words.splice(-2, 1);
      const title = words.map((w) => (SMALL.test(w) || /[A-Z]/.test(w) ? w : w.length <= 2 ? w.toUpperCase() : w[0]!.toUpperCase() + w.slice(1))).join(' ');
      if (fieldOf(title) !== 'other' && !out.includes(title)) out.push(title);
    }
  }
  return out.slice(0, 2);
}
