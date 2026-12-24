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
/** Still the same application: the same site, and no other job's number in the address. */
export function sameApplication(before: string, now: string): boolean {
  try {
    const [a, b] = [new URL(before), new URL(now)];
    if (a.origin !== b.origin) return false;
    const [x, y] = [idsIn(a), idsIn(b)];
    return !x.length || !y.length || x.some((id) => y.includes(id));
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
