import { postingTerms } from '../ranking/keyword-scan.ts';
import { hasLiteral, normalizeText, type LiteralTerm } from '../ranking/recruiter-scan.ts';
import { askedIn } from './asked-for.ts';
import { plainWords } from './printable.ts';
import { firstPerson, saidCompany, saidOfNow, saidTitle } from './said.ts';
import { measured } from './select.ts';
import { toneFindings } from './tone.ts';
import type { TailoredResume } from './types.ts';

export { saidTitle } from './said.ts';

/**
 * A short cover letter built only from the person's own tailored resume, plus the job's title and company: who they are
 * (their summary's first sentence, or the job they hold), the two resume lines that say most about this job, and the
 * listed skills the posting asks for. Resume lines are kept word for word after the "I" put before them. It adds no
 * claims: no skills, years, results or feelings the resume doesn't already state. The job page shows it beside the
 * tailored resume; the runner uses it where a form requires a cover letter or a "why are you interested" answer
 * (apply/questions.ts).
 */
export interface CoverLetter {
  /** The whole letter: greeting, body, sign-off. */
  text: string;
  /** The body alone, for a "why are you interested in this role?" box. */
  body: string;
}

/** The posting's text is optional: without it the letter leads with the resume's own first lines. */
export interface LetterJob {
  company: string;
  title: string;
  description?: string;
}

const MAX_POINTS = 2;
const MAX_SKILLS = 4;
/** What a line loses for each job newer than its own. */
const OLDER = 0.45;
/** Fewer words than this say little on their own in a letter ("Chart in Epic"). */
const FEW_WORDS = 5;
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
const bare = (s: string) => squash(s).replace(/[\s.;,]+$/, '');
const list = (xs: readonly string[]) => (xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

/** "vital signs, plus CPR and First Aid": an item with its own "and" goes last. */
function listed(items: readonly string[]): string {
  const said = items.map((s) => (/^[A-Z][a-z]+(?:(?: [a-z]+)+|ing)$/.test(s) && !PROPER.test(s.split(' ')[0]!) ? s[0]!.toLowerCase() + s.slice(1) : s));
  const plain = said.filter((s) => !/ and | & /.test(s));
  const paired = said.filter((s) => / and | & /.test(s));
  return [list(plain), ...paired].filter(Boolean).join(', plus ');
}

/** Words of a title that say what the work is: "Maintenance Technician III" is "maintenance", "technician". */
const titleWords = (title: string) => new Set(squash(title).toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2 && !/^(?:senior|junior|lead|assistant|associate|the|and|for|iii|manager|supervisor|specialist|coordinator)$/.test(w)));

interface Point {
  text: string;
  /** "At Hope Hospital", "In my project Bus Tracker"; '' for a point under a skill. */
  where: string;
  /** The job it is from, by its place on the page. */
  role: number;
  worth: number;
  terms: string[];
  /** The other lines beside it start with verbs. */
  verbs: boolean;
}

/**
 * The two lines that say most about this job: those that show the posting's keywords (each counts once in full), then
 * those of a job like this one ("Supervised cashiers" isn't what a data job asks about), lines with a result before
 * lines without, and newer jobs before older ones. Someone whose jobs have no lines of their own is told of by their
 * projects, or by the points under their skills.
 */
