import type { ScannedField } from '@applypilot/core/apply/form-scan.ts';
import { sameText } from '@applypilot/core/apply/form-scan.ts';
import { answeredByPerson, hasAnswer, inputsOf, questionsOn, shownAnswer, wasTouched, type FillInput } from './fill-form.ts';
import { allMarks, mark, moveMark, placeTags, setState, sortMarks, unmark, type Mark } from './marks.ts';

/**
 * Keeps the marks true after Fill, until the form is sent: an answered question turns green, an emptied one red, one
 * the form complains about red, and a question that only appeared now is marked too. It only looks; it changes nothing.
 */
let input: FillInput | null = null;
let layer: HTMLElement | null = null;
let changed: () => void = () => undefined;
let blank: string[] = [];
/** Optional questions left empty. */
export const leftBlank = (): readonly string[] => blank;

const key = (f: ScannedField, among: readonly ScannedField[]) => `${f.type}|${f.label}|${among.filter((x) => x.label === f.label && x.type === f.type).indexOf(f)}`;
/** The form itself says the answer is wrong, or its box doesn't take it (an email with no "@"). */
const refused = (els: HTMLInputElement[], answered: boolean) =>
  els.some((e) => {
    const v = e.validity as ValidityState | undefined;
    return e.getAttribute('aria-invalid') === 'true' || (answered && !!v && (v.typeMismatch || v.patternMismatch || v.badInput || v.tooShort || v.tooLong || v.rangeUnderflow || v.rangeOverflow));
  });

function judge(m: Mark): void {
  const answered = m.field ? hasAnswer(m.field, input!.files) : m.els.every((e) => e.value.trim() !== '');
  const theirs = m.field ? answeredByPerson(m.field, m.els) : answered && m.els.some(wasTouched);
  const no = refused(m.els, answered);
  if (!answered) {
    // One box they unticked is an answer; anything else optional is simply blank.
    if (!no && m.field && !m.field.required) return unmark(m);
    return setState(m, 'you', m.first.state === 'you' ? m.first.why : no ? 'the form asks for this' : 'empty now');
  }
  if (no) return setState(m, 'you', 'the form says to fix this');
  if (theirs) return setState(m, 'filled', 'your answer');
  const value = m.field ? shownAnswer(m.field, m.els) : '';
  if (m.okayed !== undefined && m.okayed === value) return setState(m, 'filled', 'you checked it');
  if (m.first.state === 'you') {
    // A past job copied in, but for a date the resume doesn't say.
    return m.field ? setState(m, 'check', 'filled by the page') : setState(m, 'you', m.first.why);
  }
  if (m.value !== undefined && m.field && !sameText(m.field.type, value, m.value)) return setState(m, 'check', 'the page changed this');
  setState(m, m.first.state, m.first.why);
}

function look(): void {
  if (!input) return;
  let fields: ScannedField[];
  try {
    fields = questionsOn(input);
  } catch {
    return;
  }
  const before = allMarks().map((m) => ({ m, key: m.field && key(m.field, allMarks().flatMap((x) => x.field ?? [])) }));
  const seen = fields.map((f) => {
    const els = inputsOf(f);
    const same = before.find(({ m }) => m.els.some((e) => els.includes(e))) ?? before.find((b) => b.key === key(f, fields) && !b.m.els.some((e) => e.isConnected));
    return { f, els, m: same?.m };
  });
  // None of the questions Fill saw: this is another page, not this one to check.
  if (before.length && !seen.some((s) => s.m) && !before.some(({ m }) => m.els.some((e) => e.isConnected))) return placeTags(layer!);
  blank = [];
  for (const { f, els, m } of seen) {
    if (!els.length) continue;
    if (m) {
      if (els.length !== m.els.length || els.some((e) => !m.els.includes(e)) || !m.box.isConnected) moveMark(m, f, els);
      else m.field = f;
    } else if (hasAnswer(f, input.files)) {
      mark({ label: f.label, field: f, els }, answeredByPerson(f, els) ? 'filled' : 'check', answeredByPerson(f, els) ? 'your answer' : 'filled by the page');
    } else if (f.required || refused(els, false)) mark({ label: f.label, field: f, els }, 'you', f.required ? 'not answered yet' : 'the form asks for this');
    if (!f.required && !(f.type === 'checkbox' && !f.group) && !hasAnswer(f, input.files)) blank.push(f.label);
  }
  for (const m of [...allMarks()]) {
    if (m.els.some((e) => e.isConnected)) judge(m);
    else unmark(m);
  }
  sortMarks();
  placeTags(layer!);
  changed();
}

let timer = 0;
let frame = 0;
const soon = () => {
  clearTimeout(timer);
  timer = window.setTimeout(look, 250); // pages show a choice a moment after the click
};
const place = () => {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => input && layer && placeTags(layer));
};
let listening = false;
function listen(): void {
  if (listening) return;
  listening = true;
  const act = () => input && soon();
  for (const type of ['input', 'change', 'click', 'keyup', 'focusout']) document.addEventListener(type, act, true);
  addEventListener('scroll', place, { capture: true, passive: true });
  addEventListener('resize', place);
  new ResizeObserver(place).observe(document.body);
  new MutationObserver(act).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-invalid', 'hidden'] });
}

/** Call once a page is filled. `tell` runs whenever the marks may have changed. */
export function startReview(filledWith: FillInput, tagLayer: HTMLElement, tell: () => void): void {
  input = filledWith;
  layer = tagLayer;
  changed = tell;
  for (const m of allMarks()) if (m.field) m.value = shownAnswer(m.field, m.els);
  listen();
  look();
}
/** Before a page is filled, and when an application is done with. */
export function stopReview(): void {
  clearTimeout(timer);
  input = null;
  blank = [];
}

/** "Looks right": they read it, so it needs no second look unless it changes. */
export function okay(m: Mark): void {
  if (m.field) m.okayed = shownAnswer(m.field, m.els);
  look();
}
