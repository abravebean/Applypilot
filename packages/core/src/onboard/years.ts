/**
 * Years of work a resume's dates add up to. Kept apart from the resume reader so pages that only match jobs
 * (the jobs list) don't have to load it.
 */

/**
 * "Stay-at-home mom", "Homemaker", "Student", "Career break": a line that explains the years, not a job to look for more of,
 * nor years an employer counts. "Parent Educator" and "Student Advisor" are jobs.
 */
export const NOT_WORK =
  /^(?:(?:full[- ]time |single |proud )*(?:stay[- ]at[- ]home |working )?(?:mom|mother|mum|dad|father|parent)(?: (?:of|to) .*|,.*)?|home ?maker|house ?(?:wife|husband)|(?:career|family|parental|medical) (?:break|leave)|sabbatical|(?:full[- ]time |high school |college |university )?student|retired|unemployed|(?:full[- ]time )?family caregiver)$/i;

/** Months covered by any role (overlapping roles count once), as years rounded to the half. */
export function yearsOfExperience(roles: Array<{ title?: string; start: string; end: string }>, now = new Date()): number {
  const months = new Set<number>();
  // A year without a month counts from January of that year, for this estimate only.
  const idx = (ym: string) => (ym === 'present' ? now.getFullYear() * 12 + now.getMonth() : Number(ym.slice(0, 4)) * 12 + Math.max(0, Number(ym.slice(5, 7) || 1) - 1));
  const known = (ym: string) => ym === 'present' || /^\d{4}(-\d{2})?$/.test(ym);
  for (const r of roles) {
    if (r.title && NOT_WORK.test(r.title.trim())) continue;
    if (!known(r.start) || !known(r.end)) continue; // a role without dates adds nothing rather than a guess
    for (let m = idx(r.start); m <= idx(r.end); m++) months.add(m);
  }
  return Math.round((months.size / 12) * 2) / 2;
}
