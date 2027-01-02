import { OPTION_SELECTOR } from '@applypilot/core/apply/form-scan.ts';
import { pastLabel, type Past } from '@applypilot/core/apply/past.ts';
import { keepable, keepablePast, questionKey } from '@applypilot/core/apply/remembered.ts';
import { personAnswer, type ToKeep } from '../filler/fill-form.ts';

/**
 * After Fill has run, keeps what the person answers to the questions their setup doesn't cover, so Fill can answer
 * the same questions on the next form. The answers go to the extension's own storage; the panel lists each one with
 * a way to forget it.
 */
export type RememberMsg = { type: 'ap-remember'; answers: Array<{ label: string; value: string; instead?: string; past?: Past }> } | { type: 'ap-forget'; label: string };
type Send = (msg: RememberMsg) => Promise<{ ok: boolean }>;

let questions: ToKeep[] = [];
let lookAgain: (known: ToKeep[]) => ToKeep[] = (known) => known;
let company: string | undefined;
let send: Send | null = null;
/** What was kept from this page, by question. */
const kept = new Map<string, { label: string; value: string }>();
/** Questions they pressed Forget on: not kept again from this page. */
const forgotten = new Set<string>();
/** What a past job's or school's box was kept as: a name they write again replaces it. */
const named = new Map<Element, string>();
let part: HTMLElement | null = null;
let anyLeft = false;
/** Fill has run on the page shown now. */
let asking = false;
let failed = false;

function save(): void {
  if (!send) return;
  if (asking) questions = lookAgain(questions);
  const fresh = questions.flatMap((q): Extract<RememberMsg, { type: 'ap-remember' }>['answers'] => {
    const value = personAnswer(q);
    const label = q.past ? pastLabel(q.past) : (q.as ?? q.field.label);
    const key = questionKey(label);
    if (q.past) {
      if (!value || forgotten.has(key) || kept.get(key)?.value === value || !keepablePast(q.past, value)) return [];
      if (q.els[0]) {
        const was = named.get(q.els[0]);
        if (was && was !== label && !questions.some((o) => o.past && pastLabel(o.past) === was)) {
          kept.delete(questionKey(was));
          void send!({ type: 'ap-forget', label: was }).then(draw, draw);
        }
        named.set(q.els[0], label);
      }
      return [{ label, value, past: q.past }];
    }
    // Back to what setup says: their earlier correction no longer holds.
    if (value && q.setupSays !== undefined && value.toLowerCase() === q.setupSays.toLowerCase()) {
      if ((q.corrected || kept.has(key)) && !forgotten.has(key)) {
        kept.delete(key);
        q.corrected = false;
        void send!({ type: 'ap-forget', label }).then(draw, draw);
      }
      return [];
    }
    return value && !forgotten.has(key) && kept.get(key)?.value !== value && keepable(label, value, company) ? [{ label, value, ...(q.setupSays !== undefined ? { instead: q.setupSays } : {}) }] : [];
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
/** Reads the answers in a moment: pages show a choice shortly after the click. */
export function keepSoon(): void {
  clearTimeout(timer);
  timer = window.setTimeout(save, 300);
}
/** Reads answers when a box is left, a choice is made, or the page is about to change. */
function listen(): void {
  if (listening) return;
  listening = true;
  const soon = keepSoon;
  document.addEventListener('change', soon, true);
  /** Next and Submit can clear the page at once, and the next page can reuse its boxes: read now, not later. */
  const now = () => {
    clearTimeout(timer);
    save();
  };
  document.addEventListener(
    'click',
    (e) => {
      const target = e.composedPath()[0];
      // Pressing an answer: the page hasn't taken it yet.
      if (target instanceof Element && target.closest(`${OPTION_SELECTOR}, [data-aab-id], label`)) soon();
      else now();
    },
    true,
  );
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Enter') return;
      const target = e.composedPath()[0];
      // Enter picks from an open list, and sends the page from any other box.
      if (target instanceof Element && target.closest(`${OPTION_SELECTOR}, [aria-expanded="true"]`)) soon();
      else now();
    },
    true,
  );
  window.addEventListener('pagehide', save);
}

/** Before a page is filled: the last page's questions are done with, and its boxes may ask something else now. */
export function stopKeeping(): void {
  clearTimeout(timer);
  questions = [];
  asking = false;
}

/** Call after each Fill, with the questions its report says can be kept. */
export function keepAnswers(ask: ToKeep[], via: Send, employer?: string, again: (known: ToKeep[]) => ToKeep[] = (known) => known): void {
  questions = ask;
  lookAgain = again;
  asking = true;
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
    if (anyLeft && !failed) say('Answer the rest on the form. Fill remembers most answers for next time, but not pay, dates, this job or private facts.');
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
