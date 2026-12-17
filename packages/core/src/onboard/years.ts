/**
 * Years of work a resume's dates add up to. Kept apart from the resume reader so pages that only match jobs
 * (the jobs list) don't have to load it.
 */

/** Months covered by any role (overlapping roles count once), as years rounded to the half. */
export function yearsOfExperience(roles: Array<{ start: string; end: string }>, now = new Date()): number {
  const months = new Set<number>();
  // A year without a month counts from January of that year, for this estimate only.
  const idx = (ym: string) => (ym === 'present' ? now.getFullYear() * 12 + now.getMonth() : Number(ym.slice(0, 4)) * 12 + Math.max(0, Number(ym.slice(5, 7) || 1) - 1));
  const known = (ym: string) => ym === 'present' || /^\d{4}(-\d{2})?$/.test(ym);
  for (const r of roles) {
    if (!known(r.start) || !known(r.end)) continue; // a role without dates adds nothing rather than a guess
    for (let m = idx(r.start); m <= idx(r.end); m++) months.add(m);
  }
  return Math.round((months.size / 12) * 2) / 2;
}
