/** The page an employer's own site shows in a frame, for a link that may be dead; null where there is no other page. */
export function workingUrl(board: string, url: string): string | null {
  const [ats, slug] = board.split(':');
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (ats === 'ashby' && u.hostname === 'jobs.ashbyhq.com' && !u.searchParams.has('embed')) {
    u.searchParams.set('embed', 'js');
    return u.href;
  }
  const id = u.searchParams.get('gh_jid');
  if (ats === 'greenhouse' && slug && id && /^\d+$/.test(id) && !/(?:^|\.)greenhouse\.io$/.test(u.hostname)) return `https://job-boards.greenhouse.io/embed/job_app?for=${encodeURIComponent(slug)}&token=${id}`;
  return null;
}
