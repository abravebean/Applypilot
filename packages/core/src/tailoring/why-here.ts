import { aboutOf } from '../ranking/about-company.ts';
import { employerUnnamed } from '../discovery/strings-attached.ts';
import { scan } from '../ranking/keyword-scan.ts';
import { askedIn } from './asked-for.ts';
import type { LetterJob } from './cover-letter.ts';
import { firstPerson, LEGAL, saidCompany, saidTitle } from './said.ts';
import type { TailoredResume } from './types.ts';

export { firstPerson } from './said.ts';

/**
 * A short answer to "Why do you want to work here?", for one job. Every fact in it comes from two places: what the
 * posting says (what the company does, what the role calls for) and the person's own resume lines, word for word.
 * It names no feelings and praises nobody. When no line of the resume shows anything the posting asks for, there is
 * no answer: that one is the person's to write.
 */

const MAX_TERMS = 3;
const MAX_LINES = 2;
/** The long version tells about this many lines. */
const LONG_LINES = 4;
const LONGEST_LINE = 260;
const LONGEST_ABOUT = 150;
/** Fewer words than this say little ("Chart in Epic"). */
const FEW_WORDS = 5;

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const UNNAMED = /^(?:(?:confidential|unknown|undisclosed|n\/a|company|employer)\b|(?:careers?|jobs?|vacancies|openings|hiring)(?: (?:page|site|portal))?$)/i;