function pointsFor(resume: TailoredResume, job: LetterJob, terms: readonly LiteralTerm[]): Point[] {
  const wanted = titleWords(job.title);
  const make = (text: string, where: string, role: number, base: number, verbs = false): Point => {
    const norm = normalizeText(text);
    const few = squash(text).split(' ').length < FEW_WORDS;
    return {
      text: bare(text),
      where,
      role,
      verbs,
      worth: base + measured(text) - (few ? 1.5 : 0) - (say({ text: bare(text), where: '', verbs, role }, true) ? 0 : 0.2),
      terms: terms.filter((t) => t.kind !== 'title' && [t.term, ...(t.variants ?? [])].some((x) => hasLiteral(norm, x))).map((t) => (t.kind === 'soft' ? `~${t.term}` : t.term)),
    };
  };
  // No job like this one: what they built says more than what they poured.
  const similar = resume.experience.some((e) => [...titleWords(e.title)].some((w) => wanted.has(w)));
  let pool: Point[] = [
    ...resume.experience.flatMap((e, i) => {
      const alike = [...titleWords(e.title)].some((w) => wanted.has(w));
      const where = squash(e.company) ? `At ${squash(e.company)}` : `As ${squash(e.title)}`;
      const verbs = e.bullets.length > 2 && e.bullets.filter((b) => firstPerson(squash(b.text))).length * 2 >= e.bullets.length;
      return e.bullets.map((b, n) => make(b.text, where, i, (alike ? 0.8 : 0) - OLDER * i - 0.05 * n, verbs));
    }),
    ...resume.projects.flatMap((p) => p.bullets.map((b, n) => make(b.text, `In my project ${squash(p.name)}`, -1, (similar ? 0 : 0.4) - 0.05 * n))),
  ];
  // A skills-first resume keeps its lines under skills, with bare jobs below them.
  if (!pool.length) {
    const lines = (resume.sections ?? []).filter((s) => s.kind !== 'education' && s.kind !== 'certifications').flatMap((s) => s.lines ?? []);
    const said = [...new Set(lines.filter((l) => l.bullet).map((l) => squash(l.text)))].filter((t) => t.split(' ').length >= FEW_WORDS);
    pool = said.map((t, n) => make(t, '', -1, -0.05 * n));
  }
  const picked: Point[] = [];
  const shown = new Set<string>();
  const worth = (p: Point) => p.worth + p.terms.reduce((n, t) => n + (t.startsWith('~') ? 0.3 : 1) * (shown.has(t) ? 0.3 : 1), 0);
  while (picked.length < MAX_POINTS && pool.length) {
    const best = pool.reduce((a, b) => (worth(b) > worth(a) ? b : a));
    picked.push(best);
    for (const t of best.terms) shown.add(t);
    pool = pool.filter((p) => p !== best && p.text !== best.text);
  }
  // Told newest job first; a project comes after the jobs.
  const place = (p: Point) => (p.role < 0 ? resume.experience.length : p.role);
  return picked.sort((a, b) => place(a) - place(b));
}

/** The line as a sentence of a letter, its own words kept: null when only a quote is safe. `now` is a job still held. */
function say(p: Pick<Point, 'text' | 'where' | 'verbs' | 'role'>, now = false): string | null {
  const start = p.where ? `${p.where}, ` : '';
  const said = firstPerson(p.text, p.verbs);
  // A job that ended but is written as if it hadn't is quoted, not said: "I answer" would be untrue.
  if (said && (now || p.role < 0 || !saidOfNow(p.text))) return `${start}${said}.`;
  if (said) return null;
  const duty = /^responsible for (?=\w+ing\b)/i.exec(p.text);
  if (duty) return `${start}I ${now ? 'am' : 'was'} responsible for ${p.text.slice(duty[0].length)}.`;
  // "Bathing and dressing 5 clients", "60 calls a day", "MIG and TIG welding": things the work was made of.
  // Not when a second clause has its own verb: "Billing and collections, reduced overdue accounts by 40%".
  if (/^At /.test(p.where) && !/[,;] \w+(?:ed|cut)\b/.test(p.text) && (/^(?!During\b|According\b|Including\b)[A-Z][a-z]+ing\b/.test(p.text) || /^\d[\d,]*\+? [a-z]/.test(p.text) || /^[A-Z]{2,}\b(?!.*\bcertified\b)/.test(p.text))) {
    const lower = /^[A-Z][a-z]/.test(p.text) ? p.text[0]!.toLowerCase() + p.text.slice(1) : p.text;
    return `My work ${p.where[0]!.toLowerCase()}${p.where.slice(1)} ${now ? 'includes' : 'included'} ${lower}.`;
  }
  return null;
}

