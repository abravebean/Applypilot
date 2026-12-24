import { scan } from '../ranking/keyword-scan.ts';
import type { TailoredResume } from './types.ts';

/**
 * A cover letter built only from the person's own tailored resume: its summary and bullets, verbatim, plus the
 * job's title and company. It adds no claims: no skills, years, results or feelings the resume doesn't already
 * state. The job page shows it beside the tailored resume; the runner uses it where a form requires a cover
 * letter or a "why are you interested" answer (apply/questions.ts).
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

const MAX_HIGHLIGHTS = 2;
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Fewer words than this say little on their own in a letter ("Chart in Epic"). */
const FEW_WORDS = 5;
/** A role's lines in resume order, except that a very short first line lets the first fuller one of the next two go ahead. */
function forLetter(bullets: TailoredResume['experience'][number]['bullets']) {
  const full = bullets.slice(0, 3).findIndex((b) => squash(b.text).split(' ').length >= FEW_WORDS);
  return full > 0 ? [bullets[full]!, ...bullets.filter((_, i) => i !== full)] : bullets;
}

/** Words of a title that say what the work is: "Maintenance Technician III" is "maintenance", "technician". */
const titleWords = (title: string) => new Set(squash(title).toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2 && !/^(?:senior|junior|lead|assistant|associate|the|and|for|iii|manager|supervisor|specialist|coordinator)$/.test(w)));

/**
 * Up to two bullets, most relevant role first, one per role before a second from any role. With the posting's text, the
 * lines that show most of its keywords go first ("Supervised cashiers" isn't what a data job asks about), then those of
 * a job like this one: a maintenance job is told of a second repair before an old job's "pulled wire". Someone whose
 * jobs have no lines of their own is told of by their projects, or by the points under their skills.
 */
function highlights(resume: TailoredResume, job: LetterJob): string[] {
  const shows = (text: string) => (job.description ? scan(text, job.description, job.title, job.company).matched.length : 0);
  const roles = [
    ...resume.experience.map((e) => ({ title: e.title, at: squash(e.company) || squash(e.title), bullets: forLetter(e.bullets) })),
    ...resume.projects.map((p) => ({ title: '', at: squash(p.name), bullets: forLetter(p.bullets) })),
  ].filter((r) => r.bullets.length > 0);
  // A skills-first resume keeps its lines under skills, with bare jobs below them.
  if (!roles.length) {
    const lines = (resume.sections ?? []).filter((s) => s.kind !== 'education' && s.kind !== 'certifications').flatMap((s) => s.lines ?? []);
    const said = [...new Set(lines.filter((l) => l.bullet).map((l) => squash(l.text)))].filter((t) => t.split(' ').length >= FEW_WORDS);
    return said.map((t) => ({ t, n: shows(t) })).sort((a, b) => b.n - a.n).slice(0, MAX_HIGHLIGHTS).map((x) => x.t);
  }
  const deepest = Math.max(0, ...roles.map((r) => r.bullets.length));
  const wanted = titleWords(job.title);
  const lines = Array.from({ length: deepest }, (_, depth) =>
    roles.flatMap((role) => {
      const b = role.bullets[depth];
      return b ? [{ text: squash(b.text), at: role.at, alike: [...titleWords(role.title)].some((w) => wanted.has(w)) }] : [];
    }),
  ).flat();
  const full = (l: { text: string }) => l.text.split(' ').length >= FEW_WORDS;
  const asked = lines.map((l) => ({ l, n: full(l) ? shows(l.text) : 0 })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n).map((x) => x.l);
  const alike = job.description ? lines.filter((l) => l.alike && full(l)) : [];
  return [...new Set([...asked, ...alike, ...lines])].slice(0, MAX_HIGHLIGHTS).map((l) => `${l.text} (${l.at})`);
}

const JOB_TERMS = String.raw`(?:full|part)[- ]?time|\bf\/?t\b|\bp\/?t\b|\bprn\b|per diem|\b(?:days?|nights?|evenings?|weekends?|weekdays?|mornings?|overnights?)\b|\bshifts?\b|\bbonus\b|\bremote\b|\bhybrid\b|on-?site|\$\s?\d|\bhiring\b|\btemp(?:orary)?\b|\bcontract\b|\bseasonal\b|provided\b|\blocations?\b|\bper hour\b|\b(?:all genders|[mwfdx](?:\/[mwfdx]){1,3})\b|\breq(?:uisition)?\b|^\s*#?\d{3,}\s*$`;
const IS_JOB_TERMS = new RegExp(JOB_TERMS, 'i');
/** The job's title as a person would say it: without its hours, bonus, place or number ("Registered Nurse (RN) - Full-Time - Days"). */
export function saidTitle(title: string): string {
  const bare = squash(title)
    .replace(/\s*[([]([^()[\]]*)[)\]]/g, (all, inside: string) => (IS_JOB_TERMS.test(inside) ? '' : all))
    .replace(/\s*#\s?\d+\b/g, '');
  const [first = '', ...rest] = bare.split(/\s+[-–—|]\s+/);
  const kept = [first, ...rest.filter((part) => !IS_JOB_TERMS.test(part) && !/,\s*[A-Z]{2}$/.test(part))].join(' - ');
  return squash(kept).replace(/[\s,;:–—-]+$/, '') || squash(title);
}

export function writeCoverLetter(resume: TailoredResume, job: LetterJob): CoverLetter {
  const company = squash(job.company);
  const title = saidTitle(job.title);
  const points = highlights(resume, job);
  // Short on purpose: one line on the job, the two strongest lines of the resume, one line to close.
  const body = [
    `I am applying for the ${title} role at ${company.replace(/\.$/, '')}.${points.length ? ' From my resume:' : ''}`,
    points.map((p) => `- ${p}`).join('\n'),
    'My resume is attached. Thank you for your time.',
  ]
    .filter(Boolean)
    .join('\n\n');
  const contact = [resume.contact.email, resume.contact.phone].filter(Boolean).join(' · ');
  const text = `Dear ${company} Hiring Team,\n\n${body}\n\nSincerely,\n${squash(resume.contact.name)}${contact ? `\n${contact}` : ''}`;
  return { text, body };
}

/** First-Last-Cover-Letter-Company.pdf, next to First-Last-Resume-Company.pdf. */
export function coverLetterFileName(name: string, company: string): string {
  const clean = (s: string) => s.normalize('NFKD').replace(/[^A-Za-z0-9 ]/g, '').trim().replace(/\s+/g, '-');
  return `${clean(name) || 'My'}-Cover-Letter-${clean(company) || 'Job'}.pdf`;
}
