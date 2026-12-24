import type { ScannedField } from '@applypilot/core/apply/form-scan.ts';
import type { Typo } from '@applypilot/core/apply/spelling.ts';

/**
 * The colored outlines on a form's questions, and the small tag on each that says the same in words (colors alone
 * don't help people who can't tell them apart). What each question's state is, is decided in fill-form.ts and
 * review.ts; this file only draws it.
 */
export type State = 'filled' | 'check' | 'you';

export interface Mark {
  label: string;
  /** Null for a past job's boxes and a signing date, which are not questions of their own. */
  field: ScannedField | null;
  els: HTMLInputElement[];
  /** What is outlined: the box itself, or what is seen of it (a group of choices, a styled upload area). */
  box: HTMLElement;
  /** As Fill left it. */
  first: { state: State; why: string };
  /** As it is now. */
  state: State;
  why: string;
  /** What it said once Fill was done. */
  value?: string;
  /** The answer the person said is right. */
  okayed?: string;
  /** Likely spelling mistakes in the answer `of`. */
  spelling?: { of: string; typos: Typo[] };
}

const MARK = 'data-applypilot-mark';
/** Solid, dashed and thick: they differ without color too. */
const OUTLINE: Record<State, string> = { filled: '2px solid #15803d', check: '3px dashed #ca8a04', you: '4px solid #dc2626' };
export const TAG: Record<State, string> = { filled: '✓', check: '? Check', you: '! Needs you' };

let marks: Mark[] = [];
export const allMarks = (): readonly Mark[] => marks;

/** Whether another question's boxes are inside too. */
const holdsOthers = (box: Element, els: Element[]) => [...box.querySelectorAll('[data-aab-id]')].some((e) => !els.includes(e));

/** What to outline for a question: real inputs are often tiny or invisible under a styled one. */
function boxOf(els: HTMLElement[]): HTMLElement {
  const el = els[0]!;
  let box = el;
  while (!els.every((e) => box.contains(e))) {
    if (!box.parentElement) return el;
    box = box.parentElement;
  }
  if (box !== el && holdsOthers(box, els)) return el;
  const seen = (e: HTMLElement) => {
    const r = e.getBoundingClientRect();
    return r.width >= 40 && r.height >= 16 && getComputedStyle(e).opacity !== '0';
  };
  let out = box;
  for (let i = 0; i < 6 && !seen(out); i++) {
    const up = out.parentElement;
    if (!up || up.matches('form, body') || holdsOthers(up, els)) break;
    out = up;
  }
  if (seen(out) && out.getBoundingClientRect().height < 600) return out;
  // A hidden box beside its button: its label is what can be seen.
  const label = (el as HTMLInputElement).labels?.[0];
  return !box.getClientRects().length && label?.getClientRects().length ? label : box;
}

function paint(m: Mark): void {
  m.box.setAttribute(MARK, m.state);
  m.box.style.outline = OUTLINE[m.state];
  m.box.style.outlineOffset = '2px';
}
function unpaint(m: Mark): void {
  m.box.removeAttribute(MARK);
  m.box.style.outline = '';
  m.box.style.outlineOffset = '';
}

export interface Marked {
  label: string;
  field: ScannedField | null;
  els: HTMLInputElement[];
  /** Outline this instead of what the boxes suggest. */
  around?: HTMLElement;
}
/** Marks a question, replacing the mark it had. */
export function mark({ label, field, els, around }: Marked, state: State, why: string): void {
  if (!els.length) return;
  for (const old of marks.filter((m) => m.els.some((e) => els.includes(e)))) unmark(old);
  const m: Mark = { label, field, els, box: around ?? boxOf(els), first: { state, why }, state, why };
  marks.push(m);
  paint(m);
}

export function setState(m: Mark, state: State, why: string): void {
  if (m.state === state && m.why === why) return;
  m.state = state;
  m.why = why;
  paint(m);
}

/** The page drew the question again: the same mark on its new boxes. */
export function moveMark(m: Mark, field: ScannedField, els: HTMLInputElement[]): void {
  unpaint(m);
  m.field = field;
  m.els = els;
  m.box = boxOf(els);
  paint(m);
}

export function unmark(m: Mark): void {
  unpaint(m);
  marks = marks.filter((x) => x !== m);
}
export function clearMarks(): void {
  for (const m of marks) unpaint(m);
  marks = [];
}

/** In page order. */
export function sortMarks(): void {
  marks.sort((a, b) => (a.box.compareDocumentPosition(b.box) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
}

export const TAG_CSS = `
.tag{position:fixed;left:0;top:0;z-index:1;pointer-events:none;border-radius:999px;padding:1px 7px;font:700 11px/16px system-ui,sans-serif;white-space:nowrap}
.tag.filled,.icon.filled{background:#15803d;color:#fff}
.tag.check,.icon.check{background:#fde047;color:#422006}
.tag.you,.icon.you{background:#b91c1c;color:#fff}
`;

const tags = new Map<Mark, HTMLElement>();
/** Whether something else (a sticky header, the edge of a scrolling part) is over this point of the box. */
function covered(box: HTMLElement, x: number, y: number): boolean {
  let near: Element = box;
  for (let i = 0; i < 3 && near.parentElement; i++) near = near.parentElement;
  let hit = document.elementFromPoint(x, y);
  while (hit?.shadowRoot && hit !== box) {
    const inner = hit.shadowRoot.elementFromPoint(x, y);
    if (!inner || inner === hit) break;
    hit = inner;
  }
  return !hit || !(near.contains(hit) || hit.contains(box) || hit.shadowRoot);
}

/** Puts each tag on the corner of its box. They live in ApplyPilot's own layer: nothing is added to the page's form. */
export function placeTags(layer: HTMLElement): void {
  for (const [m, tag] of tags) {
    if (marks.includes(m)) continue;
    tag.remove();
    tags.delete(m);
  }
  const spots = marks.map((m) => {
    const r = m.box.getBoundingClientRect();
    const inside = r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
    return inside && !covered(m.box, Math.min(r.right, innerWidth) - 6, Math.max(r.top, 0) + 4) ? r : null;
  });
  marks.forEach((m, i) => {
    let tag = tags.get(m);
    if (!tag) {
      tag = document.createElement('div');
      tag.setAttribute('aria-hidden', 'true'); // the list in the panel says it to screen readers
      layer.append(tag);
      tags.set(m, tag);
    }
    const r = spots[i];
    tag.hidden = !r;
    tag.style.display = r ? '' : 'none';
    if (tag.className !== `tag ${m.state}`) {
      tag.className = `tag ${m.state}`;
      tag.textContent = TAG[m.state];
    }
    if (r) tag.style.transform = `translate(${Math.round(Math.min(r.right, innerWidth) - 6)}px, ${Math.round(r.top)}px) translate(-100%, -60%)`;
  });
}

/** Scrolls to a question, puts the cursor in it and flashes it. */
export function jumpTo(m: Mark): void {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  m.box.scrollIntoView({ block: 'center', behavior: 'auto' });
  (m.els.find((e) => e.getClientRects().length > 0) ?? m.els[0])?.focus({ preventScroll: true });
  if (!still) m.box.animate([{ outlineOffset: '12px' }, { outlineOffset: '2px' }], { duration: 450, easing: 'ease-out' });
}