/** `there`: the sentence before already named the place. */
function tell(p: Point, there: 'also' | 'first' | null, now: boolean): string {
  if (there === 'also') {
    const said = say({ ...p, where: '' }, now);
    // "I also ring up", "I am also responsible for".
    return said ? said.replace(/^I (am |was )?/, (_, be: string | undefined) => `I ${be ?? ''}also `) : `Also from ${p.role < 0 ? 'my resume' : 'that job'}: ${p.text}.`;
  }
  const said = say(p, now);
  if (said) return there ? said.replace(`My work ${p.where[0]!.toLowerCase()}${p.where.slice(1)} `, 'My work there ') : said;
  // "From my work at Comfort Hands: Meal prep and light housekeeping."
  const from = there ? 'my work there' : !p.where ? 'my resume' : p.role < 0 ? p.where.replace(/^In /, '') : `my work ${p.where[0]!.toLowerCase()}${p.where.slice(1)}`;
  return `From ${from}: ${p.text}.`;
}

/** Someone who does a job, as a summary's first words end: "Licensed journeyman electrician", "IT professional". */
const A_PERSON = /(?:nurse|er|or|ist|ian|ant|professional|representative|lead|cook|tech|assistant|aide|clerk|cpa|rn|lpn|lvn|cna|graduate|student|mechanic|associate|chef|generalist|paralegal|executive|veteran|manager|analyst)$/i;
const PROPER = /^(?:Spanish|English|French|German|Chinese|Mandarin|Japanese|Korean|Arabic|Portuguese|Italian|Russian|American|Java|Python|React|Salesforce|Oracle|Epic|Linux|Windows|Microsoft|Google|Montessori|Navy|Army|Marine)$/;
/** "an" before a vowel sound: "an IT professional", "an 11-year veteran", "a user researcher". */
const article = (next: string) => (/^(?:[aeio]|u(?!s|ni|k\b)|8|11\b|18\b|hon|hour)/i.test(next) && !/^(?:one|eu)/i.test(next) && !/^U[A-Z]/.test(next) ? 'an' : /^[FHLMNRSX][A-Z]{1,3}\b/.test(next) ? 'an' : 'a');

/**
 * "Line cook with 9 years in busy restaurants." as "I am a line cook with 9 years in busy restaurants.": the summary's own
 * first sentence. '' unless it names a kind of worker and says how long, or where they are headed; an objective, a boast
 * or a stock phrase is no way to open.
 */
export function introduction(summary: string): string {
  const first = /^.*?[.!](?=\s+["(]?[A-Z]|$)/.exec(squash(summary))?.[0] ?? squash(summary);
  const said = bare(first).replace(/^an? /i, '');
  const at = /\s(?:with|moving|transitioning|who|building|specializing|bringing)\s/.exec(said);
  const head = at ? said.slice(0, at.index) : '';
  if (!head || head.split(' ').length > 8 || !A_PERSON.test(head) || /(?:^|\s)(?:to|as|for|in|at|by|from|over|of|was|is)\s/i.test(head) || said.split(' ').length > 32) return '';
  if (!/\byears?\b|\bmoving\b|\btransitioning\b|\b(?:graduate|student)\b/i.test(said) || /\b(?:seeking|looking|I|my|proven|passion\w*|results)\b/i.test(said) || toneFindings(said).length) return '';
  const [word = '', next = ''] = said.split(' ');
  const plain = /^[A-Z][a-z]+(?:-[a-z]+)?$/.test(word) && !PROPER.test(word) && !/^[A-Z][a-z]/.test(next);
  return `I am ${article(word)} ${plain ? word[0]!.toLowerCase() + said.slice(1) : said}.`;
}

/** The whole name says that no employer is named. "Unknown Worlds" and "Company Wrench" are employers. */
const NOBODY_NAMED = /^(?:employer not named|confidential(?: (?:company|employer|client))?|undisclosed|n\/a)$/i;

/** Listed skills and certificates the posting names, as the person wrote them, that the letter's lines don't show already. */
function skillsAsked(resume: TailoredResume, terms: readonly LiteralTerm[], said: readonly string[], isFirm: (t: LiteralTerm) => boolean): { items: string[]; firm: boolean } {
  const told = normalizeText(said.join('\n'));
  const out: string[] = [];
  let firm = true;
  const has = (norm: string, t: LiteralTerm) => [t.term, ...(t.variants ?? [])].some((x) => hasLiteral(norm, x));
  const asked = terms.filter((t) => t.kind === 'hard' && !has(told, t));
  const items = [...resume.skills.flatMap((g) => g.items), ...resume.certifications.flatMap((c) => c.replace(/\([^)]*\)/g, '').split(/,\s*/))];
  for (const item of items) {
    // "SQL (learning)" is not yet a skill to name.
    if (/\b(?:learning|basic|beginner|in progress|familiar\w*|exposure|expected|none|no)\b/i.test(item)) continue;
    const name = squash(item.replace(/\s*\([^)]*\)/g, ''));
    if (!name || name.split(' ').length > 4 || out.some((x) => x.toLowerCase() === name.toLowerCase())) continue;
    const names = asked.filter((t) => has(normalizeText(name), t));
    if (!names.length) continue;
    out.push(name);
    // "Asks for" only when each of them is asked for, not a plus or one of several.
    firm &&= names.some(isFirm);
    if (out.length === MAX_SKILLS) break;
  }
  return { items: out, firm };
}

