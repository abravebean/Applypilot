import { tooPrivate } from '@applypilot/core/apply/remembered.ts';
import { personAnswer, type Asked } from '../filler/fill-form.ts';

/** After Fill has run, notes what the person types, so a closed or crashed page can be put back (places.ts). */
export type PlaceMsg = { type: 'ap-place'; url: string; answers: Record<string, string | null> };
type Send = (msg: PlaceMsg) => Promise<unknown>;

let asked: Asked[] = [];
let send: Send | null = null;
const saved = new Map<string, string>();
let timer = 0;
let listening = false;

function save(): void {
  clearTimeout(timer);
  const answers: Record<string, string | null> = {};
  for (const q of asked) {
    // A page draws a box anew: the old one says nothing about what they answered.
    if (!q.els.some((e) => e.isConnected)) continue;
    const value = personAnswer(q);
    if (value === (saved.get(q.key) ?? null) || (value && tooPrivate(q.key, value))) continue;
    answers[q.key] = value;
    if (value === null) saved.delete(q.key);
    else saved.set(q.key, value);
  }
  if (Object.keys(answers).length) void send?.({ type: 'ap-place', url: location.href, answers }).catch(() => undefined);
}

/** Before a page is filled: what was typed on the last one is saved, and its boxes are done with. */
export function leavePlace(): void {
  save();
  asked = [];
  saved.clear();
}

export function keepPlace(questions: Asked[], via: Send): void {
  asked = questions;
  send = via;
  save();
  if (listening) return;
  listening = true;
  const soon = () => {
    clearTimeout(timer);
    timer = window.setTimeout(save, 800);
  };
  for (const type of ['input', 'change', 'click']) document.addEventListener(type, soon, true);
  // The page is going away: now, not later.
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', save);
}
