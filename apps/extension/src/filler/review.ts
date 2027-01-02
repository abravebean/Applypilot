import type { ScannedField } from '@applypilot/core/apply/form-scan.ts';
import { sameText } from '@applypilot/core/apply/form-scan.ts';
import { isProse, putRight, type Typo } from '@applypilot/core/apply/spelling.ts';
import { answeredByPerson, hasAnswer, inputsOf, leave, setValue, touch, questionsOn, shownAnswer, wasTouched, type FillInput } from './fill-form.ts';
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

/** Finds the mistakes in each text. The extension's own word list does it: nothing leaves the computer. */
export type SpellCheck = (texts: string[]) => Promise<Typo[][]>;
let spell: SpellCheck | null = null;
/** Words they said are right, on this page. */
const fine = new Set<string>();

/** What is still misspelled: a word they took out or said is right no longer counts. */
export function typosIn(m: Mark, value = m.field ? shownAnswer(m.field, m.els) : ''): Typo[] {
  return (m.spelling?.typos ?? []).filter((t) => !fine.has(t.word) && putRight(value, [t]) !== value);
}

/** Checks what changed since the last look, once its box is left: half a word is not a mistake. */
function checkSpelling(): void {
  if (!spell) return;
  const due = allMarks().flatMap((m) => {
    if (!m.field || m.state === 'you' || m.els.some((e) => (e.getRootNode() as Document | ShadowRoot).activeElement === e)) return [];
    const of = shownAnswer(m.field, m.els);
    return m.spelling?.of === of || !isProse(m.field, of) ? [] : [{ m, of }];
  });
  if (!due.length) return;
  for (const { m, of } of due) m.spelling = { of, typos: [] };
  const now = input;
  spell(due.map((d) => d.of)).then(
    (found) => {
      if (input !== now) return;
      // Words the page itself uses (a tool, the company) are no mistakes.
      const page = document.body.innerText.toLowerCase();
      due.forEach(({ m, of }, i) => {
        if (m.spelling?.of === of) m.spelling = { of, typos: (found[i] ?? []).filter((t) => t.word.length < 5 || !page.includes(t.word.toLowerCase())) };
      });
      look();
    },
    () => undefined, // no word list: nothing is said about spelling
  );
}

/** Puts the mistakes right in the box, as if they had typed it. Only on their press. */
export function fixSpelling(m: Mark): void {
  const el = m.els[0];
  if (!m.field || !el) return;
  setValue(el, putRight(el.value, typosIn(m)));
  touch(el);
  leave(el);
  look();
}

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
  const value = m.field ? shownAnswer(m.field, m.els) : '';
  if (typosIn(m, value).length) return setState(m, 'check', 'spelling');
  if (theirs) return setState(m, 'filled', 'your answer');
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
      // A box with no words of its own (the page's hidden one) is nothing to check.
      if (f.label.trim()) mark({ label: f.label, field: f, els }, answeredByPerson(f, els) ? 'filled' : 'check', answeredByPerson(f, els) ? 'your answer' : 'filled by the page');
    } else if (f.required || refused(els, false)) mark({ label: f.label, field: f, els }, 'you', f.required ? 'not answered yet' : 'the form asks for this');
    if (!f.required && !(f.type === 'checkbox' && !f.group) && f.label.trim() && !hasAnswer(f, input.files)) blank.push(f.label);
  }
  for (const m of [...allMarks()]) {
    if (m.els.some((e) => e.isConnected)) judge(m);
    else unmark(m);
  }
  sortMarks();
  placeTags(layer!);
  changed();
  checkSpelling();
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
export function startReview(filledWith: FillInput, tagLayer: HTMLElement, tell: () => void, speller: SpellCheck | null = null): void {
  spell = speller;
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
  for (const t of typosIn(m)) fine.add(t.word);
  if (m.field) m.okayed = shownAnswer(m.field, m.els);
  look();
}