const DOES = /^(.{2,80}?)\s+((?:is an?|provides|builds|makes|designs|develops|manufactures|offers|delivers|helps|creates|specializes|supplies|sells)\s.+)[.!]$/;
/** Words that sell the company instead of saying what it does. An answer that repeats them reads as flattery. */
const PRAISE = /\b(?:(?:world|industry|nation|first)[- ]?(?:class|leading|wide leader)|world[’']s|lead(?:ing|ers?)|premier|best|biggest|top|all-knowing|stress-free|sexy|largest|fast(?:est|[- ]growing)?|growing|innovat\w*|award[- ]winning|trusted|renowned|respected|exceptional|unparalleled|cutting-edge|passionate|compassionate|revolution\w*|transform\w*|redefin\w*|reimagin\w*|empower\w*|vision|purpose|mission(?:-driven)?|only|most|more|smarter|better|safer|fantastic|favorite|great|highly|ranked|powerhouse|powerful|progressive|forward-thinking|next-generation|status quo|excellence|quality|potential|personal attention|destination|remote-first|distributed|ourselves)\b/i;

/** "which makes payroll software for restaurants", from the posting's own sentence; '' unless it is short and plain. */
function whichDoes(name: string, job: LetterJob): string {
  const about = job.description ? aboutOf(job.company, [job.description]) : undefined;
  const m = about && DOES.exec(squash(about));
  if (!m || letters(m[1]!.replace(/^the /i, '').replace(LEGAL, '')) !== letters(name.replace(/^the /i, ''))) return '';
  const does = m[2]!;
  return does.length > LONGEST_ABOUT || PRAISE.test(does) || /\b(?:we|our|us)\b|[;:!?]|\.\s/i.test(does) ? '' : `which ${does}`;
}

/**
 * The line says the person did not do it: "no experience with SQL", "plan to learn Python", "developers who wrote Selenium
 * suites", "SQL (learning)". Such a line is no proof of the skill, so the answer never claims it.
 */
const NOT_MINE_BEFORE =
  /\b(?:no|not|never|without|lack(?:s|ed|ing)?|unfamiliar|yet to|plan(?:s|ned|ning)? to|want(?:s|ed|ing)? to|hop(?:e|es|ed|ing) to|eager to|looking to|aim(?:s|ed|ing)? to|will|learning|who|whom|whose)\b[^.;]*$|\bwhile (?:the )?(?:developers?|engineers?|others|team|they|colleagues|vendors?)\b[^.;]*$/i;
const NOT_MINE_AFTER = /^\s*[(:–-]?\s*(?:none|not yet|learning|in progress|no experience|beginner)\b/i;
function claims(line: string, term: string): boolean {
  const at = line.toLowerCase().indexOf(term.toLowerCase());
  if (at < 0) return !NOT_MINE_BEFORE.test(line);
  return !NOT_MINE_BEFORE.test(line.slice(0, at)) && !NOT_MINE_AFTER.test(line.slice(at + term.length));
}

interface Line {
  text: string;
  title: string;
  /** "At Hope Hospital". */
  where: string;
  terms: string[];
  /** It shows a skill the job is named after ("Operated forklifts" for a forklift operator). */
  ofTitle: boolean;
}

function sayLine(l: Line, before: Line | undefined): string {
  const bare = l.text.replace(/[\s.;,]+$/, '');
  const said = firstPerson(bare);
  if (before?.where === l.where) return said ? `I also ${said.slice(2)}.` : `Also from my resume: “${bare}.”`;
  return said ? `${l.where}, ${said}.` : `${l.where}, from my resume: “${bare}.”`;
}

/** The word as it is written in the middle of a line, so "Telemetry experience" is "telemetry" and "Epic" stays "Epic". */
function asWritten(term: string, texts: readonly string[]): string {
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(term)}(?![\\p{L}\\p{N}])`, 'giu');
  let atStart = '';
  for (const text of texts) {
    for (const line of text.split('\n')) {
      for (const m of line.matchAll(re)) {
        if (/[\p{L}\p{N}][^.:!?•]*$/u.test(line.slice(0, m.index))) return m[0];
        atStart ||= m[0];
      }
    }
  }
  // "Food safety" at the start of a line is "food safety"; one word alone may be a name ("Epic").
  return /^\p{Lu}\p{Ll}+(?: \p{Ll}+)+$|^\p{Lu}\p{Ll}+(?:ing|ions?|ments?|ance|ity)$/u.test(atStart) ? atStart.toLowerCase() : atStart || term;
}

/** Terms that are no thing on their own, said as one; '' for those that say nothing alone. */
const AS_THING: Record<string, string> = { troubleshoot: 'troubleshooting', electrical: 'electrical work', regression: 'regression testing', 'on call': 'on-call work', 'on-call': 'on-call work', reconciling: 'reconciliations', mobile: '', web: '', digital: '', inspections: '', inspection: '', 'x ray': 'x-rays', 'x rays': 'x-rays', design: 'design work', mentor: 'mentoring', stakeholder: 'working with stakeholders', stakeholders: 'working with stakeholders', risks: 'risk management', risk: 'risk management', delivery: '' };
/** Plain words for the work, never a name: "API testing" and "test cases", however the posting capitalizes them. */
const PLAIN_WORK = /\b(?:testing|tests?|cases|plans|automation|analysis|management|reports?)$/i;
const sayTerm = (term: string, texts: readonly string[]) =>
  AS_THING[term.toLowerCase()] ??
  (PLAIN_WORK.test(term) ? term.toLowerCase().replace(/\b(?:api|ui|uat|qa|sql|etl)\b/g, (w) => w.toUpperCase()) : asWritten(term, texts));

/** Someone who does a job: training nurses is not nursing. */
const A_PERSON = /(?:nurse|er|or|ist|ian|ant)s?$/i;

/** The part of a title that names the job: "Clinic Nurse - Bozeman" is "Clinic Nurse". */
const mainTitle = (title: string) => squash(saidTitle(title).split(/,|:|\s[-–—|]\s|[-–—]\s|[([]/)[0] ?? '');
/** "the QA Engineer role", or "this role" when the title is long, shouted or full of codes. */
function roleName(title: string): string {
  const said = mainTitle(title);
  const plain = said.length >= 3 && said.length <= 40 && /^[\p{L}&+#.'’\- ]+$/u.test(said) && (/\p{Ll}/u.test(said) || said.length <= 5) && !ANY_KIND.test(said.toLowerCase()) && !/^(?:senior|junior|sr\.?|jr\.?|staff|principal|(?:part|full)[- ]time)$/i.test(said);
  return plain ? `the ${said} role` : 'this role';
}

/** Jobs of any kind share these last words: a medication technician is not a maintenance technician. */
const ANY_KIND = /^(?:technician|tech|engineer|analyst|assistant|associate|manager|developer|operator|driver|clerk|representative|rep|agent|officer|worker|lead|leader|director|coordinator|specialist|consultant|administrator|aide|attendant|supervisor|planner|designer|scientist|staff|member|intern|inspector|instructor|advisor|adviser|helper|professional|expert|executive|head|handler|trainer|buyer|architect|practitioner|president|partner)$/;
/** The same job by its title: "ICU Nurse" and "Registered Nurse", but for "Technician" the kind must be shared too. */
function sameWork(mine: string, theirs: string): boolean {
  const words = (t: string) => mainTitle(t).toLowerCase().replace(/\b(?:[ivx]+|\d+|senior|sr|junior|jr)\b\.?/g, ' ').split(/[^a-z]+/).filter(Boolean).map((w) => w.replace(/s$/, ''));
  const a = words(mine);
  const b = words(theirs);
  const head = a.at(-1);
  if (!head || head !== b.at(-1)) return false;
  return !ANY_KIND.test(head) || a.slice(0, -1).some((w) => b.slice(0, -1).includes(w));
}

const list = (xs: readonly string[]) => (xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

/** One answer in three lengths, each made of the same facts. A length that would say the same as a shorter one is left out. */
export interface Lengths {
  short: string;
  medium: string;
  long?: string;
}

export const writeWhyHere = (resume: TailoredResume, job: LetterJob): string | null => writeWhyHereLengths(resume, job)?.medium ?? null;

/** The resume's lines, each with what it shows that this job asks for. */
function linesFor(resume: ResumeLines, job: LetterJob): Line[] {
  const description = job.description ?? '';
  const asks = askedIn(job.title, description);
  // "Nurse" is the job, not something the job asks for.
  const inTitle = (term: string) => letters(job.title).includes(letters(term));

  return [
    ...resume.experience.map((e) => ({ title: e.title, where: squash(e.company) ? `At ${squash(e.company)}` : `As ${squash(e.title)}`, bullets: e.bullets })),
    ...resume.projects.map((p) => ({ title: '', where: `In my project ${squash(p.name)}`, bullets: p.bullets })),
  ].flatMap((r) =>
    r.bullets
      .map((b) => squash(b.text))
      .filter((text) => text.split(' ').length >= FEW_WORDS && text.length <= LONGEST_LINE)
      .map((text) => {
        const shows = description ? scan(text, description, job.title, job.company).matched.filter((t) => AS_THING[t] !== '' && asks({ term: t }) !== 'no' && claims(text, t)) : [];
        return { text, title: r.title, where: r.where, terms: shows.filter((t) => !inTitle(t)), ofTitle: shows.some((t) => inTitle(t) && !A_PERSON.test(t)) };
      }),
  );
}

/** The part of a resume these answers are made from: the master and a tailored one both have it. */
export interface ResumeLines {
  experience: ReadonlyArray<{ title: string; company: string; bullets: ReadonlyArray<{ text: string }> }>;
  projects: ReadonlyArray<{ name: string; bullets: ReadonlyArray<{ text: string }> }>;
}

/** Longer than this is too much for a message to a stranger. */
const LONGEST_PROOF = 170;

/**
 * One sentence for a message to a recruiter: the resume line that shows the most of what the posting asks for, else the
 * same job held before, by its title. Null when the resume shows neither.
 */
export function proofFor(resume: ResumeLines, job: LetterJob): string | null {
  const lines = linesFor(resume, job);
  const best = lines
    .filter((l) => (l.terms.length || l.ofTitle) && l.text.length <= LONGEST_PROOF && firstPerson(l.text.replace(/[\s.;,]+$/, '')))
    .sort((a, b) => b.terms.length - a.terms.length)[0];
  if (best) return sayLine(best, undefined);
  const held = resume.experience.find((e) => e.title && squash(e.company) && sameWork(e.title, job.title));
  return held ? `My background: ${squash(held.title)} at ${squash(held.company)}.` : null;
}

/** Short: what they do and what matches. Medium: with the one or two lines that show it. Long: with up to four. */
export function writeWhyHereLengths(resume: TailoredResume, job: LetterJob): Lengths | null {
  const name = saidCompany(job.company);
  const role = roleName(job.title);
  const description = job.description ?? '';
  const asks = askedIn(job.title, description);
  const lines = linesFor(resume, job);

  // Each pick shows the most asked-for things the ones before it didn't; a line that reads as a sentence wins a tie.
  const picked: Line[] = [];
  const terms: string[] = [];
  while (picked.length < MAX_LINES && terms.length < MAX_TERMS) {
    const ranked = lines
      .filter((l) => !picked.includes(l))
      .map((l) => ({ l, adds: l.terms.filter((t) => !terms.some((x) => x.includes(t) || t.includes(x))) }))
      .filter((x) => x.adds.length)
      .sort((a, b) => b.adds.length - a.adds.length || Number(!!firstPerson(b.l.text)) - Number(!!firstPerson(a.l.text)));
    const best = ranked[0];
    if (!best) break;
    picked.push(best.l);
    for (const t of best.adds) if (terms.length < MAX_TERMS && !terms.some((x) => x.includes(t) || t.includes(x))) terms.push(t);
  }

  let match: string;
  if (picked.length) {
    const texts = [...picked.map((l) => l.text), description];
    const asked = [...new Set(terms.map((t) => sayTerm(t, texts)))];
    // A plus, or one tool of several, is listed, not called for.
    const calls = terms.every((t) => asks({ term: t }) === 'firm') ? `${role} calls for` : `${role.replace(/ role$/, ' posting')} lists`;
    match = `${calls} ${list(asked)}, and I have experience with ${['that', 'both'][asked.length - 1] ?? 'all of them'}`;
  } else {
    // Nothing named in both: the same job held before still says something.
    const alike = lines.find((l) => l.ofTitle) ?? lines.find((l) => l.title && sameWork(l.title, job.title));
    if (!alike) return null;
    picked.push(alike);
    match = `${role} is close to work I have done`;
  }
  const does = whichDoes(name, job);
  const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
  // A recruiter posting for someone else is not where the person would work.
  const open = !name || UNNAMED.test(name) || employerUnnamed(job.title, description) ? `I’d like this job because ${match}.` : does ? `I’d like to work at ${name}, ${does}. ${cap(match)}.` : `I’d like to work at ${name} because ${match}.`;
  const tell = (all: readonly Line[]) => [open, ...all.map((l, i) => sayLine(l, all[i - 1]))].join(' ');
  const medium = tell(picked);
  // More lines that show something the posting asks for, each next to the others from the same job.
  const more = lines
    .filter((l) => !picked.includes(l) && (l.terms.length || l.ofTitle) && firstPerson(l.text))
    .sort((a, b) => b.terms.length - a.terms.length)
    .slice(0, LONG_LINES - picked.length);
  const places = [...new Set([...picked, ...more].map((l) => l.where))];
  const long = tell(places.flatMap((w) => [...picked, ...more].filter((l) => l.where === w)));
  return { short: open, medium, ...(more.length ? { long } : {}) };
}
