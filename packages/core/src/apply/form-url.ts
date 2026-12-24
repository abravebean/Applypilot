/**
 * The address of the application form for a job posting. Lever and Ashby show the posting and the form on
 * separate pages (.../apply, .../application), and the fill button only appears where the form is; Greenhouse
 * and others keep the form on the posting page, so their address is returned unchanged.
 */
export function formUrl(url: string): string {
  try {
    const u = new URL(url);
    const parts = u.pathname.split('/').filter(Boolean);
    if (/^jobs\.(eu\.)?lever\.co$/.test(u.hostname) && parts.length === 2) u.pathname = `/${parts.join('/')}/apply`;
    else if (u.hostname === 'jobs.ashbyhq.com' && parts.length === 2) u.pathname = `/${parts.join('/')}/application`;
    else if (/\.breezy\.hr$/.test(u.hostname) && parts.length === 2 && parts[0] === 'p') u.pathname = `/${parts.join('/')}/apply`;
    return u.href;
  } catch {
    return url;
  }
}
