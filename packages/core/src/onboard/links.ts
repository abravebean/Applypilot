/**
 * Links whose address stands behind a word: "LinkedIn | GitHub | Portfolio" at the top of a resume, or an icon beside a
 * name. The reader clicks them, but the text alone loses the address. The word becomes its address, so it is found like
 * one written out. Only the person's own contact links: a link in a job or project line stays the word it is.
 */
const LINKEDIN = /^https?:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/in\/([\w%-]+)\/?(?:[?#].*)?$/i;
const GITHUB = /^https?:\/\/(?:www\.)?github\.com\/([\w-]+)\/?(?:[?#].*)?$/i;
const MAIL = /^mailto:([^\s?@]+@[^\s?@]+\.[a-z]{2,})(?:\?.*)?$/i;
const SITE = /^https?:\/\/(?:www\.)?((?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[\w./%~-]*)?)(?:[?#].*)?$/i;

const WORD: Record<'linkedin' | 'github' | 'mail' | 'site', RegExp> = {
  linkedin: /\blinked\s?in(?: (?:profile|url|link))?\b(?!\.com)/i,
  github: /\bgit\s?hub(?: (?:profile|url|link))?\b(?!\.(?:com|io))/i,
  mail: /\be-?mail(?: me| address)?\b/i,
  site: /\b(?:(?:my |personal |online )?(?:portfolio|website|web site|site|blog|homepage)(?: (?:site|website|link|url))?)\b/i,
};

const WRITTEN: Record<keyof typeof WORD, RegExp> = {
  linkedin: /linkedin\.com/i,
  github: /github\.com/i,
  mail: /\S@\S/,
  site: /(?<![@\w.-])(?!(?:www\.)?(?:linkedin|github)\.com)(?:[a-z0-9-]+\.)+(?:com|dev|io|me|net|org|app|site|page|co|xyz|tech|ai|info|design|us)\b/i,
};

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Whose link it is and its address as a resume writes it, or null for any other link (a project, a company, a phone). */
export function contactLink(url: string): { kind: keyof typeof WORD; address: string } | null {
  const u = url.trim();
  const li = LINKEDIN.exec(u)?.[1];
  if (li) return { kind: 'linkedin', address: `linkedin.com/in/${li}` };
  const gh = GITHUB.exec(u)?.[1];
  if (gh) return { kind: 'github', address: `github.com/${gh}` };
  const mail = MAIL.exec(u)?.[1];
  if (mail) return { kind: 'mail', address: mail };
  const site = SITE.exec(u)?.[1];
  return site && !/(?:^|\.)(?:linkedin|github)\.com\b/i.test(site) ? { kind: 'site', address: site.replace(/\/$/, '') } : null;
}

/**
 * The words a link is set on, with the address in place of the word that stands for it; null to leave them as they are:
 * the address is already there, or they name something else.
 */
export function withAddress(words: string, url: string): string | null {
  const link = contactLink(url);
  if (!link || plain(words).includes(plain(link.address))) return null;
  // Written out already, perhaps another one: the words count, not the link.
  if (WRITTEN[link.kind].test(words)) return null;
  if (WORD[link.kind].test(words)) return words.replace(WORD[link.kind], link.address);
  // "jordan-example" beside a little picture: the end of the address, alone.
  const end = link.address.split('/').at(-1)!;
  if ((link.kind === 'linkedin' || link.kind === 'github') && /^\W*[\w-]+\s*$/.test(words) && plain(words) === plain(end)) return words.replace(/[\w-]+/, link.address);
  return null;
}
