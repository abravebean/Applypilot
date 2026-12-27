import { deepAll, type ScannedField } from '@applypilot/core/apply/form-scan.ts';

/**
 * Forms with several pages (Workday and others). Once the person has pressed Fill, each next page of the same
 * application is filled when they press the form's own Next. ApplyPilot never presses Next or Submit.
 */
const NEXT = /^(save (and|&) )?(next|continue|proceed)( (step|page|to [\w ]{1,30}))?$|^next: .{1,40}$/i;
const LAST = /^(submit|send|finish|complete)( (my |your |the )?(job )?application)?$/i;

const shown = (e: Element) => e.getClientRects().length > 0;
const wordsOf = (e: Element) => (e instanceof HTMLInputElement ? e.value : (e.textContent ?? '')).replace(/[^\p{L}\p{N}&:]+/gu, ' ').trim();

function buttonSaying(words: RegExp): string | null {
  for (const b of deepAll<HTMLElement>('button, input[type="submit"], input[type="button"], [role="button"], a')) {
    if (!shown(b) || b.closest('header, nav, [role="navigation"], applypilot-filler')) continue;
    const says = wordsOf(b);
    if (words.test(says)) return says;
  }
  return null;
}
/** The button's words are those of a form's Next, or of its Submit. */
export const saysNext = (b: Element): boolean => NEXT.test(wordsOf(b));
export const saysLast = (b: Element): boolean => LAST.test(wordsOf(b));
/** What the form's button to its next page says, if it has one. */
export const nextButton = (): string | null => buttonSaying(NEXT);
export const submitButton = (): string | null => buttonSaying(LAST);

/** The step's name, where the page marks it as the current one. */
export function currentStep(): string {
  const at = deepAll('[data-automation-id="progressBarActiveStep"], [aria-current="step"]').find(shown);
  return at ? wordsOf(at).replace(/^current step( \d+ of \d+)?:? /i, '') : '';
}
function stepName(): string {
  const at = currentStep();
  if (at) return at;
  const named = [...document.querySelectorAll('h1, h2, h3')].filter(shown).at(-1);
  return named ? wordsOf(named) : '';
}

/** Job and application numbers in an address. */
const idsIn = (u: URL): string[] => (u.pathname + u.search).match(/[0-9a-f]{8}-[0-9a-f-]{27}|\d{3,}/gi) ?? [];
/** Two addresses' numbers are one job's when the shorter list is all in the other: a client's number is on every job. */
const agree = (x: string[], y: string[]) => (x.length <= y.length ? x.every((id) => y.includes(id)) : y.every((id) => x.includes(id)));
/** The job an address names after "/careers/" or "/jobs/", when it holds a digit: "45", "A1B2C3D4E5". */
const jobIn = (u: URL): string | undefined => /\/(?:careers?|jobs?|j|positions?|openings?|postings?|vacanc(?:y|ies)|o)\/(?!(?:step|page|apply)\b)([^/]*\d[^/]*)(?:\/|$)/i.exec(u.pathname)?.[1]?.toLowerCase();
const otherJob = (a: URL, b: URL): boolean => {
  const [x, y] = [jobIn(a), jobIn(b)];
  if (x === undefined || y === undefined) return false;
  // "/jobs/4512-qa-analyst" or "/jobs/qa-analyst-4512" and then "/jobs/4512/apply" are one job, "/jobs/45" and "/jobs/4512" two.
  const [short, long] = x.length < y.length ? [x, y] : [y, x];
  return !(x === y || (long.startsWith(short) && /^[^a-z0-9]/.test(long.slice(short.length))) || (long.endsWith(short) && /[^a-z0-9]$/.test(long.slice(0, -short.length))));
};
/** Still the same application: the same site, and no other job's number in the address. */
export function sameApplication(before: string, now: string): boolean {
  try {
    const [a, b] = [new URL(before), new URL(now)];
    if (a.origin !== b.origin || otherJob(a, b)) return false;
    const [x, y] = [idsIn(a), idsIn(b)];
    return !x.length || !y.length || agree(x, y);
  } catch {
    return false;
  }
}
/** The same form opened again, maybe days later: its address must name the job, or be the very same. */
export function sameForm(before: string, now: string): boolean {
  try {
    const [a, b] = [new URL(before), new URL(now)];
    if (a.origin !== b.origin || otherJob(a, b)) return false;
    const [x, y] = [idsIn(a), idsIn(b)];
    return x.length && y.length ? agree(x, y) : !x.length && !y.length && a.pathname === b.pathname && a.search === b.search;
  } catch {
    return false;
  }
}

/** What a page looked like once it was filled, to tell the next page from this one drawn again. */
export interface Step {
  name: string;
  labels: string[];
  boxes: Element[];
}
export const stepNow = (fields: ScannedField[]): Step => ({
  name: stepName(),
  labels: fields.map((f) => f.label),
  boxes: [...fields.flatMap((f) => deepAll(`[data-aab-id="${f.id}"]`)), ...deepAll('input[type="password"]').filter(shown)],
});
/** Most of the page's boxes are gone. Cheap: runs whenever the page changes. */
export const boxesGone = (s: Step): boolean => s.boxes.filter((b) => b.isConnected && (shown(b) || (b.parentElement && shown(b.parentElement)))).length * 2 <= s.boxes.length;
export function isNewStep(s: Step, fields: ScannedField[]): boolean {
  const same = fields.filter((f) => s.labels.includes(f.label)).length;
  return stepName() !== s.name || same * 2 < fields.length;
}
