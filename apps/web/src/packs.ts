/** Where a job's and a company's facts are. Apart from shared.ts so that `client/early.ts` is a few hundred bytes. */

/** A job's id on the site (`/job/?id=`). */
export const SITE_JOB_ID = /^[0-9a-z]{6,20}$/;

/**
 * The file that holds a job's full text: a gzip of `{ "<id>": job }` for every job whose id ends in the same three
 * characters (ids are hashes, so a handful each). Zipped together they take about a third of the space.
 */
export const packOf = (id: string) => `d/${id.slice(-3)}.gz`;

/** The file that says what a job was that has left the list (left-jobs.ts). */
export const leftPackOf = (id: string) => `data/left/${id.slice(-2)}.gz`;

/** The file that holds a company's facts: a gzip of `{ "<name>": facts }`, a few dozen companies in each. */
export function companyPackOf(name: string): string {
  let h = 0;
  for (const c of name) h = (h * 31 + c.codePointAt(0)!) % 1_000_003;
  return `c/${(h % 1024).toString(36)}.gz`;
}
