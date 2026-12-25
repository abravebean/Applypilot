import { answerFor, personAnswer, type Suggested } from '../filler/fill-form.ts';
import { onlyRealPresses } from '../filler/own-press.ts';

/**
 * Answers to pick from, right under a question Fill left empty: what the person answered to a question like it, or a
 * skill on their resume, each with where it comes from. Nothing goes into the form until they press one.
 */
const CSS = `
:host{all:initial;display:block;flex:1 0 100%;width:100%;max-width:100%}
.s{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0;font:13px/1.35 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#4b5563}
.t{flex:1 0 100%}
button{font:inherit;text-align:left;max-width:100%;border:1px solid #93c5fd;border-radius:8px;background:#eff6ff;color:#1e3a8a;padding:6px 10px;cursor:pointer}
button:hover{background:#dbeafe}
button:focus-visible{outline:2px solid #2563eb;outline-offset:2px}
button:disabled{opacity:.6;cursor:default}
b{display:block;overflow-wrap:anywhere}
small{font-size:12px;color:#4b5563;overflow-wrap:anywhere}
`;
const TAG = 'applypilot-suggest';
const hosts = new Map<HTMLElement, Suggested>();

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** The smallest box of the page around this question alone, to put the answers at its end. */
function around(s: Suggested): { parent: Element; after: Element | null } | null {
  const first = s.els[0]!;
  let own: Element = first;
  for (let e = first.parentElement, i = 0; e && i < 5 && !e.matches('form, body, main, table, tbody, tr'); e = e.parentElement, i++) {
    if ([...e.querySelectorAll('[data-aab-id]')].some((x) => !s.els.includes(x as HTMLInputElement))) break;
    own = e;
  }
  if (!own.parentElement) return null;
  return own === first || own.matches('label') ? { parent: own.parentElement, after: own } : { parent: own, after: null };
}

function card(s: Suggested, onPick: () => void): HTMLElement {
  const host = document.createElement(TAG);
  const root = host.attachShadow({ mode: 'open' });
  onlyRealPresses(root);
  const style = document.createElement('style');
  style.textContent = CSS;
  const box = document.createElement('div');
  box.className = 's';
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', `Suggested answers: ${s.field.label}`);
  const note = document.createElement('span');
  note.className = 't';
  note.setAttribute('role', 'status');
  note.textContent = 'Tap an answer if it’s right:';
  box.append(note);
  for (const c of s.choices) {
    const b = document.createElement('button');
    b.type = 'button';
    const value = document.createElement('b');
    value.textContent = cut(c.value, 140);
    const why = document.createElement('small');
    why.textContent = cut(c.why, 140);
    b.append(value, why);
    b.onclick = async () => {
      for (const x of box.querySelectorAll('button')) x.disabled = true;
      try {
        await answerFor(s, c.value);
        remove(host);
        onPick();
      } catch {
        note.textContent = 'That didn’t go in. Answer it on the form.';
        for (const x of box.querySelectorAll('button')) x.remove();
      }
    };
    box.append(b);
  }
  // A page may act on any press inside a question (a label focuses its box).
  for (const type of ['click', 'mousedown', 'pointerdown', 'keydown']) box.addEventListener(type, (e) => e.stopPropagation());
  root.append(style, box);
  return host;
}

function remove(host: HTMLElement): void {
  host.remove();
  hosts.delete(host);
}

export function clearSuggestions(): void {
  for (const host of [...hosts.keys()]) remove(host);
}

let listening = false;
/** Answered another way: the suggestions go. */
function listen(): void {
  if (listening) return;
  listening = true;
  let timer = 0;
  const look = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      for (const [host, s] of hosts) if (!host.isConnected || personAnswer(s)) remove(host);
    }, 350);
  };
  for (const type of ['change', 'click']) document.addEventListener(type, look, true);
}

export function showSuggestions(suggested: Suggested[], onPick: () => void): void {
  clearSuggestions();
  for (const s of suggested) {
    const at = around(s);
    if (!at) continue;
    const host = card(s, onPick);
    if (at.after) at.after.after(host);
    else at.parent.append(host);
    hosts.set(host, s);
  }
  if (hosts.size) listen();
}
