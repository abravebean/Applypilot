/**
 * Agencies that sell life insurance for Globe Life post hundreds of "Work From Home | Entry Level | No Experience" jobs
 * whose titles, and often texts, never say that the work is selling insurance. The list says it for them. Spieldenner posts the
 * same job as "Insurance Sales Representative" and as "Sales Consultant".
 */

/** The agencies by name. Not "Globe Life" alone: that is the insurer itself, with office jobs on a salary. */
const AGENCY = /\bglobe life\b.*\b(?:AO|AIL)\b|\b(?:AO|AIL)\b.*\bglobe life\b|\bamerican income life\b|^AIL$|^AO platinum\b|^spieldenner financial\b/i;
/** Someone who types this wants such a job, or knows whose it is. */
const ASKED = /\b(?:insurance|sales?|selling|agents?|benefits?|globe|ail|ao|american income)\b/i;

/** By company, since a phone asks this of every job on the list. */
const known = new Map<string, boolean>();
export function sellsInsurance({ company }: { company: string }): boolean {
  let is = known.get(company);
  if (is === undefined) known.set(company, (is = AGENCY.test(company)));
  return is;
}
/** Whether these jobs go after the others: always, unless the search asks for them. */
let last: { q: string; asked: boolean } | null = null;
export function goesLast(j: { company: string }, q: string): boolean {
  if (last?.q !== q) last = { q, asked: ASKED.test(q) };
  return !last.asked && sellsInsurance(j);
}

export const INSURANCE_LABEL = 'Insurance sales';
export const INSURANCE_NOTE = 'Selling life insurance. Usually paid by commission, and you need a license. Ask about base pay first.';
