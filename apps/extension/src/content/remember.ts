import { OPTION_SELECTOR, type ScannedField } from '@applypilot/core/apply/form-scan.ts';
import { keepable, questionKey } from '@applypilot/core/apply/remembered.ts';
import { personAnswer } from '../filler/fill-form.ts';

/**
 * After Fill has run, keeps what the person answers to the questions their setup doesn't cover, so Fill can answer
 * the same questions on the next form. The answers go to the extension's own storage; the panel lists each one with
 * a way to forget it.
 */
export type RememberMsg = { type: 'ap-remember'; answers: Array<{ label: string; value: string }> } | { type: 'ap-forget'; label: string };
type Send = (msg: RememberMsg) => Promise<{ ok: boolean }>;

let fields: ScannedField[] = [];
let company: string | undefined;
let send: Send | null = null;
/** What was kept from this page, by question. */
const kept = new Map<string, { label: string; value: string }>();
/** Questions they pressed Forget on: not kept again from this page. */
const forgotten = new Set<string>();
let part: HTMLElement | null = null;
let anyLeft = false;
let failed = false;

function save(): void {
  if (!send) return;
  const fresh = fields.flatMap((f) => {
    const value = personAnswer(f);
    const key = questionKey(f.label);
    return value && !forgotten.has(key) && kept.get(key)?.value !== value && keepable(f.label, value, company) ? [{ label: f.label, value }] : [];
  });
  if (!fresh.length) return;
  for (const a of fresh) kept.set(questionKey(a.label), a);
  const undo = () => {
    failed = true;
    for (const a of fresh) if (kept.get(questionKey(a.label)) === a) kept.delete(questionKey(a.label));
    draw();
  };
  send({ type: 'ap-remember', answers: fresh }).then((r) => {
    if (!r?.ok) return undo();
    failed = false;
    draw();
  }, undo);
}

let listening = false;
let timer = 0;
/** Reads answers when a box is left, a choice is made, or the page is about to change. */
function listen(): void {
  if (listening) return;
  listening = true;
  const soon = () => {
    clearTimeout(timer);
    timer = window.setTimeout(save, 300); // pages show a choice a moment after the click
  };
  document.addEventListener('change', soon, true);
  document.addEventListener(
    'click',
    (e) => {
      const target = e.composedPath()[0];
      // Pressing Next or Submit can clear the page at once. Pressing an answer: the page hasn't taken it yet.
      if (!(target instanceof Element && target.closest(`${OPTION_SELECTOR}, [data-aab-id]`))) save();
      soon();
    },
    true,
  );
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Enter') return;
      save();
      soon();
    },
    true,
  );
  window.addEventListener('pagehide', save);
}

/** Call after each Fill, with the questions its report says can be kept. */
export function keepAnswers(questions: ScannedField[], via: Send, employer?: string): void {
  fields = questions;
  send = via;
  company = employer;
  listen();
  save();
}

function draw(): void {
  if (!part) return;
  part.replaceChildren();
  const say = (text: string) => {
    const p = document.createElement('p');
    p.textContent = text;
    part!.append(p);
  };
  if (failed) say('Couldn’t save your last answer for next time. Reload this page to fix that.');
  if (!kept.size) {
    if (anyLeft && !failed) say('Answer the rest on the form. Fill remembers most answers for next time.');
    return;
  }
  say('Remembered for next time:');
  const ul = document.createElement('ul');
  for (const [key, a] of kept) {
    const li = document.createElement('li');
    const forget = document.createElement('button');
    forget.className = 'link';
    forget.textContent = 'Forget';
    forget.setAttribute('aria-label', `Forget: ${a.label}`);
    forget.onclick = async () => {
      const r = await send?.({ type: 'ap-forget', label: a.label }).catch(() => ({ ok: false }));
      if (!r?.ok) {
        forget.textContent = 'Couldn’t forget. Try again';
        return;
      }
      forgotten.add(key);
      kept.delete(key);
      draw();
    };
    li.append(`${a.label}: ${a.value.length > 80 ? `${a.value.slice(0, 80)}…` : a.value} `, forget);
    ul.append(li);
  }
  part.append(ul);
}

/** The panel's part about it, kept up to date while the panel is open. */
export function rememberPart(questionsLeft: boolean): HTMLElement {
  part = document.createElement('div');
  part.setAttribute('aria-live', 'polite');
  anyLeft = questionsLeft;
  draw();
  return part;
}
