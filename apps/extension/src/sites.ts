/**
 * Application systems where the person can let the Fill button show by itself. Asked for only when they press "Show the
 * Fill button on job sites" (optional host permissions, all listed in static/manifest.json; a test keeps the two in
 * step), and given back on the Fill page. Without it, "Fill this form" in the toolbar popup works on all of them.
 * LinkedIn and Indeed are never here.
 */
export const JOB_SITES: readonly string[] = [
  'job-boards.eu.greenhouse.io', 'boards.eu.greenhouse.io', 'jobs.eu.lever.co',
  '*.bamboohr.com', '*.applytojob.com', '*.breezy.hr', '*.recruitee.com', '*.teamtailor.com', '*.personio.com', '*.personio.de',
  'careers.hireology.com', 'recruiting.paylocity.com', 'jobs.gem.com',
  '*.myworkdayjobs.com', '*.myworkdaysite.com', '*.oraclecloud.com', '*.icims.com', '*.avature.net', '*.taleo.net', '*.successfactors.com',
  '*.smartrecruiters.com', '*.workable.com', '*.jobvite.com', 'ats.rippling.com', '*.dayforcehcm.com', '*.ultipro.com',
  'recruiting.adp.com', 'myjobs.adp.com', 'workforcenow.adp.com', '*.paycomonline.net', 'recruitingbypaycor.com', '*.brassring.com',
  '*.eightfold.ai', '*.pinpointhq.com', '*.applicantstack.com', '*.careerplug.com', '*.clearcompany.com', '*.comeet.com', '*.freshteam.com',
  '*.zohorecruit.com', '*.catsone.com', '*.governmentjobs.com', '*.isolvedhire.com', '*.applicantpro.com',
];
export const JOB_SITE_ORIGINS: string[] = JOB_SITES.map((h) => `https://${h}/*`);

/** The site a form is on, as the person turns "fill as soon as it opens" on for it. Null: not a known job site. */
export function fillSite(url: string): string | null {
  try {
    const { hostname, protocol } = new URL(url);
    if (protocol !== 'https:') return null;
    const own = ['greenhouse.io', 'lever.co', 'ashbyhq.com'].find((d) => hostname.endsWith(`.${d}`));
    if (own) return own;
    const hit = JOB_SITES.find((h) => (h.startsWith('*.') ? hostname.endsWith(h.slice(1)) : hostname === h));
    return hit ? hit.replace(/^\*\./, '') : null;
  } catch {
    return null;
  }
}

/** The sites offered on the Fill page; the switch on a form's own panel covers the rest. */
export const AUTO_SITES: ReadonlyArray<{ site: string; name: string; always?: true }> = [
  { site: 'greenhouse.io', name: 'Greenhouse', always: true },
  { site: 'lever.co', name: 'Lever', always: true },
  { site: 'ashbyhq.com', name: 'Ashby', always: true },
  { site: 'myworkdayjobs.com', name: 'Workday' },
  { site: 'icims.com', name: 'iCIMS' },
  { site: 'bamboohr.com', name: 'BambooHR' },
];

const SCRIPT_ID = 'filler-job-sites';

export const jobSitesOn = (): Promise<boolean> => chrome.permissions.contains({ origins: JOB_SITE_ORIGINS });
/** Must be called from a press: Chrome then asks the person. */
export const askForJobSites = (): Promise<boolean> => chrome.permissions.request({ origins: JOB_SITE_ORIGINS });
export const leaveJobSites = (): Promise<boolean> => chrome.permissions.remove({ origins: JOB_SITE_ORIGINS });

/** Runs the form filler by itself on exactly the job sites the person allowed. Chrome forgets it on each update. */
export async function syncJobSites(): Promise<void> {
  const { origins = [] } = await chrome.permissions.getAll();
  const matches = JOB_SITE_ORIGINS.filter((o) => origins.includes(o));
  const [have] = await chrome.scripting.getRegisteredContentScripts({ ids: [SCRIPT_ID] });
  if (!matches.length) {
    if (have) await chrome.scripting.unregisterContentScripts({ ids: [SCRIPT_ID] });
    return;
  }
  const script = { id: SCRIPT_ID, matches, js: ['content/filler.js'], runAt: 'document_idle' as const, allFrames: true, persistAcrossSessions: true };
  await (have ? chrome.scripting.updateContentScripts([script]) : chrome.scripting.registerContentScripts([script]));
}

/** A frame's address that is likely the application form of the page around it (iCIMS and others show theirs so). */
export function formFrame(srcs: string[], page: string): string | null {
  const own = new URL(page).origin;
  return (
    srcs.find((src) => {
      try {
        const u = new URL(src);
        if (u.protocol !== 'https:' || u.origin === own || /(^|\.)(linkedin|indeed|google|youtube|facebook|doubleclick)\.com$|captcha/i.test(u.hostname)) return false;
        const known = JOB_SITES.some((h) => (h.startsWith('*.') ? u.hostname.endsWith(h.slice(1)) : u.hostname === h));
        return known || /\b(apply|application|jobs?|careers?|recruit\w*|candidate)\b/i.test(u.hostname + u.pathname);
      } catch {
        return false;
      }
    }) ?? null
  );
}