export function writeCoverLetter(resume: TailoredResume, job: LetterJob): CoverLetter {
  const company = saidCompany(job.company);
  const unnamed = !company || NOBODY_NAMED.test(company);
  const asks = askedIn(job.title, job.description ?? '');
  // Not what the posting says the job isn't ("this is not manual testing").
  const terms = job.description ? postingTerms(job.title, job.description, job.company).filter((t) => asks(t) !== 'no') : [];
  const points = pointsFor(resume, job, terms);
  const held = (p: Point | undefined) => !!p && resume.experience[p.role]?.end === 'present';
  let who = introduction(resume.summary.text);
  // No summary to open with: the job they hold (or held last), when the first line is from it.
  const latest = resume.experience[0];
  const [lead] = points;
  let opening = '';
  if (!who && lead?.role === 0 && latest && squash(latest.company)) {
    const title = squash(latest.title);
    const said = say({ ...lead, where: '' }, held(lead))?.slice(0, -1);
    const role = `My ${held(lead) ? 'current role is' : 'most recent role was'} ${title} at ${squash(latest.company)}`;
    if (said) opening = `${role}, where ${said}.`;
    else who = `${role}.`;
  }
  const named = !!who && who.startsWith('My ');
  const sentences = points.map((p, i) => (i === 0 && opening) || tell(p, points[i - 1]?.where === p.where ? 'also' : i === 0 && named ? 'first' : null, held(p)));
  const skills = skillsAsked(resume, terms, [job.title, who, ...sentences], (t) => asks(t) === 'firm');
  if (skills.items.length) sentences.push(`My resume also lists ${listed(skills.items)}, which your posting ${skills.firm ? 'asks for' : 'mentions'}.`);
  // Short on purpose: the job and who they are, two lines that show it, one line to close.
  const body = [
    [`I am applying for the ${saidTitle(job.title, job.company)} role${unnamed ? '' : ` at ${company.replace(/\.$/, '')}`}.`, who].filter(Boolean).join(' '),
    sentences.join(' '),
    'My resume is attached. Thank you for your time.',
  ]
    .filter(Boolean)
    .join('\n\n');
  const contact = [resume.contact.email, resume.contact.phone].filter(Boolean).join(' · ');
  const text = `Dear ${unnamed ? '' : `${company} `}Hiring Team,\n\n${body}\n\nSincerely,\n${squash(resume.contact.name)}${contact ? `\n${contact}` : ''}`;
  return { text, body };
}

/** First-Last-Cover-Letter-Company.pdf, next to First-Last-Resume-Company.pdf. */
export function coverLetterFileName(name: string, company: string): string {
  const clean = (s: string) => plainWords(s).replace(/\s+/g, '-');
  return `${clean(name) || 'My'}-Cover-Letter-${clean(company) || 'Job'}.pdf`;
}
