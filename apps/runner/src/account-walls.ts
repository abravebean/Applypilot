/**
 * Application systems that always put a candidate account (or an emailed one-time code) in front of the form.
 * The runner never creates accounts or reads codes, so it says so up front instead of visiting the site.
 */
const WALLS: Array<[RegExp, string]> = [
  [/(^|\.)(myworkdayjobs|myworkdaysite)\.com$/, 'Workday'],
  [/(^|\.)taleo\.net$/, 'Taleo'],
  [/(^|\.)successfactors\.(com|eu)$/, 'SuccessFactors'],
  [/(^|\.)icims\.com$/, 'iCIMS'],
  [/(^|\.)oraclecloud\.com$/, 'Oracle Recruiting'],
];

/** Why the runner can't fill this page by itself, or null when it can try. */
export function accountWallFor(url: string): string | null {
  let host = '';
  try {
    host = new URL(url).hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return null;
  }
  const name = WALLS.find(([re]) => re.test(host))?.[1];
  return name ? `${name} needs a candidate account, which the runner never creates; apply yourself` : null;
}
