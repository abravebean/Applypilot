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

const MAX_HIGHLIGHTS = 2;
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Fewer words than this say little on their own in a letter ("Chart in Epic"). */
const FEW_WORDS = 5;
/** A role's lines in resume order, except that a very short first line lets the first fuller one of the next two go ahead. */
function forLetter(bullets: TailoredResume['experience'][number]['bullets']) {
  const full = bullets.slice(0, 3).findIndex((b) => squash(b.text).split(' ').length >= FEW_WORDS);
  return full > 0 ? [bullets[full]!, ...bullets.filter((_, i) => i !== full)] : bullets;
}

/** Up to two bullets, most relevant role first, one per role before a second from any role. */
function highlights(resume: TailoredResume): string[] {
  const roles = resume.experience.filter((e) => e.bullets.length > 0).map((e) => ({ ...e, bullets: forLetter(e.bullets) }));
  const out: string[] = [];
  for (let depth = 0; out.length < MAX_HIGHLIGHTS && roles.some((r) => r.bullets.length > depth); depth++) {
    for (const role of roles) {
      const b = role.bullets[depth];
      if (b && out.length < MAX_HIGHLIGHTS) out.push(`${squash(b.text)} (${squash(role.company) || squash(role.title)})`);
    }
  }
  return out;
}

export function writeCoverLetter(resume: TailoredResume, job: { company: string; title: string }): CoverLetter {
  const company = squash(job.company);
  const title = squash(job.title);
  const points = highlights(resume);
  // Short on purpose: one line on the job, the two strongest lines of the resume, one line to close.
  const body = [
    `I am applying for the ${title} role at ${company}.${points.length ? ' From my resume:' : ''}`,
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
