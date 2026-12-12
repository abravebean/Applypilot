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
  if (SCAM_TEXT.test(`${p.title}\n${p.description}`)) return 'scam';
  return null;
}
