import type { Posting, Seed } from './types.ts';

/**
 * Only real openings, linked to the company's own posting on its own job system, reach the index.
 * Boards come from community-kept lists of real employers (seeds.ts); this is the per-posting check.
 */

/** Template, test and placeholder postings that some boards leave public. */
const FILLER_TITLE =
  /\b(default|sample|example|dummy|test|demo)\s+(job|posting|position|role|opening|requisition|template)\b|\bjob\s+template\b|\bdo\s+not\s+(apply|use|post)\b|\blorem\s+ipsum\b|^(test|testing|template|tbd|n\/?a|placeholder)$|\b(internal\s+use\s+only|test\s+only)\b/i;

/** Common job-scam asks. A real employer's ATS posting never needs any of these. */
const SCAM_TEXT =
  /\b(whats\s?app|telegram|signal)\b[^.\n]{0,40}\b(contact|message|text|reach|interview|hr|recruiter)\b|\b(contact|message|text|reach)\b[^.\n]{0,40}\b(whats\s?app|telegram)\b|\b(send|deposit|cash)\s+(a\s+|the\s+)?(check|cheque)\b|\b(purchase|buy)\s+(your\s+own\s+)?(equipment|laptop|software)\b[^.\n]{0,80}\breimburs|\b(pay|fee)\s+(for|of)\s+(the\s+)?(training|background\s+check|onboarding|starter\s+kit)\b|\b(no\s+interview|hired\s+immediately|instant\s+hire)\b/i;

/** More scam asks: odd payments, money mules, up-front personal data, and "HR" on a personal email. */
const SCAM_MORE =
  /\bgift\s?cards?\b[^.\n]{0,60}\b(buy|purchase|pay|send|reimburs)|\b(buy|purchase|pay|send)\b[^.\n]{0,40}\bgift\s?cards?\b|\b(paid|pay|payment|salary)\b[^.\n]{0,30}\b(in|with|via)\s+(bitcoin|crypto(currency)?|usdt)\b|\b(reshipp?ing|re-shipping|package\s+(forwarding|handler|inspector)|receive\s+(and\s+)?(re)?ship\s+packages)\b|\b(application|registration|processing|placement)\s+fee\b|\b(payment|money)\s+(processing|transfer)\s+(agent|representative|specialist)\b|\bmystery\s+shopper\b|\b(send|provide|share)\b[^.\n]{0,40}\b(bank\s+(login|password|account\s+details)|online\s+banking|social\s+security\s+number|ssn)\b[^.\n]{0,40}\b(to\s+apply|before|upfront|up\s+front|first)\b|\b(hr|recruiter|hiring\s+manager|resume|cv|apply)\b[^.\n]{0,40}\b[a-z0-9._%+-]+@(gmail|yahoo|outlook|hotmail|aol|proton(mail)?)\.(com|me)\b/i;

/** A scam posting by its own words (title and description). Also run on saved jobs, so new rules clear old ones. */
export function looksLikeScam(title: string, description: string): boolean {
  // Sentence by sentence, skipping the anti-scam warnings real employers add ("we will never ask for an
  // application fee or contact you on WhatsApp"), so honest postings aren't caught by their own warning.
  const plain = `${title}\n${description}`.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ');
  return plain
    .split(/(?<=[.!?])\s+|\n+/)
    .some((line) => !WARNING.test(line) && (SCAM_TEXT.test(line) || SCAM_MORE.test(line)));
}
/** Words that make a sentence a warning about scams, not a scam. */
const WARNING = /\b(never|not|n['’]t|no\s+one|nor|fraud(ulent)?|scam(s|mers)?|phishing|beware|impersonat\w*|be\s+aware|caution)\b/i;

const host = (u: URL) => u.hostname.toLowerCase();
const firstSegment = (u: URL) => decodeURIComponent(u.pathname.split('/')[1] ?? '').toLowerCase();

/**
 * The link a job seeker opens: the company's own posting on its job system, so the application goes
 * straight into that system. Null when the board handed back a link somewhere else.
 */
export function trustedUrl(seed: Seed, p: Posting): string | null {
  // Greenhouse's job id alone names the company's posting, so a bad link there is replaced rather than dropped.
  const greenhousePosting = `https://job-boards.greenhouse.io/${encodeURIComponent(seed.slug)}/jobs/${encodeURIComponent(p.sourceJobId)}`;
  let u: URL;
  try {
    u = new URL(p.url);
  } catch {
    return seed.ats === 'greenhouse' ? greenhousePosting : null;
  }
  if (u.protocol !== 'https:' || u.username || u.password) return seed.ats === 'greenhouse' ? greenhousePosting : null;
  const h = host(u);
  const slug = seed.slug.toLowerCase();
  switch (seed.ats) {
    case 'greenhouse':
      // Greenhouse's own pages, or the company's careers page that embeds this exact Greenhouse job.
      if (/(^|\.)greenhouse\.io$/.test(h) || u.searchParams.get('gh_jid') === p.sourceJobId) return u.href;
      // Any other address: send people to the company's posting on Greenhouse itself.
      return greenhousePosting;
    case 'lever':
      return /^jobs(\.eu)?\.lever\.co$/.test(h) && firstSegment(u) === slug ? u.href : null;
    case 'ashby':
      return h === 'jobs.ashbyhq.com' && firstSegment(u) === slug ? u.href : null;
    case 'smartrecruiters':
      return (h === 'jobs.smartrecruiters.com' || h === 'careers.smartrecruiters.com') && firstSegment(u) === slug ? u.href : null;
    case 'workable':
      return h === 'apply.workable.com' && firstSegment(u) === slug ? u.href : null;
    case 'recruitee':
      return h === `${slug}.recruitee.com` ? u.href : null;
    case 'workday':
      return h === seed.host?.toLowerCase() ? u.href : null;
  }
}

/** Why a posting is left out, or null when it is a real opening with a direct company link. */
export function untrustedReason(seed: Seed, p: Posting): 'link' | 'filler' | 'scam' | null {
  if (!trustedUrl(seed, p)) return 'link';
  if (FILLER_TITLE.test(p.title.trim())) return 'filler';
  if (looksLikeScam(p.title, p.description)) return 'scam';
  return null;
}
